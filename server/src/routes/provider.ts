// Espace artisan : profil, photos, justificatifs, agenda, demandes proches,
// missions, tableau de bord et solde.

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { commissionFor, config } from '../config.ts';
import { badgesOf, PROVIDER_COLUMNS, PROVIDER_FROM } from '../ranking.ts';
import { badRequest, conflict, firstName, forbidden, notFound } from '../util.ts';

const idParam = z.object({ id: z.coerce.number().int().positive() });
const fileId = z.string().regex(/^[0-9a-f]{32}$/);
const LANGUAGES = ['ar', 'darija', 'amazigh', 'fr', 'en', 'es'] as const;
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export async function providerRoutes(app: FastifyInstance): Promise<void> {
  const db = app.db;

  async function loadProfile(userId: number) {
    const [p] = await db.query<any>(
      `SELECT p.user_id, p.bio, p.city_id, p.years_experience, p.status, p.reject_reason, p.balance,
              p.jobs_done, p.rating_count, p.cancellations, p.business_name, p.photo, p.price_min, p.price_max,
              p.languages, p.hours, p.areas, p.certifications, p.available, p.is_premium, p.bonus_free_jobs,
              CASE WHEN p.rating_count > 0 THEN round(p.rating_sum::numeric / p.rating_count, 2)::float END AS rating
       FROM provider_profiles p WHERE p.user_id = $1`,
      [userId],
    );
    if (!p) return null;
    const [cats, photos, documents, prices] = await Promise.all([
      db.query<{ category_id: number }>('SELECT category_id FROM provider_categories WHERE user_id = $1', [userId]),
      db.query('SELECT id, file_id FROM provider_photos WHERE user_id = $1 ORDER BY id DESC', [userId]),
      db.query('SELECT id, doc_type, status, created_at FROM provider_documents WHERE user_id = $1 ORDER BY id DESC', [userId]),
      db.query('SELECT label, price FROM provider_prices WHERE user_id = $1 ORDER BY position, id', [userId]),
    ]);
    return {
      ...p,
      languages: String(p.languages).split(',').filter(Boolean),
      categoryIds: cats.map((c) => c.category_id),
      photos,
      documents,
      prices,
      freeJobsLeft: Math.max(config.freeJobs - p.jobs_done, 0) + p.bonus_free_jobs,
      commissionPercent: config.commissionPercent,
    };
  }

  async function approvedProfile(userId: number) {
    const profile = await loadProfile(userId);
    if (!profile || profile.status !== 'approved') {
      throw forbidden('provider_not_approved', "Votre profil artisan n'est pas encore validé.");
    }
    return profile;
  }

  app.get('/api/provider/profile', async (req) => {
    const user = await app.auth(req);
    return { profile: await loadProfile(user.id) };
  });

  // Crée ou met à jour le profil. Une première demande, ou une nouvelle
  // demande après un refus, repasse en attente de validation par l'équipe.
  app.put('/api/provider/profile', async (req) => {
    const user = await app.auth(req);
    if (!user.name) throw badRequest('name_required', 'Renseignez votre nom avant de continuer.');
    const body = z
      .object({
        bio: z.string().trim().min(20).max(1000),
        cityId: z.number().int(),
        yearsExperience: z.number().int().min(0).max(60),
        categoryIds: z.array(z.number().int()).min(1).max(10),
        businessName: z.string().trim().max(60).default(''),
        photo: fileId.nullish(),
        priceMin: z.number().int().min(0).max(100000).nullish(),
        priceMax: z.number().int().min(0).max(100000).nullish(),
        languages: z.array(z.enum(LANGUAGES)).max(6).default(['ar', 'fr']),
        hours: z.string().trim().max(200).default(''),
        areas: z.string().trim().max(300).default(''),
        certifications: z.string().trim().max(300).default(''),
        available: z.boolean().default(true),
      })
      .parse(req.body);
    const [city] = await db.query('SELECT 1 FROM cities WHERE id = $1 AND active', [body.cityId]);
    const cats = await db.query('SELECT id FROM categories WHERE id = ANY($1::int[]) AND active', [body.categoryIds]);
    if (!city || cats.length !== new Set(body.categoryIds).size) {
      throw badRequest('invalid_input', 'Ville ou catégorie inconnue.');
    }
    if (body.priceMin != null && body.priceMax != null && body.priceMax < body.priceMin) {
      throw badRequest('invalid_input', 'Le prix maximum doit dépasser le prix minimum.');
    }
    if (body.photo) {
      const [f] = await db.query('SELECT 1 FROM files WHERE id = $1 AND owner_id = $2 AND NOT private', [body.photo, user.id]);
      if (!f) throw badRequest('invalid_input', 'Photo inconnue.');
    }

    await db.tx(async (q) => {
      await q.query(
        `INSERT INTO provider_profiles (user_id, bio, city_id, years_experience, business_name, photo, price_min, price_max,
                                        languages, hours, areas, certifications, available)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         ON CONFLICT (user_id) DO UPDATE SET bio = $2, city_id = $3, years_experience = $4, business_name = $5, photo = $6,
           price_min = $7, price_max = $8, languages = $9, hours = $10, areas = $11, certifications = $12, available = $13,
           status = CASE WHEN provider_profiles.status = 'rejected' THEN 'pending' ELSE provider_profiles.status END,
           reject_reason = CASE WHEN provider_profiles.status = 'rejected' THEN NULL ELSE provider_profiles.reject_reason END`,
        [
          user.id, body.bio, body.cityId, body.yearsExperience, body.businessName, body.photo ?? null,
          body.priceMin ?? null, body.priceMax ?? null, body.languages.join(','), body.hours, body.areas,
          body.certifications, body.available,
        ],
      );
      await q.query('DELETE FROM provider_categories WHERE user_id = $1', [user.id]);
      for (const c of new Set(body.categoryIds)) {
        await q.query('INSERT INTO provider_categories (user_id, category_id) VALUES ($1, $2)', [user.id, c]);
      }
    });
    return { profile: await loadProfile(user.id) };
  });

  // --- Grille de tarifs ---------------------------------------------------------

  // Remplace toute la grille : l'application envoie la liste complète à chaque enregistrement.
  app.put('/api/provider/prices', async (req) => {
    const user = await app.auth(req);
    const { items } = z
      .object({
        items: z
          .array(z.object({ label: z.string().trim().min(2).max(80), price: z.number().int().min(1).max(100000) }))
          .max(15),
      })
      .parse(req.body);
    const [p] = await db.query('SELECT 1 FROM provider_profiles WHERE user_id = $1', [user.id]);
    if (!p) throw badRequest('invalid_input', 'Créez votre profil artisan avant.');
    await db.tx(async (q) => {
      await q.query('DELETE FROM provider_prices WHERE user_id = $1', [user.id]);
      for (const [i, it] of items.entries()) {
        await q.query('INSERT INTO provider_prices (user_id, label, price, position) VALUES ($1, $2, $3, $4)', [user.id, it.label, it.price, i]);
      }
    });
    return { ok: true };
  });

  // --- Photos de réalisations -------------------------------------------------

  app.post('/api/provider/photos', async (req) => {
    const user = await app.auth(req);
    const body = z.object({ fileId }).parse(req.body);
    const [f] = await db.query('SELECT 1 FROM files WHERE id = $1 AND owner_id = $2 AND NOT private', [body.fileId, user.id]);
    const [p] = await db.query('SELECT 1 FROM provider_profiles WHERE user_id = $1', [user.id]);
    if (!f || !p) throw badRequest('invalid_input', 'Photo inconnue, ou profil artisan à créer avant.');
    const [{ n }] = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM provider_photos WHERE user_id = $1', [user.id]);
    if (n >= 12) throw conflict('gallery_full', 'La galerie est limitée à 12 photos.');
    const [row] = await db.query('INSERT INTO provider_photos (user_id, file_id) VALUES ($1, $2) RETURNING id, file_id', [
      user.id,
      body.fileId,
    ]);
    return row;
  });

  app.delete('/api/provider/photos/:id', async (req) => {
    const user = await app.auth(req);
    const { id } = idParam.parse(req.params);
    await db.query('DELETE FROM provider_photos WHERE id = $1 AND user_id = $2', [id, user.id]);
    return { ok: true };
  });

  // --- Justificatifs (carte d'identité, registre, patente) ---------------------------

  app.post('/api/provider/documents', async (req) => {
    const user = await app.auth(req);
    const body = z.object({ docType: z.enum(['cin', 'registre', 'patente', 'autre']), fileId }).parse(req.body);
    // Un justificatif doit avoir été envoyé comme fichier privé.
    const [f] = await db.query('SELECT 1 FROM files WHERE id = $1 AND owner_id = $2 AND private', [body.fileId, user.id]);
    const [p] = await db.query('SELECT 1 FROM provider_profiles WHERE user_id = $1', [user.id]);
    if (!f || !p) throw badRequest('invalid_input', 'Fichier inconnu, ou profil artisan à créer avant.');
    const [{ n }] = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM provider_documents WHERE user_id = $1 AND status = 'pending'`,
      [user.id],
    );
    if (n >= 6) throw conflict('too_many_documents', 'Trop de justificatifs en attente de vérification.');
    const [row] = await db.query(
      'INSERT INTO provider_documents (user_id, doc_type, file_id) VALUES ($1, $2, $3) RETURNING id, doc_type, status, created_at',
      [user.id, body.docType, body.fileId],
    );
    return row;
  });

  // --- Agenda -----------------------------------------------------------------

  app.get('/api/provider/agenda', async (req) => {
    const user = await app.auth(req);
    const profile = await approvedProfile(user.id);
    const [unavailable, bookings] = await Promise.all([
      db.query<{ day: string }>(
        `SELECT to_char(day, 'YYYY-MM-DD') AS day FROM provider_unavailable WHERE user_id = $1 AND day >= current_date ORDER BY day`,
        [user.id],
      ),
      db.query(
        `SELECT j.id, j.title, j.district, j.scheduled_at, j.status, j.price, cu.name AS client_name
         FROM jobs j JOIN users cu ON cu.id = j.client_id
         WHERE j.provider_id = $1 AND j.status IN ('booked','on_the_way','in_progress','done_pending')
         ORDER BY j.scheduled_at`,
        [user.id],
      ),
    ]);
    return { available: profile.available, unavailable: unavailable.map((u) => u.day), bookings };
  });

  // Remplace la liste des jours d'indisponibilité à venir.
  app.put('/api/provider/agenda', async (req) => {
    const user = await app.auth(req);
    await approvedProfile(user.id);
    const body = z.object({ available: z.boolean(), unavailable: z.array(day).max(120) }).parse(req.body);
    await db.tx(async (q) => {
      await q.query('UPDATE provider_profiles SET available = $2 WHERE user_id = $1', [user.id, body.available]);
      await q.query('DELETE FROM provider_unavailable WHERE user_id = $1 AND day >= current_date', [user.id]);
      for (const d of new Set(body.unavailable)) {
        await q.query('INSERT INTO provider_unavailable (user_id, day) VALUES ($1, $2::date) ON CONFLICT DO NOTHING', [user.id, d]);
      }
    });
    return { ok: true };
  });

  // --- Demandes ---------------------------------------------------------------

  // Demandes ouvertes dans la ville et les métiers de l'artisan, les urgentes d'abord.
  // Une demande adressée à des artisans choisis n'apparaît qu'à ceux-là.
  app.get('/api/provider/feed', async (req) => {
    const user = await app.auth(req);
    const profile = await approvedProfile(user.id);
    await db.query('UPDATE provider_profiles SET last_active_at = now() WHERE user_id = $1', [user.id]);
    const jobs = await db.query<any>(
      `SELECT j.id, j.title, j.description, j.district, j.scheduled_at, j.duration_hours::float AS duration_hours,
              j.budget, j.created_at, j.category_id, j.urgent, j.invite_only,
              c.name_fr AS category_fr, c.name_ar AS category_ar,
              c.icon AS category_icon, ci.name_fr AS city_fr, ci.name_ar AS city_ar, cu.name AS client_name,
              (SELECT count(*)::int FROM offers o WHERE o.job_id = j.id AND o.status = 'pending') AS offers_count,
              (SELECT count(*)::int FROM job_photos jp WHERE jp.job_id = j.id) AS photos_count,
              mo.id AS my_offer_id, mo.price AS my_offer_price, mo.status AS my_offer_status
       FROM jobs j
       JOIN categories c ON c.id = j.category_id
       JOIN cities ci ON ci.id = j.city_id
       JOIN users cu ON cu.id = j.client_id
       JOIN provider_categories pc ON pc.category_id = j.category_id AND pc.user_id = $1
       LEFT JOIN offers mo ON mo.job_id = j.id AND mo.provider_id = $1
       WHERE j.status = 'open' AND j.city_id = $2 AND j.client_id <> $1
         AND (NOT j.invite_only OR EXISTS (SELECT 1 FROM job_invites ji WHERE ji.job_id = j.id AND ji.provider_id = $1))
         AND NOT EXISTS (SELECT 1 FROM job_declines jd WHERE jd.job_id = j.id AND jd.provider_id = $1)
       ORDER BY j.invite_only DESC, j.urgent DESC, j.id DESC LIMIT 100`,
      [user.id, profile.city_id],
    );
    return jobs.map((j) => ({ ...j, client_name: firstName(j.client_name) }));
  });

  // L'artisan écarte une demande : elle disparaît de sa liste.
  app.post('/api/jobs/:id/decline', async (req) => {
    const user = await app.auth(req);
    const { id } = idParam.parse(req.params);
    const { reason } = z
      .object({ reason: z.enum(['not_interested', 'out_of_scope', 'too_far', 'busy']).default('not_interested') })
      .parse(req.body ?? {});
    await approvedProfile(user.id);
    const [job] = await db.query(`SELECT 1 FROM jobs WHERE id = $1 AND status = 'open'`, [id]);
    if (!job) throw notFound();
    await db.query(
      'INSERT INTO job_declines (job_id, provider_id, reason) VALUES ($1, $2, $3) ON CONFLICT (job_id, provider_id) DO UPDATE SET reason = $3',
      [id, user.id, reason],
    );
    await db.query(`UPDATE offers SET status = 'withdrawn' WHERE job_id = $1 AND provider_id = $2 AND status = 'pending'`, [id, user.id]);
    return { ok: true };
  });

  // Missions où l'artisan a une offre : en attente, réservées, terminées.
  app.get('/api/provider/missions', async (req) => {
    const user = await app.auth(req);
    return db.query(
      `SELECT j.id, j.title, j.district, j.scheduled_at, j.status, j.price, j.provider_id, j.urgent,
              c.name_fr AS category_fr, c.name_ar AS category_ar, c.icon AS category_icon,
              ci.name_fr AS city_fr, ci.name_ar AS city_ar,
              o.id AS offer_id, o.price AS offer_price, o.status AS offer_status
       FROM offers o JOIN jobs j ON j.id = o.job_id
       JOIN categories c ON c.id = j.category_id JOIN cities ci ON ci.id = j.city_id
       WHERE o.provider_id = $1 ORDER BY j.scheduled_at DESC LIMIT 100`,
      [user.id],
    );
  });

  // --- Tableau de bord ----------------------------------------------------------

  app.get('/api/provider/stats', async (req) => {
    const user = await app.auth(req);
    const [p] = await db.query<any>(
      `SELECT ${PROVIDER_COLUMNS}, p.views, p.balance,
              (SELECT count(*)::int FROM notifications n WHERE n.user_id = p.user_id AND n.kind IN ('new_job','job_invite')) AS leads_all,
              (SELECT count(*)::int FROM offers o WHERE o.provider_id = p.user_id AND o.status = 'accepted') AS accepted,
              (SELECT count(*)::int FROM jobs j WHERE j.provider_id = p.user_id AND j.status IN ('booked','on_the_way','in_progress','done_pending')) AS upcoming,
              (SELECT COALESCE(sum(j.price), 0)::int FROM jobs j WHERE j.provider_id = p.user_id AND j.status = 'completed') AS earned,
              (SELECT COALESCE(sum(j.price), 0)::int FROM jobs j WHERE j.provider_id = p.user_id AND j.status = 'completed'
                 AND j.completed_at >= date_trunc('month', now())) AS earned_month,
              (SELECT count(*)::int FROM provider_photos ph WHERE ph.user_id = p.user_id) AS photos,
              (SELECT count(*)::int FROM provider_documents d WHERE d.user_id = p.user_id) AS documents
       FROM ${PROVIDER_FROM} WHERE p.user_id = $1`,
      [user.id],
    );
    if (!p) throw forbidden('provider_not_approved', "Vous n'avez pas de profil artisan.");

    // Conseils : ce qui manque au profil pour inspirer confiance et mieux se classer.
    const tips: string[] = [];
    if (!p.photo) tips.push('photo');
    if (p.documents === 0) tips.push('documents');
    if (p.photos < 3) tips.push('gallery');
    if (p.price_min === null) tips.push('prices');
    if (!p.hours) tips.push('hours');
    if (p.offers_made > 0 && p.response_minutes > 120) tips.push('respond_faster');

    return {
      views: p.views,
      leads: p.leads_all,
      offers: p.offers_made,
      responseRate: p.leads_all ? Math.min(100, Math.round((p.offers_made / p.leads_all) * 100)) : null,
      acceptanceRate: p.offers_made ? Math.round((p.accepted / p.offers_made) * 100) : null,
      responseMinutes: p.response_minutes,
      upcoming: p.upcoming,
      completed: p.jobs_done,
      reviews: p.rating_count,
      rating: p.rating,
      earned: p.earned,
      earnedMonth: p.earned_month,
      balance: p.balance,
      badges: badgesOf(p),
      isPremium: p.is_premium,
      tips,
    };
  });

  app.get('/api/provider/wallet', async (req) => {
    const user = await app.auth(req);
    const profile = await loadProfile(user.id);
    if (!profile) throw forbidden('provider_not_approved', "Vous n'avez pas de profil artisan.");
    const transactions = await db.query(
      `SELECT w.id, w.amount, w.kind, w.note, w.created_at, w.job_id, j.title AS job_title, j.price AS job_price
       FROM wallet_tx w LEFT JOIN jobs j ON j.id = w.job_id WHERE w.provider_id = $1 ORDER BY w.id DESC LIMIT 100`,
      [user.id],
    );
    return {
      balance: profile.balance,
      freeJobsLeft: profile.freeJobsLeft,
      commissionPercent: config.commissionPercent,
      exampleCommission: commissionFor(200),
      transactions,
    };
  });
}
