// Règles de fin de mission, partagées par les routes et la tâche de fond.

import { commissionFor, config } from './config.ts';
import type { Db, Queryable } from './db.ts';
import { notify } from './util.ts';

/**
 * Clôt une mission : statut « completed », commission prélevée sur le solde
 * du prestataire (sauf pour ses premières missions, offertes).
 * À appeler dans une transaction.
 */
export async function completeJob(
  q: Queryable,
  job: { id: number; client_id: number; provider_id: number; price: number; commission: number | null },
): Promise<void> {
  await q.query(`UPDATE jobs SET status = 'completed', completed_at = now() WHERE id = $1`, [job.id]);

  // commission déjà renseignée = déjà prélevée (cas d'un litige rouvert puis validé).
  if (job.commission === null) {
    const [p] = await q.query<{ jobs_done: number; bonus_free_jobs: number }>(
      'SELECT jobs_done, bonus_free_jobs FROM provider_profiles WHERE user_id = $1 FOR UPDATE',
      [job.provider_id],
    );
    // Gratuites : les missions de bienvenue d'abord, puis celles gagnées par parrainage.
    const welcome = (p?.jobs_done ?? 0) < config.freeJobs;
    const bonus = !welcome && (p?.bonus_free_jobs ?? 0) > 0;
    const free = welcome || bonus;
    const commission = free ? 0 : commissionFor(job.price);
    await q.query('UPDATE jobs SET commission = $2 WHERE id = $1', [job.id, commission]);
    await q.query(
      `UPDATE provider_profiles SET balance = balance - $2, jobs_done = jobs_done + 1,
         bonus_free_jobs = bonus_free_jobs - $3 WHERE user_id = $1`,
      [job.provider_id, commission, bonus ? 1 : 0],
    );
    await q.query(
      `INSERT INTO wallet_tx (provider_id, amount, kind, job_id) VALUES ($1, $2, $3, $4)`,
      [job.provider_id, -commission, free ? 'free_commission' : 'commission', job.id],
    );
  }
  await notify(q, job.provider_id, 'job_completed', job.id);
  await notify(q, job.client_id, 'review_request', job.id);
  await rewardReferrer(q, job.client_id);
  await rewardReferrer(q, job.provider_id);
}

/**
 * Parrainage : à la première mission terminée d'un filleul, son parrain est prévenu.
 * S'il est artisan, il gagne une mission sans commission.
 */
async function rewardReferrer(q: Queryable, userId: number): Promise<void> {
  const [u] = await q.query<{ referred_by: number | null; done: number }>(
    `SELECT referred_by,
            (SELECT count(*)::int FROM jobs WHERE status = 'completed' AND (client_id = $1 OR provider_id = $1)) AS done
     FROM users WHERE id = $1`,
    [userId],
  );
  if (!u?.referred_by || u.done !== 1) return;
  const rewarded = await q.query(
    'UPDATE provider_profiles SET bonus_free_jobs = bonus_free_jobs + 1 WHERE user_id = $1 RETURNING user_id',
    [u.referred_by],
  );
  await notify(q, u.referred_by, rewarded.length ? 'referral_reward' : 'referral_first_job', null);
}

/** Annule l'effet d'une clôture : rembourse la commission. À appeler dans une transaction. */
export async function refundCommission(
  q: Queryable,
  job: { id: number; provider_id: number; commission: number | null },
): Promise<void> {
  if (job.commission === null) return;
  await q.query(
    'UPDATE provider_profiles SET balance = balance + $2, jobs_done = GREATEST(jobs_done - 1, 0) WHERE user_id = $1',
    [job.provider_id, job.commission],
  );
  if (job.commission > 0) {
    await q.query(`INSERT INTO wallet_tx (provider_id, amount, kind, job_id) VALUES ($1, $2, 'refund', $3)`, [
      job.provider_id,
      job.commission,
      job.id,
    ]);
  }
  await q.query('UPDATE jobs SET commission = NULL WHERE id = $1', [job.id]);
}

/**
 * Tâche de fond :
 * - valide les missions terminées que le client n'a pas confirmées à temps ;
 * - fait expirer les demandes restées sans réservation ;
 * - rappelle les rendez-vous des prochaines 24 heures.
 */
export async function runSweep(db: Db): Promise<{ confirmed: number; expired: number; reminded: number }> {
  const pending = await db.query<any>(
    `SELECT id, client_id, provider_id, price, commission FROM jobs
     WHERE status = 'done_pending' AND done_at < now() - ($1 || ' hours')::interval`,
    [String(config.autoConfirmHours)],
  );
  let confirmed = 0;
  for (const job of pending) {
    await db.tx(async (q) => {
      const [fresh] = await q.query<any>(`SELECT status FROM jobs WHERE id = $1 FOR UPDATE`, [job.id]);
      if (fresh?.status !== 'done_pending') return;
      await completeJob(q, job);
      confirmed++;
    });
  }

  const expired = await db.query<{ id: number; client_id: number }>(
    `UPDATE jobs SET status = 'expired'
     WHERE status = 'open'
       AND (created_at < now() - ($1 || ' days')::interval OR scheduled_at < now() - interval '1 day')
     RETURNING id, client_id`,
    [String(config.jobExpiryDays)],
  );
  for (const job of expired) await notify(db, job.client_id, 'job_expired', job.id);

  const soon = await db.query<{ id: number; client_id: number; provider_id: number }>(
    `UPDATE jobs SET reminder_sent = true
     WHERE status = 'booked' AND NOT reminder_sent
       AND scheduled_at BETWEEN now() AND now() + interval '24 hours'
     RETURNING id, client_id, provider_id`,
  );
  for (const job of soon) {
    await notify(db, job.client_id, 'reminder', job.id);
    await notify(db, job.provider_id, 'reminder', job.id);
  }

  return { confirmed, expired: expired.length, reminded: soon.length };
}
