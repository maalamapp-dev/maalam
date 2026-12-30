// Évolutions du schéma ajoutées après la première version. Chaque instruction
// peut être rejouée sans effet : elles sont toutes exécutées à chaque démarrage.

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;

// Métiers ajoutés par la spécification maalam.ma : [slug, fr, ar, icône, services].
const newCategories: [string, string, string, string, [string, string][]][] = [
  ['peinture', 'Peinture', 'الصباغة', 'color-fill', [
    ['Peinture intérieure', 'صباغة داخلية'],
    ['Peinture extérieure', 'صباغة خارجية'],
    ['Enduit et finitions', 'التمليس والتشطيب'],
  ]],
  ['menuiserie', 'Menuiserie', 'النجارة', 'construct', [
    ['Portes et fenêtres en bois', 'أبواب ونوافذ خشبية'],
    ['Placards et dressing', 'خزائن ودولاب'],
    ['Réparation de meubles', 'إصلاح الأثاث'],
  ]],
  ['maconnerie', 'Maçonnerie', 'البناء', 'business', [
    ['Petits travaux de maçonnerie', 'أشغال بناء صغيرة'],
    ['Cloisons et murs', 'جدران وفواصل'],
    ['Étanchéité', 'العزل المائي'],
  ]],
  ['climatisation', 'Climatisation', 'التكييف', 'snow', [
    ['Installation de climatiseur', 'تركيب مكيف'],
    ['Entretien et recharge de gaz', 'صيانة وتعبئة الغاز'],
    ['Dépannage', 'إصلاح عطل'],
  ]],
  ['serrurerie', 'Serrurerie', 'الأقفال', 'key', [
    ['Ouverture de porte', 'فتح الباب'],
    ['Changement de serrure', 'تغيير القفل'],
    ['Porte blindée', 'باب مصفح'],
  ]],
  ['carrelage', 'Carrelage', 'الزليج', 'grid', [
    ['Pose de carrelage', 'تركيب الزليج'],
    ['Faïence salle de bain ou cuisine', 'فايونس الحمام أو المطبخ'],
    ['Réparation et joints', 'إصلاح وفواصل'],
  ]],
  ['aluminium-vitrage', 'Aluminium et vitrage', 'الألمنيوم والزجاج', 'browsers', [
    ['Fenêtres en aluminium', 'نوافذ الألمنيوم'],
    ['Remplacement de vitre', 'تغيير الزجاج'],
    ['Moustiquaires et stores', 'شبابيك الناموس والستائر'],
  ]],
  ['electromenager', 'Réparation électroménager', 'إصلاح الأجهزة المنزلية', 'tv', [
    ['Machine à laver', 'آلة الغسيل'],
    ['Réfrigérateur', 'الثلاجة'],
    ['Four et cuisinière', 'الفرن والموقد'],
  ]],
  ['travaux-divers', 'Travaux divers', 'أشغال متنوعة', 'build', [
    ['Petits travaux', 'أشغال صغيرة'],
    ['Rénovation', 'ترميم'],
  ]],
];

