import { createHash, randomInt } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { z, ZodError } from 'zod';
import { config } from './config.ts';
import type { Db } from './db.ts';
import { sendOtp } from './sms.ts';
import { HttpError, badRequest, forbidden, normalizePhone } from './util.ts';
import { jobRoutes } from './routes/jobs.ts';
import { providerRoutes } from './routes/provider.ts';
import { adminRoutes } from './routes/admin.ts';
import { adminConfigRoutes } from './routes/admin-config.ts';
import { moreRoutes } from './routes/more.ts';
import { siteRoutes } from './routes/site.ts';
import { extraRoutes } from './routes/extras.ts';

export interface User {
  id: number;
  phone: string;
  name: string;
  lang: string;
  is_admin: boolean;
  suspended: boolean;
}

declare module 'fastify' {
  interface FastifyInstance {
    db: Db;
    /** Renvoie l'utilisateur connecté ou lève une erreur 401. */
    auth(req: FastifyRequest): Promise<User>;
    admin(req: FastifyRequest): Promise<User>;
    /** Dossier où sont rangés les fichiers envoyés. */
    uploadDir: string;
  }
}

const hashCode = (phone: string, code: string) => createHash('sha256').update(`${phone}:${code}`).digest('hex');

export async function buildApp(db: Db, opts: { rateLimit?: boolean; logger?: boolean; uploadDir?: string } = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: opts.logger ?? false });
  app.decorate('db', db);
  app.decorate('uploadDir', opts.uploadDir ?? config.uploadDir);

  await app.register(cors, { origin: true, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] });
  await app.register(jwt, { secret: config.jwtSecret });
  if (opts.rateLimit !== false) await app.register(rateLimit, { global: false });

  app.setErrorHandler((err: any, _req, reply) => {
    if (err instanceof HttpError) return reply.status(err.status).send({ error: err.code, message: err.message });
    if (err instanceof ZodError) {
      const first = err.issues[0];
      return reply.status(400).send({
        error: 'invalid_input',
        message: `Champ invalide : ${first?.path.join('.') || 'requête'}`,
        field: first?.path.join('.'),
      });
    }
    if (err.statusCode && err.statusCode < 500) {
      return reply.status(err.statusCode).send({ error: err.code ?? 'error', message: err.message });
    }
    app.log.error(err);
    if (!opts.logger) console.error(err);
    return reply.status(500).send({ error: 'server_error', message: 'Erreur du serveur.' });
  });

  app.decorate('auth', async (req: FastifyRequest): Promise<User> => {
    let sub: number;
    try {
      sub = ((await req.jwtVerify()) as { sub: number }).sub;
    } catch {
      throw new HttpError(401, 'unauthorized', 'Connexion requise.');
    }
    const [user] = await db.query<User>(
      'SELECT id, phone, name, lang, is_admin, suspended FROM users WHERE id = $1',
      [sub],
    );
    if (!user) throw new HttpError(401, 'unauthorized', 'Connexion requise.');
    if (user.suspended) throw forbidden('suspended', 'Ce compte est suspendu.');
    return user;
  });

  app.decorate('admin', async (req: FastifyRequest): Promise<User> => {
    const user = await app.auth(req);
    if (!user.is_admin) throw forbidden();
    (req as any).adminId = user.id;
    return user;
  });

  // Journal d'audit : chaque action de l'équipe qui modifie quelque chose est enregistrée.
  app.addHook('onResponse', async (req, reply) => {
    const adminId = (req as any).adminId as number | undefined;
    if (!adminId || req.method === 'GET' || reply.statusCode >= 400) return;
    const [, , , ...rest] = req.url.split('?')[0]!.split('/');
    await db
      .query('INSERT INTO audit_log (admin_id, action, target, detail) VALUES ($1, $2, $3, $4)', [
        adminId,
        req.method,
        rest.join('/'),
        JSON.stringify(req.body ?? {}).slice(0, 400),
      ])
      .catch(() => {});
  });

  // --- Connexion par téléphone et code SMS ---------------------------------

  const otpLimit = { config: { rateLimit: { max: 8, timeWindow: '10 minutes' } } };

  app.post('/api/auth/request-code', otpLimit, async (req) => {
    const { phone: raw } = z.object({ phone: z.string().max(30) }).parse(req.body);
    const phone = normalizePhone(raw);
    if (!phone) throw badRequest('invalid_phone', 'Numéro de téléphone invalide.');

    const [recent] = await db.query(
      `SELECT 1 FROM otp_codes WHERE phone = $1 AND expires_at > now() + interval '4 minutes 30 seconds'`,
      [phone],
    );
    if (recent) throw new HttpError(429, 'too_soon', 'Patientez quelques secondes avant de redemander un code.');

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await db.query(
      `INSERT INTO otp_codes (phone, code_hash, expires_at, attempts)
       VALUES ($1, $2, now() + interval '5 minutes', 0)
       ON CONFLICT (phone) DO UPDATE SET code_hash = $2, expires_at = now() + interval '5 minutes', attempts = 0`,
      [phone, hashCode(phone, code)],
    );
    await sendOtp(phone, code);
    // devCode n'existe qu'en développement, pour tester sans SMS.
    return { ok: true, phone, ...(config.devOtp ? { devCode: code } : {}) };
  });

  app.post('/api/auth/verify', otpLimit, async (req) => {
    const body = z.object({ phone: z.string(), code: z.string().regex(/^\d{6}$/) }).parse(req.body);
    const phone = normalizePhone(body.phone);
    if (!phone) throw badRequest('invalid_phone', 'Numéro de téléphone invalide.');

    const [otp] = await db.query<{ code_hash: string; attempts: number; expired: boolean }>(
      'SELECT code_hash, attempts, expires_at < now() AS expired FROM otp_codes WHERE phone = $1',
      [phone],
    );
    if (!otp || otp.expired || otp.attempts >= 5) {
      throw badRequest('code_expired', 'Code expiré. Demandez un nouveau code.');
    }
    if (otp.code_hash !== hashCode(phone, body.code)) {
      await db.query('UPDATE otp_codes SET attempts = attempts + 1 WHERE phone = $1', [phone]);
      throw badRequest('invalid_code', 'Code incorrect.');
    }
    await db.query('DELETE FROM otp_codes WHERE phone = $1', [phone]);

    const isAdmin = config.adminPhones.includes(phone);
    const [user] = await db.query<User>(
      `INSERT INTO users (phone, is_admin, referral_code)
       VALUES ($1, $2, 'M' || upper(substr(md5(random()::text || $1), 1, 6)))
       ON CONFLICT (phone) DO UPDATE SET is_admin = users.is_admin OR $2
       RETURNING id, phone, name, lang, is_admin, suspended`,
      [phone, isAdmin],
    );
    if (user!.suspended) throw forbidden('suspended', 'Ce compte est suspendu.');
    const token = app.jwt.sign({ sub: user!.id }, { expiresIn: '30d' });
    return { token, user: await me(user!.id) };
  });

  async function me(userId: number) {
    const [user] = await db.query(
      `SELECT u.id, u.phone, u.name, u.lang, u.is_admin, u.email, u.photo, u.city_id, u.referral_code,
              u.referred_by IS NOT NULL AS has_referrer,
              (SELECT count(*)::int FROM users r WHERE r.referred_by = u.id) AS referrals,
              p.status AS provider_status, p.reject_reason
       FROM users u LEFT JOIN provider_profiles p ON p.user_id = u.id WHERE u.id = $1`,
      [userId],
    );
    return user;
  }

  app.get('/api/me', async (req) => me((await app.auth(req)).id));

  app.patch('/api/me', async (req) => {
    const user = await app.auth(req);
    const body = z
      .object({
        name: z.string().trim().min(2).max(60).optional(),
        lang: z.enum(['fr', 'ar']).optional(),
        email: z.union([z.string().trim().email().max(120), z.literal('')]).optional(),
        photo: z.string().max(64).nullable().optional(),
        cityId: z.number().int().optional(),
      })
      .parse(req.body);
    await db.query(
      `UPDATE users SET name = COALESCE($2::text, name), lang = COALESCE($3::text, lang),
         email = CASE WHEN $4::text IS NULL THEN email ELSE NULLIF($4::text, '') END,
         photo = CASE WHEN $5::boolean THEN $6::text ELSE photo END,
         city_id = COALESCE($7::int, city_id)
       WHERE id = $1`,
      [user.id, body.name ?? null, body.lang ?? null, body.email ?? null, body.photo !== undefined, body.photo ?? null, body.cityId ?? null],
    );
    return me(user.id);
  });

  // --- Catalogue (public) ----------------------------------------------------

  app.get('/api/catalog', async () => {
    const [cities, categories, services, areas] = await Promise.all([
      db.query('SELECT id, slug, name_fr, name_ar FROM cities WHERE active ORDER BY id'),
      db.query('SELECT id, slug, name_fr, name_ar, icon, keywords FROM categories WHERE active ORDER BY position'),
      db.query('SELECT id, category_id, name_fr, name_ar FROM services ORDER BY category_id, position'),
      db.query('SELECT id, city_id, name_fr, name_ar FROM areas ORDER BY name_fr'),
    ]);
    return {
      cities: cities.map((c: any) => ({ ...c, areas: areas.filter((a: any) => a.city_id === c.id) })),
      categories: categories.map((c: any) => ({
        ...c,
        services: services.filter((s: any) => s.category_id === c.id),
      })),
      commissionPercent: config.commissionPercent,
      freeJobs: config.freeJobs,
    };
  });

  // --- Notifications -----------------------------------------------------------

  app.get('/api/notifications', async (req) => {
    const user = await app.auth(req);
    const items = await db.query(
      `SELECT n.id, n.kind, n.job_id, n.data, n.read_at, n.created_at, j.title AS job_title
       FROM notifications n LEFT JOIN jobs j ON j.id = n.job_id
       WHERE n.user_id = $1 ORDER BY n.id DESC LIMIT 50`,
      [user.id],
    );
    return { items, unread: items.filter((n: any) => !n.read_at).length };
  });

  app.post('/api/notifications/read', async (req) => {
    const user = await app.auth(req);
    await db.query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [user.id]);
    return { ok: true };
  });

  await app.register(jobRoutes);
  await app.register(providerRoutes);
  await app.register(adminRoutes);
  await app.register(adminConfigRoutes);
  await app.register(extraRoutes);
  await app.register(moreRoutes);
  await app.register(siteRoutes);

  // Espace d'administration : pages statiques servies sur /admin/.
  await app.register(fastifyStatic, {
    root: fileURLToPath(new URL('../admin/', import.meta.url)),
    prefix: '/admin/',
  });
  app.get('/admin', (_req, reply) => reply.redirect('/admin/'));
  app.get('/api/health', async () => ({ ok: true }));

  return app;
}
