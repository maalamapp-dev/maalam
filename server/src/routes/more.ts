// Contre-proposition de prix, adresses enregistrées, demandes de recharge,
// signalement d'un profil et exports de l'équipe.

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { commissionFor, config } from '../config.ts';
import { badRequest, conflict, forbidden, notFound, notify } from '../util.ts';

const idParam = z.object({ id: z.coerce.number().int().positive() });

/** Une cellule de tableur : guillemets doublés, et pas de formule (=, +, -, @) exécutable à l'ouverture. */
function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : v instanceof Date ? v.toISOString() : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export async function moreRoutes(app: FastifyInstance): Promise<void> {
  const db = app.db;

  // --- Contre-proposition ------------------------------------------------------------
  // Le client propose un prix plus bas sur une offre ; l'artisan accepte ou refuse.

  app.post('/api/offers/:id/counter', async (req) => {
    const user = await app.auth(req);
    const { id } = idParam.parse(req.params);
    const { price } = z.object({ price: z.number().int().min(20).max(100000) }).parse(req.body);
    return db.tx(async (q) => {
      const [offer] = await q.query<any>(
        `SELECT o.id, o.price, o.status, o.provider_id, j.id AS job_id, j.client_id, j.status AS job_status
         FROM offers o JOIN jobs j ON j.id = o.job_id WHERE o.id = $1 FOR UPDATE OF o`,
        [id],
      );
      if (!offer) throw notFound();
      if (offer.client_id !== user.id) throw forbidden();
      if (offer.job_status !== 'open') throw conflict('job_not_open', "Cette demande n'est plus ouverte.");
      if (offer.status !== 'pending') throw conflict('offer_not_pending', "Cette offre n'est plus disponible.");
      if (price >= offer.price) throw badRequest('counter_too_high', "Proposez un prix inférieur à celui de l'offre.");
      await q.query('UPDATE offers SET counter_price = $2 WHERE id = $1', [id, price]);
      await notify(q, offer.provider_id, 'counter_offer', offer.job_id, { price });
      return { ok: true };
    });
  });

  app.post('/api/offers/:id/counter/answer', async (req) => {
    const user = await app.auth(req);
    const { id } = idParam.parse(req.params);
    const { accept } = z.object({ accept: z.boolean() }).parse(req.body);
    return db.tx(async (q) => {
      const [offer] = await q.query<any>(
        `SELECT o.id, o.status, o.counter_price, o.provider_id, j.id AS job_id, j.client_id, j.status AS job_status
         FROM offers o JOIN jobs j ON j.id = o.job_id WHERE o.id = $1 FOR UPDATE OF o`,
        [id],
      );
      if (!offer) throw notFound();
      if (offer.provider_id !== user.id) throw forbidden();
      if (offer.counter_price === null || offer.status !== 'pending' || offer.job_status !== 'open') {
        throw conflict('no_counter', "Il n'y a plus de contre-proposition en attente.");
      }
      if (accept) {
        // Même règle que pour une offre : le solde doit couvrir la commission du nouveau prix.
        const [p] = await q.query<any>('SELECT balance, jobs_done, bonus_free_jobs FROM provider_profiles WHERE user_id = $1', [user.id]);
        const free = p.jobs_done < config.freeJobs || p.bonus_free_jobs > 0;
        if (!free && p.balance < commissionFor(offer.counter_price)) {
          throw conflict('insufficient_balance', 'Solde insuffisant pour accepter ce prix.');
        }
        await q.query('UPDATE offers SET price = counter_price, counter_price = NULL WHERE id = $1', [id]);
      } else {
        await q.query('UPDATE offers SET counter_price = NULL WHERE id = $1', [id]);
      }
      await notify(q, offer.client_id, accept ? 'counter_accepted' : 'counter_refused', offer.job_id, { price: offer.counter_price });
      return { ok: true };
    });
  });

  // --- Adresses enregistrées ----------------------------------------------------------------

  app.get('/api/me/addresses', async (req) => {
    const user = await app.auth(req);
    return db.query('SELECT id, label, city_id, district, address FROM addresses WHERE user_id = $1 ORDER BY id DESC', [user.id]);
  });

  app.post('/api/me/addresses', async (req) => {
    const user = await app.auth(req);
    const body = z
      .object({
        label: z.string().trim().min(1).max(30),
        cityId: z.number().int().positive(),
        district: z.string().trim().max(80).default(''),
        address: z.string().trim().min(3).max(200),
      })
      .parse(req.body);
    const [city] = await db.query('SELECT 1 FROM cities WHERE id = $1 AND active', [body.cityId]);
    if (!city) throw badRequest('invalid_input', 'Ville inconnue.');
    const [{ n }] = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM addresses WHERE user_id = $1', [user.id]);
    if (n >= 10) throw conflict('too_many', 'Vous avez déjà 10 adresses enregistrées.');
    const [row] = await db.query(
      'INSERT INTO addresses (user_id, label, city_id, district, address) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [user.id, body.label, body.cityId, body.district, body.address],
    );
    return row;
  });

  app.delete('/api/me/addresses/:id', async (req) => {
    const user = await app.auth(req);
    const { id } = idParam.parse(req.params);
    await db.query('DELETE FROM addresses WHERE id = $1 AND user_id = $2', [id, user.id]);
    return { ok: true };
  });

  // --- Demande de recharge du solde ----------------------------------------------------------
  // L'artisan annonce un versement ; l'équipe le crédite une fois l'argent reçu.

  app.get('/api/provider/topup-requests', async (req) => {
    const user = await app.auth(req);
    return db.query(
      'SELECT id, amount, method, status, created_at FROM topup_requests WHERE provider_id = $1 ORDER BY id DESC LIMIT 5',
      [user.id],
    );
  });

  app.post('/api/provider/topup-requests', async (req) => {
    const user = await app.auth(req);
    const body = z
      .object({ amount: z.number().int().min(50).max(10000), method: z.enum(['cash', 'transfer']) })
      .parse(req.body);
    const [p] = await db.query<any>('SELECT status FROM provider_profiles WHERE user_id = $1', [user.id]);
    if (!p || p.status !== 'approved') throw forbidden('provider_not_approved', "Votre profil artisan n'est pas encore validé.");
    const [pending] = await db.query(`SELECT 1 FROM topup_requests WHERE provider_id = $1 AND status = 'pending'`, [user.id]);
    if (pending) throw conflict('topup_pending', 'Vous avez déjà une demande de recharge en attente.');
    const [row] = await db.query(
      'INSERT INTO topup_requests (provider_id, amount, method) VALUES ($1, $2, $3) RETURNING id',
      [user.id, body.amount, body.method],
    );
    return row;
  });

  app.get('/api/admin/topups', async (req) => {
    await app.admin(req);
    return db.query(
      `SELECT t.id, t.amount, t.method, t.status, t.created_at, u.id AS user_id, u.name, u.phone, p.balance
       FROM topup_requests t JOIN users u ON u.id = t.provider_id JOIN provider_profiles p ON p.user_id = t.provider_id
       ORDER BY (t.status = 'pending') DESC, t.id DESC LIMIT 200`,
    );
  });

  app.post('/api/admin/topups/:id/decision', async (req) => {
    const admin = await app.admin(req);
    const { id } = idParam.parse(req.params);
    const { approve } = z.object({ approve: z.boolean() }).parse(req.body);
    return db.tx(async (q) => {
      // Le passage de « en attente » à un autre état se fait une seule fois : pas de double crédit.
      const rows = await q.query<{ provider_id: number; amount: number }>(
        `UPDATE topup_requests SET status = $2 WHERE id = $1 AND status = 'pending' RETURNING provider_id, amount`,
        [id, approve ? 'done' : 'refused'],
      );
      const t = rows[0];
      if (!t) throw conflict('already_handled', 'Cette demande a déjà été traitée.');
      if (approve) {
        await q.query('UPDATE provider_profiles SET balance = balance + $2 WHERE user_id = $1', [t.provider_id, t.amount]);
        await q.query(`INSERT INTO wallet_tx (provider_id, amount, kind, note) VALUES ($1, $2, 'topup', $3)`, [
          t.provider_id,
          t.amount,
          `Demande n° ${id} (admin #${admin.id})`,
        ]);
        await notify(q, t.provider_id, 'wallet_topup', null, { amount: t.amount });
      } else {
        await notify(q, t.provider_id, 'topup_refused', null, { amount: t.amount });
      }
      return { ok: true };
    });
  });

  // --- Signalement d'un profil ------------------------------------------------------------------

  app.post('/api/providers/:id/report', { config: { rateLimit: { max: 10, timeWindow: '1 hour' } } }, async (req) => {
    const user = await app.auth(req);
    const { id } = idParam.parse(req.params);
    const body = z
      .object({ reason: z.enum(['fake', 'behavior', 'off_platform', 'other']), detail: z.string().trim().max(1000).default('') })
      .parse(req.body);
    if (id === user.id) throw badRequest('invalid_input', 'Vous ne pouvez pas vous signaler vous-même.');
    const [target] = await db.query('SELECT 1 FROM provider_profiles WHERE user_id = $1', [id]);
    if (!target) throw notFound();
    const [open] = await db.query('SELECT 1 FROM user_reports WHERE reporter_id = $1 AND target_id = $2 AND NOT handled', [user.id, id]);
    if (open) throw conflict('already_reported', 'Vous avez déjà signalé ce profil.');
    await db.query('INSERT INTO user_reports (reporter_id, target_id, reason, detail) VALUES ($1, $2, $3, $4)', [
      user.id,
      id,
      body.reason,
      body.detail,
    ]);
    return { ok: true };
  });

  app.get('/api/admin/reports', async (req) => {
    await app.admin(req);
    return db.query(
      `SELECT r.id, r.reason, r.detail, r.handled, r.created_at,
              t.id AS target_id, t.name AS target_name, t.phone AS target_phone, t.suspended AS target_suspended,
              a.name AS reporter_name, a.phone AS reporter_phone,
              (SELECT count(*)::int FROM user_reports x WHERE x.target_id = r.target_id) AS total
       FROM user_reports r JOIN users t ON t.id = r.target_id JOIN users a ON a.id = r.reporter_id
       ORDER BY r.handled, r.id DESC LIMIT 200`,
    );
  });

  app.post('/api/admin/reports/:id/handle', async (req) => {
    await app.admin(req);
    const { id } = idParam.parse(req.params);
    const rows = await db.query('UPDATE user_reports SET handled = true WHERE id = $1 RETURNING id', [id]);
    if (!rows.length) throw notFound();
    return { ok: true };
  });

  // --- Exports pour l'équipe (tableur) -----------------------------------------------------------

  const EXPORTS: Record<string, { head: string[]; sql: string }> = {
    users: {
      head: ['id', 'nom', 'telephone', 'ville', 'suspendu', 'inscrit_le'],
      sql: `SELECT u.id, u.name, u.phone, ci.name_fr, u.suspended, u.created_at
            FROM users u LEFT JOIN cities ci ON ci.id = u.city_id ORDER BY u.id`,
    },
    providers: {
      head: ['id', 'nom', 'nom_commercial', 'telephone', 'ville', 'statut', 'missions', 'note', 'avis', 'solde', 'premium'],
      sql: `SELECT u.id, u.name, p.business_name, u.phone, ci.name_fr, p.status, p.jobs_done,
                   CASE WHEN p.rating_count > 0 THEN round(p.rating_sum::numeric / p.rating_count, 2) END, p.rating_count, p.balance, p.is_premium
            FROM provider_profiles p JOIN users u ON u.id = p.user_id JOIN cities ci ON ci.id = p.city_id ORDER BY u.id`,
    },
    jobs: {
      head: ['id', 'titre', 'metier', 'ville', 'quartier', 'statut', 'prix', 'urgent', 'date_prevue', 'cree_le', 'client_id', 'artisan_id'],
      sql: `SELECT j.id, j.title, c.name_fr, ci.name_fr, j.district, j.status, j.price, j.urgent, j.scheduled_at, j.created_at, j.client_id, j.provider_id
            FROM jobs j JOIN categories c ON c.id = j.category_id JOIN cities ci ON ci.id = j.city_id ORDER BY j.id`,
    },
  };

  app.get('/api/admin/export/:what', async (req, reply) => {
    await app.admin(req);
    const { what } = req.params as { what: string };
    const def = Object.hasOwn(EXPORTS, what) ? EXPORTS[what]! : null;
    if (!def) throw notFound();
    const rows = await db.query<Record<string, unknown>>(def.sql);
    const lines = [def.head.map(csvCell).join(';'), ...rows.map((r) => Object.values(r).map(csvCell).join(';'))];
    // Le BOM fait reconnaître les accents par Excel.
    return reply
      .header('content-disposition', `attachment; filename="maalam-${what}.csv"`)
      .type('text/csv; charset=utf-8')
      .send(`\uFEFF${lines.join('\r\n')}\r\n`);
  });
}
