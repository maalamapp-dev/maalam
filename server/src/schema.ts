// Tables et données de référence. Les montants sont en dirhams entiers.

export const JOB_STATUSES = [
  'open', //         publiée, en attente d'offres
  'booked', //       une offre est acceptée
  'on_the_way', //   le prestataire est en route
  'in_progress', //  le prestataire est arrivé
  'done_pending', // le prestataire a terminé, le client doit confirmer
  'completed', //    confirmée (ou validée automatiquement)
  'cancelled',
  'expired',
  'disputed',
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

const list = (xs: readonly string[]) => xs.map((x) => `'${x}'`).join(',');

export const schemaSql: string[] = [
  `CREATE TABLE IF NOT EXISTS cities (
     id SERIAL PRIMARY KEY,
     slug TEXT UNIQUE NOT NULL,
     name_fr TEXT NOT NULL,
     name_ar TEXT NOT NULL,
     lat DOUBLE PRECISION, lng DOUBLE PRECISION,
     active BOOLEAN NOT NULL DEFAULT true
   )`,
  `CREATE TABLE IF NOT EXISTS categories (
     id SERIAL PRIMARY KEY,
     slug TEXT UNIQUE NOT NULL,
     name_fr TEXT NOT NULL,
     name_ar TEXT NOT NULL,
     icon TEXT NOT NULL,
     position INT NOT NULL DEFAULT 0,
     active BOOLEAN NOT NULL DEFAULT true
   )`,
  `CREATE TABLE IF NOT EXISTS services (
     id SERIAL PRIMARY KEY,
     category_id INT NOT NULL REFERENCES categories(id),
     name_fr TEXT NOT NULL,
     name_ar TEXT NOT NULL,
     position INT NOT NULL DEFAULT 0
   )`,
  `CREATE TABLE IF NOT EXISTS users (
     id SERIAL PRIMARY KEY,
     phone TEXT UNIQUE NOT NULL,
     name TEXT NOT NULL DEFAULT '',
     lang TEXT NOT NULL DEFAULT 'fr',
     is_admin BOOLEAN NOT NULL DEFAULT false,
     suspended BOOLEAN NOT NULL DEFAULT false,
     -- Note reçue en tant que client (les prestataires notent aussi les clients).
     client_rating_sum INT NOT NULL DEFAULT 0,
     client_rating_count INT NOT NULL DEFAULT 0,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS otp_codes (
     phone TEXT PRIMARY KEY,
     code_hash TEXT NOT NULL,
     expires_at TIMESTAMPTZ NOT NULL,
     attempts INT NOT NULL DEFAULT 0
   )`,
  `CREATE TABLE IF NOT EXISTS provider_profiles (
     user_id INT PRIMARY KEY REFERENCES users(id),
     bio TEXT NOT NULL DEFAULT '',
     city_id INT NOT NULL REFERENCES cities(id),
     years_experience INT NOT NULL DEFAULT 0,
     status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
     reject_reason TEXT,
     balance INT NOT NULL DEFAULT 0,
     rating_sum INT NOT NULL DEFAULT 0,
     rating_count INT NOT NULL DEFAULT 0,
     jobs_done INT NOT NULL DEFAULT 0,
     cancellations INT NOT NULL DEFAULT 0,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS provider_categories (
     user_id INT NOT NULL REFERENCES users(id),
     category_id INT NOT NULL REFERENCES categories(id),
     PRIMARY KEY (user_id, category_id)
   )`,
  `CREATE TABLE IF NOT EXISTS jobs (
     id SERIAL PRIMARY KEY,
     client_id INT NOT NULL REFERENCES users(id),
     category_id INT NOT NULL REFERENCES categories(id),
     service_id INT REFERENCES services(id),
     title TEXT NOT NULL,
     description TEXT NOT NULL DEFAULT '',
     city_id INT NOT NULL REFERENCES cities(id),
     district TEXT NOT NULL DEFAULT '',
     -- Adresse précise : montrée au prestataire seulement après réservation.
     address TEXT NOT NULL DEFAULT '',
     scheduled_at TIMESTAMPTZ NOT NULL,
     duration_hours NUMERIC(4,1),
     budget INT,
     status TEXT NOT NULL DEFAULT 'open' CHECK (status IN (${list(JOB_STATUSES)})),
     accepted_offer_id INT,
     provider_id INT REFERENCES users(id),
     price INT,
     commission INT,
     done_at TIMESTAMPTZ,
     completed_at TIMESTAMPTZ,
     cancelled_by INT REFERENCES users(id),
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE INDEX IF NOT EXISTS jobs_feed ON jobs (status, city_id, category_id)`,
  `CREATE INDEX IF NOT EXISTS jobs_client ON jobs (client_id)`,
  `CREATE INDEX IF NOT EXISTS jobs_provider ON jobs (provider_id)`,
  `CREATE TABLE IF NOT EXISTS offers (
     id SERIAL PRIMARY KEY,
     job_id INT NOT NULL REFERENCES jobs(id),
     provider_id INT NOT NULL REFERENCES users(id),
     price INT NOT NULL CHECK (price > 0),
     message TEXT NOT NULL DEFAULT '',
     status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected','withdrawn')),
     created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     UNIQUE (job_id, provider_id)
   )`,
  `CREATE TABLE IF NOT EXISTS messages (
     id SERIAL PRIMARY KEY,
     offer_id INT NOT NULL REFERENCES offers(id),
     sender_id INT NOT NULL REFERENCES users(id),
     body TEXT NOT NULL,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE INDEX IF NOT EXISTS messages_offer ON messages (offer_id, id)`,
  `CREATE TABLE IF NOT EXISTS reviews (
     id SERIAL PRIMARY KEY,
     job_id INT NOT NULL REFERENCES jobs(id),
     author_id INT NOT NULL REFERENCES users(id),
     target_id INT NOT NULL REFERENCES users(id),
     -- 'provider' = avis du client sur le prestataire ; 'client' = l'inverse.
     target_role TEXT NOT NULL CHECK (target_role IN ('provider','client')),
     rating INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
     comment TEXT NOT NULL DEFAULT '',
     hidden BOOLEAN NOT NULL DEFAULT false,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     UNIQUE (job_id, author_id)
   )`,
  `CREATE TABLE IF NOT EXISTS wallet_tx (
     id SERIAL PRIMARY KEY,
     provider_id INT NOT NULL REFERENCES users(id),
     amount INT NOT NULL,
     kind TEXT NOT NULL CHECK (kind IN ('topup','commission','free_commission','refund','adjust')),
     job_id INT REFERENCES jobs(id),
     note TEXT NOT NULL DEFAULT '',
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS disputes (
     id SERIAL PRIMARY KEY,
     job_id INT NOT NULL REFERENCES jobs(id),
     opener_id INT NOT NULL REFERENCES users(id),
     reason TEXT NOT NULL,
     status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
     resolution TEXT,
     -- Statut de la mission avant le litige, pour savoir quoi faire à la résolution.
     previous_status TEXT NOT NULL,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     resolved_at TIMESTAMPTZ
   )`,
  `CREATE TABLE IF NOT EXISTS notifications (
     id SERIAL PRIMARY KEY,
     user_id INT NOT NULL REFERENCES users(id),
     kind TEXT NOT NULL,
     job_id INT REFERENCES jobs(id),
     data JSONB NOT NULL DEFAULT '{}',
     read_at TIMESTAMPTZ,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE INDEX IF NOT EXISTS notifications_user ON notifications (user_id, id DESC)`,
];

// --- Données de référence -------------------------------------------------

const cities: [string, string, string, number, number][] = [
  ['casablanca', 'Casablanca', 'الدار البيضاء', 33.5731, -7.5898],
  ['rabat', 'Rabat', 'الرباط', 34.0209, -6.8416],
  ['marrakech', 'Marrakech', 'مراكش', 31.6295, -7.9811],
  ['tanger', 'Tanger', 'طنجة', 35.7595, -5.834],
  ['fes', 'Fès', 'فاس', 34.0181, -5.0078],
  ['agadir', 'Agadir', 'أكادير', 30.4278, -9.5981],
];

// Les dix catégories de la spécification maalam.ma, avec quelques services chacune.
const catalog: [string, string, string, string, [string, string][]][] = [
  ['bricolage', 'Bricolage', 'أشغال منزلية', 'hammer', [
    ['Montage de meubles', 'تركيب الأثاث'],
    ['Fixation murale (TV, étagères, rideaux)', 'تثبيت على الحائط'],
    ['Peinture', 'صباغة'],
    ['Petites réparations', 'إصلاحات صغيرة'],
  ]],
  ['plomberie', 'Plomberie', 'السباكة', 'water', [
    ['Réparation de fuite', 'إصلاح تسرب الماء'],
    ['Débouchage', 'تسريح القنوات'],
    ['Installation de robinet ou lavabo', 'تركيب صنبور أو مغسلة'],
    ['Chauffe-eau', 'سخان الماء'],
  ]],
  ['electricite', 'Électricité', 'الكهرباء', 'flash', [
    ['Panne électrique', 'عطل كهربائي'],
    ['Prises et interrupteurs', 'مقابس ومفاتيح'],
    ['Luminaires', 'تركيب الإنارة'],
    ['Climatiseur', 'مكيف الهواء'],
  ]],
  ['menage', 'Ménage', 'التنظيف', 'sparkles', [
    ['Ménage ponctuel', 'تنظيف منزلي'],
    ['Grand ménage', 'تنظيف شامل'],
    ['Nettoyage après travaux', 'تنظيف بعد الأشغال'],
    ['Nettoyage de vitres', 'تنظيف الزجاج'],
  ]],
  ['demenagement', 'Déménagement', 'نقل الأثاث', 'cube', [
    ['Aide au déménagement', 'مساعدة في الترحيل'],
    ['Camion avec chauffeur', 'شاحنة مع سائق'],
    ['Déplacer un meuble', 'نقل قطعة أثاث'],
  ]],
  ['jardinage', 'Jardinage', 'البستنة', 'leaf', [
    ['Tonte et entretien', 'قص العشب والصيانة'],
    ['Taille de haies et arbres', 'تقليم الأشجار'],
    ['Arrosage et plantation', 'السقي والغرس'],
  ]],
  ['informatique', 'Informatique', 'المعلوميات', 'laptop', [
    ['Dépannage ordinateur', 'إصلاح الحاسوب'],
    ['Installation Wi-Fi ou box', 'تركيب الويفي'],
    ['Installation imprimante', 'تركيب الطابعة'],
  ]],
  ['baby-sitting', 'Baby-sitting', 'رعاية الأطفال', 'happy', [
    ['Garde ponctuelle', 'رعاية مؤقتة'],
    ['Garde en soirée', 'رعاية مسائية'],
  ]],
  ['pet-sitting', 'Pet-sitting', 'رعاية الحيوانات', 'paw', [
    ['Garde de chat ou chien', 'رعاية قط أو كلب'],
    ['Promenade de chien', 'تمشية الكلب'],
  ]],
  ['cours', 'Cours particuliers', 'دروس خصوصية', 'school', [
    ['Mathématiques', 'الرياضيات'],
    ['Langues', 'اللغات'],
    ['Soutien scolaire', 'الدعم المدرسي'],
  ]],
];

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;

export const seedSql: string[] = [
  ...cities.map(
    ([slug, fr, ar, lat, lng]) =>
      `INSERT INTO cities (slug, name_fr, name_ar, lat, lng) VALUES (${q(slug)}, ${q(fr)}, ${q(ar)}, ${lat}, ${lng})`,
  ),
  ...catalog.flatMap(([slug, fr, ar, icon, services], i) => [
    `INSERT INTO categories (slug, name_fr, name_ar, icon, position) VALUES (${q(slug)}, ${q(fr)}, ${q(ar)}, ${q(icon)}, ${i})`,
    ...services.map(
      ([sfr, sar], j) =>
        `INSERT INTO services (category_id, name_fr, name_ar, position)
         SELECT id, ${q(sfr)}, ${q(sar)}, ${j} FROM categories WHERE slug = ${q(slug)}`,
    ),
  ]),
];