// Mots qui orientent un texte libre vers un métier (français, arabe, darija en lettres latines).
const keywords: Record<string, string> = {
  bricolage: 'meuble montage monter fixer etagere tringle rideau tv percer ikea تركيب أثاث',
  plomberie: 'fuite eau robinet tuyau wc toilette chasse lavabo evier bouche canalisation chauffe-eau plombier plombi تسرب ماء صنبور روبيني قادوس سباك',
  electricite: 'electricite courant prise interrupteur disjoncteur panne lumiere lampe cable tableau electricien trisinti كهرباء ضو بريز',
  menage: 'menage nettoyage nettoyer vitres poussiere femme de menage laver sol تنظيف نقاء',
  demenagement: 'demenagement demenager camion transport carton deplacer ترحيل نقل',
  jardinage: 'jardin gazon pelouse haie arbre plante tonte arrosage جردة حديقة',
  informatique: 'ordinateur pc wifi internet imprimante virus windows box routeur حاسوب ويفي',
  'baby-sitting': 'enfant bebe garde nounou baby طفل أطفال',
  'pet-sitting': 'chien chat animal promenade كلب قط',
  cours: 'cours maths soutien scolaire professeur langue anglais français دروس',
  peinture: 'peinture peindre mur plafond enduit peintre صباغة صباغ',
  menuiserie: 'bois porte placard menuisier dressing parquet نجار خشب باب',
  maconnerie: 'mur ciment beton macon cloison fissure etancheite بناء سيما',
  climatisation: 'clim climatiseur climatisation gaz split froid مكيف كليماتيزور',
  serrurerie: 'serrure cle porte bloquee claquee verrou serrurier قفل ساروت مفتاح',
  carrelage: 'carrelage zellige faience carreau joint زليج',
  'aluminium-vitrage': 'aluminium vitre fenetre verre baie moustiquaire زجاج ألمنيوم',
  electromenager: 'machine a laver frigo refrigerateur four lave-vaisselle micro-ondes television ثلاجة غسالة',
  'travaux-divers': 'travaux renovation divers reparation أشغال',
};

// Quelques quartiers pour démarrer ; l'administration peut en ajouter.
const areas: Record<string, [string, string][]> = {
  casablanca: [['Maârif', 'المعاريف'], ['Anfa', 'أنفا'], ['Aïn Diab', 'عين الذئاب'], ['Bourgogne', 'بوركون'], ['Sidi Maârouf', 'سيدي معروف'], ['Aïn Sebaâ', 'عين السبع'], ['Hay Hassani', 'الحي الحسني'], ['Bernoussi', 'البرنوصي']],
  rabat: [['Agdal', 'أكدال'], ['Hassan', 'حسان'], ['Hay Riad', 'حي الرياض'], ['Océan', 'المحيط'], ['Souissi', 'السويسي']],
  marrakech: [['Guéliz', 'جليز'], ['Hivernage', 'الحي الشتوي'], ['Médina', 'المدينة'], ['Targa', 'تاركة']],
  tanger: [['Malabata', 'مالاباطا'], ['Centre-ville', 'وسط المدينة'], ['Iberia', 'إيبيريا']],
  fes: [['Ville nouvelle', 'المدينة الجديدة'], ['Médina', 'المدينة'], ['Saïss', 'سايس']],
  agadir: [['Talborjt', 'تالبرجت'], ['Hay Mohammadi', 'الحي المحمدي'], ['Founty', 'فونتي']],
};

const addColumns: Record<string, string[]> = {
  users: ['email TEXT', 'photo TEXT', 'referral_code TEXT', 'referred_by INT', 'city_id INT', 'deleted_at TIMESTAMPTZ'],
  categories: [`keywords TEXT NOT NULL DEFAULT ''`],
  provider_profiles: [
    `business_name TEXT NOT NULL DEFAULT ''`,
    'photo TEXT',
    'price_min INT',
    'price_max INT',
    `languages TEXT NOT NULL DEFAULT 'ar,fr'`,
    `hours TEXT NOT NULL DEFAULT ''`,
    `areas TEXT NOT NULL DEFAULT ''`,
    `certifications TEXT NOT NULL DEFAULT ''`,
    'available BOOLEAN NOT NULL DEFAULT true',
    'is_premium BOOLEAN NOT NULL DEFAULT false',
    'is_featured BOOLEAN NOT NULL DEFAULT false',
    'views INT NOT NULL DEFAULT 0',
    // Missions sans commission gagnées par parrainage, en plus de celles de bienvenue.
    'bonus_free_jobs INT NOT NULL DEFAULT 0',
    'last_active_at TIMESTAMPTZ NOT NULL DEFAULT now()',
  ],
  jobs: [
    'urgent BOOLEAN NOT NULL DEFAULT false',
    `contact_pref TEXT NOT NULL DEFAULT 'chat'`,
    // Demande adressée à des artisans choisis : les autres ne la voient pas.
    'invite_only BOOLEAN NOT NULL DEFAULT false',
    // Report proposé par l'une des parties, en attente de réponse de l'autre.
    'proposed_at TIMESTAMPTZ',
    'proposed_by INT',
    'cancel_reason TEXT',
    'reminder_sent BOOLEAN NOT NULL DEFAULT false',
  ],
  messages: ['image TEXT', `kind TEXT NOT NULL DEFAULT 'text'`, 'read_at TIMESTAMPTZ'],
  reviews: [
    'rating_quality INT',
    'rating_punctuality INT',
    'rating_communication INT',
    'rating_value INT',
    'reply TEXT',
    'replied_at TIMESTAMPTZ',
    'reported BOOLEAN NOT NULL DEFAULT false',
    'report_reason TEXT',
  ],
};

