// Profil public d'un artisan : colonnes communes, badges et score de classement.

import { firstName } from './util.ts';

export const PROVIDER_COLUMNS = `
  u.id, u.name, p.business_name, p.photo, p.bio, p.years_experience, p.jobs_done, p.rating_count, p.cancellations,
  p.price_min, p.price_max, p.languages, p.hours, p.areas, p.certifications, p.available, p.is_premium, p.is_featured,
  p.city_id, p.created_at, p.last_active_at,
  CASE WHEN p.rating_count > 0 THEN round(p.rating_sum::numeric / p.rating_count, 2)::float END AS rating,
  ci.name_fr AS city_fr, ci.name_ar AS city_ar,
  EXISTS (SELECT 1 FROM provider_documents d WHERE d.user_id = p.user_id AND d.status = 'approved') AS verified,
  (SELECT count(*)::int FROM notifications n WHERE n.user_id = p.user_id AND n.kind IN ('new_job','job_invite')) AS leads,
  (SELECT count(*)::int FROM offers o WHERE o.provider_id = p.user_id) AS offers_made,
  (SELECT round(avg(extract(epoch FROM (o.created_at - j.created_at)) / 60))::int
     FROM offers o JOIN jobs j ON j.id = o.job_id WHERE o.provider_id = p.user_id) AS response_minutes`;

export const PROVIDER_FROM = `provider_profiles p JOIN users u ON u.id = p.user_id JOIN cities ci ON ci.id = p.city_id`;

export type Badge = 'verified' | 'responsive' | 'top_rated' | 'experienced' | 'premium';

export function badgesOf(p: any): Badge[] {
  const out: Badge[] = [];
  if (p.verified) out.push('verified');
  if (p.rating_count >= 5 && p.rating >= 4.5) out.push('top_rated');
  if (p.offers_made >= 3 && p.response_minutes !== null && p.response_minutes <= 60) out.push('responsive');
  if (p.years_experience >= 10 || p.jobs_done >= 20) out.push('experienced');
  if (p.is_premium) out.push('premium');
  return out;
}

/**
 * Score de pertinence sur 100. Le métier et la ville sont déjà filtrés par la requête.
 * Le bonus premium est plafonné à 5 points : il départage deux profils proches,
 * il ne fait jamais passer un mauvais profil devant un bon.
 */
export function scoreOf(p: any, district = ''): number {
  const reputation = p.rating_count ? (p.rating / 5) * 30 * Math.min(1, 0.4 + p.rating_count / 10) : 12;
  const responseRate = p.leads ? Math.min(1, p.offers_made / p.leads) * 15 : 8;
  const m = p.response_minutes;
  const speed = m === null ? 4 : m <= 30 ? 10 : m <= 120 ? 7 : m <= 720 ? 4 : 1;
  const reliability = Math.max(0, 8 - p.cancellations * 3);
  const idleDays = (Date.now() - new Date(p.last_active_at).getTime()) / 86_400_000;
  const freshness = idleDays <= 7 ? 10 : idleDays <= 30 ? 6 : 2;
  const availability = p.available ? 10 : 0;
  const verified = p.verified ? 8 : 0;
  const experience = (Math.min(p.years_experience, 10) / 10) * 4;
  const d = district.trim().toLowerCase();
  const proximity = d && String(p.areas).toLowerCase().includes(d) ? 5 : 0;
  const premium = p.is_premium ? 5 : 0;
  return Math.round(
    reputation + responseRate + speed + reliability + freshness + availability + verified + experience + proximity + premium,
  );
}

/** Ce que voit un client : nom commercial ou prénom, badges, score. Les compteurs internes sont retirés. */
export function publicProvider(p: any, district = '') {
  const { name, leads, offers_made, last_active_at, cancellations, ...rest } = p;
  return {
    ...rest,
    display_name: p.business_name || firstName(name),
    response_rate: leads ? Math.min(100, Math.round((offers_made / leads) * 100)) : null,
    badges: badgesOf(p),
    score: scoreOf(p, district),
  };
}
