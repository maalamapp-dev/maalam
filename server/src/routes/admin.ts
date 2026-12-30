// Administration : validation des prestataires, soldes, litiges, modération.

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { completeJob, refundCommission } from '../lifecycle.ts';
import { conflict, notFound, notify } from '../util.ts';

const idParam = z.object({ id: z.coerce.number().int().positive() });

export async function adminRoutes(app: FastifyInstance): Promise<void> {
  const db = app.db;

  app.get('/api/admin/stats', async (req) => {
    await app.admin(req);
    const [s] = await db.query(
      `SELECT
         (SELECT count(*)::int FROM users) AS users,
         (SELECT count(*)::int FROM provider_profiles WHERE status = 'approved') AS providers_approved,
         (SELECT count(*)::int FROM provider_profiles WHERE status = 'pending') AS providers_pending,
         (SELECT count(*)::int FROM jobs) AS jobs_total,
         (SELECT count(*)::int FROM jobs WHERE status = 'open') AS jobs_open,
         (SELECT count(*)::int FROM jobs WHERE status = 'open'
            AND NOT EXISTS (SELECT 1 FROM offers o WHERE o.job_id = jobs.id)
            AND created_at < now() - interval '2 hours') AS jobs_without_offer,
         (SELECT count(*)::int FROM jobs WHERE status IN ('booked','on_the_way','in_progress','done_pending')) AS jobs_active,
         (SELECT count(*)::int FROM jobs WHERE status = 'completed') AS jobs_completed,
         (SELECT count(*)::int FROM jobs WHERE status = 'cancelled') AS jobs_cancelled,
         (SELECT count(*)::int FROM disputes WHERE status = 'open') AS disputes_open,
         (SELECT COALESCE(sum(price), 0)::int FROM jobs WHERE status = 'completed') AS volume,
         (SELECT COALESCE(sum(commission), 0)::int FROM jobs WHERE status = 'completed') AS revenue`,
    );
    return s;
  });

  app.get('/api/admin/providers', async (req) => {
    await app.admin(req);
    const { status } = z.object({ status: z.enum(['pending', 'approved', 'rejected']).default('pending') }).parse(req.query);
    return db.query(
      `SELECT u.id, u.name, u.phone, u.suspended, p.bio, p.years_experience, p.status, p.reject_reason, p.balance,
              p.business_name, p.photo, p.is_premium, p.is_featured, p.views, p.hours, p.areas, p.price_min, p.price_max,
              (SELECT count(*)::int FROM provider_documents d WHERE d.user_id = u.id AND d.status = 'approved') AS docs_approved,
              (SELECT count(*)::int FROM provider_documents d WHERE d.user_id = u.id AND d.status = 'pending') AS docs_pending,
              p.jobs_done, p.rating_count, p.cancellations, p.created_at, ci.name_fr AS city,
              CASE WHEN p.rating_count > 0 THEN round(p.rating_sum::numeric / p.rating_count, 2)::float END AS rating,
              (SELECT string_agg(c.name_fr, ', ' ORDER BY c.position)
                 FROM provider_categories pc JOIN categories c ON c.id = pc.category_id
                WHERE pc.user_id = u.id) AS categories
       FROM provider_profiles p JOIN users u ON u.id = p.user_id JOIN cities ci ON ci.id = p.city_id
       WHERE p.status = $1 ORDER BY p.created_at DESC LIMIT 200`,
      [status],
    );
  });

  app.post('/api/admin/providers/:id/decision', async (req) => {
    await app.admin(req);
    const { id } = idParam.parse(req.params);
    const body = z
      .object({ approve: z.boolean(), reason: z.string().trim().max(500).optional() })
      .parse(req.body);
    const rows = await db.query(
      `UPDATE provider_profiles SET status = $2, reject_reason = $3 WHERE user_id = $1 RETURNING user_id`,
      [id, body.approve ? 'approved' : 'rejected', body.approve ? null : (body.reason ?? '')],
    );
    if (!rows.length) throw notFound();
    await notify(db, id, body.approve ? 'provider_approved' : 'provider_rejected', null, { reason: body.reason ?? '' });
    return { ok: true };
  });

  // Recharge du solde après un versement reçu (espèces, virement), ou correction.
  app.post('/api/admin/providers/:id/credit', async (req) => {
    const admin = await app.admin(req);
    const { id } = idParam.parse(req.params);
    const body = z
      .object({ amount: z.number().int().min(-100000).max(100000).refine((n) => n !== 0), note: z.string().trim().max(200).default('') })
      .parse(req.body);
    return db.tx(async (q) => {
      const rows = await q.query<{ balance: number }>(
        'UPDATE provider_profiles SET balance = balance + $2 WHERE user_id = $1 RETURNING balance',
        [id, body.amount],
      );
      if (!rows.length) throw notFound();
      await q.query(`INSERT INTO wallet_tx (provider_id, amount, kind, note) VALUES ($1, $2, $3, $4)`, [
        id,
        body.amount,
        body.amount > 0 ? 'topup' : 'adjust',
        `${body.note} (admin #${admin.id})`.trim(),
      ]);
      await notify(q, id, 'wallet_topup', null, { amount: body.amount });
      return { ok: true, balance: rows[0]!.balance };
    });
  });

  app.get('/api/admin/jobs', async (req) => {
    await app.admin(req);
    const { status } = z.object({ status: z.string().max(20).optional() }).parse(req.query);
    return db.query(
      `SELECT j.id, j.title, j.status, j.scheduled_at, j.created_at, j.budget, j.price, j.commission, j.district,
              j.urgent, j.invite_only, j.cancel_reason, j.category_id, j.city_id,
              c.name_fr AS category, ci.name_fr AS city, cu.name AS client_name, cu.phone AS client_phone,
              pu.name AS provider_name, pu.phone AS provider_phone,
              (SELECT count(*)::int FROM offers o WHERE o.job_id = j.id) AS offers_count
       FROM jobs j JOIN categories c ON c.id = j.category_id JOIN cities ci ON ci.id = j.city_id
       JOIN users cu ON cu.id = j.client_id LEFT JOIN users pu ON pu.id = j.provider_id
       WHERE ($1::text IS NULL OR j.status = $1) ORDER BY j.id DESC LIMIT 200`,
      [status ?? null],
    );
  });

  app.get('/api/admin/disputes', async (req) => {
    await app.admin(req);
    return db.query(
      `SELECT d.id, d.job_id, d.reason, d.status, d.resolution, d.previous_status, d.created_at, d.resolved_at,
              j.title, j.price, ou.name AS opener_name, (d.opener_id = j.client_id) AS opened_by_client,
              cu.name AS client_name, cu.phone AS client_phone, pu.name AS provider_name, pu.phone AS provider_phone
       FROM disputes d JOIN jobs j ON j.id = d.job_id JOIN users ou ON ou.id = d.opener_id
       JOIN users cu ON cu.id = j.client_id LEFT JOIN users pu ON pu.id = j.provider_id
       ORDER BY (d.status = 'open') DESC, d.id DESC LIMIT 200`,
    );
  });

  // Les messages d'une mission, pour instruire un litige.
  app.get('/api/admin/jobs/:id/messages', async (req) => {
    await app.admin(req);
    const { id } = idParam.parse(req.params);
    return db.query(
      `SELECT m.id, m.body, m.created_at, u.name AS sender
       FROM messages m JOIN offers o ON o.id = m.offer_id JOIN users u ON u.id = m.sender_id
       WHERE o.job_id = $1 ORDER BY m.id LIMIT 500`,
      [id],
    );
  });

  // Issue d'un litige : « complete » valide la mission (commission due),
  // « cancel » l'annule (commission remboursée si elle avait été prélevée).
  app.post('/api/admin/disputes/:id/resolve', async (req) => {
    await app.admin(req);
    const { id } = idParam.parse(req.params);
    const body = z
      .object({ outcome: z.enum(['complete', 'cancel']), resolution: z.string().trim().min(5).max(1000) })
      .parse(req.body);
    return db.tx(async (q) => {
      const [d] = await q.query<any>('SELECT * FROM disputes WHERE id = $1 FOR UPDATE', [id]);
      if (!d) throw notFound();
      if (d.status !== 'open') throw conflict('already_resolved', 'Ce litige est déjà résolu.');
      const [job] = await q.query<any>('SELECT * FROM jobs WHERE id = $1 FOR UPDATE', [d.job_id]);

      if (body.outcome === 'complete') {
        await completeJob(q, job);
      } else {
        await refundCommission(q, job);
        await q.query(`UPDATE jobs SET status = 'cancelled' WHERE id = $1`, [job.id]);
      }
      await q.query(`UPDATE disputes SET status = 'resolved', resolution = $2, resolved_at = now() WHERE id = $1`, [
        id,
        body.resolution,
      ]);
      await notify(q, job.client_id, 'dispute_resolved', job.id, { outcome: body.outcome });
      if (job.provider_id) await notify(q, job.provider_id, 'dispute_resolved', job.id, { outcome: body.outcome });
      return { ok: true };
    });
  });

  app.get('/api/admin/users', async (req) => {
    await app.admin(req);
    const { q: search } = z.object({ q: z.string().max(40).default('') }).parse(req.query);
    return db.query(
      `SELECT u.id, u.name, u.phone, u.is_admin, u.suspended, u.created_at, p.status AS provider_status
       FROM users u LEFT JOIN provider_profiles p ON p.user_id = u.id
       WHERE $1 = '' OR u.name ILIKE '%' || $1 || '%' OR u.phone LIKE '%' || $1 || '%'
       ORDER BY u.id DESC LIMIT 200`,
      [search],
    );
  });

  app.post('/api/admin/users/:id/suspend', async (req) => {
    const admin = await app.admin(req);
    const { id } = idParam.parse(req.params);
    const { suspended } = z.object({ suspended: z.boolean() }).parse(req.body);
    if (id === admin.id) throw conflict('self', 'Vous ne pouvez pas suspendre votre propre compte.');
    const rows = await db.query('UPDATE users SET suspended = $2 WHERE id = $1 RETURNING id', [id, suspended]);
    if (!rows.length) throw notFound();
    return { ok: true };
  });

  app.get('/api/admin/reviews', async (req) => {
    await app.admin(req);
    return db.query(
      `SELECT r.id, r.rating, r.comment, r.hidden, r.target_role, r.created_at, r.job_id, r.reported, r.report_reason, r.reply,
              au.name AS author, tu.name AS target
       FROM reviews r JOIN users au ON au.id = r.author_id JOIN users tu ON tu.id = r.target_id
       ORDER BY (r.reported AND NOT r.hidden) DESC, r.id DESC LIMIT 200`,
    );
  });

  // Masquer un avis le retire aussi de la moyenne ; le réafficher l'y remet.
  app.post('/api/admin/reviews/:id/hide', async (req) => {
    await app.admin(req);
    const { id } = idParam.parse(req.params);
    const { hidden } = z.object({ hidden: z.boolean() }).parse(req.body);
    return db.tx(async (q) => {
      const [r] = await q.query<any>('SELECT * FROM reviews WHERE id = $1 FOR UPDATE', [id]);
      if (!r) throw notFound();
      if (r.hidden === hidden) return { ok: true };
      const sign = hidden ? -1 : 1;
      await q.query('UPDATE reviews SET hidden = $2 WHERE id = $1', [id, hidden]);
      if (r.target_role === 'provider') {
        await q.query(
          'UPDATE provider_profiles SET rating_sum = rating_sum + $2, rating_count = rating_count + $3 WHERE user_id = $1',
          [r.target_id, sign * r.rating, sign],
        );
      } else {
        await q.query(
          'UPDATE users SET client_rating_sum = client_rating_sum + $2, client_rating_count = client_rating_count + $3 WHERE id = $1',
          [r.target_id, sign * r.rating, sign],
        );
      }
      return { ok: true };
    });
  });
}
