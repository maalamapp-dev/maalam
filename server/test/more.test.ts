// Contre-proposition, adresses, demandes de recharge, signalements, exports.

import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { openDb, type Db } from '../src/db.ts';

let db: Db;
let app: FastifyInstance;
type Session = { token: string; id: number };
let admin: Session;
let client: Session;
let pro: Session;
let other: Session;
let casa: number;
let plomberie: number;

async function call(method: string, url: string, token?: string, body?: unknown) {
  const res = await app.inject({
    method: method as any,
    url,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    payload: body as any,
  });
  const json = res.headers['content-type']?.toString().includes('json');
  return { status: res.statusCode, body: json && res.body ? JSON.parse(res.body) : res.body, headers: res.headers };
}
async function ok(method: string, url: string, token?: string, body?: unknown): Promise<any> {
  const res = await call(method, url, token, body);
  assert.equal(res.status, 200, `${method} ${url} → ${res.status} ${String(res.body).slice(0, 200)}`);
  return res.body;
}
async function login(phone: string, name: string): Promise<Session> {
  const { devCode } = await ok('POST', '/api/auth/request-code', undefined, { phone });
  const { token, user } = await ok('POST', '/api/auth/verify', undefined, { phone, code: devCode });
  await ok('PATCH', '/api/me', token, { name });
  return { token, id: user.id };
}
async function newJob() {
  const { id } = await ok('POST', '/api/jobs', client.token, {
    categoryId: plomberie,
    title: 'Fuite sous évier',
    description: 'Le siphon fuit depuis hier soir.',
    cityId: casa,
    district: 'Maârif',
    address: '12 rue des Tests',
    scheduledAt: new Date(Date.now() + 2 * 86_400_000).toISOString(),
  });
  return id as number;
}

before(async () => {
  db = await openDb({ memory: true });
  app = await buildApp(db, { rateLimit: false, uploadDir: mkdtempSync(join(tmpdir(), 'maalam-test-')) });
  admin = await login('0600000000', 'Admin Test');
  client = await login('0677000001', 'Client Plus');
  pro = await login('0677000002', 'Artisan Plus');
  other = await login('0677000003', 'Autre Personne');
  const catalog = await ok('GET', '/api/catalog');
  casa = catalog.cities.find((c: any) => c.slug === 'casablanca').id;
  plomberie = catalog.categories.find((c: any) => c.slug === 'plomberie').id;
  await ok('PUT', '/api/provider/profile', pro.token, {
    bio: 'Plombier à Casablanca depuis quinze ans.',
    cityId: casa,
    yearsExperience: 15,
    categoryIds: [plomberie],
  });
  await ok('POST', `/api/admin/providers/${pro.id}/decision`, admin.token, { approve: true });
});
after(async () => {
  await app.close();
  await db.close();
});

test('contre-proposition : le client propose, l’artisan accepte ou refuse', async () => {
  const jobId = await newJob();
  const { id: offerId } = await ok('POST', `/api/jobs/${jobId}/offers`, pro.token, { price: 300 });

  assert.equal((await call('POST', `/api/offers/${offerId}/counter`, other.token, { price: 200 })).status, 403);
  assert.equal((await call('POST', `/api/offers/${offerId}/counter`, client.token, { price: 300 })).status, 400);
  assert.equal((await call('POST', `/api/offers/${offerId}/counter/answer`, pro.token, { accept: true })).status, 409);

  await ok('POST', `/api/offers/${offerId}/counter`, client.token, { price: 250 });
  assert.equal((await ok('GET', `/api/jobs/${jobId}`, pro.token)).offers[0].counter_price, 250);
  assert.equal((await call('POST', `/api/offers/${offerId}/counter/answer`, client.token, { accept: true })).status, 403);

  // Refus : le prix d'origine reste.
  await ok('POST', `/api/offers/${offerId}/counter/answer`, pro.token, { accept: false });
  let offer = (await ok('GET', `/api/jobs/${jobId}`, client.token)).offers[0];
  assert.deepEqual([offer.price, offer.counter_price], [300, null]);

  // Acceptation : le prix de l'offre devient celui proposé, et c'est lui qui est réservé.
  await ok('POST', `/api/offers/${offerId}/counter`, client.token, { price: 260 });
  await ok('POST', `/api/offers/${offerId}/counter/answer`, pro.token, { accept: true });
  offer = (await ok('GET', `/api/jobs/${jobId}`, client.token)).offers[0];
  assert.deepEqual([offer.price, offer.counter_price], [260, null]);
  await ok('POST', `/api/offers/${offerId}/accept`, client.token);
  assert.equal((await ok('GET', `/api/jobs/${jobId}`, client.token)).price, 260);
  assert.equal((await call('POST', `/api/offers/${offerId}/counter`, client.token, { price: 100 })).status, 409);

  const kinds = (await ok('GET', '/api/notifications', client.token)).items.map((n: any) => n.kind);
  assert.ok(kinds.includes('counter_accepted') && kinds.includes('counter_refused'));
});

test('contre-proposition : une nouvelle offre de l’artisan l’annule', async () => {
  const jobId = await newJob();
  const { id: offerId } = await ok('POST', `/api/jobs/${jobId}/offers`, pro.token, { price: 400 });
  await ok('POST', `/api/offers/${offerId}/counter`, client.token, { price: 200 });
  await ok('POST', `/api/jobs/${jobId}/offers`, pro.token, { price: 350 });
  const offer = (await ok('GET', `/api/jobs/${jobId}`, client.token)).offers[0];
  assert.deepEqual([offer.price, offer.counter_price], [350, null]);
});

