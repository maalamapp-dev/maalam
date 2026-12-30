// Site public, grille de tarifs et messages au support.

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
let admin: { token: string; id: number };
let pro: { token: string; id: number };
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
async function login(phone: string, name: string) {
  const { devCode } = await ok('POST', '/api/auth/request-code', undefined, { phone });
  const { token, user } = await ok('POST', '/api/auth/verify', undefined, { phone, code: devCode });
  await ok('PATCH', '/api/me', token, { name });
  return { token, id: user.id as number };
}

before(async () => {
  db = await openDb({ memory: true });
  app = await buildApp(db, { rateLimit: false, uploadDir: mkdtempSync(join(tmpdir(), 'maalam-test-')) });
  admin = await login('0600000000', 'Admin Test');
  const catalog = await ok('GET', '/api/catalog');
  casa = catalog.cities.find((c: any) => c.slug === 'casablanca').id;
  plomberie = catalog.categories.find((c: any) => c.slug === 'plomberie').id;
  // Un nom commercial piégé : il doit s'afficher comme du texte, jamais comme du code.
  pro = await login('0655000001', 'Rachid Bennani');
  await ok('PUT', '/api/provider/profile', pro.token, {
    bio: 'Plombier à Casablanca depuis quinze ans, </script><script>alert(1)</script>',
    cityId: casa,
    yearsExperience: 15,
    categoryIds: [plomberie],
    businessName: '<b>Atlas</b> Plomberie',
    priceMin: 100,
    priceMax: 500,
  });
});
after(async () => {
  await app.close();
  await db.close();
});

test('site : un profil non validé reste invisible', async () => {
  assert.equal((await call('GET', `/artisan/${pro.id}`)).status, 404);
  assert.ok(!(await ok('GET', '/artisans/casablanca/plomberie')).includes('Atlas'));
  await ok('POST', `/api/admin/providers/${pro.id}/decision`, admin.token, { approve: true });
});

test('site : accueil en français et en arabe, sans connexion', async () => {
  const fr = await ok('GET', '/');
  assert.match(fr, /<html lang="fr" dir="ltr">/);
  assert.ok(fr.includes('Plomberie') && fr.includes('Casablanca'));
  assert.ok(fr.includes('/artisans/maroc/plomberie'));
  assert.ok(fr.includes('hreflang="ar"'));
  const ar = await ok('GET', '/ar');
  assert.match(ar, /<html lang="ar" dir="rtl">/);
  assert.ok(ar.includes('/ar/artisans/maroc/plomberie'));
  assert.equal((await call('GET', '/site.css')).headers['content-type'], 'text/css; charset=utf-8');
});

test('site : annuaire par ville et métier, recherche, pages inconnues', async () => {
  const page = await ok('GET', '/artisans/casablanca/plomberie');
  assert.ok(page.includes('Plomberie à Casablanca'));
  assert.ok(page.includes(`/artisan/${pro.id}`));
  assert.ok(page.includes('&lt;b&gt;Atlas&lt;/b&gt; Plomberie'), 'le nom est échappé');
  assert.ok(!page.includes('<b>Atlas'));
  assert.ok(!(await ok('GET', '/artisans/rabat/plomberie')).includes(`/artisan/${pro.id}`));

  const redirect = await call('GET', '/recherche?metier=plomberie&ville=casablanca');
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.location, '/artisans/casablanca/plomberie');
  assert.equal((await call('GET', '/ar/recherche?metier=%3Cx%3E')).headers.location, '/ar/artisans/maroc');

  assert.equal((await call('GET', '/artisans/atlantide')).status, 404);
  assert.equal((await call('GET', '/artisan/999999')).status, 404);
  assert.equal((await call('GET', '/artisan/abc')).status, 404);
});

test('site : profil public sans coordonnées, tarifs, données structurées sûres', async () => {
  await ok('PUT', '/api/provider/prices', pro.token, {
    items: [{ label: 'Débouchage évier', price: 150 }, { label: 'Pose de robinet', price: 200 }],
  });
  assert.equal((await call('PUT', '/api/provider/prices', pro.token, { items: [{ label: 'x', price: 0 }] })).status, 400);

  const page = await ok('GET', `/artisan/${pro.id}`);
  assert.ok(page.includes('Débouchage évier') && page.includes('150 DH'));
  assert.ok(!page.includes('655000001'), 'aucun téléphone sur le site');
  assert.ok(!page.includes('Bennani'), 'le nom de famille reste privé');
  assert.ok(!page.includes('<script>alert(1)</script>'), 'la présentation ne peut pas injecter de code');
  assert.ok(page.includes('"@type":"LocalBusiness"'));

  // Les mêmes tarifs dans l'application, et la grille se remplace en entier.
  const client = await login('0655000002', 'Client Site');
  assert.equal((await ok('GET', `/api/providers/${pro.id}`, client.token)).prices.length, 2);
  await ok('PUT', '/api/provider/prices', pro.token, { items: [{ label: 'Chauffe-eau', price: 400 }] });
  assert.deepEqual((await ok('GET', '/api/provider/profile', pro.token)).profile.prices, [{ label: 'Chauffe-eau', price: 400 }]);
});

test('site : pages artisan et aide, robots, plan du site', async () => {
  assert.ok((await ok('GET', '/devenir-artisan')).includes('15 %'));
  assert.ok((await ok('GET', '/ar/aide')).includes('<details>'));
  const robots = await ok('GET', '/robots.txt');
  assert.ok(robots.includes('Disallow: /admin/') && robots.includes('/sitemap.xml'));
  const sitemap = await ok('GET', '/sitemap.xml');
  assert.ok(sitemap.includes(`/artisan/${pro.id}</loc>`));
  assert.ok(sitemap.includes('/artisans/casablanca/plomberie</loc>'));
  assert.ok(!sitemap.includes('/artisans/rabat/plomberie</loc>'), 'pas de page vide dans le plan');
  assert.ok(sitemap.includes('/ar/artisans/casablanca</loc>'));
});

test('support : message à l’équipe, réponse, alerte', async () => {
  const client = await login('0655000003', 'Client Aide');
  assert.equal((await call('POST', '/api/support', client.token, { body: 'court' })).status, 400);
  assert.equal((await call('POST', '/api/support', client.token, { body: 'Je cite une mission qui n’est pas à moi.', jobId: 9999 })).status, 400);
  const { id } = await ok('POST', '/api/support', client.token, { topic: 'payment', body: 'Comment payer l’artisan ?' });

  assert.equal((await call('GET', '/api/admin/support', client.token)).status, 403);
  const inbox = await ok('GET', '/api/admin/support', admin.token);
  assert.equal(inbox[0].id, id);
  assert.equal(inbox[0].name, 'Client Aide');
  await ok('POST', `/api/admin/support/${id}/answer`, admin.token, { answer: 'En espèces, après le travail.' });

  const mine = await ok('GET', '/api/support', client.token);
  assert.equal(mine[0].answer, 'En espèces, après le travail.');
  assert.equal(mine[0].handled, true);
  const alerts = await ok('GET', '/api/notifications', client.token);
  assert.ok(alerts.items.some((n: any) => n.kind === 'support_answer'));
});
