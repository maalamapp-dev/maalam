// Espace d'administration de maalam. Page simple, sans outil de construction.
// Toutes les données venant des utilisateurs sont insérées comme texte
// (jamais comme HTML), pour qu'un nom ou un message ne puisse pas injecter de code.

const root = document.getElementById('app');
let token = sessionStorage.getItem('adminToken');
let page = 'dashboard';

// --- Outils ------------------------------------------------------------------

/** Crée un élément. Les enfants de type texte sont insérés tels quels, sans interprétation HTML. */
function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

async function api(method, path, body) {
  const res = await fetch('/api' + path, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (res.status === 401) {
    logout();
    throw new Error('Session expirée.');
  }
  if (!res.ok) throw new Error(data?.message || 'Erreur');
  return data;
}

function logout() {
  token = null;
  sessionStorage.removeItem('adminToken');
  render();
}

const date = (iso) => (iso ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const dh = (n) => (n === null || n === undefined ? '—' : n + ' DH');
const STATUS = {
  open: ['Ouverte', 'info'], booked: ['Réservée', 'info'], on_the_way: ['En route', 'info'],
  in_progress: ['En cours', 'info'], done_pending: ['À confirmer', 'warn'], completed: ['Terminée', 'success'],
  cancelled: ['Annulée', ''], expired: ['Expirée', ''], disputed: ['Litige', 'danger'],
};
const BADGES = { verified: 'Vérifié', top_rated: 'Très bien noté', responsive: 'Répond vite', experienced: 'Expérimenté', premium: 'Premium' };
const DOCS = { cin: 'Carte d’identité', registre: 'Registre de commerce', patente: 'Patente', autre: 'Autre' };
const badge = (text, tone) => h('span', { class: 'badge ' + (tone || '') }, text);
const statusBadge = (s) => badge(...(STATUS[s] || [s, '']));

function table(headers, rows) {
  if (!rows.length) return h('p', { class: 'muted' }, 'Aucun élément.');
  return h('div', { class: 'table-wrap' },
    h('table', {},
      h('thead', {}, h('tr', {}, headers.map((t) => h('th', {}, t)))),
      h('tbody', {}, rows.map((cells) => h('tr', {}, cells.map((c) => h('td', {}, c))))),
    ),
  );
}

/** Lance une action, affiche l'erreur éventuelle, puis recharge la page courante. */
async function act(fn) {
  try {
    await fn();
    await render();
  } catch (e) {
    alert(e.message);
  }
}

// --- Connexion -----------------------------------------------------------------

function renderLogin() {
  let phone = '';
  const box = h('div', { class: 'card login' });
  const error = h('div', {});
  const showError = (e) => error.replaceChildren(h('div', { class: 'error' }, e.message));

  function phoneStep() {
    const input = h('input', { type: 'tel', placeholder: '06 00 00 00 00', autocomplete: 'tel', 'aria-label': 'Numéro de téléphone' });
    const form = h('form', { onsubmit: submit, class: 'card', style: 'border:0;padding:0' },
      h('label', {}, 'Numéro de téléphone', input),
      h('button', { class: 'btn', type: 'submit' }, 'Recevoir le code'),
    );
    async function submit(ev) {
      ev.preventDefault();
      try {
        const res = await api('POST', '/auth/request-code', { phone: input.value });
        phone = res.phone;
        codeStep(res.devCode);
      } catch (e) { showError(e); }
    }
    box.replaceChildren(h('h1', {}, 'maalam · Administration'), form, error);
    input.focus();
  }

  function codeStep(devCode) {
    const input = h('input', { inputmode: 'numeric', maxlength: 6, autocomplete: 'one-time-code', 'aria-label': 'Code reçu par SMS' });
    const form = h('form', { onsubmit: submit, class: 'card', style: 'border:0;padding:0' },
      h('label', {}, 'Code reçu par SMS', input),
      devCode ? h('div', { class: 'notice' }, 'Mode test : le code est ' + devCode) : null,
      h('button', { class: 'btn', type: 'submit' }, 'Se connecter'),
    );
    async function submit(ev) {
      ev.preventDefault();
      try {
        const res = await api('POST', '/auth/verify', { phone, code: input.value });
        if (!res.user.is_admin) throw new Error("Ce numéro n'est pas administrateur.");
        token = res.token;
        sessionStorage.setItem('adminToken', token);
        render();
      } catch (e) { showError(e); }
    }
    error.replaceChildren();
    box.replaceChildren(h('h1', {}, 'maalam · Administration'), form, error);
    input.focus();
  }

  phoneStep();
  root.replaceChildren(box);
}

// --- Pages -----------------------------------------------------------------------

const PAGES = {
  dashboard: ['Tableau de bord', renderDashboard],
  providers: ['Artisans', renderProviders],
  documents: ['Justificatifs', renderDocuments],
  jobs: ['Missions', renderJobs],
  disputes: ['Litiges', renderDisputes],
  users: ['Utilisateurs', renderUsers],
  reviews: ['Avis', renderReviews],
  catalog: ['Catalogue', renderCatalog],
  announcements: ['Annonces', renderAnnouncements],
  support: ['Messages', renderSupport],
  topups: ['Recharges', renderTopups],
  reports: ['Signalements', renderReports],
  audit: ['Journal', renderAudit],
};
const filters = { providers: 'pending', jobs: '', users: '', documents: 'pending' };
const pct = (a, b) => (b ? Math.round((a / b) * 100) + ' %' : '—');

async function renderDashboard() {
  const [s, k] = await Promise.all([api('GET', '/admin/stats'), api('GET', '/admin/kpis')]);
  const funnel = [
    ['Demandes publiées', k.jobs],
    ['Avec au moins une offre', k.jobs_with_offer],
    ['Réservées', k.jobs_booked],
    ['Terminées', k.jobs_completed],
    ['Avec un avis', k.jobs_reviewed],
  ];
  const bar = ([text, value]) =>
    h('div', { class: 'funnel-row' },
      h('div', {}, text),
      h('div', { class: 'funnel-track' }, h('div', { class: 'funnel-bar', style: `width:${k.jobs ? Math.max((value / k.jobs) * 100, 2) : 0}%` })),
      h('div', { class: 'funnel-n' }, `${value} · ${pct(value, k.jobs)}`),
    );
  const stat = (n, l) => h('div', { class: 'card stat' }, h('div', { class: 'n' }, n), h('div', { class: 'l' }, l));
  return [
    h('h1', {}, 'Tableau de bord'),
    h('div', { class: 'grid' },
      stat(s.providers_pending, 'Artisans à valider'),
      stat(s.jobs_without_offer, 'Demandes sans offre depuis 2 h'),
      stat(s.disputes_open, 'Litiges ouverts'),
      stat(s.jobs_open, 'Demandes ouvertes'),
      stat(s.jobs_active, 'Missions en cours'),
      stat(s.jobs_completed, 'Missions terminées'),
      stat(s.jobs_cancelled, 'Missions annulées'),
      stat(s.users, 'Utilisateurs'),
      stat(s.providers_approved, 'Artisans validés'),
      stat(dh(s.volume), 'Montant des missions terminées'),
      stat(dh(s.revenue), 'Commissions perçues'),
      stat(k.documents_pending, 'Justificatifs à vérifier'),
      stat(k.reviews_reported, 'Avis signalés'),
    ),
    exportButtons(),
    h('h2', {}, 'Parcours des demandes'),
    h('div', { class: 'card' }, funnel.map(bar)),
    h('h2', {}, 'Indicateurs'),
    h('div', { class: 'grid' },
      stat(k.response_minutes === null ? '—' : k.response_minutes + ' min', 'Délai moyen avant une offre'),
      stat(pct(k.repeat_clients, k.clients_with_job), 'Clients qui reviennent'),
      stat(pct(k.providers_complete, k.providers_approved), 'Artisans au profil complet'),
      stat(pct(k.providers_active_30, k.providers_approved), 'Artisans actifs sur 30 jours'),
      stat(k.providers_premium, 'Artisans Premium'),
      stat(k.referred_users, 'Inscriptions par parrainage'),
    ),
    h('h2', {}, 'Classement des artisans'),
    h('p', { class: 'muted' }, 'Score sur 100 : note, avis, réactivité, justificatif, profil complet, activité récente. Premium ajoute 5 points au plus.'),
    table(
      ['Rang', 'Artisan', 'Ville', 'Score', 'Note', 'Missions', 'Taux de réponse', 'Annulations', 'Badges'],
      k.ranking.map((p, i) => [
        i + 1,
        h('div', {}, h('div', {}, p.name), h('div', { class: 'muted' }, p.phone)),
        p.city_fr,
        h('strong', {}, p.score),
        p.rating === null ? '—' : `${p.rating.toFixed(1)} (${p.rating_count})`,
        p.jobs_done,
        p.response_rate === null ? '—' : p.response_rate + ' %',
        p.cancellations,
        h('div', { class: 'row' }, p.badges.map((b) => badge(BADGES[b] || b, b === 'verified' ? 'success' : 'info'))),
      ]),
    ),
  ];
}

async function renderProviders() {
  const list = await api('GET', '/admin/providers?status=' + filters.providers);
  const tab = (value, text) =>
    h('button', { class: 'btn ' + (filters.providers === value ? '' : 'secondary'), onclick: () => { filters.providers = value; render(); } }, text);

  const cards = list.map((p) => {
    const actions = h('div', { class: 'row' });
    if (p.status !== 'approved') {
      actions.append(h('button', { class: 'btn', onclick: () => act(() => api('POST', `/admin/providers/${p.id}/decision`, { approve: true })) }, 'Valider'));
    }
    if (p.status !== 'rejected') {
      actions.append(h('button', {
        class: 'btn danger',
        onclick: () => {
          const reason = prompt('Motif du refus (visible par l’artisan) :');
          if (reason) act(() => api('POST', `/admin/providers/${p.id}/decision`, { approve: false, reason }));
        },
      }, 'Refuser'));
    }
    if (p.status === 'approved') {
      actions.append(h('button', {
        class: 'btn secondary',
        onclick: () => {
          const amount = Number(prompt('Montant à ajouter au solde, en DH (négatif pour retirer) :'));
          if (!Number.isInteger(amount) || amount === 0) return;
          const note = prompt('Note (ex. : espèces reçues le 05/01) :') || '';
          act(() => api('POST', `/admin/providers/${p.id}/credit`, { amount, note }));
        },
      }, 'Modifier le solde'));
      actions.append(h('button', {
        class: 'btn secondary',
        onclick: () => act(() => api('POST', `/admin/providers/${p.id}/flags`, { premium: !p.is_premium })),
      }, p.is_premium ? 'Retirer Premium' : 'Passer Premium'));
      actions.append(h('button', {
        class: 'btn secondary',
        onclick: () => act(() => api('POST', `/admin/providers/${p.id}/flags`, { featured: !p.is_featured })),
      }, p.is_featured ? 'Ne plus mettre en avant' : 'Mettre en avant'));
    }
    return h('div', { class: 'card' },
      h('div', { class: 'row spread' },
        h('h2', {}, p.name || '(sans nom)', ' · ', p.phone),
        h('div', { class: 'row' },
          p.suspended ? badge('Suspendu', 'danger') : null,
          p.is_premium ? badge('Premium', 'warn') : null,
          p.is_featured ? badge('Mis en avant', 'warn') : null,
          p.docs_approved ? badge('Vérifié', 'success') : null,
          p.docs_pending ? badge(p.docs_pending + ' justificatif(s) à vérifier', 'danger') : null,
          badge(p.city, 'info')),
      ),
      h('div', { class: 'muted' }, `${p.categories || '—'} · ${p.years_experience} an(s) d’expérience · inscrit le ${date(p.created_at)}`),
      p.business_name ? h('div', {}, h('strong', {}, p.business_name)) : null,
      h('div', {}, p.bio),
      h('div', { class: 'muted' }, [
        p.price_min !== null ? `Tarifs : ${p.price_min}${p.price_max ? ' – ' + p.price_max : ''} DH` : null,
        p.hours ? 'Horaires : ' + p.hours : null,
        p.areas ? 'Quartiers : ' + p.areas : null,
        p.status === 'approved' ? p.views + ' vue(s) du profil' : null,
      ].filter(Boolean).join(' · ')),
      p.status === 'approved'
        ? h('div', { class: 'muted' }, `Solde ${dh(p.balance)} · ${p.jobs_done} mission(s) · note ${p.rating ?? '—'} (${p.rating_count}) · ${p.cancellations} annulation(s)`)
        : null,
      p.status === 'rejected' ? h('div', { class: 'error' }, 'Refusé : ' + (p.reject_reason || '—')) : null,
      actions,
    );
  });

  return [
    h('h1', {}, 'Artisans'),
    h('div', { class: 'row' }, tab('pending', 'À valider'), tab('approved', 'Validés'), tab('rejected', 'Refusés')),
    cards.length ? cards : h('p', { class: 'muted' }, 'Aucun artisan dans cette liste.'),
  ];
}

async function renderJobs() {
  const list = await api('GET', '/admin/jobs' + (filters.jobs ? '?status=' + filters.jobs : ''));
  const select = h('select', { 'aria-label': 'Filtrer par statut', onchange: (e) => { filters.jobs = e.target.value; render(); } },
    h('option', { value: '' }, 'Tous les statuts'),
    Object.entries(STATUS).map(([v, [text]]) => h('option', { value: v, selected: filters.jobs === v }, text)),
  );
  return [
    h('h1', {}, 'Missions'),
    select,
    table(
      ['N°', 'Mission', 'Client', 'Artisan', 'Date prévue', 'Offres', 'Prix', 'Commission', 'Statut'],
      list.map((j) => [
        j.id,
        h('div', {},
          h('div', {}, j.title, ' ', j.urgent ? badge('Urgent', 'danger') : null, ' ', j.invite_only ? badge('Demande directe', 'warn') : null),
          h('div', { class: 'muted' }, `${j.category} · ${j.district ? j.district + ', ' : ''}${j.city}`),
          j.cancel_reason === 'client_absent' ? h('div', { class: 'muted' }, 'Client absent au rendez-vous') : null,
          j.status === 'open' ? h('button', {
            class: 'btn secondary small',
            onclick: () => {
              const providerId = Number(prompt('Numéro de l’artisan à prévenir pour cette demande (voir Utilisateurs) :'));
              if (Number.isInteger(providerId) && providerId > 0) act(() => api('POST', `/admin/jobs/${j.id}/assign`, { providerId }));
            },
          }, 'Proposer à un artisan') : null),
        h('div', {}, h('div', {}, j.client_name), h('div', { class: 'muted' }, j.client_phone)),
        j.provider_name ? h('div', {}, h('div', {}, j.provider_name), h('div', { class: 'muted' }, j.provider_phone)) : '—',
        date(j.scheduled_at),
        j.offers_count,
        dh(j.price ?? j.budget),
        dh(j.commission),
        statusBadge(j.status),
      ]),
    ),
  ];
}

async function renderDisputes() {
  const list = await api('GET', '/admin/disputes');
  const cards = list.map((d) => {
    const messages = h('div', {});
    const resolution = h('textarea', { placeholder: 'Décision, visible par le client et l’artisan', 'aria-label': 'Décision' });
    const resolve = (outcome) => {
      if (resolution.value.trim().length < 5) return alert('Écrivez la décision.');
      act(() => api('POST', `/admin/disputes/${d.id}/resolve`, { outcome, resolution: resolution.value.trim() }));
    };
    return h('div', { class: 'card' },
      h('div', { class: 'row spread' },
        h('h2', {}, `Mission n° ${d.job_id} · ${d.title}`),
        d.status === 'open' ? badge('Ouvert', 'danger') : badge('Résolu', 'success'),
      ),
      h('div', { class: 'muted' },
        `Ouvert le ${date(d.created_at)} par ${d.opener_name} (${d.opened_by_client ? 'client' : 'artisan'}) · prix ${dh(d.price)} · statut avant litige : ${(STATUS[d.previous_status] || [d.previous_status])[0]}`),
      h('div', {}, d.reason),
      h('div', { class: 'muted' }, `Client : ${d.client_name} ${d.client_phone} · Artisan : ${d.provider_name || '—'} ${d.provider_phone || ''}`),
      h('button', {
        class: 'btn secondary',
        style: 'justify-self:start',
        onclick: async () => {
          const msgs = await api('GET', `/admin/jobs/${d.job_id}/messages`);
          messages.replaceChildren(h('div', { class: 'messages' },
            msgs.length ? msgs.map((m) => h('div', {}, h('strong', {}, m.sender + ' : '), m.body, h('span', { class: 'muted' }, '  ' + date(m.created_at)))) : 'Aucun message.'));
        },
      }, 'Voir les messages'),
      messages,
      d.status === 'open'
        ? [
            resolution,
            h('div', { class: 'row' },
              h('button', { class: 'btn', onclick: () => resolve('complete') }, 'Valider la mission'),
              h('button', { class: 'btn danger', onclick: () => resolve('cancel') }, 'Annuler la mission'),
            ),
            h('div', { class: 'muted' }, 'Valider : la commission reste due. Annuler : la commission est remboursée à l’artisan si elle avait été prélevée.'),
          ]
        : h('div', {}, h('strong', {}, 'Décision : '), d.resolution),
    );
  });
  return [h('h1', {}, 'Litiges'), cards.length ? cards : h('p', { class: 'muted' }, 'Aucun litige.')];
}

async function renderUsers() {
  const list = await api('GET', '/admin/users?q=' + encodeURIComponent(filters.users));
  const search = h('input', { type: 'search', placeholder: 'Nom ou téléphone', value: filters.users, 'aria-label': 'Rechercher un utilisateur' });
  const form = h('form', { class: 'row', onsubmit: (e) => { e.preventDefault(); filters.users = search.value.trim(); render(); } },
    search, h('button', { class: 'btn secondary', type: 'submit' }, 'Rechercher'));
  return [
    h('h1', {}, 'Utilisateurs'),
    form,
    table(
      ['N°', 'Nom', 'Téléphone', 'Rôle', 'Inscrit le', ''],
      list.map((u) => [
        u.id,
        u.name || '(sans nom)',
        u.phone,
        h('div', { class: 'row' },
          u.is_admin ? badge('Admin', 'info') : null,
          u.provider_status ? badge('Artisan ' + ({ pending: 'à valider', approved: 'validé', rejected: 'refusé' }[u.provider_status]), u.provider_status === 'approved' ? 'success' : 'warn') : badge('Client'),
          u.suspended ? badge('Suspendu', 'danger') : null,
        ),
        date(u.created_at),
        u.is_admin ? '' : h('button', {
          class: 'btn ' + (u.suspended ? 'secondary' : 'danger'),
          onclick: () => {
            if (u.suspended || confirm(`Suspendre ${u.name || u.phone} ?`)) {
              act(() => api('POST', `/admin/users/${u.id}/suspend`, { suspended: !u.suspended }));
            }
          },
        }, u.suspended ? 'Réactiver' : 'Suspendre'),
      ]),
    ),
  ];
}

async function renderReviews() {
  const list = await api('GET', '/admin/reviews');
  return [
    h('h1', {}, 'Avis'),
    table(
      ['Date', 'Auteur', 'Pour', 'Note', 'Commentaire', ''],
      list.map((r) => [
        date(r.created_at),
        r.author,
        `${r.target} (${r.target_role === 'provider' ? 'artisan' : 'client'})`,
        r.rating + '/5',
        h('div', {},
          r.comment || '—',
          r.reply ? h('div', { class: 'muted' }, 'Réponse de l’artisan : ' + r.reply) : null,
          r.reported ? h('div', {}, badge('Signalé', 'danger'), ' ', r.report_reason || '') : null,
          r.hidden ? h('div', {}, badge('Masqué', 'warn')) : null),
        h('button', { class: 'btn secondary', onclick: () => act(() => api('POST', `/admin/reviews/${r.id}/hide`, { hidden: !r.hidden })) }, r.hidden ? 'Réafficher' : 'Masquer'),
      ]),
    ),
  ];
}

// --- Justificatifs ---------------------------------------------------------------------

/** Les justificatifs sont privés : l'image est chargée avec le jeton, puis affichée depuis la mémoire. */
async function privateImage(fileId) {
  const res = await fetch('/api/files/' + fileId, { headers: { Authorization: 'Bearer ' + token } });
  if (!res.ok) throw new Error('Image introuvable.');
  return URL.createObjectURL(await res.blob());
}

async function renderDocuments() {
  const list = await api('GET', '/admin/documents?status=' + filters.documents);
  const tab = (value, text) =>
    h('button', { class: 'btn ' + (filters.documents === value ? '' : 'secondary'), onclick: () => { filters.documents = value; render(); } }, text);
  const cards = list.map((d) => {
    const preview = h('div', {});
    return h('div', { class: 'card' },
      h('div', { class: 'row spread' },
        h('h2', {}, DOCS[d.doc_type] || d.doc_type, ' · ', d.name || '(sans nom)', ' · ', d.phone),
        h('span', { class: 'muted' }, 'Envoyé le ' + date(d.created_at)),
      ),
      h('button', {
        class: 'btn secondary',
        style: 'justify-self:start',
        onclick: async () => {
          try {
            preview.replaceChildren(h('img', { class: 'doc', src: await privateImage(d.file_id), alt: 'Justificatif' }));
          } catch (e) { alert(e.message); }
        },
      }, 'Afficher le document'),
      preview,
      d.status === 'pending'
        ? h('div', { class: 'row' },
            h('button', { class: 'btn', onclick: () => act(() => api('POST', `/admin/documents/${d.id}/decision`, { approve: true })) }, 'Valider'),
            h('button', { class: 'btn danger', onclick: () => act(() => api('POST', `/admin/documents/${d.id}/decision`, { approve: false })) }, 'Refuser'),
          )
        : null,
    );
  });
  return [
    h('h1', {}, 'Justificatifs'),
    h('p', { class: 'muted' }, 'Un justificatif validé donne à l’artisan le badge « Vérifié ».'),
    h('div', { class: 'row' }, tab('pending', 'À vérifier'), tab('approved', 'Validés'), tab('rejected', 'Refusés')),
    cards.length ? cards : h('p', { class: 'muted' }, 'Aucun justificatif dans cette liste.'),
  ];
}

// --- Catalogue : métiers, villes, quartiers ----------------------------------------------

async function renderCatalog() {
  const c = await api('GET', '/admin/catalog');
  const input = (placeholder, value) => h('input', { placeholder, 'aria-label': placeholder, value: value || '' });

  const catRow = (cat) => {
    const fr = input('Nom en français', cat?.name_fr);
    const ar = input('Nom en arabe', cat?.name_ar);
    const icon = input('Icône (ex. : water)', cat?.icon);
    const kw = input('Mots-clés pour la recherche', cat?.keywords);
    const save = (active) => {
      if (fr.value.trim().length < 2 || ar.value.trim().length < 2) return alert('Renseignez le nom dans les deux langues.');
      act(() => api('POST', '/admin/categories', {
        ...(cat ? { id: cat.id } : {}),
        nameFr: fr.value, nameAr: ar.value, icon: icon.value.trim() || 'build', keywords: kw.value, active,
      }));
    };
    return h('div', { class: 'form-row' + (cat && !cat.active ? ' off' : '') },
      fr, ar, icon, kw,
      h('button', { class: 'btn small', onclick: () => save(cat ? cat.active : true) }, cat ? 'Enregistrer' : 'Ajouter'),
      cat ? h('button', { class: 'btn secondary small', onclick: () => save(!cat.active) }, cat.active ? 'Désactiver' : 'Réactiver') : null,
    );
  };

  const cityRow = (city) => {
    const fr = input('Ville en français', city?.name_fr);
    const ar = input('Ville en arabe', city?.name_ar);
    const save = (active) => {
      if (fr.value.trim().length < 2 || ar.value.trim().length < 2) return alert('Renseignez le nom dans les deux langues.');
      act(() => api('POST', '/admin/cities', { ...(city ? { id: city.id } : {}), nameFr: fr.value, nameAr: ar.value, active }));
    };
    const areas = city ? c.areas.filter((a) => a.city_id === city.id) : [];
    const areaFr = input('Nouveau quartier');
    const areaAr = input('En arabe (facultatif)');
    return h('div', { class: 'card' + (city && !city.active ? ' off' : '') },
      h('div', { class: 'form-row' },
        fr, ar,
        h('button', { class: 'btn small', onclick: () => save(city ? city.active : true) }, city ? 'Enregistrer' : 'Ajouter la ville'),
        city ? h('button', { class: 'btn secondary small', onclick: () => save(!city.active) }, city.active ? 'Désactiver' : 'Réactiver') : null,
      ),
      city ? h('div', { class: 'muted' }, 'Quartiers : ' + (areas.map((a) => a.name_fr).join(', ') || 'aucun')) : null,
      city ? h('div', { class: 'form-row' },
        areaFr, areaAr,
        h('button', {
          class: 'btn secondary small',
          onclick: () => {
            if (areaFr.value.trim().length < 2) return alert('Nom du quartier ?');
            act(() => api('POST', '/admin/areas', { cityId: city.id, nameFr: areaFr.value, nameAr: areaAr.value }));
          },
        }, 'Ajouter le quartier')) : null,
    );
  };

  return [
    h('h1', {}, 'Catalogue'),
    h('h2', {}, 'Métiers'),
    h('p', { class: 'muted' }, 'Les mots-clés servent à proposer le bon métier quand un client décrit son problème. Un métier désactivé n’apparaît plus dans l’application.'),
    h('div', { class: 'card' }, c.categories.map(catRow), h('hr', {}), catRow(null)),
    h('h2', {}, 'Villes et quartiers'),
    c.cities.map(cityRow),
    cityRow(null),
  ];
}

// --- Annonces ------------------------------------------------------------------------------

async function renderAnnouncements() {
  const list = await api('GET', '/admin/announcements');
  const AUDIENCE = { all: 'Tout le monde', clients: 'Clients', providers: 'Artisans' };
  const titleFr = h('input', { placeholder: 'Titre en français', 'aria-label': 'Titre en français', maxlength: 80 });
  const titleAr = h('input', { placeholder: 'Titre en arabe (facultatif)', 'aria-label': 'Titre en arabe', maxlength: 80, dir: 'auto' });
  const bodyFr = h('textarea', { placeholder: 'Texte en français (facultatif)', 'aria-label': 'Texte en français', maxlength: 300 });
  const bodyAr = h('textarea', { placeholder: 'Texte en arabe (facultatif)', 'aria-label': 'Texte en arabe', maxlength: 300, dir: 'auto' });
  const audience = h('select', { 'aria-label': 'Destinataires' }, Object.entries(AUDIENCE).map(([v, text]) => h('option', { value: v }, text)));
  const toBody = (a, active) => ({ id: a.id, titleFr: a.title_fr, titleAr: a.title_ar, bodyFr: a.body_fr, bodyAr: a.body_ar, audience: a.audience, active });
  return [
    h('h1', {}, 'Annonces'),
    h('p', { class: 'muted' }, 'Une annonce active s’affiche en haut de l’accueil de l’application.'),
    h('div', { class: 'card' },
      titleFr, titleAr, bodyFr, bodyAr, audience,
      h('button', {
        class: 'btn',
        style: 'justify-self:start',
        onclick: () => {
          if (titleFr.value.trim().length < 2) return alert('Écrivez un titre.');
          act(() => api('POST', '/admin/announcements', {
            titleFr: titleFr.value, titleAr: titleAr.value, bodyFr: bodyFr.value, bodyAr: bodyAr.value, audience: audience.value,
          }));
        },
      }, 'Publier'),
    ),
    table(
      ['Date', 'Annonce', 'Pour', 'État', ''],
      list.map((a) => [
        date(a.created_at),
        h('div', {}, h('strong', {}, a.title_fr), a.body_fr ? h('div', { class: 'muted' }, a.body_fr) : null),
        AUDIENCE[a.audience],
        a.active ? badge('En ligne', 'success') : badge('Retirée'),
        h('button', { class: 'btn secondary', onclick: () => act(() => api('POST', '/admin/announcements', toBody(a, !a.active))) }, a.active ? 'Retirer' : 'Remettre en ligne'),
      ]),
    ),
  ];
}

// --- Demandes de recharge ------------------------------------------------------------------

async function renderTopups() {
  const list = await api('GET', '/admin/topups');
  const METHOD = { cash: 'Espèces', transfer: 'Virement' };
  const STATE = { pending: ['En attente', 'warn'], done: ['Créditée', 'success'], refused: ['Refusée'] };
  const decide = (t, approve) => {
    const text = approve
      ? 'Confirmer que ' + t.amount + ' DH ont été reçus de ' + t.name + ' ? Son solde sera crédité.'
      : 'Refuser cette demande de ' + t.amount + ' DH ?';
    if (confirm(text)) act(() => api('POST', '/admin/topups/' + t.id + '/decision', { approve }));
  };
  return [
    h('h1', {}, 'Recharges'),
    h('p', { class: 'muted' }, 'Créditez une demande seulement après avoir reçu l’argent.'),
    table(
      ['Date', 'Artisan', 'Montant', 'Versement', 'Solde actuel', 'État', ''],
      list.map((t) => [
        date(t.created_at),
        h('div', {}, h('strong', {}, t.name), h('div', { class: 'muted' }, t.phone)),
        t.amount + ' DH',
        METHOD[t.method] || t.method,
        t.balance + ' DH',
        badge(...STATE[t.status]),
        t.status === 'pending'
          ? h('div', { class: 'row' },
              h('button', { class: 'btn', onclick: () => decide(t, true) }, 'Argent reçu, créditer'),
              h('button', { class: 'btn secondary', onclick: () => decide(t, false) }, 'Refuser'))
          : '',
      ]),
    ),
  ];
}

// --- Profils signalés ----------------------------------------------------------------------

async function renderReports() {
  const list = await api('GET', '/admin/reports');
  const REASON = { fake: 'Faux profil', behavior: 'Comportement', off_platform: 'Paiement demandé à l’avance', other: 'Autre' };
  return [
    h('h1', {}, 'Signalements'),
    h('p', { class: 'muted' }, 'Profils d’artisans signalés par des utilisateurs. Pour suspendre un compte, passez par la page Utilisateurs.'),
    table(
      ['Date', 'Artisan signalé', 'Motif', 'Par', 'État', ''],
      list.map((r) => [
        date(r.created_at),
        h('div', {}, h('strong', {}, r.target_name), h('div', { class: 'muted' }, r.target_phone + ' · ' + r.total + ' signalement(s)'), r.target_suspended ? badge('Suspendu', 'danger') : null),
        h('div', {}, REASON[r.reason] || r.reason, r.detail ? h('div', { class: 'muted' }, r.detail) : null),
        h('div', {}, r.reporter_name, h('div', { class: 'muted' }, r.reporter_phone)),
        r.handled ? badge('Traité') : badge('À traiter', 'warn'),
        r.handled ? '' : h('button', { class: 'btn secondary', onclick: () => act(() => api('POST', '/admin/reports/' + r.id + '/handle')) }, 'Marquer comme traité'),
      ]),
    ),
  ];
}

/** Télécharge un export : la requête porte le jeton, le fichier est ensuite proposé à l'enregistrement. */
async function download(what) {
  const res = await fetch('/api/admin/export/' + what, { headers: { Authorization: 'Bearer ' + token } });
  if (!res.ok) return alert('Export impossible.');
  const a = h('a', { href: URL.createObjectURL(await res.blob()), download: 'maalam-' + what + '.csv' });
  document.body.append(a);
  a.click();
  a.remove();
}

function exportButtons() {
  const item = (what, text) => h('button', { class: 'btn secondary', onclick: () => download(what) }, text);
  return h('div', { class: 'card' },
    h('strong', {}, 'Exporter vers un tableur'),
    h('div', { class: 'muted' }, 'Fichiers CSV. Ils contiennent des numéros de téléphone : ne les partagez pas.'),
    h('div', { class: 'row' }, item('users', 'Utilisateurs'), item('providers', 'Artisans'), item('jobs', 'Missions')));
}

// --- Messages envoyés depuis la page Aide de l'application ---------------------------------

async function renderSupport() {
  const list = await api('GET', '/admin/support');
  const TOPIC = { account: 'Compte', job: 'Mission', payment: 'Paiement', artisan: 'Artisan', other: 'Autre' };
  return [
    h('h1', {}, 'Messages'),
    h('p', { class: 'muted' }, 'Questions envoyées depuis la page Aide. Votre réponse s’affiche dans l’application de la personne.'),
    list.length === 0 ? h('p', { class: 'muted' }, 'Aucun message.') : null,
    ...list.map((m) => {
      const answer = h('textarea', { placeholder: 'Votre réponse', 'aria-label': 'Réponse', maxlength: 2000 });
      return h('div', { class: 'card' },
        h('div', {}, h('strong', {}, m.name || 'Sans nom'), ' · ', m.phone, ' · ', date(m.created_at), ' ', badge(TOPIC[m.topic] || m.topic), m.job_id ? ' Mission n° ' + m.job_id : ''),
        h('div', {}, m.body),
        m.handled
          ? h('div', { class: 'muted' }, h('strong', {}, 'Réponse : '), m.answer)
          : h('div', { style: 'display:grid;gap:8px' },
              answer,
              h('button', {
                class: 'btn',
                style: 'justify-self:start',
                onclick: () => {
                  if (answer.value.trim().length < 2) return alert('Écrivez une réponse.');
                  act(() => api('POST', '/admin/support/' + m.id + '/answer', { answer: answer.value }));
                },
              }, 'Répondre'),
            ),
      );
    }),
  ];
}

// --- Journal des actions de l'équipe ---------------------------------------------------------

async function renderAudit() {
  const list = await api('GET', '/admin/audit');
  return [
    h('h1', {}, 'Journal'),
    h('p', { class: 'muted' }, 'Chaque modification faite depuis cet espace est enregistrée ici.'),
    table(
      ['Date', 'Administrateur', 'Action', 'Détail'],
      list.map((a) => [date(a.created_at), a.admin, `${a.action} ${a.target}`, h('code', {}, a.detail || '')]),
    ),
  ];
}

// --- Rendu ---------------------------------------------------------------------------

async function render() {
  if (!token) return renderLogin();
  const header = h('header', {},
    h('div', { class: 'brand' }, 'maalam'),
    h('nav', {}, Object.entries(PAGES).map(([key, [title]]) =>
      h('button', { 'aria-current': key === page ? 'page' : null, onclick: () => { page = key; render(); } }, title))),
    h('button', { class: 'btn secondary', onclick: logout }, 'Se déconnecter'),
  );
  const main = h('main', {});
  try {
    main.append(...(await PAGES[page][1]()).flat());
  } catch (e) {
    if (!token) return;
    main.append(h('div', { class: 'error' }, e.message));
  }
  root.replaceChildren(header, main);
}

render();
