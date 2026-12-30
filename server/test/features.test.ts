// Fonctions ajoutées par la spécification maalam.ma : photos, recherche et classement,
// demandes privées, favoris, justificatifs, agenda, reports, absences, avis détaillés,
// messagerie enrichie, parrainage, administration, données personnelles.

import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { openDb, type Db } from '../src/db.ts';
import { runSweep } from '../src/lifecycle.ts';

let db: Db;
let app: FastifyInstance;
let admin: { token: string; id: number };
let casa: number;
let plomberie: number;

// Plus petite image PNG valide (1 pixel).
const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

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
  assert.equal(res.status, 200, `${method} ${url} → ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
}
async function login(phone: string, name: string) {
  const { devCode } = await ok('POST', '/api/auth/request-code', undefined, { phone });
  const { token, user } = await ok('POST', '/api/auth/verify', undefined, { phone, code: devCode });
  await ok('PATCH', '/api/me', token, { name });
  return { token, id: user.id as number };
}
async function upload(token: string, isPrivate = false): Promise<string> {
  return (await ok('POST', '/api/uploads', token, { data: PNG, private: isPrivate })).id;
}
async function newProvider(phone: string, name: string, extra: Record<string, unknown> = {}) {
  const p = await login(phone, name);
  await ok('PUT', '/api/provider/profile', p.token, {
    bio: 'Plombier depuis dix ans, travail soigné et ponctuel.',
    cityId: casa,
    yearsExperience: 12,
    categoryIds: [plomberie],
    ...extra,
  });
  await ok('POST', `/api/admin/providers/${p.id}/decision`, admin.token, { approve: true });
  return p;
}
const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
async function newJob(token: string, extra: Record<string, unknown> = {}): Promise<number> {
  return (
    await ok('POST', '/api/jobs', token, {
      categoryId: plomberie,
      title: 'Fuite sous évier',
      cityId: casa,
      district: 'Maârif',
      address: '12 rue des Tests',
      scheduledAt: inHours(30),
      ...extra,
    })
  ).id;
}
/** Demande → offre → réservation ; renvoie les identifiants. */
async function booked(clientToken: string, providerToken: string, price = 200, extra: Record<string, unknown> = {}) {
  const jobId = await newJob(clientToken, extra);
  const { id: offerId } = await ok('POST', `/api/jobs/${jobId}/offers`, providerToken, { price });
  await ok('POST', `/api/offers/${offerId}/accept`, clientToken);
  return { jobId, offerId };
}
async function complete(jobId: number, clientToken: string, providerToken: string) {
  await ok('POST', `/api/jobs/${jobId}/status`, providerToken, { status: 'in_progress' });
  await ok('POST', `/api/jobs/${jobId}/confirm`, clientToken);
}

before(async () => {
  db = await openDb({ memory: true });
  app = await buildApp(db, { rateLimit: false, uploadDir: mkdtempSync(join(tmpdir(), 'maalam-test-')) });
  admin = await login('0600000000', 'Admin Test');
  const catalog = await ok('GET', '/api/catalog');
  casa = catalog.cities.find((c: any) => c.slug === 'casablanca').id;
  plomberie = catalog.categories.find((c: any) => c.slug === 'plomberie').id;
});
after(async () => {
  await app.close();
  await db.close();
});

test('fichiers : image acceptée, autre contenu refusé, justificatif protégé', async () => {
  const u = await login('0610000001', 'Photo Test');
  const other = await login('0610000002', 'Autre Test');

  const publicId = await upload(u.token);
  const got = await call('GET', `/api/files/${publicId}`);
  assert.equal(got.status, 200);
  assert.equal(got.headers['content-type'], 'image/png');

  const notImage = Buffer.from('<script>alert(1)</script> ceci est du texte').toString('base64');
  assert.equal((await call('POST', '/api/uploads', u.token, { data: notImage })).body.error, 'file_type');
  assert.equal((await call('POST', '/api/uploads', undefined, { data: PNG })).status, 401);

  const privateId = await upload(u.token, true);
  assert.equal((await call('GET', `/api/files/${privateId}`)).status, 401);
  assert.equal((await call('GET', `/api/files/${privateId}`, other.token)).status, 403);
  assert.equal((await call('GET', `/api/files/${privateId}`, u.token)).status, 200);
  assert.equal((await call('GET', `/api/files/${privateId}`, admin.token)).status, 200);
});

test('recherche : filtres, badges, classement, favoris, vues du profil', async () => {
  const client = await login('0620000001', 'Yasmine Client');
  const good = await newProvider('0620000002', 'Hassan Bon', { businessName: 'Hassan Plomberie', priceMin: 100, priceMax: 400 });
  const plain = await newProvider('0620000003', 'Karim Simple', { yearsExperience: 1, available: false });

  // Hassan envoie sa carte d'identité : validée, elle lui donne le badge « vérifié ».
  const doc = await ok('POST', '/api/provider/documents', good.token, { docType: 'cin', fileId: await upload(good.token, true) });
  assert.equal((await call('POST', '/api/provider/documents', good.token, { docType: 'cin', fileId: await upload(good.token) })).status, 400);
  const pending = await ok('GET', '/api/admin/documents', admin.token);
  assert.ok(pending.some((d: any) => d.id === doc.id));
  await ok('POST', `/api/admin/documents/${doc.id}/decision`, admin.token, { approve: true });

  const all = await ok('GET', `/api/providers?categoryId=${plomberie}&cityId=${casa}`, client.token);
  const h = all.find((p: any) => p.id === good.id);
  const k = all.find((p: any) => p.id === plain.id);
  assert.equal(h.display_name, 'Hassan Plomberie');
  assert.deepEqual(h.badges.sort(), ['experienced', 'verified']);
  assert.equal(k.display_name, 'Karim');
  assert.ok(h.score > k.score, 'le profil vérifié et disponible passe devant');
  assert.ok(all.indexOf(h) < all.indexOf(k));
  assert.equal(h.phone, undefined, 'le téléphone ne sort jamais dans la recherche');

  const verified = await ok('GET', `/api/providers?cityId=${casa}&verified=1`, client.token);
  assert.ok(verified.every((p: any) => p.verified) && verified.some((p: any) => p.id === good.id));
  const available = await ok('GET', `/api/providers?cityId=${casa}&available=1`, client.token);
  assert.ok(!available.some((p: any) => p.id === plain.id));
  assert.ok((await ok('GET', '/api/providers?q=hassan plomb', client.token)).some((p: any) => p.id === good.id));
  assert.equal((await ok('GET', `/api/providers?cityId=${casa}&maxPrice=50`, client.token)).length, 0);

  await ok('PUT', `/api/favorites/${good.id}`, client.token, { on: true });
  const favs = await ok('GET', '/api/providers?favorites=1', client.token);
  assert.deepEqual(favs.map((p: any) => p.id), [good.id]);

  // Premium : bonus plafonné à 5 points.
  await ok('POST', `/api/admin/providers/${plain.id}/flags`, admin.token, { premium: true });
  const after = (await ok('GET', `/api/providers?cityId=${casa}`, client.token)).find((p: any) => p.id === plain.id);
  assert.equal(after.score - k.score, 5);

  const profile = await ok('GET', `/api/providers/${good.id}`, client.token);
  assert.equal(profile.is_favorite, true);
  await ok('GET', `/api/providers/${good.id}`, good.token);
  assert.equal((await ok('GET', '/api/provider/stats', good.token)).views, 1, 'ses propres visites ne comptent pas');
});

test('demande avec photos, urgence, et demande privée à un artisan choisi', async () => {
  const client = await login('0630000001', 'Omar Client');
  const chosen = await newProvider('0630000002', 'Said Choisi');
  const other = await newProvider('0630000003', 'Ali Autre');

  const photo = await upload(client.token);
  const foreign = await upload(chosen.token);
  const jobId = await newJob(client.token, { urgent: true, contactPref: 'whatsapp', photoIds: [photo, foreign], providerIds: [chosen.id] });

  const seen = await ok('GET', `/api/jobs/${jobId}`, chosen.token);
  assert.deepEqual(seen.photos, [photo], "la photo d'un autre compte n'est pas jointe");
  assert.equal(seen.urgent, true);
  assert.equal(seen.invite_only, true);

  assert.ok((await ok('GET', '/api/provider/feed', chosen.token)).some((j: any) => j.id === jobId));
  assert.ok(!(await ok('GET', '/api/provider/feed', other.token)).some((j: any) => j.id === jobId));
  assert.equal((await call('GET', `/api/jobs/${jobId}`, other.token)).status, 403);
  assert.equal((await call('POST', `/api/jobs/${jobId}/offers`, other.token, { price: 100 })).body.error, 'not_invited');

  // L'équipe peut ajouter un artisan à une demande.
  await ok('POST', `/api/admin/jobs/${jobId}/assign`, admin.token, { providerId: other.id });
  await ok('POST', `/api/jobs/${jobId}/offers`, other.token, { price: 100 });

  // Une demande ouverte à tous, écartée par un artisan, disparaît de sa liste.
  const open = await newJob(client.token);
  await ok('POST', `/api/jobs/${open}/decline`, other.token, { reason: 'too_far' });
  assert.ok(!(await ok('GET', '/api/provider/feed', other.token)).some((j: any) => j.id === open));
  assert.ok((await ok('GET', '/api/provider/feed', chosen.token)).some((j: any) => j.id === open));
});

test('messagerie : image, messages lus, messages automatiques', async () => {
  const client = await login('0640000001', 'Lina Client');
  const p = await newProvider('0640000002', 'Brahim Artisan');
  const jobId = await newJob(client.token);
  const { id: offerId } = await ok('POST', `/api/jobs/${jobId}/offers`, p.token, { price: 180 });

  await ok('POST', `/api/offers/${offerId}/messages`, client.token, { image: await upload(client.token) });
  assert.equal((await call('POST', `/api/offers/${offerId}/messages`, client.token, {})).status, 400);
  let thread = await ok('GET', `/api/offers/${offerId}/messages`, client.token);
  assert.equal(thread.messages[0].read, false);
  await ok('GET', `/api/offers/${offerId}/messages`, p.token);
  thread = await ok('GET', `/api/offers/${offerId}/messages`, client.token);
  assert.equal(thread.messages[0].read, true);
  assert.ok(thread.messages[0].image);

  await ok('POST', `/api/offers/${offerId}/accept`, client.token);
  thread = await ok('GET', `/api/offers/${offerId}/messages`, client.token);
  assert.deepEqual(thread.messages.filter((m: any) => m.kind === 'system').map((m: any) => m.body), ['sys_booked']);
});

test('rendez-vous : report accepté, rappel, absence du client et de l’artisan', async () => {
  const client = await login('0650000001', 'Nadia Client');
  const p = await newProvider('0650000002', 'Mehdi Artisan');
  const { jobId } = await booked(client.token, p.token);

  // L'artisan propose un autre créneau ; lui-même ne peut pas l'accepter.
  const later = inHours(50);
  await ok('POST', `/api/jobs/${jobId}/reschedule`, p.token, { scheduledAt: later });
  assert.equal((await call('POST', `/api/jobs/${jobId}/reschedule/answer`, p.token, { accept: true })).status, 403);
  await ok('POST', `/api/jobs/${jobId}/reschedule/answer`, client.token, { accept: true });
  let job = await ok('GET', `/api/jobs/${jobId}`, client.token);
  assert.equal(new Date(job.scheduled_at).toISOString(), later);
  assert.equal(job.proposed_at, null);

  // Rappel : envoyé une seule fois, dans les 24 heures qui précèdent.
  assert.equal((await runSweep(db)).reminded, 0);
  await db.query(`UPDATE jobs SET scheduled_at = now() + interval '3 hours' WHERE id = $1`, [jobId]);
  assert.equal((await runSweep(db)).reminded, 1);
  assert.equal((await runSweep(db)).reminded, 0);

  // Absence : impossible avant l'heure du rendez-vous.
  assert.equal((await call('POST', `/api/jobs/${jobId}/no-show`, p.token)).body.error, 'too_early');
  await db.query(`UPDATE jobs SET scheduled_at = now() - interval '1 hour' WHERE id = $1`, [jobId]);
  await ok('POST', `/api/jobs/${jobId}/no-show`, p.token);
  job = await ok('GET', `/api/jobs/${jobId}`, client.token);
  assert.equal(job.status, 'cancelled');
  assert.equal(job.cancel_reason, 'client_absent');

  // Artisan absent : la demande repart en ligne.
  const second = await booked(client.token, p.token);
  await db.query(`UPDATE jobs SET scheduled_at = now() - interval '1 hour' WHERE id = $1`, [second.jobId]);
  await ok('POST', `/api/jobs/${second.jobId}/no-show`, client.token);
  job = await ok('GET', `/api/jobs/${second.jobId}`, client.token);
  assert.equal(job.status, 'open');
  assert.equal(job.provider_id, null);
});

test('avis détaillé, réponse de l’artisan, signalement', async () => {
  const client = await login('0660000001', 'Sara Client');
  const p = await newProvider('0660000002', 'Younes Artisan');
  const { jobId } = await booked(client.token, p.token);
  await complete(jobId, client.token, p.token);

  await ok('POST', `/api/jobs/${jobId}/review`, client.token, {
    rating: 4, quality: 5, punctuality: 3, communication: 4, value: 4, comment: 'Bon travail.',
  });
  const [review] = await ok('GET', '/api/provider/reviews', p.token);
  assert.equal(review.rating_punctuality, 3);
  assert.equal(review.author, 'Sara');

  assert.equal((await call('POST', `/api/reviews/${review.id}/reply`, client.token, { reply: 'Merci' })).status, 403);
  await ok('POST', `/api/reviews/${review.id}/reply`, p.token, { reply: 'Merci pour votre confiance.' });
  const profile = await ok('GET', `/api/providers/${p.id}`, client.token);
  assert.equal(profile.reviews[0].reply, 'Merci pour votre confiance.');

  await ok('POST', `/api/reviews/${review.id}/report`, p.token, { reason: 'Avis injuste' });
  const moderated = await ok('GET', '/api/admin/reviews', admin.token);
  assert.equal(moderated[0].id, review.id, 'les avis signalés sont en tête');
  assert.equal(moderated[0].reported, true);
});

test('parrainage : le parrain artisan gagne une mission sans commission', async () => {
  const sponsor = await newProvider('0670000001', 'Parrain Artisan');
  const client = await login('0670000002', 'Filleul Client');
  const code = (await ok('GET', '/api/me', sponsor.token)).referral_code;
  assert.match(code, /^M[0-9A-F]{6}$/);

  assert.equal((await call('POST', '/api/me/referral', client.token, { code: 'MZZZZZZ' })).body.error, 'referral_invalid');
  await ok('POST', '/api/me/referral', client.token, { code: code.toLowerCase() });
  assert.equal((await call('POST', '/api/me/referral', client.token, { code })).body.error, 'referral_used');
  assert.equal((await ok('GET', '/api/me', sponsor.token)).referrals, 1);

  const p = await newProvider('0670000003', 'Autre Artisan');
  const before = (await ok('GET', '/api/provider/wallet', sponsor.token)).freeJobsLeft;
  const first = await booked(client.token, p.token);
  await complete(first.jobId, client.token, p.token);
  assert.equal((await ok('GET', '/api/provider/wallet', sponsor.token)).freeJobsLeft, before + 1);
  // Seule la première mission du filleul compte.
  const second = await booked(client.token, p.token);
  await complete(second.jobId, client.token, p.token);
  assert.equal((await ok('GET', '/api/provider/wallet', sponsor.token)).freeJobsLeft, before + 1);
});

test('artisan : galerie, agenda, tableau de bord', async () => {
  const client = await login('0680000001', 'Hind Client');
  const p = await newProvider('0680000002', 'Driss Artisan');

  const photo = await ok('POST', '/api/provider/photos', p.token, { fileId: await upload(p.token) });
  assert.equal((await ok('GET', `/api/providers/${p.id}`, client.token)).photos.length, 1);
  await ok('DELETE', `/api/provider/photos/${photo.id}`, p.token);
  assert.equal((await ok('GET', '/api/provider/profile', p.token)).profile.photos.length, 0);

  const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  await ok('PUT', '/api/provider/agenda', p.token, { available: true, unavailable: [day] });
  assert.deepEqual((await ok('GET', '/api/provider/agenda', p.token)).unavailable, [day]);
  assert.ok(!(await ok('GET', `/api/providers?cityId=${casa}&date=${day}`, client.token)).some((x: any) => x.id === p.id));
  assert.ok((await ok('GET', `/api/providers?cityId=${casa}`, client.token)).some((x: any) => x.id === p.id));

  const { jobId } = await booked(client.token, p.token, 300);
  assert.equal((await ok('GET', '/api/provider/agenda', p.token)).bookings.length, 1);
  await complete(jobId, client.token, p.token);
  const stats = await ok('GET', '/api/provider/stats', p.token);
  assert.equal(stats.completed, 1);
  assert.equal(stats.earned, 300);
  assert.equal(stats.acceptanceRate, 100);
  assert.ok(stats.leads >= 1 && stats.offers === 1);
  assert.ok(stats.tips.includes('photo') && stats.tips.includes('documents'));
});

test('administration : catalogue, annonces, indicateurs, journal', async () => {
  const user = await login('0690000001', 'Simple Client');
  assert.equal((await call('GET', '/api/admin/kpis', user.token)).status, 403);

  const { id } = await ok('POST', '/api/admin/categories', admin.token, { nameFr: 'Piscine', nameAr: 'المسابح', icon: 'water', keywords: 'piscine bassin' });
  assert.equal((await call('POST', '/api/admin/categories', admin.token, { nameFr: 'Piscine', nameAr: 'المسابح' })).body.error, 'duplicate');
  let catalog = await ok('GET', '/api/catalog');
  assert.ok(catalog.categories.some((c: any) => c.id === id && c.keywords === 'piscine bassin'));
  await ok('POST', '/api/admin/categories', admin.token, { id, nameFr: 'Piscine', nameAr: 'المسابح', active: false });
  catalog = await ok('GET', '/api/catalog');
  assert.ok(!catalog.categories.some((c: any) => c.id === id));

  await ok('POST', '/api/admin/areas', admin.token, { cityId: casa, nameFr: 'Quartier Test' });
  assert.ok((await ok('GET', '/api/catalog')).cities.find((c: any) => c.id === casa).areas.some((a: any) => a.name_fr === 'Quartier Test'));

  await ok('POST', '/api/admin/announcements', admin.token, { titleFr: 'Bienvenue', audience: 'providers' });
  assert.equal((await ok('GET', '/api/announcements?mode=client', user.token)).length, 0);
  assert.equal((await ok('GET', '/api/announcements?mode=provider', user.token)).length, 1);

  const kpis = await ok('GET', '/api/admin/kpis', admin.token);
  assert.ok(kpis.jobs >= kpis.jobs_with_offer && kpis.jobs_with_offer >= kpis.jobs_completed);
  assert.ok(Array.isArray(kpis.ranking));

  const log = await ok('GET', '/api/admin/audit', admin.token);
  assert.ok(log.some((a: any) => a.target === 'announcements' && a.admin === 'Admin Test'));
  assert.ok(log.every((a: any) => a.action !== 'GET'));
});

test('mes données : export, puis suppression du compte', async () => {
  const client = await login('0611000001', 'Compte Aeffacer');
  const p = await newProvider('0611000002', 'Artisan Stable');
  await ok('PATCH', '/api/me', client.token, { email: 'test@example.com' });
  assert.equal((await call('PATCH', '/api/me', client.token, { email: 'pas-un-email' })).status, 400);

  const { jobId } = await booked(client.token, p.token);
  const data = await ok('GET', '/api/me/export', client.token);
  assert.equal(data.account.email, 'test@example.com');
  assert.equal(data.jobs.length, 1);

  // Impossible avec une mission en cours.
  assert.equal((await call('DELETE', '/api/me', client.token)).body.error, 'active_jobs');
  await ok('POST', `/api/jobs/${jobId}/cancel`, client.token);
  await ok('DELETE', '/api/me', client.token);
  assert.equal((await call('GET', '/api/me', client.token)).body.error, 'suspended');

  // Le numéro est libéré : une nouvelle inscription crée un compte vierge.
  const again = await login('0611000001', 'Nouveau Compte');
  assert.notEqual(again.id, client.id);
  assert.equal((await ok('GET', '/api/jobs/mine', again.token)).length, 0);
});
