// Parcours complet sur une base en mémoire : de l'inscription à l'avis,
// puis les cas limites (droits, annulation, litige, validation automatique).

import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { commissionFor, config } from '../src/config.ts';
import { openDb, type Db } from '../src/db.ts';
import { runSweep } from '../src/lifecycle.ts';
import { maskContacts, normalizePhone } from '../src/util.ts';

let db: Db;
let app: FastifyInstance;

before(async () => {
  db = await openDb({ memory: true });
  app = await buildApp(db, { rateLimit: false, uploadDir: mkdtempSync(join(tmpdir(), 'maalam-test-')) });
});
after(async () => {
  await app.close();
  await db.close();
});

type Res = { status: number; body: any };
async function call(method: string, url: string, token?: string, body?: unknown): Promise<Res> {
  const res = await app.inject({
    method: method as any,
    url,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    payload: body as any,
  });
  return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : null };
}
async function ok(method: string, url: string, token?: string, body?: unknown): Promise<any> {
  const res = await call(method, url, token, body);
  assert.equal(res.status, 200, `${method} ${url} → ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
}

async function login(phone: string, name: string): Promise<{ token: string; id: number }> {
  const { devCode } = await ok('POST', '/api/auth/request-code', undefined, { phone });
  const { token, user } = await ok('POST', '/api/auth/verify', undefined, { phone, code: devCode });
  await ok('PATCH', '/api/me', token, { name });
  return { token, id: user.id };
}

const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString();
let catalog: any;
let casa: number;
let plomberie: number;

async function newProvider(phone: string, name: string, admin: string, opts: { cityId?: number } = {}) {
  const p = await login(phone, name);
  await ok('PUT', '/api/provider/profile', p.token, {
    bio: 'Plombier depuis dix ans, travail soigné et ponctuel.',
    cityId: opts.cityId ?? casa,
    yearsExperience: 10,
    categoryIds: [plomberie],
  });
  await ok('POST', `/api/admin/providers/${p.id}/decision`, admin, { approve: true });
  return p;
}

async function newJob(token: string, extra: Record<string, unknown> = {}) {
  const { id } = await ok('POST', '/api/jobs', token, {
    categoryId: plomberie,
    title: 'Fuite sous évier',
    description: 'Le siphon goutte depuis hier.',
    cityId: casa,
    district: 'Maârif',
    address: '12 rue des Tests, 3e étage',
    scheduledAt: tomorrow(),
    budget: 200,
    ...extra,
  });
  return id as number;
}

test('normalisation des numéros marocains', () => {
  assert.equal(normalizePhone('06 12 34 56 78'), '+212612345678');
  assert.equal(normalizePhone('+212712345678'), '+212712345678');
  assert.equal(normalizePhone('00212 612-345-678'), '+212612345678');
  assert.equal(normalizePhone('0812345678'), null);
  assert.equal(normalizePhone('12345'), null);
});

test('les coordonnées sont masquées dans les messages', () => {
  assert.equal(maskContacts('appelez-moi au 06 12 34 56 78 svp'), 'appelez-moi au ••• svp');
  assert.equal(maskContacts('mon mail: ali.b@example.com'), 'mon mail: •••');
  assert.equal(maskContacts('je viens à 10h pour 200 DH'), 'je viens à 10h pour 200 DH');
});

test('catalogue : villes, quartiers et métiers', async () => {
  catalog = await ok('GET', '/api/catalog');
  assert.equal(catalog.categories.length, 19);
  assert.ok(catalog.cities[0].areas.length > 0);
  assert.ok(catalog.categories.every((c: any) => c.services.length >= 2 && c.name_ar));
  casa = catalog.cities.find((c: any) => c.slug === 'casablanca').id;
  plomberie = catalog.categories.find((c: any) => c.slug === 'plomberie').id;
});

test('connexion : mauvais code refusé, bon code accepté, accès protégé', async () => {
  const phone = '0611111111';
  const { devCode } = await ok('POST', '/api/auth/request-code', undefined, { phone });
  const wrong = devCode === '000000' ? '000001' : '000000';
  assert.equal((await call('POST', '/api/auth/verify', undefined, { phone, code: wrong })).body.error, 'invalid_code');
  const { token } = await ok('POST', '/api/auth/verify', undefined, { phone, code: devCode });
  assert.equal((await ok('GET', '/api/me', token)).phone, '+212611111111');
  // Un code ne sert qu'une fois.
  assert.equal((await call('POST', '/api/auth/verify', undefined, { phone, code: devCode })).status, 400);
  assert.equal((await call('GET', '/api/me')).status, 401);
  assert.equal((await call('POST', '/api/auth/request-code', undefined, { phone: '123' })).body.error, 'invalid_phone');
});

test('parcours complet : demande, offres, réservation, mission, avis, commission', async () => {
  const admin = await login('0600000000', 'Admin Test');
  const client = await login('0622222222', 'Salma Client');
  const hassan = await login('0633333333', 'Hassan Plombier');
  const karim = await newProvider('0644444444', 'Karim Plombier', admin.token);

  // Un client ordinaire n'a pas accès à l'administration.
  assert.equal((await call('GET', '/api/admin/stats', client.token)).status, 403);

  // Hassan crée son profil : en attente, il ne voit pas encore les demandes.
  const { profile } = await ok('PUT', '/api/provider/profile', hassan.token, {
    bio: 'Plombier depuis dix ans, travail soigné et ponctuel.',
    cityId: casa,
    yearsExperience: 10,
    categoryIds: [plomberie],
  });
  assert.equal(profile.status, 'pending');
  assert.equal((await call('GET', '/api/provider/feed', hassan.token)).body.error, 'provider_not_approved');
  const pending = await ok('GET', '/api/admin/providers?status=pending', admin.token);
  assert.ok(pending.some((p: any) => p.id === hassan.id));
  await ok('POST', `/api/admin/providers/${hassan.id}/decision`, admin.token, { approve: true });

  // Le client publie : les deux prestataires de la ville sont alertés.
  const { id: jobId, notifiedProviders } = await ok('POST', '/api/jobs', client.token, {
    categoryId: plomberie,
    title: 'Fuite sous évier',
    cityId: casa,
    district: 'Maârif',
    address: '12 rue des Tests, 3e étage',
    scheduledAt: tomorrow(),
    budget: 200,
  });
  assert.equal(notifiedProviders, 2);

  // Avant réservation : ni adresse, ni téléphone, prénom seulement.
  const feed = await ok('GET', '/api/provider/feed', hassan.token);
  assert.equal(feed.length, 1);
  assert.equal(feed[0].client_name, 'Salma');
  const preview = await ok('GET', `/api/jobs/${jobId}`, hassan.token);
  assert.equal(preview.address, '');
  assert.equal(preview.client_phone, null);
  assert.equal(preview.role, 'candidate');

  // Le client ne peut pas postuler à sa propre demande.
  assert.equal((await call('POST', `/api/jobs/${jobId}/offers`, client.token, { price: 100 })).status, 403);

  const { id: offerH } = await ok('POST', `/api/jobs/${jobId}/offers`, hassan.token, {
    price: 180,
    message: 'Disponible demain, appelez le 0633333333',
  });
  const { id: offerK } = await ok('POST', `/api/jobs/${jobId}/offers`, karim.token, { price: 220 });

  // Le client voit les deux offres ; chaque prestataire ne voit que la sienne.
  const seenByClient = await ok('GET', `/api/jobs/${jobId}`, client.token);
  assert.equal(seenByClient.offers.length, 2);
  assert.ok(!seenByClient.offers[0].message.includes('0633333333'), 'numéro masqué dans le message');
  assert.equal((await ok('GET', `/api/jobs/${jobId}`, karim.token)).offers.length, 1);

  // Messagerie : coordonnées masquées avant réservation, et fermée aux tiers.
  await ok('POST', `/api/offers/${offerH}/messages`, client.token, { body: 'Mon numéro : 06 22 22 22 22' });
  let thread = await ok('GET', `/api/offers/${offerH}/messages`, hassan.token);
  assert.equal(thread.messages[0].body, 'Mon numéro : •••');
  assert.equal((await call('GET', `/api/offers/${offerH}/messages`, karim.token)).status, 403);

  // Seul le client peut accepter une offre.
  assert.equal((await call('POST', `/api/offers/${offerH}/accept`, karim.token)).status, 403);
  await ok('POST', `/api/offers/${offerH}/accept`, client.token);
  assert.equal((await call('POST', `/api/offers/${offerK}/accept`, client.token)).body.error, 'job_not_open');

  // Après réservation : le prestataire retenu voit l'adresse et le téléphone, l'autre non.
  const booked = await ok('GET', `/api/jobs/${jobId}`, hassan.token);
  assert.equal(booked.status, 'booked');
  assert.equal(booked.address, '12 rue des Tests, 3e étage');
  assert.equal(booked.client_phone, '+212622222222');
  const loser = await ok('GET', `/api/jobs/${jobId}`, karim.token);
  assert.equal(loser.offers[0].status, 'rejected');
  assert.equal(loser.address, '');
  await ok('POST', `/api/offers/${offerH}/messages`, client.token, { body: 'Code porte 1234, tel 0622222222' });
  thread = await ok('GET', `/api/offers/${offerH}/messages`, hassan.token);
  assert.equal(thread.messages.at(-1).body, 'Code porte 1234, tel 0622222222');

  // Les étapes se suivent dans l'ordre.
  assert.equal(
    (await call('POST', `/api/jobs/${jobId}/status`, hassan.token, { status: 'done_pending' })).body.error,
    'bad_transition',
  );
  assert.equal((await call('POST', `/api/jobs/${jobId}/status`, karim.token, { status: 'on_the_way' })).status, 403);
  for (const status of ['on_the_way', 'in_progress', 'done_pending']) {
    await ok('POST', `/api/jobs/${jobId}/status`, hassan.token, { status });
  }
  // Pas d'avis avant la fin.
  assert.equal((await call('POST', `/api/jobs/${jobId}/review`, client.token, { rating: 5 })).body.error, 'not_completed');
  assert.equal((await call('POST', `/api/jobs/${jobId}/confirm`, hassan.token)).status, 403);
  await ok('POST', `/api/jobs/${jobId}/confirm`, client.token);

  // Les premières missions sont sans commission.
  let wallet = await ok('GET', '/api/provider/wallet', hassan.token);
  assert.equal(wallet.balance, 0);
  assert.equal(wallet.freeJobsLeft, config.freeJobs - 1);
  assert.equal(wallet.transactions[0].kind, 'free_commission');

  // Avis croisés, une seule fois chacun.
  await ok('POST', `/api/jobs/${jobId}/review`, client.token, { rating: 5, comment: 'Rapide et propre.' });
  await ok('POST', `/api/jobs/${jobId}/review`, hassan.token, { rating: 4 });
  assert.equal((await call('POST', `/api/jobs/${jobId}/review`, client.token, { rating: 1 })).body.error, 'already_reviewed');
  const pub = await ok('GET', `/api/providers/${hassan.id}`, client.token);
  assert.equal(pub.rating, 5);
  assert.equal(pub.jobs_done, 1);
  assert.equal(pub.reviews[0].author, 'Salma');
  assert.equal((await ok('GET', `/api/jobs/${jobId}`, hassan.token)).client_rating, 4);

  // Une fois les missions offertes épuisées : il faut du solde, puis la commission est prélevée.
  await db.query('UPDATE provider_profiles SET jobs_done = $2 WHERE user_id = $1', [hassan.id, config.freeJobs]);
  const job2 = await newJob(client.token);
  const refused = await call('POST', `/api/jobs/${job2}/offers`, hassan.token, { price: 200 });
  assert.equal(refused.body.error, 'insufficient_balance');
  await ok('POST', `/api/admin/providers/${hassan.id}/credit`, admin.token, { amount: 100, note: 'Espèces' });
  const { id: offer2 } = await ok('POST', `/api/jobs/${job2}/offers`, hassan.token, { price: 200 });
  await ok('POST', `/api/offers/${offer2}/accept`, client.token);
  await ok('POST', `/api/jobs/${job2}/status`, hassan.token, { status: 'in_progress' });
  await ok('POST', `/api/jobs/${job2}/confirm`, client.token);
  wallet = await ok('GET', '/api/provider/wallet', hassan.token);
  assert.equal(commissionFor(200), 30);
  assert.equal(wallet.balance, 70);

  // Litige après la fin : l'administrateur annule, la commission est remboursée.
  await ok('POST', `/api/jobs/${job2}/dispute`, client.token, { reason: 'La fuite est revenue le lendemain.' });
  assert.equal((await ok('GET', `/api/jobs/${job2}`, client.token)).status, 'disputed');
  const disputes = await ok('GET', '/api/admin/disputes', admin.token);
  await ok('POST', `/api/admin/disputes/${disputes[0].id}/resolve`, admin.token, {
    outcome: 'cancel',
    resolution: 'Prestation non conforme, mission annulée.',
  });
  assert.equal((await ok('GET', `/api/jobs/${job2}`, client.token)).status, 'cancelled');
  assert.equal((await ok('GET', '/api/provider/wallet', hassan.token)).balance, 100);

  const stats = await ok('GET', '/api/admin/stats', admin.token);
  assert.equal(stats.jobs_completed, 1);
  assert.equal(stats.disputes_open, 0);

  const notes = await ok('GET', '/api/notifications', hassan.token);
  const kinds = notes.items.map((n: any) => n.kind);
  for (const k of ['provider_approved', 'new_job', 'offer_accepted', 'job_completed', 'new_review', 'wallet_topup']) {
    assert.ok(kinds.includes(k), `notification ${k} attendue`);
  }
});

test('annulation par le prestataire : la demande est rouverte', async () => {
  const admin = await login('0600000000', 'Admin Test');
  const client = await login('0655555551', 'Nadia Client');
  const a = await newProvider('0655555552', 'Amine A', admin.token);
  const b = await newProvider('0655555553', 'Bilal B', admin.token);
  const jobId = await newJob(client.token);
  const { id: offerA } = await ok('POST', `/api/jobs/${jobId}/offers`, a.token, { price: 150 });
  await ok('POST', `/api/jobs/${jobId}/offers`, b.token, { price: 160 });
  await ok('POST', `/api/offers/${offerA}/accept`, client.token);

  assert.equal((await ok('POST', `/api/jobs/${jobId}/cancel`, a.token)).status, 'open');
  const job = await ok('GET', `/api/jobs/${jobId}`, client.token);
  assert.equal(job.status, 'open');
  assert.equal(job.provider_id, null);
  assert.deepEqual(job.offers.map((o: any) => o.status).sort(), ['pending', 'withdrawn']);
  // Le prestataire qui a annulé ne garde pas l'accès à l'adresse.
  assert.equal((await ok('GET', `/api/jobs/${jobId}`, a.token)).address, '');

  // Annulation par le client : définitive, et plus aucune offre possible.
  await ok('POST', `/api/jobs/${jobId}/cancel`, client.token);
  assert.equal((await call('POST', `/api/jobs/${jobId}/offers`, b.token, { price: 100 })).body.error, 'job_not_open');
});

test('un prestataire ne postule que dans sa ville et ses catégories', async () => {
  const admin = await login('0600000000', 'Admin Test');
  const client = await login('0666666661', 'Omar Client');
  const rabat = catalog.cities.find((c: any) => c.slug === 'rabat').id;
  const p = await newProvider('0666666662', 'Rachid Rabat', admin.token, { cityId: rabat });
  const jobCasa = await newJob(client.token);
  assert.equal((await ok('GET', '/api/provider/feed', p.token)).length, 0);
  assert.equal((await call('POST', `/api/jobs/${jobCasa}/offers`, p.token, { price: 100 })).body.error, 'wrong_city');

  const menage = catalog.categories.find((c: any) => c.slug === 'menage').id;
  const jobMenage = await newJob(client.token, { categoryId: menage, cityId: rabat, title: 'Ménage ponctuel' });
  assert.equal((await call('POST', `/api/jobs/${jobMenage}/offers`, p.token, { price: 100 })).body.error, 'wrong_category');
});

test('compte suspendu : accès refusé', async () => {
  const admin = await login('0600000000', 'Admin Test');
  const u = await login('0677777771', 'Compte Suspendu');
  await ok('POST', `/api/admin/users/${u.id}/suspend`, admin.token, { suspended: true });
  assert.equal((await call('GET', '/api/me', u.token)).body.error, 'suspended');
});

test('tâche de fond : validation automatique et expiration', async () => {
  const admin = await login('0600000000', 'Admin Test');
  const client = await login('0688888881', 'Imane Client');
  const p = await newProvider('0688888882', 'Said Plombier', admin.token);

  const jobId = await newJob(client.token);
  const { id: offerId } = await ok('POST', `/api/jobs/${jobId}/offers`, p.token, { price: 150 });
  await ok('POST', `/api/offers/${offerId}/accept`, client.token);
  await ok('POST', `/api/jobs/${jobId}/status`, p.token, { status: 'in_progress' });
  await ok('POST', `/api/jobs/${jobId}/status`, p.token, { status: 'done_pending' });

  const stale = await newJob(client.token);

  // Rien ne bouge tant que les délais ne sont pas dépassés.
  const idle = await runSweep(db);
  assert.deepEqual([idle.confirmed, idle.expired], [0, 0]);

  await db.query(`UPDATE jobs SET done_at = now() - interval '100 hours' WHERE id = $1`, [jobId]);
  await db.query(`UPDATE jobs SET created_at = now() - interval '30 days' WHERE id = $1`, [stale]);
  const due = await runSweep(db);
  assert.deepEqual([due.confirmed, due.expired], [1, 1]);
  assert.equal((await ok('GET', `/api/jobs/${jobId}`, client.token)).status, 'completed');
  assert.equal((await ok('GET', `/api/jobs/${stale}`, client.token)).status, 'expired');
});
