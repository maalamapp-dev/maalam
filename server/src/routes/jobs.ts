// Missions : création par le client, offres, réservation, suivi, confirmation,
// avis, litige et messagerie.

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { commissionFor, config } from '../config.ts';
import { completeJob } from '../lifecycle.ts';
import type { Queryable } from '../db.ts';
import { badRequest, conflict, firstName, forbidden, maskContacts, notFound, notify } from '../util.ts';

const idParam = z.object({ id: z.coerce.number().int().positive() });

// Statuts où un prestataire est engagé sur la mission.
const ACTIVE = ['booked', 'on_the_way', 'in_progress', 'done_pending'];

const JOB_COLUMNS = `
  j.id, j.client_id, j.category_id, j.service_id, j.title, j.description, j.city_id, j.district,
  j.scheduled_at, j.duration_hours::float AS duration_hours, j.budget, j.status, j.provider_id,
  j.price, j.accepted_offer_id, j.done_at, j.completed_at, j.created_at,
  j.urgent, j.contact_pref, j.invite_only, j.proposed_at, j.proposed_by, j.cancel_reason,
  c.name_fr AS category_fr, c.name_ar AS category_ar, c.icon AS category_icon,
  ci.name_fr AS city_fr, ci.name_ar AS city_ar`;
const JOB_FROM = `jobs j JOIN categories c ON c.id = j.category_id JOIN cities ci ON ci.id = j.city_id`;

const OFFER_COLUMNS = `
  o.id, o.job_id, o.provider_id, o.price, o.counter_price, o.message, o.status, o.created_at,
  u.name AS provider_name, p.business_name, p.photo AS provider_photo, p.years_experience, p.jobs_done, p.rating_count,
  EXISTS (SELECT 1 FROM provider_documents d WHERE d.user_id = o.provider_id AND d.status = 'approved') AS verified,
  CASE WHEN p.rating_count > 0 THEN round(p.rating_sum::numeric / p.rating_count, 2)::float END AS rating`;
const OFFER_FROM = `offers o JOIN users u ON u.id = o.provider_id JOIN provider_profiles p ON p.user_id = o.provider_id`;

/** Message automatique dans la conversation (« réservé », « en route »…). Le texte est un code, traduit par l'application. */
async function systemMessage(q: Queryable, offerId: number | null, senderId: number, code: string): Promise<void> {
  if (!offerId) return;
  await q.query(`INSERT INTO messages (offer_id, sender_id, body, kind) VALUES ($1, $2, $3, 'system')`, [offerId, senderId, code]);
}

