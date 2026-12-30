import type { Lang } from './i18n';

const locale = (lang: Lang) => (lang === 'ar' ? 'ar-MA' : 'fr-FR');

/** « mar. 5 janv., 10:00 » */
export function formatDateTime(iso: string, lang: Lang): string {
  const d = new Date(iso);
  const day = d.toLocaleDateString(locale(lang), { weekday: 'short', day: 'numeric', month: 'short' });
  const time = d.toLocaleTimeString(locale(lang), { hour: '2-digit', minute: '2-digit', hour12: false });
  return `${day}, ${time}`;
}

/** Vrai si ce moment est déjà passé. */
export const isPast = (iso: string) => new Date(iso).getTime() < Date.now();

export function formatDay(d: Date, lang: Lang): string {
  return d.toLocaleDateString(locale(lang), { weekday: 'short', day: 'numeric', month: 'short' });
}

export function formatTime(iso: string, lang: Lang): string {
  return new Date(iso).toLocaleTimeString(locale(lang), { hour: '2-digit', minute: '2-digit', hour12: false });
}
