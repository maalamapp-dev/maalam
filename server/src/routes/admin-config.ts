// Administration, seconde partie : justificatifs, mise en avant, catalogue,
// annonces, affectation manuelle, indicateurs et journal des actions.

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { PROVIDER_COLUMNS, PROVIDER_FROM, publicProvider } from '../ranking.ts';
import { badRequest, conflict, notFound, notify } from '../util.ts';

const idParam = z.object({ id: z.coerce.number().int().positive() });
const slugify = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export async function adminConfigRoutes(app: FastifyInstance): Promise<void> {
  const db = app.db;

  // --- Justificatifs ---------------------------------------------------------

  app.get('/api/admin/documents', async (req) => {
    await app.admin(req);
    const { status } = z.object({ status: z.enum(['pending', 'approved', 'rejected']).default('pending') }).parse(req.query);
    return db.query(
      `SELECT d.id, d.doc_type, d.file_id, d.status, d.created_at, d.reviewed_at, u.id AS user_id, u.name, u.phone
       FROM provider_documents d JOIN users u ON u.id = d.user_id
       WHERE d.status = $1 ORDER BY d.id DESC LIMIT 200`,
      [status],
    );
  });

  app.post('/api/admin/documents/:id/decision', async (req) => {
    const admin = await app.admin(req);
    const { id } = idParam.parse(req.params);
    const { approve } = z.object({ approve: z.boolean() }).parse(req.body);
    const [doc] = await db.query<{ user_id: number }>(
      `UPDATE provider_documents SET status = $2, reviewed_by = $3, reviewed_at = now() WHERE id = $1 RETURNING user_id`,
      [id, approve ? 'approved' : 'rejected', admin.id],
    );
    if (!doc) throw notFound();
    await notify(db, doc.user_id, approve ? 'document_approved' : 'document_rejected', null);
    return { ok: true };
  });

  // --- Mise en avant -----------------------------------------------------------

  // Premium : badge et léger bonus de classement, accordé par l'équipe (pas de paiement en ligne pour l'instant).
  app.post('/api/admin/providers/:id/flags', async (req) => {
    await app.admin(req);
    const { id } = idParam.parse(req.params);
    const body = z.object({ premium: z.boolean().optional(), featured: z.boolean().optional() }).parse(req.body);
    const rows = await db.query(
      `UPDATE provider_profiles SET is_premium = COALESCE($2, is_premium), is_featured = COALESCE($3, is_featured)
       WHERE user_id = $1 RETURNING is_premium, is_featured`,
      [id, body.premium ?? null, body.featured ?? null],
    );
    if (!rows.length) throw notFound();
    if (body.premium) await notify(db, id, 'premium_on', null);
    return rows[0];
  });

  // --- Affectation manuelle -------------------------------------------------------

  // L'équipe signale une demande à un artisan précis (demande restée sans réponse, par exemple).
  app.post('/api/admin/jobs/:id/assign', async (req) => {
    await app.admin(req);
    const { id } = idParam.parse(req.params);
    const { providerId } = z.object({ providerId: z.number().int() }).parse(req.body);
    const [job] = await db.query<any>('SELECT status, category_id, city_id, client_id FROM jobs WHERE id = $1', [id]);
    if (!job) throw notFound();
    if (job.status !== 'open') throw conflict('job_not_open', "Cette demande n'est plus ouverte.");
    const [p] = await db.query(
      `SELECT 1 FROM provider_profiles p JOIN provider_categories pc ON pc.user_id = p.user_id AND pc.category_id = $2
       WHERE p.user_id = $1 AND p.status = 'approved' AND p.city_id = $3 AND p.user_id <> $4`,
      [providerId, job.category_id, job.city_id, job.client_id],
    );
    if (!p) throw badRequest('no_matching_provider', "Cet artisan n'est pas validé pour ce métier dans cette ville.");
    await db.query('INSERT INTO job_invites (job_id, provider_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [id, providerId]);
    await db.query('DELETE FROM job_declines WHERE job_id = $1 AND provider_id = $2', [id, providerId]);
    await notify(db, providerId, 'job_invite', id);
    return { ok: true };
  });

  // --- Catalogue : métiers, villes, quartiers ---------------------------------------

  app.get('/api/admin/catalog', async (req) => {
    await app.admin(req);
    const [categories, cities, areas] = await Promise.all([
      db.query('SELECT id, slug, name_fr, name_ar, icon, keywords, position, active FROM categories ORDER BY position, id'),
      db.query('SELECT id, slug, name_fr, name_ar, active FROM cities ORDER BY id'),
      db.query('SELECT id, city_id, name_fr, name_ar FROM areas ORDER BY name_fr'),
    ]);
    return { categories, cities, areas };
  });

  app.post('/api/admin/categories', async (req) => {
    await app.admin(req);
    const b = z
      .object({
        id: z.number().int().optional(),
        nameFr: z.string().trim().min(2).max(60),
        nameAr: z.string().trim().min(2).max(60),
        icon: z.string().trim().regex(/^[a-z-]{2,30}$/).default('build'),
        keywords: z.string().trim().max(500).default(''),
        active: z.boolean().default(true),
      })
      .parse(req.body);
    if (b.id) {
      const rows = await db.query(
        'UPDATE categories SET name_fr = $2, name_ar = $3, icon = $4, keywords = $5, active = $6 WHERE id = $1 RETURNING id',
        [b.id, b.nameFr, b.nameAr, b.icon, b.keywords, b.active],
      );
      if (!rows.length) throw notFound();
      return rows[0];
    }
    const slug = slugify(b.nameFr);
    const [dup] = await db.query('SELECT 1 FROM categories WHERE slug = $1', [slug]);
    if (!slug || dup) throw conflict('duplicate', 'Ce métier existe déjà.');
    const [row] = await db.query(
      `INSERT INTO categories (slug, name_fr, name_ar, icon, keywords, active, position)
       VALUES ($1, $2, $3, $4, $5, $6, (SELECT COALESCE(max(position), 0) + 1 FROM categories)) RETURNING id`,
      [slug, b.nameFr, b.nameAr, b.icon, b.keywords, b.active],
    );
    return row;
  });

  app.post('/api/admin/cities', async (req) => {
    await app.admin(req);
    const b = z
      .object({
        id: z.number().int().optional(),
        nameFr: z.string().trim().min(2).max(60),
        nameAr: z.string().trim().min(2).max(60),
        active: z.boolean().default(true),
      })
      .parse(req.body);
    if (b.id) {
      const rows = await db.query('UPDATE cities SET name_fr = $2, name_ar = $3, active = $4 WHERE id = $1 RETURNING id', [
        b.id, b.nameFr, b.nameAr, b.active,
      ]);
      if (!rows.length) throw notFound();
      return rows[0];
    }
    const slug = slugify(b.nameFr);
    const [dup] = await db.query('SELECT 1 FROM cities WHERE slug = $1', [slug]);
    if (!slug || dup) throw conflict('duplicate', 'Cette ville existe déjà.');
    const [row] = await db.query('INSERT INTO cities (slug, name_fr, name_ar, active) VALUES ($1, $2, $3, $4) RETURNING id', [
      slug, b.nameFr, b.nameAr, b.active,
    ]);
    return row;
  });

  app.post('/api/admin/areas', async (req) => {
    await app.admin(req);
    const b = z
      .object({ cityId: z.number().int(), nameFr: z.string().trim().min(2).max(60), nameAr: z.string().trim().max(60).default('') })
      .parse(req.body);
    const rows = await db.query(
      `INSERT INTO areas (city_id, name_fr, name_ar) SELECT id, $2, $3 FROM cities WHERE id = $1
       ON CONFLICT (city_id, name_fr) DO NOTHING RETURNING id`,
      [b.cityId, b.nameFr, b.nameAr || b.nameFr],
    );
    if (!rows.length) throw conflict('duplicate', 'Ce quartier existe déjà, ou la ville est inconnue.');
    return rows[0];
  });

  // --- Annonces ------------------------------------------------------------------

  app.get('/api/admin/announcements', async (req) => {
    await app.admin(req);
    return db.query('SELECT * FROM announcements ORDER BY id DESC LIMIT 100');
  });

  app.post('/api/admin/announcements', async (req) => {
    await app.admin(req);
    const b = z
      .object({
        id: z.number().int().optional(),
        titleFr: z.string().trim().min(2).max(80),
        titleAr: z.string().trim().max(80).default(''),
        bodyFr: z.string().trim().max(300).default(''),
        bodyAr: z.string().trim().max(300).default(''),
        audience: z.enum(['all', 'clients', 'providers']).default('all'),
        active: z.boolean().default(true),
      })
      .parse(req.body);
    const params = [b.titleFr, b.titleAr, b.bodyFr, b.bodyAr, b.audience, b.active];
    if (b.id) {
      const rows = await db.query(
        `UPDATE announcements SET title_fr = $2, title_ar = $3, body_fr = $4, body_ar = $5, audience = $6, active = $7
         WHERE id = $1 RETURNING id`,
        [b.id, ...params],
      );
      if (!rows.length) throw notFound();
      return rows[0];
    }
    const [row] = await db.query(
      `INSERT INTO announcements (title_fr, title_ar, body_fr, body_ar, audience, active) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      params,
    );
    return row;
  });

  // --- Indicateurs ---------------------------------------------------------------

  app.get('/api/admin/kpis', async (req) => {
    await app.admin(req);
    const [k] = await db.query<any>(
      `SELECT
         (SELECT count(*)::int FROM jobs) AS jobs,
         (SELECT count(*)::int FROM jobs j WHERE EXISTS (SELECT 1 FROM offers o WHERE o.job_id = j.id)) AS jobs_with_offer,
         (SELECT count(*)::int FROM jobs WHERE accepted_offer_id IS NOT NULL OR status IN ('completed','disputed')) AS jobs_booked,
         (SELECT count(*)::int FROM jobs WHERE status = 'completed') AS jobs_completed,
         (SELECT count(DISTINCT job_id)::int FROM reviews WHERE target_role = 'provider') AS jobs_reviewed,
         (SELECT count(*)::int FROM users WHERE deleted_at IS NULL) AS users,
         (SELECT count(DISTINCT client_id)::int FROM jobs) AS clients_with_job,
         (SELECT count(*)::int FROM (SELECT client_id FROM jobs GROUP BY client_id HAVING count(*) >= 2) r) AS repeat_clients,
         (SELECT count(*)::int FROM provider_profiles) AS providers,
         (SELECT count(*)::int FROM provider_profiles WHERE status = 'approved') AS providers_approved,
         (SELECT count(*)::int FROM provider_profiles p WHERE status = 'approved' AND photo IS NOT NULL
            AND EXISTS (SELECT 1 FROM provider_documents d WHERE d.user_id = p.user_id)) AS providers_complete,
         (SELECT count(*)::int FROM provider_profiles WHERE status = 'approved' AND last_active_at > now() - interval '30 days') AS providers_active_30,
         (SELECT count(*)::int FROM provider_profiles WHERE is_premium) AS providers_premium,
         (SELECT round(avg(extract(epoch FROM (o.created_at - j.created_at)) / 60))::int
            FROM offers o JOIN jobs j ON j.id = o.job_id) AS response_minutes,
         (SELECT count(*)::int FROM users WHERE referred_by IS NOT NULL) AS referred_users,
         (SELECT count(*)::int FROM reviews WHERE reported AND NOT hidden) AS reviews_reported,
         (SELECT count(*)::int FROM provider_documents WHERE status = 'pending') AS documents_pending`,
    );
    const top = await db.query<any>(
      `SELECT ${PROVIDER_COLUMNS}, u.phone FROM ${PROVIDER_FROM} WHERE p.status = 'approved' LIMIT 300`,
    );
    return {
      ...k,
      ranking: top
        .map((p) => ({ ...publicProvider(p), name: p.name, phone: p.phone, cancellations: p.cancellations }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 30),
    };
  });

  // --- Messages reçus par l'équipe ---------------------------------------------------

  app.get('/api/admin/support', async (req) => {
    await app.admin(req);
    return db.query(
      `SELECT s.id, s.topic, s.body, s.job_id, s.handled, s.answer, s.created_at, u.id AS user_id, u.name, u.phone
       FROM support_messages s JOIN users u ON u.id = s.user_id ORDER BY s.handled, s.id DESC LIMIT 200`,
    );
  });

  // Réponse de l'équipe : enregistrée, visible dans l'application, avec une alerte.
  app.post('/api/admin/support/:id/answer', async (req) => {
    await app.admin(req);
    const { id } = idParam.parse(req.params);
    const { answer } = z.object({ answer: z.string().trim().min(2).max(2000) }).parse(req.body);
    const rows = await db.query<{ user_id: number }>(
      'UPDATE support_messages SET handled = true, answer = $2 WHERE id = $1 RETURNING user_id',
      [id, answer],
    );
    if (!rows[0]) throw notFound();
    await notify(db, rows[0].user_id, 'support_answer', null);
    return { ok: true };
  });

  // --- Journal des actions de l'équipe ---------------------------------------------

  app.get('/api/admin/audit', async (req) => {
    await app.admin(req);
    return db.query(
      `SELECT a.id, a.action, a.target, a.detail, a.created_at, u.name AS admin
       FROM audit_log a JOIN users u ON u.id = a.admin_id ORDER BY a.id DESC LIMIT 300`,
    );
  });
}
