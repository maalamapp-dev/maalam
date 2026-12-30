// Réglages du serveur. Tout passe par des variables d'environnement,
// avec des valeurs par défaut prévues pour le développement local.

const env = process.env;

export const isProd = env.NODE_ENV === 'production';

function required(name: string, devDefault: string): string {
  const v = env[name];
  if (v) return v;
  if (isProd) throw new Error(`Variable d'environnement manquante : ${name}`);
  return devDefault;
}

export const config = {
  port: Number(env.PORT ?? 4000),
  host: env.HOST ?? '0.0.0.0',

  // Vide = base PostgreSQL embarquée (PGlite) stockée dans dataDir.
  // Renseignée = vrai serveur PostgreSQL (production).
  databaseUrl: env.DATABASE_URL ?? '',
  dataDir: env.DATA_DIR ?? './data/pg',
  // Dossier des photos et justificatifs envoyés par les utilisateurs.
  uploadDir: env.UPLOAD_DIR ?? './data/uploads',

  // Adresse de l'application (boutons « Publier une demande » du site public).
  appUrl: (env.APP_URL ?? 'http://localhost:8081').replace(/\/$/, ''),
  // Adresse publique du site, pour les liens canoniques et le plan du site.
  // Vide = déduite de la requête.
  siteUrl: (env.SITE_URL ?? '').replace(/\/$/, ''),

  jwtSecret: required('JWT_SECRET', 'dev-secret-a-changer'),

  // Tant qu'aucun fournisseur SMS n'est branché, le code de connexion est
  // affiché dans la console du serveur et renvoyé dans la réponse.
  // Interdit en production : voir sms.ts.
  devOtp: !isProd && env.DEV_OTP !== '0',

  // Numéros (format +2126XXXXXXXX) qui deviennent administrateurs à la connexion.
  adminPhones: (env.ADMIN_PHONES ?? (isProd ? '' : '+212600000000'))
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),

  // Modèle économique : commission payée par le prestataire, en % du prix.
  // Hypothèse de départ à tester, voir le cahier des charges.
  commissionPercent: Number(env.COMMISSION_PERCENT ?? 15),
  // Nombre de premières missions sans commission, pour attirer les prestataires.
  freeJobs: Number(env.FREE_JOBS ?? 3),
  // Sans confirmation du client, la mission est validée après ce délai.
  autoConfirmHours: Number(env.AUTO_CONFIRM_HOURS ?? 72),
  // Une demande sans réservation expire après ce délai.
  jobExpiryDays: Number(env.JOB_EXPIRY_DAYS ?? 14),
};

/** Commission en dirhams entiers, arrondie au dirham supérieur. */
export function commissionFor(price: number): number {
  return Math.ceil((price * config.commissionPercent) / 100);
}
