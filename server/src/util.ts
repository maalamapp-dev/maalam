import type { Queryable } from './db.ts';

/** Erreur renvoyée telle quelle au client : code stable (traduit par l'application) + message en français. */
export class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const badRequest = (code: string, msg: string) => new HttpError(400, code, msg);
export const forbidden = (code = 'forbidden', msg = 'Action non autorisée.') => new HttpError(403, code, msg);
export const notFound = (msg = 'Introuvable.') => new HttpError(404, 'not_found', msg);
export const conflict = (code: string, msg: string) => new HttpError(409, code, msg);

/**
 * Met un numéro marocain au format international : +212 suivi de 9 chiffres.
 * Accepte 06…, 07…, 05…, +212…, 00212…, avec espaces, points ou tirets.
 */
export function normalizePhone(input: string): string | null {
  let p = input.replace(/[\s.\-()]/g, '');
  if (p.startsWith('00212')) p = '+212' + p.slice(5);
  else if (p.startsWith('212')) p = '+' + p;
  else if (p.startsWith('0')) p = '+212' + p.slice(1);
  return /^\+212[5-7]\d{8}$/.test(p) ? p : null;
}

/**
 * Avant la réservation, les coordonnées sont masquées dans les messages,
 * pour que la mise en relation reste sur la plateforme.
 */
export function maskContacts(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '•••')
    .replace(/(?:\+|00)?\d(?:[\s.\-]?\d){7,}/g, '•••');
}

export async function notify(
  q: Queryable,
  userId: number,
  kind: string,
  jobId: number | null,
  data: Record<string, unknown> = {},
): Promise<void> {
  await q.query('INSERT INTO notifications (user_id, kind, job_id, data) VALUES ($1, $2, $3, $4)', [
    userId,
    kind,
    jobId,
    JSON.stringify(data),
  ]);
}

/** Prénom seul : ce que voit l'autre partie avant la réservation. */
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? '';