export const migrateSql: string[] = [
  ...Object.entries(addColumns).flatMap(([table, cols]) =>
    cols.map((c) => `ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${c}`),
  ),
  `CREATE UNIQUE INDEX IF NOT EXISTS users_referral ON users (referral_code)`,
  `UPDATE users SET referral_code = 'M' || upper(substr(md5(random()::text || id::text), 1, 6)) WHERE referral_code IS NULL`,

  // Fichiers envoyés (photos, justificatifs). Le contenu est sur le disque ; « private » = réservé au propriétaire et à l'équipe.
  `CREATE TABLE IF NOT EXISTS files (
     id TEXT PRIMARY KEY,
     owner_id INT NOT NULL REFERENCES users(id),
     mime TEXT NOT NULL,
     private BOOLEAN NOT NULL DEFAULT false,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS job_photos (
     job_id INT NOT NULL REFERENCES jobs(id),
     file_id TEXT NOT NULL REFERENCES files(id),
     PRIMARY KEY (job_id, file_id)
   )`,
  `CREATE TABLE IF NOT EXISTS job_invites (
     job_id INT NOT NULL REFERENCES jobs(id),
     provider_id INT NOT NULL REFERENCES users(id),
     PRIMARY KEY (job_id, provider_id)
   )`,
  // Demandes qu'un artisan a écartées (pas intéressé, hors de son périmètre).
  `CREATE TABLE IF NOT EXISTS job_declines (
     job_id INT NOT NULL REFERENCES jobs(id),
     provider_id INT NOT NULL REFERENCES users(id),
     reason TEXT NOT NULL DEFAULT '',
     PRIMARY KEY (job_id, provider_id)
   )`,
  `CREATE TABLE IF NOT EXISTS provider_photos (
     id SERIAL PRIMARY KEY,
     user_id INT NOT NULL REFERENCES users(id),
     file_id TEXT NOT NULL REFERENCES files(id),
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS provider_documents (
     id SERIAL PRIMARY KEY,
     user_id INT NOT NULL REFERENCES users(id),
     doc_type TEXT NOT NULL CHECK (doc_type IN ('cin','registre','patente','autre')),
     file_id TEXT NOT NULL REFERENCES files(id),
     status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
     reviewed_by INT REFERENCES users(id),
     reviewed_at TIMESTAMPTZ,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS provider_unavailable (
     user_id INT NOT NULL REFERENCES users(id),
     day DATE NOT NULL,
     PRIMARY KEY (user_id, day)
   )`,
  `CREATE TABLE IF NOT EXISTS favorites (
     user_id INT NOT NULL REFERENCES users(id),
     provider_id INT NOT NULL REFERENCES users(id),
     created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     PRIMARY KEY (user_id, provider_id)
   )`,
  `CREATE TABLE IF NOT EXISTS areas (
     id SERIAL PRIMARY KEY,
     city_id INT NOT NULL REFERENCES cities(id),
     name_fr TEXT NOT NULL,
     name_ar TEXT NOT NULL,
     UNIQUE (city_id, name_fr)
   )`,
  // Messages de l'équipe affichés sur l'accueil (information, campagne, partenaire).
  `CREATE TABLE IF NOT EXISTS announcements (
     id SERIAL PRIMARY KEY,
     title_fr TEXT NOT NULL,
     title_ar TEXT NOT NULL DEFAULT '',
     body_fr TEXT NOT NULL DEFAULT '',
     body_ar TEXT NOT NULL DEFAULT '',
     audience TEXT NOT NULL DEFAULT 'all' CHECK (audience IN ('all','clients','providers')),
     active BOOLEAN NOT NULL DEFAULT true,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS audit_log (
     id SERIAL PRIMARY KEY,
     admin_id INT NOT NULL REFERENCES users(id),
     action TEXT NOT NULL,
     target TEXT NOT NULL DEFAULT '',
     detail TEXT NOT NULL DEFAULT '',
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,

  // Grille de tarifs d'un artisan : « Débouchage évier — 150 DH ».
  `CREATE TABLE IF NOT EXISTS provider_prices (
     id SERIAL PRIMARY KEY,
     user_id INT NOT NULL REFERENCES users(id),
     label TEXT NOT NULL,
     price INT NOT NULL,
     position INT NOT NULL DEFAULT 0
   )`,
  `CREATE INDEX IF NOT EXISTS provider_prices_user ON provider_prices(user_id)`,
  // Messages envoyés à l'équipe depuis la page Aide de l'application.
  `CREATE TABLE IF NOT EXISTS support_messages (
     id SERIAL PRIMARY KEY,
     user_id INT NOT NULL REFERENCES users(id),
     topic TEXT NOT NULL DEFAULT 'other',
     body TEXT NOT NULL,
     job_id INT REFERENCES jobs(id),
     handled BOOLEAN NOT NULL DEFAULT false,
     answer TEXT,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,

  // Contre-proposition du client sur une offre, en attente de réponse de l'artisan.
  `ALTER TABLE offers ADD COLUMN IF NOT EXISTS counter_price INT`,
  `CREATE TABLE IF NOT EXISTS addresses (
     id SERIAL PRIMARY KEY,
     user_id INT NOT NULL REFERENCES users(id),
     label TEXT NOT NULL,
     city_id INT NOT NULL REFERENCES cities(id),
     district TEXT NOT NULL DEFAULT '',
     address TEXT NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS topup_requests (
     id SERIAL PRIMARY KEY,
     provider_id INT NOT NULL REFERENCES users(id),
     amount INT NOT NULL CHECK (amount > 0),
     method TEXT NOT NULL,
     status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','done','refused')),
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS user_reports (
     id SERIAL PRIMARY KEY,
     reporter_id INT NOT NULL REFERENCES users(id),
     target_id INT NOT NULL REFERENCES users(id),
     reason TEXT NOT NULL,
     detail TEXT NOT NULL DEFAULT '',
     handled BOOLEAN NOT NULL DEFAULT false,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,

  ...newCategories.flatMap(([slug, fr, ar, icon, services], i) => [
    `INSERT INTO categories (slug, name_fr, name_ar, icon, position) VALUES (${q(slug)}, ${q(fr)}, ${q(ar)}, ${q(icon)}, ${10 + i})
     ON CONFLICT (slug) DO NOTHING`,
    ...services.map(
      ([sfr, sar], j) =>
        `INSERT INTO services (category_id, name_fr, name_ar, position)
         SELECT c.id, ${q(sfr)}, ${q(sar)}, ${j} FROM categories c
         WHERE c.slug = ${q(slug)} AND NOT EXISTS (SELECT 1 FROM services s WHERE s.category_id = c.id AND s.name_fr = ${q(sfr)})`,
    ),
  ]),
  ...Object.entries(keywords).map(
    ([slug, words]) => `UPDATE categories SET keywords = ${q(words)} WHERE slug = ${q(slug)} AND keywords = ''`,
  ),
  ...Object.entries(areas).flatMap(([city, list]) =>
    list.map(
      ([fr, ar]) =>
        `INSERT INTO areas (city_id, name_fr, name_ar) SELECT id, ${q(fr)}, ${q(ar)} FROM cities WHERE slug = ${q(city)}
         ON CONFLICT (city_id, name_fr) DO NOTHING`,
    ),
  ),
];
