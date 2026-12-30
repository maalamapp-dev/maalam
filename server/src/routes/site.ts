// Site web public : accueil, annuaire d'artisans par ville et par métier, profils,
// pages « devenir artisan » et « aide », plan du site. Pages HTML produites par le
// serveur, lisibles par les moteurs de recherche, en français (/) et en arabe (/ar).
//
// Toute valeur venant de la base passe par e() avant d'être insérée dans la page.
// Aucun téléphone ni adresse n'apparaît ici : la mise en relation se fait dans l'application.

import { readFileSync } from 'node:fs';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { config } from '../config.ts';
import { PROVIDER_COLUMNS, PROVIDER_FROM, publicProvider } from '../ranking.ts';
import { firstName } from '../util.ts';

type Lang = 'fr' | 'ar';

const e = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const T = {
  fr: {
    brand: 'maalam',
    tagline: 'Trouvez un artisan de confiance près de chez vous',
    heroSub: 'Plombier, électricien, peintre, ménage… Décrivez votre besoin, recevez des offres d’artisans vérifiés et payez une fois le travail terminé.',
    navArtisans: 'Artisans',
    navPro: 'Devenir artisan',
    navHelp: 'Aide',
    post: 'Publier une demande',
    search: 'Rechercher',
    anyTrade: 'Tous les métiers',
    anyCity: 'Tout le Maroc',
    trust1: 'Artisans vérifiés',
    trust1b: 'Chaque profil est contrôlé par notre équipe avant d’être mis en ligne.',
    trust2: 'Paiement après le travail',
    trust2b: 'Vous payez l’artisan directement, en espèces, quand le travail est fait.',
    trust3: 'De vrais avis',
    trust3b: 'Seuls les clients ayant terminé une mission peuvent noter un artisan.',
    trades: 'Tous nos métiers',
    how: 'Comment ça marche',
    how1: 'Décrivez votre besoin',
    how1b: 'En une minute : le service, le lieu, la date. Ajoutez des photos si besoin.',
    how2: 'Recevez des offres',
    how2b: 'Les artisans de votre ville vous proposent leur prix. Comparez notes et expérience.',
    how3: 'Choisissez et payez après',
    how3b: 'Réservez l’artisan qui vous convient. Vous le payez une fois le travail terminé.',
    top: 'Artisans recommandés',
    seeAll: 'Voir tous les artisans',
    cities: 'Nos villes',
    proTitle: 'Vous êtes artisan ?',
    proSub: 'Recevez des demandes de clients dans votre ville. Inscription gratuite, {n} premières missions sans commission.',
    proCta: 'Créer mon profil artisan',
    faq: 'Questions fréquentes',
    listTitle: '{trade} à {city}',
    listTitleAll: 'Artisans à {city}',
    listTitleTrade: '{trade} au Maroc',
    listTitleNone: 'Artisans au Maroc',
    listDesc: 'Comparez les artisans vérifiés ({trade}, {city}) : avis de clients, tarifs indicatifs, disponibilité. Demandez un devis gratuit sur maalam.',
    found: '{n} artisan(s)',
    none: 'Aucun artisan inscrit ici pour le moment.',
    noneCta: 'Publiez votre demande : les artisans proches seront prévenus.',
    years: '{n} an(s) d’expérience',
    jobs: '{n} mission(s)',
    isNew: 'Nouveau',
    from: 'Dès {n} DH',
    between: '{a} – {b} DH',
    profile: 'Voir le profil',
    quote: 'Demander un devis',
    quoteHint: 'Gratuit et sans engagement. La demande se fait dans l’application.',
    about: 'Présentation',
    prices: 'Tarifs',
    pricesHint: 'Tarifs indicatifs : le prix définitif est celui de l’offre que vous acceptez.',
    gallery: 'Réalisations',
    info: 'Informations pratiques',
    hours: 'Horaires',
    areas: 'Quartiers desservis',
    languages: 'Langues',
    certifications: 'Diplômes',
    available: 'Disponible',
    unavailable: 'Indisponible en ce moment',
    reviews: 'Avis des clients',
    noReviews: 'Pas encore d’avis.',
    reply: 'Réponse de l’artisan',
    home: 'Accueil',
    notFound: 'Page introuvable',
    notFoundSub: 'Cette page n’existe pas ou n’est plus en ligne.',
    footer: 'maalam met en relation des particuliers et des artisans indépendants au Maroc.',
    pro1: 'Des clients près de chez vous',
    pro1b: 'Vous recevez les demandes de votre ville, dans vos métiers. Vous répondez à celles qui vous intéressent.',
    pro2: 'Vous fixez votre prix',
    pro2b: 'Vous proposez votre tarif pour chaque demande. Le client vous paie directement.',
    pro3: 'Un profil qui inspire confiance',
    pro3b: 'Photos de vos travaux, avis de vos clients, badge « Vérifié » après contrôle de vos justificatifs.',
    pro4: 'Une commission simple',
    pro4b: '{p} % du prix de la mission, prélevés après le travail. Vos {n} premières missions sont sans commission.',
    proSteps: 'Comment s’inscrire',
    proS1: 'Créez votre compte avec votre numéro de téléphone.',
    proS2: 'Remplissez votre profil : métiers, ville, présentation.',
    proS3: 'Notre équipe valide votre profil, puis vous recevez des demandes.',
    helpTitle: 'Aide',
    badge_verified: 'Vérifié',
    badge_top_rated: 'Très bien noté',
    badge_responsive: 'Répond vite',
    badge_experienced: 'Expérimenté',
    badge_premium: 'Premium',
    lang_ar: 'Arabe', lang_darija: 'Darija', lang_amazigh: 'Amazigh', lang_fr: 'Français', lang_en: 'Anglais', lang_es: 'Espagnol',
  },
  ar: {
    brand: 'معلّم',
    tagline: 'اعثر على حرفي موثوق بالقرب منك',
    heroSub: 'سبّاك، كهربائي، صبّاغ، تنظيف… صف حاجتك، توصّل بعروض من حرفيين موثوقين وادفع بعد إنجاز العمل.',
    navArtisans: 'الحرفيون',
    navPro: 'كن حرفيا معنا',
    navHelp: 'مساعدة',
    post: 'انشر طلبك',
    search: 'بحث',
    anyTrade: 'كل الحرف',
    anyCity: 'كل المغرب',
    trust1: 'حرفيون موثوقون',
    trust1b: 'يراجع فريقنا كل ملف قبل نشره.',
    trust2: 'الأداء بعد العمل',
    trust2b: 'تدفع للحرفي مباشرة ونقدا بعد إنجاز العمل.',
    trust3: 'تقييمات حقيقية',
    trust3b: 'فقط الزبناء الذين أنهوا مهمة يمكنهم تقييم الحرفي.',
    trades: 'كل الحرف',
    how: 'كيف يعمل',
    how1: 'صف حاجتك',
    how1b: 'في دقيقة: الخدمة، المكان، التاريخ. أضف صورا إن أردت.',
    how2: 'توصّل بالعروض',
    how2b: 'حرفيو مدينتك يقترحون أثمنتهم. قارن التقييمات والخبرة.',
    how3: 'اختر وادفع بعد العمل',
    how3b: 'احجز الحرفي المناسب وادفع له بعد إنجاز العمل.',
    top: 'حرفيون ننصح بهم',
    seeAll: 'عرض كل الحرفيين',
    cities: 'مدننا',
    proTitle: 'هل أنت حرفي؟',
    proSub: 'توصّل بطلبات الزبناء في مدينتك. التسجيل مجاني، وأول {n} مهام بدون عمولة.',
    proCta: 'إنشاء ملفي المهني',
    faq: 'أسئلة شائعة',
    listTitle: '{trade} في {city}',
    listTitleAll: 'حرفيون في {city}',
    listTitleTrade: '{trade} في المغرب',
    listTitleNone: 'حرفيون في المغرب',
    listDesc: 'قارن الحرفيين الموثوقين ({trade}، {city}): تقييمات الزبناء، أثمنة تقريبية، التوفر. اطلب عرض ثمن مجانا على معلّم.',
    found: '{n} حرفي',
    none: 'لا يوجد حرفيون مسجلون هنا حاليا.',
    noneCta: 'انشر طلبك وسيتم إشعار الحرفيين القريبين.',
    years: '{n} سنة خبرة',
    jobs: '{n} مهمة',
    isNew: 'جديد',
    from: 'ابتداء من {n} درهم',
    between: '{a} – {b} درهم',
    profile: 'عرض الملف',
    quote: 'طلب عرض ثمن',
    quoteHint: 'مجاني وبدون التزام. يتم الطلب داخل التطبيق.',
    about: 'نبذة',
    prices: 'الأثمنة',
    pricesHint: 'أثمنة تقريبية: الثمن النهائي هو ثمن العرض الذي تقبله.',
    gallery: 'أعمال منجزة',
    info: 'معلومات عملية',
    hours: 'أوقات العمل',
    areas: 'الأحياء',
    languages: 'اللغات',
    certifications: 'الشهادات',
    available: 'متاح',
    unavailable: 'غير متاح حاليا',
    reviews: 'تقييمات الزبناء',
    noReviews: 'لا توجد تقييمات بعد.',
    reply: 'رد الحرفي',
    home: 'الرئيسية',
    notFound: 'الصفحة غير موجودة',
    notFoundSub: 'هذه الصفحة غير موجودة أو لم تعد متاحة.',
    footer: 'معلّم يربط بين الأفراد والحرفيين المستقلين في المغرب.',
    pro1: 'زبناء بالقرب منك',
    pro1b: 'تتوصل بطلبات مدينتك في حرفك، وتجيب على ما يهمك منها.',
    pro2: 'أنت من يحدد الثمن',
    pro2b: 'تقترح ثمنك لكل طلب، والزبون يدفع لك مباشرة.',
    pro3: 'ملف يمنح الثقة',
    pro3b: 'صور أعمالك، تقييمات زبنائك، وشارة «موثّق» بعد التحقق من وثائقك.',
    pro4: 'عمولة بسيطة',
    pro4b: '{p}٪ من ثمن المهمة، تُخصم بعد العمل. أول {n} مهام بدون عمولة.',
    proSteps: 'كيف تسجّل',
    proS1: 'أنشئ حسابك برقم هاتفك.',
    proS2: 'املأ ملفك: الحرف، المدينة، نبذة عنك.',
    proS3: 'يراجع فريقنا ملفك، ثم تبدأ في التوصل بالطلبات.',
    helpTitle: 'مساعدة',
    badge_verified: 'موثّق',
    badge_top_rated: 'تقييم ممتاز',
    badge_responsive: 'سريع الرد',
    badge_experienced: 'ذو خبرة',
    badge_premium: 'مميّز',
    lang_ar: 'العربية', lang_darija: 'الدارجة', lang_amazigh: 'الأمازيغية', lang_fr: 'الفرنسية', lang_en: 'الإنجليزية', lang_es: 'الإسبانية',
  },
} as const;
type Key = keyof (typeof T)['fr'];