export async function jobRoutes(app: FastifyInstance): Promise<void> {
  const db = app.db;

  // --- Création et listes ------------------------------------------------------

  app.post('/api/jobs', async (req) => {
    const user = await app.auth(req);
    if (!user.name) throw badRequest('name_required', 'Renseignez votre nom avant de publier.');
    const body = z
      .object({
        categoryId: z.number().int(),
        serviceId: z.number().int().nullish(),
        title: z.string().trim().min(4).max(120),
        description: z.string().trim().max(2000).default(''),
        cityId: z.number().int(),
        district: z.string().trim().max(80).default(''),
        address: z.string().trim().max(200).default(''),
        scheduledAt: z.string().datetime({ offset: true }),
        durationHours: z.number().min(0.5).max(24).nullish(),
        budget: z.number().int().min(20).max(100000).nullish(),
        urgent: z.boolean().default(false),
        contactPref: z.enum(['chat', 'call', 'whatsapp']).default('chat'),
        photoIds: z.array(z.string().regex(/^[0-9a-f]{32}$/)).max(6).default([]),
        // Demande de devis adressée à des artisans précis : eux seuls la verront.
        providerIds: z.array(z.number().int()).max(5).default([]),
      })
      .parse(req.body);

    if (new Date(body.scheduledAt).getTime() < Date.now() - 60_000) {
      throw badRequest('date_past', 'La date doit être dans le futur.');
    }
    const [cat] = await db.query('SELECT 1 FROM categories WHERE id = $1 AND active', [body.categoryId]);
    const [city] = await db.query('SELECT 1 FROM cities WHERE id = $1 AND active', [body.cityId]);
    if (!cat || !city) throw badRequest('invalid_input', 'Catégorie ou ville inconnue.');
    if (body.serviceId) {
      const [svc] = await db.query('SELECT 1 FROM services WHERE id = $1 AND category_id = $2', [
        body.serviceId,
        body.categoryId,
      ]);
      if (!svc) throw badRequest('invalid_input', 'Service inconnu.');
    }

    return db.tx(async (q) => {
      const [job] = await q.query<{ id: number }>(
        `INSERT INTO jobs (client_id, category_id, service_id, title, description, city_id, district, address,
                           scheduled_at, duration_hours, budget, urgent, contact_pref, invite_only)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
        [
          user.id, body.categoryId, body.serviceId ?? null, body.title, body.description, body.cityId,
          body.district, body.address, body.scheduledAt, body.durationHours ?? null, body.budget ?? null,
          body.urgent, body.contactPref, body.providerIds.length > 0,
        ],
      );
      // Seules les photos envoyées par ce client peuvent être jointes.
      await q.query(
        `INSERT INTO job_photos (job_id, file_id)
         SELECT $1, id FROM files WHERE id = ANY($2::text[]) AND owner_id = $3 AND NOT private`,
        [job!.id, body.photoIds, user.id],
      );
      // Alerte les artisans validés de cette ville et de ce métier — ou seulement ceux choisis par le client.
      const providers = await q.query<{ user_id: number }>(
        `SELECT p.user_id FROM provider_profiles p
         JOIN provider_categories pc ON pc.user_id = p.user_id AND pc.category_id = $1
         JOIN users u ON u.id = p.user_id AND NOT u.suspended
         WHERE p.status = 'approved' AND p.city_id = $2 AND p.user_id <> $3
           AND (cardinality($4::int[]) = 0 OR p.user_id = ANY($4::int[]))`,
        [body.categoryId, body.cityId, user.id, body.providerIds],
      );
      if (body.providerIds.length > 0 && providers.length === 0) {
        throw badRequest('no_matching_provider', "Cet artisan n'intervient pas pour ce métier dans cette ville.");
      }
      for (const p of providers) {
        if (body.providerIds.length > 0) {
          await q.query('INSERT INTO job_invites (job_id, provider_id) VALUES ($1, $2)', [job!.id, p.user_id]);
        }
        await notify(q, p.user_id, body.providerIds.length > 0 ? 'job_invite' : 'new_job', job!.id);
      }
      return { id: job!.id, notifiedProviders: providers.length };
    });
  });

  app.get('/api/jobs/mine', async (req) => {
    const user = await app.auth(req);
    return db.query(
      `SELECT ${JOB_COLUMNS},
              (SELECT count(*)::int FROM offers o WHERE o.job_id = j.id AND o.status = 'pending') AS offers_count,
              pu.name AS provider_name
       FROM ${JOB_FROM} LEFT JOIN users pu ON pu.id = j.provider_id
       WHERE j.client_id = $1 ORDER BY j.id DESC LIMIT 100`,
      [user.id],
    );
  });

  // Détail d'une mission. Ce que chacun voit dépend de son rôle :
  // - le client voit toutes les offres ;
  // - un prestataire ne voit que la sienne, et l'adresse seulement une fois réservé.
  app.get('/api/jobs/:id', async (req) => {
    const user = await app.auth(req);
    const { id } = idParam.parse(req.params);
    const [job] = await db.query<any>(
      `SELECT ${JOB_COLUMNS}, j.address, cu.name AS client_name, cu.phone AS client_phone,
              cu.client_rating_count,
              CASE WHEN cu.client_rating_count > 0
                   THEN round(cu.client_rating_sum::numeric / cu.client_rating_count, 2)::float END AS client_rating,
              pu.name AS provider_name, pu.phone AS provider_phone
       FROM ${JOB_FROM} JOIN users cu ON cu.id = j.client_id LEFT JOIN users pu ON pu.id = j.provider_id
       WHERE j.id = $1`,
      [id],
    );
    if (!job) throw notFound();

    const isClient = job.client_id === user.id;
    const isProvider = job.provider_id === user.id;
    const engaged = job.provider_id !== null && job.status !== 'cancelled';

    const offers = await db.query<any>(
      `SELECT ${OFFER_COLUMNS} FROM ${OFFER_FROM}
       WHERE o.job_id = $1 ${isClient || user.is_admin ? '' : 'AND o.provider_id = $2'}
       ORDER BY (o.status = 'accepted') DESC, o.id`,
      isClient || user.is_admin ? [id] : [id, user.id],
    );

    if (!isClient && !user.is_admin) {
      // Un prestataire peut consulter une mission ouverte de sa zone, ou une mission où il a une offre.
      const hasOffer = offers.length > 0;
      if (!hasOffer && job.status !== 'open') throw forbidden();
      if (!hasOffer && job.invite_only) {
        const [inv] = await db.query('SELECT 1 FROM job_invites WHERE job_id = $1 AND provider_id = $2', [id, user.id]);
        if (!inv) throw forbidden();
      }
      if (!isProvider) {
        job.address = '';
        job.client_phone = null;
        job.client_name = firstName(job.client_name);
      } else if (!engaged) {
        job.client_phone = null;
      }
      job.provider_phone = null;
    }
    if (isClient && !engaged) job.provider_phone = null;

    const reviews = await db.query(
      'SELECT id, author_id, target_role, rating, comment, reply, created_at FROM reviews WHERE job_id = $1 AND NOT hidden',
      [id],
    );
    const photos = await db.query<{ file_id: string }>('SELECT file_id FROM job_photos WHERE job_id = $1', [id]);
    const [dispute] = await db.query(
      'SELECT id, opener_id, reason, status, resolution, created_at FROM disputes WHERE job_id = $1 ORDER BY id DESC LIMIT 1',
      [id],
    );
    return {
      ...job,
      role: isClient ? 'client' : isProvider ? 'provider' : user.is_admin ? 'admin' : 'candidate',
      offers,
      reviews,
      photos: photos.map((p) => p.file_id),
      dispute: dispute ?? null,
      myReviewDone: reviews.some((r: any) => r.author_id === user.id),
    };
  });

  // --- Offres ------------------------------------------------------------------

  app.post('/api/jobs/:id/offers', async (req) => {
    const user = await app.auth(req);
    const { id } = idParam.parse(req.params);
    const body = z
      .object({ price: z.number().int().min(20).max(100000), message: z.string().trim().max(1000).default('') })
      .parse(req.body);

    return db.tx(async (q) => {
      const [profile] = await q.query<any>(
        'SELECT status, city_id, balance, jobs_done, bonus_free_jobs FROM provider_profiles WHERE user_id = $1',
        [user.id],
      );
      if (!profile || profile.status !== 'approved') {
        throw forbidden('provider_not_approved', "Votre profil prestataire n'est pas encore validé.");
      }
      const [job] = await q.query<any>('SELECT * FROM jobs WHERE id = $1 FOR UPDATE', [id]);
      if (!job) throw notFound();
      if (job.client_id === user.id) throw forbidden('own_job', 'Vous ne pouvez pas postuler à votre propre demande.');
      if (job.status !== 'open') throw conflict('job_not_open', "Cette demande n'est plus ouverte.");
      if (job.city_id !== profile.city_id) throw forbidden('wrong_city', "Cette demande n'est pas dans votre ville.");
      const [cat] = await q.query('SELECT 1 FROM provider_categories WHERE user_id = $1 AND category_id = $2', [
        user.id,
        job.category_id,
      ]);
      if (!cat) throw forbidden('wrong_category', 'Cette catégorie ne fait pas partie de vos services.');
      if (job.invite_only) {
        const [inv] = await q.query('SELECT 1 FROM job_invites WHERE job_id = $1 AND provider_id = $2', [id, user.id]);
        if (!inv) throw forbidden('not_invited', 'Cette demande est réservée aux artisans choisis par le client.');
      }

      // Après les missions offertes, il faut un solde suffisant pour couvrir la commission.
      const free = profile.jobs_done < config.freeJobs || profile.bonus_free_jobs > 0;
      const needed = free ? 0 : commissionFor(body.price);
      if (profile.balance < needed) {
        throw conflict(
          'insufficient_balance',
          `Solde insuffisant : rechargez au moins ${needed - profile.balance} DH pour proposer ce prix.`,
        );
      }

      const [offer] = await q.query<{ id: number }>(
        `INSERT INTO offers (job_id, provider_id, price, message) VALUES ($1, $2, $3, $4)
         ON CONFLICT (job_id, provider_id)
         DO UPDATE SET price = $3, message = $4, status = 'pending', counter_price = NULL, created_at = now()
         RETURNING id`,
        [id, user.id, body.price, maskContacts(body.message)],
      );
      await notify(q, job.client_id, 'new_offer', id, { price: body.price });
      return { id: offer!.id };
    });
  });

  app.post('/api/offers/:id/withdraw', async (req) => {
    const user = await app.auth(req);
    const { id } = idParam.parse(req.params);
    const rows = await db.query(
      `UPDATE offers SET status = 'withdrawn' WHERE id = $1 AND provider_id = $2 AND status = 'pending' RETURNING id`,
      [id, user.id],
    );
    if (!rows.length) throw conflict('offer_not_pending', "Cette offre ne peut plus être retirée.");
    return { ok: true };
  });

  app.post('/api/offers/:id/accept', async (req) => {
    const user = await app.auth(req);
    const { id } = idParam.parse(req.params);
    return db.tx(async (q) => {
      const [offer] = await q.query<any>('SELECT * FROM offers WHERE id = $1', [id]);
      if (!offer) throw notFound();
      const [job] = await q.query<any>('SELECT * FROM jobs WHERE id = $1 FOR UPDATE', [offer.job_id]);
      if (job.client_id !== user.id) throw forbidden();
      if (job.status !== 'open') throw conflict('job_not_open', "Cette demande n'est plus ouverte.");
      if (offer.status !== 'pending') throw conflict('offer_not_pending', "Cette offre n'est plus disponible.");

      await q.query(`UPDATE offers SET status = 'accepted' WHERE id = $1`, [id]);
      const others = await q.query<{ provider_id: number }>(
        `UPDATE offers SET status = 'rejected' WHERE job_id = $1 AND id <> $2 AND status = 'pending' RETURNING provider_id`,
        [job.id, id],
      );
      await q.query(
        `UPDATE jobs SET status = 'booked', accepted_offer_id = $2, provider_id = $3, price = $4 WHERE id = $1`,
        [job.id, id, offer.provider_id, offer.price],
      );
      await systemMessage(q, id, user.id, 'sys_booked');
      await notify(q, offer.provider_id, 'offer_accepted', job.id, { price: offer.price });
      for (const o of others) await notify(q, o.provider_id, 'offer_rejected', job.id);
      return { ok: true };
    });
  });

  // --- Suivi de la mission -----------------------------------------------------

  // Le prestataire fait avancer la mission : en route, arrivé, terminé.
  app.post('/api/jobs/:id/status', async (req) => {
    const user = await app.auth(req);
    const { id } = idParam.parse(req.params);
    const { status } = z.object({ status: z.enum(['on_the_way', 'in_progress', 'done_pending']) }).parse(req.body);
    const allowedFrom: Record<string, string[]> = {
      on_the_way: ['booked'],
      in_progress: ['booked', 'on_the_way'],
      done_pending: ['in_progress'],
    };
    return db.tx(async (q) => {
      const [job] = await q.query<any>('SELECT * FROM jobs WHERE id = $1 FOR UPDATE', [id]);
      if (!job) throw notFound();
      if (job.provider_id !== user.id) throw forbidden();
      if (!allowedFrom[status]!.includes(job.status)) {
        throw conflict('bad_transition', "Cette étape n'est pas possible maintenant.");
      }
      await q.query(
        `UPDATE jobs SET status = $2, done_at = CASE WHEN $2 = 'done_pending' THEN now() ELSE done_at END WHERE id = $1`,
        [id, status],
      );
      await systemMessage(q, job.accepted_offer_id, user.id, `sys_${status}`);
      await notify(q, job.client_id, `job_${status}`, id);
      return { ok: true, status };
    });
  });

  // Le client confirme que le travail est fait.
  app.post('/api/jobs/:id/confirm', async (req) => {
    const user = await app.auth(req);
    const { id } = idParam.parse(req.params);
    return db.tx(async (q) => {
      const [job] = await q.query<any>('SELECT * FROM jobs WHERE id = $1 FOR UPDATE', [id]);
      if (!job) throw notFound();
      if (job.client_id !== user.id) throw forbidden();
      if (!['in_progress', 'done_pending'].includes(job.status)) {
        throw conflict('bad_transition', "Cette mission ne peut pas être confirmée maintenant.");
      }
      await completeJob(q, job);
      return { ok: true };
    });
  });

  // Annulation. Par le client : la demande est annulée. Par le prestataire :
  // la demande est rouverte et les autres offres redeviennent disponibles.
  app.post('/api/jobs/:id/cancel', async (req) => {
    const user = await app.auth(req);
    const { id } = idParam.parse(req.params);
    return db.tx(async (q) => {
      const [job] = await q.query<any>('SELECT * FROM jobs WHERE id = $1 FOR UPDATE', [id]);
      if (!job) throw notFound();

      if (job.client_id === user.id) {
        if (!['open', 'booked', 'on_the_way'].includes(job.status)) {
          throw conflict('bad_transition', "Cette mission ne peut plus être annulée. Ouvrez un litige si besoin.");
        }
        await q.query(`UPDATE jobs SET status = 'cancelled', cancelled_by = $2 WHERE id = $1`, [id, user.id]);
        if (job.provider_id) await notify(q, job.provider_id, 'job_cancelled', id);
        return { ok: true, status: 'cancelled' };
      }

      if (job.provider_id === user.id) {
        if (!['booked', 'on_the_way'].includes(job.status)) {
          throw conflict('bad_transition', "Cette mission ne peut plus être annulée. Ouvrez un litige si besoin.");
        }
        await q.query(`UPDATE offers SET status = 'withdrawn' WHERE id = $1`, [job.accepted_offer_id]);
        await q.query(`UPDATE offers SET status = 'pending' WHERE job_id = $1 AND status = 'rejected'`, [id]);
        await q.query(
          `UPDATE jobs SET status = 'open', provider_id = NULL, price = NULL, accepted_offer_id = NULL WHERE id = $1`,
          [id],
        );
        await q.query('UPDATE provider_profiles SET cancellations = cancellations + 1 WHERE user_id = $1', [user.id]);
        await notify(q, job.client_id, 'provider_cancelled', id);
        return { ok: true, status: 'open' };
      }
      throw forbidden();
    });
  });

  // --- Report du rendez-vous -----------------------------------------------------

  // L'une des deux parties propose une nouvelle date ; l'autre accepte ou refuse.
  app.post('/api/jobs/:id/reschedule', async (req) => {
    const user = await app.auth(req);
    const { id } = idParam.parse(req.params);
    const { scheduledAt } = z.object({ scheduledAt: z.string().datetime({ offset: true }) }).parse(req.body);
    if (new Date(scheduledAt).getTime() < Date.now()) throw badRequest('date_past', 'La date doit être dans le futur.');
    return db.tx(async (q) => {
      const [job] = await q.query<any>('SELECT * FROM jobs WHERE id = $1 FOR UPDATE', [id]);
      if (!job) throw notFound();
      if (job.client_id !== user.id && job.provider_id !== user.id) throw forbidden();
      if (job.status !== 'booked') throw conflict('bad_transition', 'Le rendez-vous ne peut plus être déplacé.');
      await q.query('UPDATE jobs SET proposed_at = $2, proposed_by = $3 WHERE id = $1', [id, scheduledAt, user.id]);
      await systemMessage(q, job.accepted_offer_id, user.id, 'sys_reschedule_proposed');
      await notify(q, job.client_id === user.id ? job.provider_id : job.client_id, 'reschedule_proposed', id);
      return { ok: true };
    });
  });

  app.post('/api/jobs/:id/reschedule/answer', async (req) => {
    const user = await app.auth(req);
    const { id } = idParam.parse(req.params);
    const { accept } = z.object({ accept: z.boolean() }).parse(req.body);
    return db.tx(async (q) => {
      const [job] = await q.query<any>('SELECT * FROM jobs WHERE id = $1 FOR UPDATE', [id]);
      if (!job) throw notFound();
      if (job.client_id !== user.id && job.provider_id !== user.id) throw forbidden();
      if (!job.proposed_at || job.status !== 'booked') throw conflict('bad_transition', 'Aucun report en attente.');
      // Celui qui a proposé peut seulement retirer sa proposition.
      if (job.proposed_by === user.id && accept) throw forbidden();
      await q.query(
        `UPDATE jobs SET scheduled_at = CASE WHEN $2 THEN proposed_at ELSE scheduled_at END,
           reminder_sent = CASE WHEN $2 THEN false ELSE reminder_sent END,
           proposed_at = NULL, proposed_by = NULL WHERE id = $1`,
        [id, accept],
      );
      await systemMessage(q, job.accepted_offer_id, user.id, accept ? 'sys_reschedule_accepted' : 'sys_reschedule_refused');
      if (job.proposed_by !== user.id) {
        await notify(q, job.proposed_by, accept ? 'reschedule_accepted' : 'reschedule_refused', id);
      }
      return { ok: true };
    });
  });

  // Absence au rendez-vous, signalée par celui qui s'est présenté, une fois l'heure passée.
  // Absence du client : la mission est annulée. Absence de l'artisan : elle est remise en ligne.
  app.post('/api/jobs/:id/no-show', async (req) => {
    const user = await app.auth(req);
    const { id } = idParam.parse(req.params);
    return db.tx(async (q) => {
      const [job] = await q.query<any>('SELECT * FROM jobs WHERE id = $1 FOR UPDATE', [id]);
      if (!job) throw notFound();
      const byClient = job.client_id === user.id;
      if (!byClient && job.provider_id !== user.id) throw forbidden();
      if (!['booked', 'on_the_way'].includes(job.status) && !(job.status === 'in_progress' && !byClient)) {
        throw conflict('bad_transition', "Cette action n'est pas possible maintenant.");
      }
      if (new Date(job.scheduled_at).getTime() > Date.now()) {
        throw conflict('too_early', "L'heure du rendez-vous n'est pas encore passée.");
      }
      if (byClient) {
        await systemMessage(q, job.accepted_offer_id, user.id, 'sys_provider_absent');
        await q.query(`UPDATE offers SET status = 'withdrawn' WHERE id = $1`, [job.accepted_offer_id]);
        await q.query(`UPDATE offers SET status = 'pending' WHERE job_id = $1 AND status = 'rejected'`, [id]);
        await q.query(
          `UPDATE jobs SET status = 'open', provider_id = NULL, price = NULL, accepted_offer_id = NULL,
             proposed_at = NULL, proposed_by = NULL, scheduled_at = GREATEST(scheduled_at, now() + interval '1 day')
           WHERE id = $1`,
          [id],
        );
        await q.query('UPDATE provider_profiles SET cancellations = cancellations + 1 WHERE user_id = $1', [job.provider_id]);
        await notify(q, job.provider_id, 'no_show_provider', id);
        return { ok: true, status: 'open' };
      }
      await systemMessage(q, job.accepted_offer_id, user.id, 'sys_client_absent');
      await q.query(`UPDATE jobs SET status = 'cancelled', cancel_reason = 'client_absent', cancelled_by = $2 WHERE id = $1`, [id, user.id]);
      await notify(q, job.client_id, 'no_show_client', id);
      return { ok: true, status: 'cancelled' };
    });
  });

  // --- Avis --------------------------------------------------------------------

  // Après une mission terminée, chacun note l'autre : le client note le
  // prestataire et le prestataire note le client.
  app.post('/api/jobs/:id/review', async (req) => {
    const user = await app.auth(req);
    const { id } = idParam.parse(req.params);
    const body = z
      .object({
        rating: z.number().int().min(1).max(5),
        // Notes détaillées, données par le client sur l'artisan.
        quality: z.number().int().min(1).max(5).nullish(),
        punctuality: z.number().int().min(1).max(5).nullish(),
        communication: z.number().int().min(1).max(5).nullish(),
        value: z.number().int().min(1).max(5).nullish(),
        comment: z.string().trim().max(1000).default(''),
      })
      .parse(req.body);
    return db.tx(async (q) => {
      const [job] = await q.query<any>('SELECT * FROM jobs WHERE id = $1', [id]);
      if (!job) throw notFound();
      if (job.status !== 'completed') throw conflict('not_completed', "La mission n'est pas terminée.");
      const asClient = job.client_id === user.id;
      if (!asClient && job.provider_id !== user.id) throw forbidden();
      const targetId = asClient ? job.provider_id : job.client_id;
      const targetRole = asClient ? 'provider' : 'client';

      const inserted = await q.query(
        `INSERT INTO reviews (job_id, author_id, target_id, target_role, rating, comment,
                              rating_quality, rating_punctuality, rating_communication, rating_value)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (job_id, author_id) DO NOTHING RETURNING id`,
        [
          id, user.id, targetId, targetRole, body.rating, body.comment,
          asClient ? (body.quality ?? null) : null,
          asClient ? (body.punctuality ?? null) : null,
          asClient ? (body.communication ?? null) : null,
          asClient ? (body.value ?? null) : null,
        ],
      );
      if (!inserted.length) throw conflict('already_reviewed', 'Vous avez déjà donné votre avis.');

      if (asClient) {
        await q.query(
          'UPDATE provider_profiles SET rating_sum = rating_sum + $2, rating_count = rating_count + 1 WHERE user_id = $1',
          [targetId, body.rating],
        );
      } else {
        await q.query(
          'UPDATE users SET client_rating_sum = client_rating_sum + $2, client_rating_count = client_rating_count + 1 WHERE id = $1',
          [targetId, body.rating],
        );
      }
      await notify(q, targetId, 'new_review', id, { rating: body.rating });
      return { ok: true };
    });
  });

  // --- Litige ------------------------------------------------------------------

  app.post('/api/jobs/:id/dispute', async (req) => {
    const user = await app.auth(req);
    const { id } = idParam.parse(req.params);
    const { reason } = z.object({ reason: z.string().trim().min(10).max(2000) }).parse(req.body);
    return db.tx(async (q) => {
      const [job] = await q.query<any>('SELECT * FROM jobs WHERE id = $1 FOR UPDATE', [id]);
      if (!job) throw notFound();
      if (job.client_id !== user.id && job.provider_id !== user.id) throw forbidden();
      const recentlyCompleted =
        job.status === 'completed' && Date.now() - new Date(job.completed_at).getTime() < 7 * 86_400_000;
      if (!ACTIVE.includes(job.status) && !recentlyCompleted) {
        throw conflict('bad_transition', "Un litige n'est possible que pendant la mission ou dans les 7 jours qui suivent.");
      }
      await q.query(
        'INSERT INTO disputes (job_id, opener_id, reason, previous_status) VALUES ($1, $2, $3, $4)',
        [id, user.id, reason, job.status],
      );
      await q.query(`UPDATE jobs SET status = 'disputed' WHERE id = $1`, [id]);
      const other = job.client_id === user.id ? job.provider_id : job.client_id;
      await notify(q, other, 'dispute_opened', id);
      return { ok: true };
    });
  });

  // --- Messagerie (une conversation par offre) -----------------------------------

  async function loadThread(offerId: number, userId: number) {
    const [t] = await db.query<any>(
      `SELECT o.id, o.provider_id, o.status AS offer_status, j.id AS job_id, j.client_id, j.status AS job_status,
              j.title, j.provider_id AS job_provider_id, cu.name AS client_name, pu.name AS provider_name
       FROM offers o JOIN jobs j ON j.id = o.job_id
       JOIN users cu ON cu.id = j.client_id JOIN users pu ON pu.id = o.provider_id
       WHERE o.id = $1`,
      [offerId],
    );
    if (!t) throw notFound();
    if (t.client_id !== userId && t.provider_id !== userId) throw forbidden();
    // Les coordonnées circulent librement une fois ce prestataire réservé.
    t.booked = t.offer_status === 'accepted' && t.job_provider_id === t.provider_id;
    return t;
  }

  app.get('/api/offers/:id/messages', async (req) => {
    const user = await app.auth(req);
    const { id } = idParam.parse(req.params);
    const { after } = z.object({ after: z.coerce.number().int().default(0) }).parse(req.query);
    const t = await loadThread(id, user.id);
    // Ouvrir la conversation marque comme lus les messages de l'autre.
    await db.query('UPDATE messages SET read_at = now() WHERE offer_id = $1 AND sender_id <> $2 AND read_at IS NULL', [id, user.id]);
    const messages = await db.query(
      `SELECT id, sender_id, body, image, kind, read_at IS NOT NULL AS read, created_at
       FROM messages WHERE offer_id = $1 AND id > $2 ORDER BY id LIMIT 300`,
      [id, after],
    );
    const iAmClient = t.client_id === user.id;
    return {
      jobId: t.job_id,
      title: t.title,
      booked: t.booked,
      otherName: iAmClient ? (t.booked ? t.provider_name : firstName(t.provider_name)) : firstName(t.client_name),
      closed: ['withdrawn', 'rejected'].includes(t.offer_status) || ['cancelled', 'expired'].includes(t.job_status),
      messages,
    };
  });

  app.post('/api/offers/:id/messages', async (req) => {
    const user = await app.auth(req);
    const { id } = idParam.parse(req.params);
    const { body, image } = z
      .object({ body: z.string().trim().max(2000).default(''), image: z.string().regex(/^[0-9a-f]{32}$/).nullish() })
      .refine((m) => m.body.length > 0 || m.image, { message: 'Message vide' })
      .parse(req.body);
    if (image) {
      const [f] = await db.query('SELECT 1 FROM files WHERE id = $1 AND owner_id = $2 AND NOT private', [image, user.id]);
      if (!f) throw badRequest('invalid_input', 'Image inconnue.');
    }
    const t = await loadThread(id, user.id);
    if (['withdrawn', 'rejected'].includes(t.offer_status) || ['cancelled', 'expired'].includes(t.job_status)) {
      throw conflict('thread_closed', 'Cette conversation est fermée.');
    }
    const text = t.booked ? body : maskContacts(body);
    const [msg] = await db.query(
      `INSERT INTO messages (offer_id, sender_id, body, image) VALUES ($1, $2, $3, $4)
       RETURNING id, sender_id, body, image, kind, false AS read, created_at`,
      [id, user.id, text, image ?? null],
    );
    await notify(db, t.client_id === user.id ? t.provider_id : t.client_id, 'new_message', t.job_id, { offerId: id });
    return msg;
  });
}
