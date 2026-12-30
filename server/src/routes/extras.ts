// Fichiers, recherche d'artisans, favoris, réponses aux avis, annonces,
// parrainage et gestion du compte (export, suppression).

import { randomBytes } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync } from 'node:fs';
import { unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { PROVIDER_COLUMNS, PROVIDER_FROM, publicProvider } from '../ranking.ts';
import { HttpError, badRequest, conflict, firstName, forbidden, notFound, notify } from '../util.ts';

const idParam = z.object({ id: z.coerce.number().int().positive() });
const MAX_FILE = 6 * 1024 * 1024;

/** Reconnaît JPEG, PNG et WebP à leurs premiers octets ; tout autre contenu est refusé. */
function imageMime(buf: Buffer): string | null {
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return 'image/png';
  if (buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  return null;
}

export async function extraRoutes(app: FastifyInstance): Promise<void> {
  const db = app.db;
  mkdirSync(app.uploadDir, { recursive: true });

  // --- Fichiers --------------------------------------------------------------

  // L'image arrive encodée en base64 dans du JSON : simple à envoyer depuis le téléphone comme depuis le web.
  app.post(
    '/api/uploads',
    { bodyLimit: 9 * 1024 * 1024, config: { rateLimit: { max: 40, timeWindow: '10 minutes' } } },
    async (req) => {
      const user = await app.auth(req);
      const body = z.object({ data: z.string().min(20), private: z.boolean().default(false) }).parse(req.body);
      const buf = Buffer.from(body.data.replace(/^data:[^,]*,/, ''), 'base64');
      if (buf.length > MAX_FILE) throw badRequest('file_too_large', 'Image trop lourde (6 Mo maximum).');
      const mime = imageMime(buf);
      if (!mime) throw badRequest('file_type', 'Seules les images JPEG, PNG ou WebP sont acceptées.');
      const id = randomBytes(16).toString('hex');
      await writeFile(join(app.uploadDir, id), buf);
      await db.query('INSERT INTO files (id, owner_id, mime, private) VALUES ($1, $2, $3, $4)', [
        id,
        user.id,
        mime,
        body.private,
      ]);
      return { id };
    },
  );

  // Les photos publiques se lisent sans connexion (leur identifiant est impossible à deviner).
  // Les justificatifs sont réservés à leur propriétaire et à l'équipe.
  app.get('/api/files/:id', async (req, reply) => {
    const { id } = z.object({ id: z.string().regex(/^[0-9a-f]{32}$/) }).parse(req.params);
    const [file] = await db.query<any>('SELECT owner_id, mime, private FROM files WHERE id = $1', [id]);
    const path = join(app.uploadDir, id);
    if (!file || !existsSync(path)) throw notFound();
    if (file.private) {
      const user = await app.auth(req);
      if (user.id !== file.owner_id && !user.is_admin) throw forbidden();
    }
    return reply
      .header('Content-Type', file.mime)
      .header('Cache-Control', file.private ? 'private, no-store' : 'public, max-age=31536000, immutable')
      .header('X-Content-Type-Options', 'nosniff')
      .send(createReadStream(path));
  });

  // --- Recherche d'artisans ------------------------------------------------------

  app.get('/api/providers', async (req) => {
    const user = await app.auth(req);
    const f = z
      .object({
        categoryId: z.coerce.number().int().optional(),
        cityId: z.coerce.number().int().optional(),
        q: z.string().trim().max(60).default(''),
        district: z.string().trim().max(80).default(''),
        minRating: z.coerce.number().min(0).max(5).default(0),
        maxPrice: z.coerce.number().int().positive().optional(),
        verified: z.enum(['0', '1']).default('0'),
        available: z.enum(['0', '1']).default('0'),
        favorites: z.enum(['0', '1']).default('0'),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        sort: z.enum(['score', 'rating', 'price']).default('score'),
      })
      .parse(req.query);

    const rows = await db.query<any>(
      `SELECT ${PROVIDER_COLUMNS},
              (SELECT array_agg(pc.category_id) FROM provider_categories pc WHERE pc.user_id = p.user_id) AS category_ids,
              EXISTS (SELECT 1 FROM favorites fv WHERE fv.user_id = $1 AND fv.provider_id = p.user_id) AS is_favorite
       FROM ${PROVIDER_FROM}
       WHERE p.status = 'approved' AND NOT u.suspended
         AND ($2::int IS NULL OR p.city_id = $2)
         AND ($3::int IS NULL OR EXISTS (SELECT 1 FROM provider_categories pc WHERE pc.user_id = p.user_id AND pc.category_id = $3))
         AND ($4 = '' OR u.name ILIKE '%' || $4 || '%' OR p.business_name ILIKE '%' || $4 || '%' OR p.bio ILIKE '%' || $4 || '%')
         AND ($5::date IS NULL OR NOT EXISTS (SELECT 1 FROM provider_unavailable pu WHERE pu.user_id = p.user_id AND pu.day = $5::date))
       LIMIT 300`,
      [user.id, f.cityId ?? null, f.categoryId ?? null, f.q, f.date ?? null],
    );

    const list = rows
      .map((p) => publicProvider(p, f.district))
      .filter(
        (p) =>
          (p.rating ?? 0) >= f.minRating &&
          (f.verified === '0' || p.verified) &&
          (f.available === '0' || p.available) &&
          (f.favorites === '0' || p.is_favorite) &&
          (f.maxPrice === undefined || (p.price_min !== null && p.price_min <= f.maxPrice)),
      );
    const by = {
      score: (a: any, b: any) => b.score - a.score,
      rating: (a: any, b: any) => (b.rating ?? 0) - (a.rating ?? 0) || b.rating_count - a.rating_count,
      price: (a: any, b: any) => (a.price_min ?? 1e9) - (b.price_min ?? 1e9),
    }[f.sort];
    return list.sort(by).slice(0, 60);
  });

  app.get('/api/providers/:id', async (req) => {
    const user = await app.auth(req);
    const { id } = idParam.parse(req.params);
    const [p] = await db.query<any>(
      `SELECT ${PROVIDER_COLUMNS},
              EXISTS (SELECT 1 FROM favorites fv WHERE fv.user_id = $2 AND fv.provider_id = p.user_id) AS is_favorite
       FROM ${PROVIDER_FROM} WHERE p.user_id = $1 AND p.status = 'approved'`,
      [id, user.id],
    );
    if (!p) throw notFound();
    if (user.id !== id) await db.query('UPDATE provider_profiles SET views = views + 1 WHERE user_id = $1', [id]);

    const [categories, photos, reviews, unavailable, prices] = await Promise.all([
      db.query(
        `SELECT c.id, c.name_fr, c.name_ar, c.icon FROM provider_categories pc JOIN categories c ON c.id = pc.category_id
         WHERE pc.user_id = $1 ORDER BY c.position`,
        [id],
      ),
      db.query('SELECT id, file_id FROM provider_photos WHERE user_id = $1 ORDER BY id DESC LIMIT 30', [id]),
      db.query<any>(
        `SELECT r.id, r.rating, r.rating_quality, r.rating_punctuality, r.rating_communication, r.rating_value,
                r.comment, r.reply, r.created_at, au.name AS author, j.title AS job_title
         FROM reviews r JOIN users au ON au.id = r.author_id JOIN jobs j ON j.id = r.job_id
         WHERE r.target_id = $1 AND r.target_role = 'provider' AND NOT r.hidden ORDER BY r.id DESC LIMIT 30`,
        [id],
      ),
      db.query<{ day: string }>(
        `SELECT to_char(day, 'YYYY-MM-DD') AS day FROM provider_unavailable
         WHERE user_id = $1 AND day >= current_date ORDER BY day LIMIT 60`,
        [id],
      ),
      db.query('SELECT label, price FROM provider_prices WHERE user_id = $1 ORDER BY position, id', [id]),
    ]);
    return {
      ...publicProvider(p),
      prices,
      categories,
      photos,
      reviews: reviews.map((r) => ({ ...r, author: firstName(r.author) })),
      unavailable: unavailable.map((u) => u.day),
    };
  });

  // --- Favoris -------------------------------------------------------------------

  app.put('/api/favorites/:id', async (req) => {
    const user = await app.auth(req);
    const { id } = idParam.parse(req.params);
    const { on } = z.object({ on: z.boolean() }).parse(req.body);
    if (on) {
      const [p] = await db.query(`SELECT 1 FROM provider_profiles WHERE user_id = $1 AND status = 'approved'`, [id]);
      if (!p) throw notFound();
      await db.query('INSERT INTO favorites (user_id, provider_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [user.id, id]);
    } else {
      await db.query('DELETE FROM favorites WHERE user_id = $1 AND provider_id = $2', [user.id, id]);
    }
    return { ok: true, on };
  });

  // --- Avis : réponse publique de l'artisan, signalement -----------------------------

  app.post('/api/reviews/:id/reply', async (req) => {
    const user = await app.auth(req);
    const { id } = idParam.parse(req.params);
    const { reply } = z.object({ reply: z.string().trim().min(2).max(600) }).parse(req.body);
    const rows = await db.query(
      `UPDATE reviews SET reply = $3, replied_at = now()
       WHERE id = $1 AND target_id = $2 AND target_role = 'provider' RETURNING id`,
      [id, user.id, reply],
    );
    if (!rows.length) throw forbidden();
    return { ok: true };
  });

  app.post('/api/reviews/:id/report', async (req) => {
    await app.auth(req);
    const { id } = idParam.parse(req.params);
    const { reason } = z.object({ reason: z.string().trim().min(3).max(300) }).parse(req.body);
    const rows = await db.query('UPDATE reviews SET reported = true, report_reason = $2 WHERE id = $1 RETURNING id', [
      id,
      reason,
    ]);
    if (!rows.length) throw notFound();
    return { ok: true };
  });

  // Les avis reçus par l'artisan connecté, pour y répondre.
  app.get('/api/provider/reviews', async (req) => {
    const user = await app.auth(req);
    const rows = await db.query<any>(
      `SELECT r.id, r.rating, r.rating_quality, r.rating_punctuality, r.rating_communication, r.rating_value,
              r.comment, r.reply, r.created_at, au.name AS author, j.title AS job_title
       FROM reviews r JOIN users au ON au.id = r.author_id JOIN jobs j ON j.id = r.job_id
       WHERE r.target_id = $1 AND r.target_role = 'provider' AND NOT r.hidden ORDER BY r.id DESC LIMIT 100`,
      [user.id],
    );
    return rows.map((r) => ({ ...r, author: firstName(r.author) }));
  });

  // --- Aide : écrire à l'équipe -------------------------------------------------------

  app.post('/api/support', { config: { rateLimit: { max: 10, timeWindow: '1 hour' } } }, async (req) => {
    const user = await app.auth(req);
    const body = z
      .object({
        topic: z.enum(['account', 'job', 'payment', 'artisan', 'other']).default('other'),
        body: z.string().trim().min(10).max(2000),
        jobId: z.number().int().positive().optional(),
      })
      .parse(req.body);
    // Une mission ne peut être citée que par l'une de ses deux parties.
    if (body.jobId) {
      const [job] = await db.query('SELECT 1 FROM jobs WHERE id = $1 AND (client_id = $2 OR provider_id = $2)', [body.jobId, user.id]);
      if (!job) throw badRequest('invalid_input', 'Mission inconnue.');
    }
    const [row] = await db.query(
      'INSERT INTO support_messages (user_id, topic, body, job_id) VALUES ($1, $2, $3, $4) RETURNING id',
      [user.id, body.topic, body.body, body.jobId ?? null],
    );
    return row;
  });

  app.get('/api/support', async (req) => {
    const user = await app.auth(req);
    return db.query(
      'SELECT id, topic, body, handled, answer, created_at FROM support_messages WHERE user_id = $1 ORDER BY id DESC LIMIT 30',
      [user.id],
    );
  });

  // --- Annonces ------------------------------------------------------------------

  app.get('/api/announcements', async (req) => {
    await app.auth(req);
    const { mode } = z.object({ mode: z.enum(['client', 'provider']).default('client') }).parse(req.query);
    return db.query(
      `SELECT id, title_fr, title_ar, body_fr, body_ar FROM announcements
       WHERE active AND audience IN ('all', $1) ORDER BY id DESC LIMIT 5`,
      [mode === 'provider' ? 'providers' : 'clients'],
    );
  });

  // --- Parrainage ----------------------------------------------------------------

  // Un nouveau compte indique le code de la personne qui l'a invité. La récompense
  // (une mission sans commission pour un parrain artisan) est versée à la première mission terminée du filleul.
  app.post('/api/me/referral', async (req) => {
    const user = await app.auth(req);
    const { code } = z.object({ code: z.string().trim().toUpperCase().min(4).max(12) }).parse(req.body);
    const [me] = await db.query<any>(
      `SELECT referred_by, created_at < now() - interval '30 days' AS too_old FROM users WHERE id = $1`,
      [user.id],
    );
    if (me.referred_by) throw conflict('referral_used', 'Vous avez déjà saisi un code de parrainage.');
    if (me.too_old) throw conflict('referral_too_late', 'Le code doit être saisi dans les 30 jours après l’inscription.');
    const [ref] = await db.query<{ id: number }>('SELECT id FROM users WHERE referral_code = $1 AND NOT suspended', [code]);
    if (!ref || ref.id === user.id) throw badRequest('referral_invalid', 'Code de parrainage inconnu.');
    await db.query('UPDATE users SET referred_by = $2 WHERE id = $1', [user.id, ref.id]);
    await notify(db, ref.id, 'referral_joined', null, { name: firstName(user.name) });
    return { ok: true };
  });

  // --- Mes données ---------------------------------------------------------------

  app.get('/api/me/export', async (req) => {
    const user = await app.auth(req);
    const one = async (sql: string) => db.query(sql, [user.id]);
    const [account, profile, jobs, offers, reviews, messages, favorites, addresses] = await Promise.all([
      one('SELECT id, phone, name, email, lang, created_at FROM users WHERE id = $1'),
      one(`SELECT business_name, bio, years_experience, status, balance, jobs_done, languages, hours, areas, created_at
           FROM provider_profiles WHERE user_id = $1`),
      one(`SELECT id, title, description, district, address, scheduled_at, status, price, created_at FROM jobs WHERE client_id = $1`),
      one('SELECT job_id, price, message, status, created_at FROM offers WHERE provider_id = $1'),
      one('SELECT job_id, rating, comment, created_at FROM reviews WHERE author_id = $1'),
      one('SELECT offer_id, body, created_at FROM messages WHERE sender_id = $1'),
      one('SELECT provider_id, created_at FROM favorites WHERE user_id = $1'),
      one('SELECT label, district, address FROM addresses WHERE user_id = $1'),
    ]);
    return { exported_at: new Date().toISOString(), account: account[0], provider_profile: profile[0] ?? null, jobs, offers, reviews, messages, favorites, addresses };
  });

  // Suppression du compte : les informations personnelles sont effacées, le numéro redevient libre.
  // L'historique des missions est gardé sous une forme anonyme, pour l'autre partie et pour les comptes.
  app.delete('/api/me', async (req) => {
    const user = await app.auth(req);
    if (user.is_admin) throw new HttpError(409, 'admin_account', 'Un compte administrateur ne peut pas être supprimé ici.');
    const docs = await db.query<{ file_id: string }>('SELECT file_id FROM provider_documents WHERE user_id = $1', [user.id]);
    const done = await db.tx(async (q) => {
      const [busy] = await q.query(
        `SELECT 1 FROM jobs WHERE (client_id = $1 OR provider_id = $1)
           AND status IN ('booked','on_the_way','in_progress','done_pending','disputed') LIMIT 1`,
        [user.id],
      );
      if (busy) throw conflict('active_jobs', 'Terminez ou annulez vos missions en cours avant de supprimer votre compte.');
      await q.query(`UPDATE jobs SET status = 'cancelled', cancelled_by = $1 WHERE client_id = $1 AND status = 'open'`, [user.id]);
      await q.query(`UPDATE offers SET status = 'withdrawn' WHERE provider_id = $1 AND status = 'pending'`, [user.id]);
      await q.query(
        `UPDATE provider_profiles SET status = 'rejected', reject_reason = 'Compte supprimé', bio = '', business_name = '',
           photo = NULL, hours = '', areas = '', certifications = '' WHERE user_id = $1`,
        [user.id],
      );
      await q.query('DELETE FROM provider_photos WHERE user_id = $1', [user.id]);
      await q.query('DELETE FROM provider_documents WHERE user_id = $1', [user.id]);
      await q.query('DELETE FROM favorites WHERE user_id = $1 OR provider_id = $1', [user.id]);
      await q.query('DELETE FROM addresses WHERE user_id = $1', [user.id]);
      await q.query(`UPDATE topup_requests SET status = 'refused' WHERE provider_id = $1 AND status = 'pending'`, [user.id]);
      await q.query('DELETE FROM notifications WHERE user_id = $1', [user.id]);
      await q.query(
        `UPDATE users SET name = 'Compte supprimé', phone = 'supprime-' || id, email = NULL, photo = NULL,
           referral_code = NULL, suspended = true, deleted_at = now() WHERE id = $1`,
        [user.id],
      );
      return { ok: true };
    });
    for (const d of docs) await unlink(join(app.uploadDir, d.file_id)).catch(() => {});
    return done;
  });
}