/** Questions fréquentes, communes au site et à la page d'aide. */
export const FAQ: Record<Lang, [string, string][]> = {
  fr: [
    ['Combien coûte une demande ?', 'Publier une demande et recevoir des offres est gratuit pour le client. Vous ne payez que l’artisan, au prix de l’offre que vous avez acceptée.'],
    ['Comment se passe le paiement ?', 'Vous payez l’artisan directement, en espèces, une fois le travail terminé. Aucun paiement en ligne n’est demandé.'],
    ['Les artisans sont-ils vérifiés ?', 'Chaque profil est validé par notre équipe avant de recevoir des demandes. Le badge « Vérifié » indique qu’un justificatif (carte d’identité, registre de commerce…) a été contrôlé.'],
    ['Mon numéro est-il visible ?', 'Non. Votre numéro et votre adresse ne sont transmis qu’à l’artisan que vous réservez. Avant cela, vous échangez par la messagerie.'],
    ['Que faire en cas de problème ?', 'Signalez-le depuis la page de la mission : notre équipe étudie le litige et vous répond. Vous pouvez aussi nous écrire depuis la page Aide de l’application.'],
    ['Puis-je annuler ou déplacer un rendez-vous ?', 'Oui, depuis la page de la mission, tant que l’artisan n’est pas arrivé. Vous pouvez aussi proposer un autre créneau.'],
  ],
  ar: [
    ['كم يكلف نشر طلب؟', 'نشر الطلب والتوصل بالعروض مجاني للزبون. تدفع فقط للحرفي ثمن العرض الذي قبلته.'],
    ['كيف يتم الأداء؟', 'تدفع للحرفي مباشرة ونقدا بعد إنجاز العمل. لا يُطلب أي أداء عبر الإنترنت.'],
    ['هل يتم التحقق من الحرفيين؟', 'يراجع فريقنا كل ملف قبل أن يتوصل بالطلبات. شارة «موثّق» تعني أنه تم التحقق من وثيقة (البطاقة الوطنية، السجل التجاري…).'],
    ['هل يظهر رقم هاتفي؟', 'لا. رقمك وعنوانك لا يُرسلان إلا إلى الحرفي الذي تحجزه. قبل ذلك تتواصلان عبر الرسائل.'],
    ['ماذا أفعل عند وقوع مشكل؟', 'بلّغ عنه من صفحة المهمة: يدرس فريقنا النزاع ويجيبك. يمكنك أيضا مراسلتنا من صفحة المساعدة في التطبيق.'],
    ['هل يمكنني إلغاء الموعد أو تغييره؟', 'نعم، من صفحة المهمة ما دام الحرفي لم يصل. يمكنك أيضا اقتراح موعد آخر.'],
  ],
};