test('adresses : chacun les siennes, dix au plus', async () => {
  const { id } = await ok('POST', '/api/me/addresses', client.token, { label: 'Maison', cityId: casa, district: 'Maârif', address: '12 rue des Tests' });
  assert.equal((await call('POST', '/api/me/addresses', client.token, { label: 'X', cityId: 99999, address: 'Quelque part' })).status, 400);
  assert.equal((await ok('GET', '/api/me/addresses', client.token)).length, 1);
  assert.equal((await ok('GET', '/api/me/addresses', other.token)).length, 0);
  // Une autre personne ne peut pas la supprimer.
  await ok('DELETE', `/api/me/addresses/${id}`, other.token);
  assert.equal((await ok('GET', '/api/me/addresses', client.token)).length, 1);
  for (let i = 0; i < 9; i++) await ok('POST', '/api/me/addresses', client.token, { label: `A${i}`, cityId: casa, address: `Rue ${i}` });
  assert.equal((await call('POST', '/api/me/addresses', client.token, { label: 'Trop', cityId: casa, address: 'Rue 11' })).status, 409);
  await ok('DELETE', `/api/me/addresses/${id}`, client.token);
  assert.equal((await ok('GET', '/api/me/addresses', client.token)).length, 9);
});

test('recharge : une demande à la fois, créditée une seule fois', async () => {
  assert.equal((await call('POST', '/api/provider/topup-requests', other.token, { amount: 200, method: 'cash' })).status, 403);
  assert.equal((await call('POST', '/api/provider/topup-requests', pro.token, { amount: 10, method: 'cash' })).status, 400);
  const { id } = await ok('POST', '/api/provider/topup-requests', pro.token, { amount: 200, method: 'cash' });
  assert.equal((await call('POST', '/api/provider/topup-requests', pro.token, { amount: 100, method: 'transfer' })).status, 409);
  assert.equal((await call('GET', '/api/admin/topups', pro.token)).status, 403);
  assert.equal((await ok('GET', '/api/admin/topups', admin.token))[0].id, id);

  const before = (await ok('GET', '/api/provider/wallet', pro.token)).balance;
  await ok('POST', `/api/admin/topups/${id}/decision`, admin.token, { approve: true });
  assert.equal((await call('POST', `/api/admin/topups/${id}/decision`, admin.token, { approve: true })).status, 409);
  assert.equal((await ok('GET', '/api/provider/wallet', pro.token)).balance, before + 200);
  assert.equal((await ok('GET', '/api/provider/topup-requests', pro.token))[0].status, 'done');

  const second = await ok('POST', '/api/provider/topup-requests', pro.token, { amount: 100, method: 'transfer' });
  await ok('POST', `/api/admin/topups/${second.id}/decision`, admin.token, { approve: false });
  assert.equal((await ok('GET', '/api/provider/wallet', pro.token)).balance, before + 200);
});

test('signalement d’un profil : une fois, visible par l’équipe seulement', async () => {
  assert.equal((await call('POST', `/api/providers/${pro.id}/report`, pro.token, { reason: 'fake' })).status, 400);
  assert.equal((await call('POST', `/api/providers/${other.id}/report`, client.token, { reason: 'fake' })).status, 404);
  await ok('POST', `/api/providers/${pro.id}/report`, client.token, { reason: 'off_platform', detail: 'Demande un paiement avant de venir.' });
  assert.equal((await call('POST', `/api/providers/${pro.id}/report`, client.token, { reason: 'other' })).status, 409);
  assert.equal((await call('GET', '/api/admin/reports', client.token)).status, 403);
  const [report] = await ok('GET', '/api/admin/reports', admin.token);
  assert.deepEqual([report.target_id, report.reason, report.total], [pro.id, 'off_platform', 1]);
  await ok('POST', `/api/admin/reports/${report.id}/handle`, admin.token);
  await ok('POST', `/api/providers/${pro.id}/report`, client.token, { reason: 'other' });
});

test('exports : réservés à l’équipe, sans formule exécutable', async () => {
  await ok('PATCH', '/api/me', other.token, { name: '=HYPERLINK("http://x","clic")' });
  assert.equal((await call('GET', '/api/admin/export/users', client.token)).status, 403);
  assert.equal((await call('GET', '/api/admin/export/secrets', admin.token)).status, 404);
  const res = await call('GET', '/api/admin/export/users', admin.token);
  assert.equal(res.status, 200);
  assert.match(String(res.headers['content-disposition']), /maalam-users\.csv/);
  assert.ok(res.body.includes('"Client Plus"'));
  assert.ok(res.body.includes(`"'=HYPERLINK(""http://x"",""clic"")"`), 'la formule est neutralisée');
  assert.ok((await ok('GET', '/api/admin/export/jobs', admin.token)).includes('Fuite sous évier'));
  assert.ok((await ok('GET', '/api/admin/export/providers', admin.token)).includes('Artisan Plus'));
});

test('suppression du compte : les adresses partent avec', async () => {
  await ok('POST', '/api/me/addresses', other.token, { label: 'Maison', cityId: casa, address: 'Rue du Départ' });
  await ok('DELETE', '/api/me', other.token);
  const rows = await db.query('SELECT 1 FROM addresses WHERE user_id = $1', [other.id]);
  assert.equal(rows.length, 0);
});
