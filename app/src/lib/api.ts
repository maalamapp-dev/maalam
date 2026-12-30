import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Adresse du serveur.
 * - EXPO_PUBLIC_API_URL si elle est définie (production, ou test particulier) ;
 * - sinon le port 4000 de la machine qui sert l'application : sur le web c'est
 *   l'hôte de la page, sur téléphone (Expo Go) c'est le PC de développement.
 */
function resolveBaseUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return `http://${window.location.hostname}:4000`;
  }
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return `http://${host ?? 'localhost'}:4000`;
}

export const API_URL = resolveBaseUrl();

/** Adresse d'une photo envoyée par un utilisateur. */
export const fileUrl = (id: string) => `${API_URL}/api/files/${id}`;

export class ApiError extends Error {
  code: string;
  status: number;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let authToken: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

export async function api<T = any>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'network', 'Connexion impossible au serveur.');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 || data?.error === 'suspended') onUnauthorized?.();
    throw new ApiError(res.status, data?.error ?? 'generic', data?.message ?? 'Erreur');
  }
  return data as T;
}

// --- Types renvoyés par le serveur -------------------------------------------

export type JobStatus =
  | 'open' | 'booked' | 'on_the_way' | 'in_progress' | 'done_pending'
  | 'completed' | 'cancelled' | 'expired' | 'disputed';

export interface Me {
  id: number;
  phone: string;
  name: string;
  lang: 'fr' | 'ar';
  is_admin: boolean;
  provider_status: 'pending' | 'approved' | 'rejected' | null;
  reject_reason: string | null;
  email: string | null;
  photo: string | null;
  city_id: number | null;
  referral_code: string | null;
  has_referrer: boolean;
  referrals: number;
}

export interface Named {
  id: number;
  name_fr: string;
  name_ar: string;
}
export interface Category extends Named {
  slug: string;
  icon: string;
  keywords: string;
  services: (Named & { category_id: number })[];
}
export interface Catalog {
  cities: (Named & { slug: string; areas: Named[] })[];
  categories: Category[];
  commissionPercent: number;
  freeJobs: number;
}

export interface Offer {
  id: number;
  job_id: number;
  provider_id: number;
  price: number;
  counter_price: number | null;
  message: string;
  status: 'pending' | 'accepted' | 'rejected' | 'withdrawn';
  provider_name: string;
  business_name: string;
  provider_photo: string | null;
  verified: boolean;
  years_experience: number;
  jobs_done: number;
  rating: number | null;
  rating_count: number;
}

export interface JobSummary {
  id: number;
  title: string;
  district: string;
  scheduled_at: string;
  status: JobStatus;
  budget: number | null;
  price: number | null;
  category_fr: string;
  category_ar: string;
  category_icon: string;
  city_fr: string;
  city_ar: string;
  urgent?: boolean;
  invite_only?: boolean;
  category_id?: number;
  offers_count?: number;
}

export interface JobDetail extends JobSummary {
  client_id: number;
  provider_id: number | null;
  description: string;
  address: string;
  duration_hours: number | null;
  client_name: string;
  client_phone: string | null;
  client_rating: number | null;
  client_rating_count: number;
  provider_name: string | null;
  provider_phone: string | null;
  role: 'client' | 'provider' | 'candidate' | 'admin';
  offers: Offer[];
  reviews: { id: number; author_id: number; target_role: string; rating: number; comment: string; reply: string | null }[];
  photos: string[];
  contact_pref: 'chat' | 'call' | 'whatsapp';
  proposed_at: string | null;
  proposed_by: number | null;
  cancel_reason: string | null;
  completed_at: string | null;
  dispute: { status: 'open' | 'resolved'; reason: string; resolution: string | null } | null;
  myReviewDone: boolean;
}

export type BadgeKind = 'verified' | 'responsive' | 'top_rated' | 'experienced' | 'premium';

/** Artisan tel qu'il apparaît dans la recherche et sur son profil public. */
export interface Provider {
  id: number;
  display_name: string;
  business_name: string;
  photo: string | null;
  bio: string;
  years_experience: number;
  jobs_done: number;
  rating: number | null;
  rating_count: number;
  price_min: number | null;
  price_max: number | null;
  languages: string;
  hours: string;
  areas: string;
  certifications: string;
  available: boolean;
  is_premium: boolean;
  verified: boolean;
  city_id: number;
  city_fr: string;
  city_ar: string;
  response_minutes: number | null;
  response_rate: number | null;
  badges: BadgeKind[];
  score: number;
  is_favorite: boolean;
  category_ids?: number[];
}

export interface Review {
  id: number;
  rating: number;
  rating_quality: number | null;
  rating_punctuality: number | null;
  rating_communication: number | null;
  rating_value: number | null;
  comment: string;
  reply: string | null;
  created_at: string;
  author: string;
  job_title: string;
}

export interface ProviderDetail extends Provider {
  categories: (Named & { icon: string })[];
  photos: { id: number; file_id: string }[];
  reviews: Review[];
  unavailable: string[];
  prices: { label: string; price: number }[];
}