const EMOJI: Record<string, string> = {
  bricolage: '🔨', plomberie: '🚰', electricite: '💡', menage: '🧹', demenagement: '📦', jardinage: '🌿',
  informatique: '💻', 'baby-sitting': '👶', 'pet-sitting': '🐾', cours: '📚', peinture: '🎨', menuiserie: '🚪', maconnerie: '🧱',
  climatisation: '❄️', serrurerie: '🔑', carrelage: '🔲', 'aluminium-vitrage': '🏢', electromenager: '📺', 'travaux-divers': '🛠️',
};

interface Named {
  id: number;
  slug: string;
  name_fr: string;
  name_ar: string;
}

export async function siteRoutes(app: FastifyInstance): Promise<void> {
  const db = app.db;
  const css = readFileSync(new URL('../../site/site.css', import.meta.url));
  app.get('/site.css', (_req, reply) => reply.header('cache-control', 'public, max-age=300').type('text/css; charset=utf-8').send(css));

  const catalog = async () => {
    const [categories, cities] = await Promise.all([
      db.query<Named>('SELECT id, slug, name_fr, name_ar FROM categories WHERE active ORDER BY position, id'),
      db.query<Named>('SELECT id, slug, name_fr, name_ar FROM cities WHERE active ORDER BY id'),
    ]);
    return { categories, cities };
  };

  /** Artisans validés, filtrés par ville et métier, les mieux classés d'abord. */
  async function providers(cityId: number | null, categoryId: number | null, limit: number) {
    const rows = await db.query<any>(
      `SELECT ${PROVIDER_COLUMNS} FROM ${PROVIDER_FROM}
       WHERE p.status = 'approved' AND NOT u.suspended
         AND ($1::int IS NULL OR p.city_id = $1)
         AND ($2::int IS NULL OR EXISTS (SELECT 1 FROM provider_categories pc WHERE pc.user_id = p.user_id AND pc.category_id = $2))
       LIMIT 500`,
      [cityId, categoryId],
    );
    return rows.map((p) => publicProvider(p)).sort((a, b) => b.score - a.score).slice(0, limit);
  }

  // --- Mise en page commune ------------------------------------------------------

  interface Ctx {
    lang: Lang;
    t: (k: Key, vars?: Record<string, string | number>) => string;
    name: (n: { name_fr: string; name_ar: string }) => string;
    /** Lien interne dans la langue courante. */
    url: (path: string) => string;
    origin: string;
    path: string;
  }

  function context(req: FastifyRequest, lang: Lang, path: string): Ctx {
    return {
      lang,
      t: (k, vars) => {
        let s: string = T[lang][k];
        for (const [key, v] of Object.entries(vars ?? {})) s = s.replaceAll(`{${key}}`, String(v));
        return s;
      },
      name: (n) => (lang === 'ar' && n.name_ar ? n.name_ar : n.name_fr),
      url: (p) => (lang === 'ar' ? `/ar${p === '/' ? '' : p}` : p),
      origin: config.siteUrl || `${req.protocol}://${req.headers.host}`,
      path,
    };
  }

  function page(c: Ctx, o: { title: string; description: string; body: string; jsonLd?: unknown; status?: number }): string {
    const fr = `${c.origin}${c.path}`;
    const ar = `${c.origin}/ar${c.path === '/' ? '' : c.path}`;
    const other = c.lang === 'fr' ? ar : fr;
    // « < » échappé pour qu'un texte de la base ne puisse pas fermer la balise script.
    const ld = o.jsonLd ? `<script type="application/ld+json">${JSON.stringify(o.jsonLd).replace(/</g, '\\u003c')}</script>` : '';
    return `<!doctype html>
<html lang="${c.lang}" dir="${c.lang === 'ar' ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(o.title)}</title>
<meta name="description" content="${e(o.description)}">
<link rel="canonical" href="${e(c.lang === 'fr' ? fr : ar)}">
<link rel="alternate" hreflang="fr" href="${e(fr)}">
<link rel="alternate" hreflang="ar" href="${e(ar)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="maalam">
<meta property="og:title" content="${e(o.title)}">
<meta property="og:description" content="${e(o.description)}">
<meta name="theme-color" content="#0B6E5E">
<link rel="stylesheet" href="/site.css">
${ld}
</head>
<body>
<header class="top">
  <div class="wrap bar">
    <a class="brand" href="${c.url('/')}"><span class="logo" aria-hidden="true"></span>${e(c.t('brand'))}</a>
    <nav aria-label="${e(c.t('home'))}">
      <a href="${c.url('/artisans/maroc')}">${e(c.t('navArtisans'))}</a>
      <a href="${c.url('/devenir-artisan')}">${e(c.t('navPro'))}</a>
      <a href="${c.url('/aide')}">${e(c.t('navHelp'))}</a>
    </nav>
    <div class="actions">
      <a class="lang" href="${e(other)}" hreflang="${c.lang === 'fr' ? 'ar' : 'fr'}">${c.lang === 'fr' ? 'العربية' : 'Français'}</a>
      <a class="btn accent" href="${e(config.appUrl)}">${e(c.t('post'))}</a>
    </div>
  </div>
</header>
<main>
${o.body}
</main>
<footer class="foot">
  <div class="wrap">
    <div class="brand light"><span class="logo" aria-hidden="true"></span>${e(c.t('brand'))}</div>
    <p>${e(c.t('footer'))}</p>
    <nav>
      <a href="${c.url('/artisans/maroc')}">${e(c.t('navArtisans'))}</a>
      <a href="${c.url('/devenir-artisan')}">${e(c.t('navPro'))}</a>
      <a href="${c.url('/aide')}">${e(c.t('navHelp'))}</a>
    </nav>
  </div>
</footer>
</body>
</html>`;
  }

  const send = (reply: FastifyReply, html: string, status = 200) =>
    reply.code(status).type('text/html; charset=utf-8').send(html);

  // --- Morceaux de page ------------------------------------------------------------

  const stars = (rating: number | null, count: number, c: Ctx) =>
    rating !== null && count > 0
      ? `<span class="rating"><span class="star" aria-hidden="true">★</span> <b>${rating.toFixed(1)}</b> <span class="muted">(${count})</span></span>`
      : `<span class="pill">${e(c.t('isNew'))}</span>`;

  const avatar = (p: any, size = '') =>
    p.photo
      ? `<img class="avatar ${size}" src="/api/files/${e(p.photo)}" alt="${e(p.display_name)}" loading="lazy">`
      : `<span class="avatar ${size} initials" aria-hidden="true">${e(String(p.display_name).trim().slice(0, 1).toUpperCase())}</span>`;

  const badges = (p: any, c: Ctx) =>
    p.badges.length
      ? `<div class="badges">${p.badges.map((b: string) => `<span class="badge ${e(b)}">${e(c.t(`badge_${b}` as Key))}</span>`).join('')}</div>`
      : '';

  const price = (p: any, c: Ctx) =>
    p.price_min === null
      ? ''
      : p.price_max && p.price_max > p.price_min
        ? c.t('between', { a: p.price_min, b: p.price_max })
        : c.t('from', { n: p.price_min });

  const card = (p: any, c: Ctx) => `
<a class="card pro" href="${c.url(`/artisan/${p.id}`)}">
  <div class="row">
    ${avatar(p)}
    <div class="grow">
      <h3>${e(p.display_name)}</h3>
      <div class="meta">${stars(p.rating, p.rating_count, c)} <span class="muted">${e(c.name({ name_fr: p.city_fr, name_ar: p.city_ar }))} · ${e(c.t('years', { n: p.years_experience }))}</span></div>
      ${price(p, c) ? `<div class="price">${e(price(p, c))}</div>` : ''}
    </div>
  </div>
  <p class="bio">${e(String(p.bio).slice(0, 140))}${String(p.bio).length > 140 ? '…' : ''}</p>
  ${badges(p, c)}
</a>`;

  const tradeTiles = (categories: Named[], c: Ctx, city = 'maroc') =>
    `<div class="tiles">${categories
      .map(
        (cat, i) =>
          `<a class="tile t${i % 5}" href="${c.url(`/artisans/${city}/${cat.slug}`)}"><span class="ico" aria-hidden="true">${EMOJI[cat.slug] ?? '🛠️'}</span><span>${e(c.name(cat))}</span></a>`,
      )
      .join('')}</div>`;

  const faq = (c: Ctx) =>
    `<div class="faq">${FAQ[c.lang].map(([q, a]) => `<details><summary>${e(q)}</summary><p>${e(a)}</p></details>`).join('')}</div>`;

  const proBand = (c: Ctx) => `
<section class="band">
  <div class="wrap band-in">
    <div>
      <h2>${e(c.t('proTitle'))}</h2>
      <p>${e(c.t('proSub', { n: config.freeJobs }))}</p>
    </div>
    <a class="btn light" href="${c.url('/devenir-artisan')}">${e(c.t('navPro'))}</a>
  </div>
</section>`;

  // --- Pages -------------------------------------------------------------------------

  /** Enregistre une page en français (/chemin) et en arabe (/ar/chemin). */
  function route(path: string, handler: (req: FastifyRequest, reply: FastifyReply, lang: Lang) => Promise<unknown>) {
    app.get(path, (req, reply) => handler(req, reply, 'fr'));
    app.get(path === '/' ? '/ar' : `/ar${path}`, (req, reply) => handler(req, reply, 'ar'));
  }

  const missing = (req: FastifyRequest, reply: FastifyReply, lang: Lang) => {
    const c = context(req, lang, '/');
    return send(
      reply,
      page(c, {
        title: `${c.t('notFound')} · maalam`,
        description: c.t('notFoundSub'),
        body: `<section class="wrap narrow center pad"><h1>${e(c.t('notFound'))}</h1><p class="muted">${e(c.t('notFoundSub'))}</p><p><a class="btn" href="${c.url('/')}">${e(c.t('home'))}</a></p></section>`,
      }),
      404,
    );
  };

  route('/', async (req, reply, lang) => {
    const c = context(req, lang, '/');
    const [{ categories, cities }, top] = await Promise.all([catalog(), providers(null, null, 6)]);
    const body = `
<section class="hero">
  <div class="wrap hero-in">
    <h1>${e(c.t('tagline'))}</h1>
    <p class="sub">${e(c.t('heroSub'))}</p>
    <form class="search" action="${c.url('/recherche')}" method="get" role="search">
      <select name="metier" aria-label="${e(c.t('anyTrade'))}">
        <option value="">${e(c.t('anyTrade'))}</option>
        ${categories.map((cat) => `<option value="${e(cat.slug)}">${e(c.name(cat))}</option>`).join('')}
      </select>
      <select name="ville" aria-label="${e(c.t('anyCity'))}">
        <option value="">${e(c.t('anyCity'))}</option>
        ${cities.map((city) => `<option value="${e(city.slug)}">${e(c.name(city))}</option>`).join('')}
      </select>
      <button class="btn accent" type="submit">${e(c.t('search'))}</button>
    </form>
  </div>
</section>
<section class="wrap trust">
  ${(['1', '2', '3'] as const)
    .map((n) => `<div class="card"><span class="dot d${n}" aria-hidden="true">${{ 1: '🛡️', 2: '💵', 3: '⭐' }[n]}</span><h3>${e(c.t(`trust${n}`))}</h3><p>${e(c.t(`trust${n}b`))}</p></div>`)
    .join('')}
</section>
<section class="wrap">
  <h2>${e(c.t('trades'))}</h2>
  ${tradeTiles(categories, c)}
</section>
<section class="soft">
  <div class="wrap">
    <h2>${e(c.t('how'))}</h2>
    <ol class="steps">
      ${(['1', '2', '3'] as const).map((n) => `<li><span class="num">${n}</span><h3>${e(c.t(`how${n}`))}</h3><p>${e(c.t(`how${n}b`))}</p></li>`).join('')}
    </ol>
    <p class="center"><a class="btn accent" href="${e(config.appUrl)}">${e(c.t('post'))}</a></p>
  </div>
</section>
${
  top.length
    ? `<section class="wrap"><div class="head"><h2>${e(c.t('top'))}</h2><a href="${c.url('/artisans/maroc')}">${e(c.t('seeAll'))}</a></div><div class="grid">${top.map((p) => card(p, c)).join('')}</div></section>`
    : ''
}
<section class="wrap">
  <h2>${e(c.t('cities'))}</h2>
  <div class="chips">${cities.map((city) => `<a class="chip" href="${c.url(`/artisans/${city.slug}`)}">${e(c.name(city))}</a>`).join('')}</div>
</section>
${proBand(c)}
<section class="wrap narrow">
  <h2>${e(c.t('faq'))}</h2>
  ${faq(c)}
</section>`;
    return send(
      reply,
      page(c, {
        title: `maalam · ${c.t('tagline')}`,
        description: c.t('heroSub'),
        body,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: FAQ[lang].map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
        },
      }),
    );
  });

  // Le formulaire de l'accueil renvoie vers l'adresse lisible de l'annuaire.
  route('/recherche', async (req, reply, lang) => {
    const q = req.query as Record<string, string>;
    const slug = (v: unknown) => (typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v) ? v : '');
    const city = slug(q.ville) || 'maroc';
    const trade = slug(q.metier);
    return reply.redirect(`${lang === 'ar' ? '/ar' : ''}/artisans/${city}${trade ? `/${trade}` : ''}`);
  });

  const listing = async (req: FastifyRequest, reply: FastifyReply, lang: Lang) => {
    const { city: citySlug, trade: tradeSlug } = req.params as { city: string; trade?: string };
    const { categories, cities } = await catalog();
    const city = citySlug === 'maroc' ? null : cities.find((x) => x.slug === citySlug);
    const trade = tradeSlug ? categories.find((x) => x.slug === tradeSlug) : null;
    if (city === undefined || trade === undefined) return missing(req, reply, lang);

    const c = context(req, lang, `/artisans/${citySlug}${tradeSlug ? `/${tradeSlug}` : ''}`);
    const list = await providers(city?.id ?? null, trade?.id ?? null, 60);
    const cityName = city ? c.name(city) : c.t('anyCity');
    const title = trade
      ? city
        ? c.t('listTitle', { trade: c.name(trade), city: cityName })
        : c.t('listTitleTrade', { trade: c.name(trade) })
      : city
        ? c.t('listTitleAll', { city: cityName })
        : c.t('listTitleNone');
    const link = (cs: string, ts?: string) => c.url(`/artisans/${cs}${ts ? `/${ts}` : ''}`);
    const chip = (href: string, text: string, on: boolean) => `<a class="chip${on ? ' on' : ''}" href="${href}"${on ? ' aria-current="page"' : ''}>${e(text)}</a>`;

    const body = `
<section class="hero small">
  <div class="wrap hero-in">
    <p class="crumbs"><a href="${c.url('/')}">${e(c.t('home'))}</a> › <a href="${link('maroc')}">${e(c.t('navArtisans'))}</a></p>
    <h1>${e(title)}</h1>
    <p class="sub">${e(c.t('found', { n: list.length }))}</p>
  </div>
</section>
<section class="wrap">
  <div class="chips scroll">
    ${chip(link('maroc', trade?.slug), c.t('anyCity'), !city)}
    ${cities.map((x) => chip(link(x.slug, trade?.slug), c.name(x), x.id === city?.id)).join('')}
  </div>
  <div class="chips scroll">
    ${chip(link(citySlug), c.t('anyTrade'), !trade)}
    ${categories.map((x) => chip(link(citySlug, x.slug), c.name(x), x.id === trade?.id)).join('')}
  </div>
  ${
    list.length
      ? `<div class="grid">${list.map((p) => card(p, c)).join('')}</div>`
      : `<div class="card center pad"><h3>${e(c.t('none'))}</h3><p class="muted">${e(c.t('noneCta'))}</p><p><a class="btn accent" href="${e(config.appUrl)}">${e(c.t('post'))}</a></p></div>`
  }
</section>
${proBand(c)}`;
    return send(
      reply,
      page(c, {
        title: `${title} · maalam`,
        description: c.t('listDesc', { trade: trade ? c.name(trade) : c.t('anyTrade'), city: cityName }),
        body,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          name: title,
          itemListElement: list.slice(0, 20).map((p, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            url: `${c.origin}${c.url(`/artisan/${p.id}`)}`,
            name: p.display_name,
          })),
        },
      }),
    );
  };
  route('/artisans/:city', listing);
  route('/artisans/:city/:trade', listing);
  route('/artisans', async (_req, reply, lang) => reply.redirect(`${lang === 'ar' ? '/ar' : ''}/artisans/maroc`));

  route('/artisan/:id', async (req, reply, lang) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id) || id <= 0) return missing(req, reply, lang);
    const [row] = await db.query<any>(
      `SELECT ${PROVIDER_COLUMNS} FROM ${PROVIDER_FROM} WHERE p.user_id = $1 AND p.status = 'approved' AND NOT u.suspended`,
      [id],
    );
    if (!row) return missing(req, reply, lang);
    const p = publicProvider(row);
    const c = context(req, lang, `/artisan/${id}`);
    const [categories, photos, reviews, prices] = await Promise.all([
      db.query<Named>(
        `SELECT c.id, c.slug, c.name_fr, c.name_ar FROM provider_categories pc JOIN categories c ON c.id = pc.category_id
         WHERE pc.user_id = $1 AND c.active ORDER BY c.position`,
        [id],
      ),
      db.query<{ file_id: string }>('SELECT file_id FROM provider_photos WHERE user_id = $1 ORDER BY id DESC LIMIT 12', [id]),
      db.query<any>(
        `SELECT r.rating, r.comment, r.reply, r.created_at, au.name AS author
         FROM reviews r JOIN users au ON au.id = r.author_id
         WHERE r.target_id = $1 AND r.target_role = 'provider' AND NOT r.hidden ORDER BY r.id DESC LIMIT 20`,
        [id],
      ),
      db.query<{ label: string; price: number }>('SELECT label, price FROM provider_prices WHERE user_id = $1 ORDER BY position, id', [id]),
      db.query('UPDATE provider_profiles SET views = views + 1 WHERE user_id = $1', [id]),
    ]);
    const [citySlug] = await db.query<{ slug: string }>('SELECT slug FROM cities WHERE id = $1', [row.city_id]);
    const cityName = c.name({ name_fr: p.city_fr, name_ar: p.city_ar });
    const trades = categories.map((x) => c.name(x)).join(', ');
    const info = [
      [c.t('hours'), p.hours],
      [c.t('areas'), p.areas],
      [c.t('languages'), String(p.languages).split(',').filter(Boolean).map((l) => (T[lang] as Record<string, string>)[`lang_${l}`] ?? l).join(' · ')],
      [c.t('certifications'), p.certifications],
    ].filter(([, v]) => v);
    const date = (iso: string) => new Date(iso).toLocaleDateString(lang === 'ar' ? 'ar-MA' : 'fr-FR', { month: 'long', year: 'numeric' });

    const body = `
<section class="hero small">
  <div class="wrap hero-in profile-head">
    ${avatar(p, 'big')}
    <div class="grow">
      <p class="crumbs"><a href="${c.url('/')}">${e(c.t('home'))}</a> › <a href="${c.url(`/artisans/${e(citySlug?.slug ?? 'maroc')}`)}">${e(cityName)}</a></p>
      <h1>${e(p.display_name)}</h1>
      <p class="sub">${e(trades)} · ${e(cityName)}</p>
      <div class="meta">${stars(p.rating, p.rating_count, c)} <span>${e(c.t('years', { n: p.years_experience }))} · ${e(c.t('jobs', { n: p.jobs_done }))}</span></div>
      <span class="state ${p.available ? 'on' : 'off'}">${e(c.t(p.available ? 'available' : 'unavailable'))}</span>
    </div>
  </div>
</section>
<section class="wrap two">
  <div class="col">
    ${badges(p, c)}
    <div class="card"><h2>${e(c.t('about'))}</h2><p class="pre">${e(p.bio)}</p>
      <div class="chips">${categories.map((x) => `<a class="chip" href="${c.url(`/artisans/maroc/${x.slug}`)}">${e(c.name(x))}</a>`).join('')}</div>
    </div>
    ${
      prices.length || price(p, c)
        ? `<div class="card"><h2>${e(c.t('prices'))}</h2>
            ${price(p, c) ? `<p class="price">${e(price(p, c))}</p>` : ''}
            ${prices.length ? `<table class="prices">${prices.map((x) => `<tr><td>${e(x.label)}</td><td>${e(x.price)} DH</td></tr>`).join('')}</table>` : ''}
            <p class="muted small">${e(c.t('pricesHint'))}</p></div>`
        : ''
    }
    ${
      photos.length
        ? `<div class="card"><h2>${e(c.t('gallery'))}</h2><div class="gallery">${photos.map((ph) => `<img src="/api/files/${e(ph.file_id)}" alt="${e(c.t('gallery'))} – ${e(p.display_name)}" loading="lazy">`).join('')}</div></div>`
        : ''
    }
    <div class="card"><h2>${e(c.t('reviews'))} (${p.rating_count})</h2>
      ${reviews.length ? '' : `<p class="muted">${e(c.t('noReviews'))}</p>`}
      ${reviews
        .map(
          (r) => `<article class="review"><div class="row"><b>${e(firstName(r.author))}</b><span class="star" aria-label="${r.rating}/5">${'★'.repeat(r.rating)}<span class="off">${'★'.repeat(5 - r.rating)}</span></span></div>
          <div class="muted small">${e(date(r.created_at))}</div>
          ${r.comment ? `<p>${e(r.comment)}</p>` : ''}
          ${r.reply ? `<div class="reply"><b>${e(c.t('reply'))}</b><p>${e(r.reply)}</p></div>` : ''}</article>`,
        )
        .join('')}
    </div>
  </div>
  <aside class="col side">
    <div class="card sticky center">
      <a class="btn accent wide" href="${e(config.appUrl)}/pro/${id}">${e(c.t('quote'))}</a>
      <p class="muted small">${e(c.t('quoteHint'))}</p>
    </div>
    ${info.length ? `<div class="card"><h2>${e(c.t('info'))}</h2><dl>${info.map(([k, v]) => `<dt>${e(k)}</dt><dd>${e(v)}</dd>`).join('')}</dl></div>` : ''}
  </aside>
</section>`;
    return send(
      reply,
      page(c, {
        title: `${p.display_name} · ${trades} · ${cityName} · maalam`,
        description: String(p.bio).slice(0, 155),
        body,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'LocalBusiness',
          name: p.display_name,
          description: p.bio,
          address: { '@type': 'PostalAddress', addressLocality: p.city_fr, addressCountry: 'MA' },
          ...(p.photo ? { image: `${c.origin}/api/files/${p.photo}` } : {}),
          ...(p.rating !== null && p.rating_count > 0
            ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: p.rating, reviewCount: p.rating_count } }
            : {}),
        },
      }),
    );
  });

  route('/devenir-artisan', async (req, reply, lang) => {
    const c = context(req, lang, '/devenir-artisan');
    const vars = { p: config.commissionPercent, n: config.freeJobs };
    const body = `
<section class="hero">
  <div class="wrap hero-in">
    <h1>${e(c.t('proTitle'))}</h1>
    <p class="sub">${e(c.t('proSub', vars))}</p>
    <p><a class="btn accent" href="${e(config.appUrl)}/pro-profile">${e(c.t('proCta'))}</a></p>
  </div>
</section>
<section class="wrap trust four">
  ${(['1', '2', '3', '4'] as const)
    .map((n) => `<div class="card"><span class="dot d${n}" aria-hidden="true">${{ 1: '📍', 2: '🏷️', 3: '🛡️', 4: '🧾' }[n]}</span><h3>${e(c.t(`pro${n}`))}</h3><p>${e(c.t(`pro${n}b`, vars))}</p></div>`)
    .join('')}
</section>
<section class="soft">
  <div class="wrap">
    <h2>${e(c.t('proSteps'))}</h2>
    <ol class="steps">${(['1', '2', '3'] as const).map((n) => `<li><span class="num">${n}</span><p>${e(c.t(`proS${n}`))}</p></li>`).join('')}</ol>
    <p class="center"><a class="btn accent" href="${e(config.appUrl)}/pro-profile">${e(c.t('proCta'))}</a></p>
  </div>
</section>`;
    return send(reply, page(c, { title: `${c.t('navPro')} · maalam`, description: c.t('proSub', vars), body }));
  });

  route('/aide', async (req, reply, lang) => {
    const c = context(req, lang, '/aide');
    const body = `
<section class="hero small"><div class="wrap hero-in"><h1>${e(c.t('faq'))}</h1></div></section>
<section class="wrap narrow">${faq(c)}<p class="center"><a class="btn accent" href="${e(config.appUrl)}">${e(c.t('post'))}</a></p></section>`;
    return send(reply, page(c, { title: `${c.t('helpTitle')} · maalam`, description: FAQ[lang][0]![1], body }));
  });

  app.get('/api/faq', async (req) => {
    const lang: Lang = (req.query as { lang?: string }).lang === 'ar' ? 'ar' : 'fr';
    return FAQ[lang].map(([question, answer]) => ({ question, answer }));
  });

  // --- Moteurs de recherche ------------------------------------------------------------

  app.get('/robots.txt', (req, reply) => {
    const origin = config.siteUrl || `${req.protocol}://${req.headers.host}`;
    return reply.type('text/plain; charset=utf-8').send(`User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /api/\nSitemap: ${origin}/sitemap.xml\n`);
  });

  app.get('/sitemap.xml', async (req, reply) => {
    const origin = config.siteUrl || `${req.protocol}://${req.headers.host}`;
    const { categories, cities } = await catalog();
    const [pros, combos] = await Promise.all([
      db.query<{ id: number }>(
        `SELECT p.user_id AS id FROM provider_profiles p JOIN users u ON u.id = p.user_id
         WHERE p.status = 'approved' AND NOT u.suspended ORDER BY p.user_id LIMIT 20000`,
      ),
      // Pages ville + métier : seulement celles qui ont au moins un artisan.
      db.query<{ city: string; trade: string }>(
        `SELECT DISTINCT ci.slug AS city, c.slug AS trade
         FROM provider_profiles p JOIN provider_categories pc ON pc.user_id = p.user_id
         JOIN cities ci ON ci.id = p.city_id AND ci.active JOIN categories c ON c.id = pc.category_id AND c.active
         WHERE p.status = 'approved'`,
      ),
    ]);
    const paths = [
      '/', '/artisans/maroc', '/devenir-artisan', '/aide',
      ...cities.map((x) => `/artisans/${x.slug}`),
      ...categories.map((x) => `/artisans/maroc/${x.slug}`),
      ...combos.map((x) => `/artisans/${x.city}/${x.trade}`),
      ...pros.map((x) => `/artisan/${x.id}`),
    ];
    const urls = paths.flatMap((p) => [`${origin}${p}`, `${origin}/ar${p === '/' ? '' : p}`]);
    return reply
      .type('application/xml; charset=utf-8')
      .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${e(u)}</loc></url>`).join('\n')}\n</urlset>\n`);
  });
}
