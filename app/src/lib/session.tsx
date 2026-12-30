// Session de l'utilisateur : jeton, profil, langue et mode (client ou artisan).

import * as SecureStore from 'expo-secure-store';
import { createContext, use, useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { Platform } from 'react-native';
import { api, setAuthToken, setUnauthorizedHandler, type Catalog, type Me, type Named } from './api';
import { hasKey, translate, type Lang, type TKey } from './i18n';

export type Mode = 'client' | 'provider';

// Le jeton est gardé dans le stockage sécurisé du téléphone ; sur le web, dans localStorage.
const storage = {
  async get(key: string): Promise<string | null> {
    if (Platform.OS === 'web') return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
    return SecureStore.getItemAsync(key);
  },
  async set(key: string, value: string | null): Promise<void> {
    if (Platform.OS === 'web') {
      if (typeof localStorage === 'undefined') return;
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } else if (value === null) await SecureStore.deleteItemAsync(key);
    else await SecureStore.setItemAsync(key, value);
  },
};

interface Session {
  loading: boolean;
  user: Me | null;
  catalog: Catalog | null;
  lang: Lang;
  rtl: boolean;
  mode: Mode;
  t: (key: TKey, vars?: Record<string, string | number>) => string;
  /** Traduit un code d'erreur du serveur, ou renvoie son message. */
  errorText: (e: unknown) => string;
  /** Nom d'une catégorie, d'un service ou d'une ville dans la langue courante. */
  label: (item: Named | { fr: string; ar: string }) => string;
  signIn: (token: string, user: Me) => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<Me | null>;
  setLang: (lang: Lang) => Promise<void>;
  setMode: (mode: Mode) => Promise<void>;
}

const Ctx = createContext<Session | null>(null);

export function useSession(): Session {
  const v = use(Ctx);
  if (!v) throw new Error('useSession doit être utilisé dans <SessionProvider>');
  return v;
}

export function SessionProvider({ children }: PropsWithChildren) {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<Me | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [lang, setLangState] = useState<Lang>('fr');
  const [mode, setModeState] = useState<Mode>('client');

  const signOut = useCallback(async () => {
    setAuthToken(null);
    setUser(null);
    setModeState('client');
    await storage.set('token', null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => void signOut());
    (async () => {
      const [token, savedLang, savedMode] = await Promise.all([
        storage.get('token'),
        storage.get('lang'),
        storage.get('mode'),
      ]);
      if (savedLang === 'ar' || savedLang === 'fr') setLangState(savedLang);
      if (token) {
        setAuthToken(token);
        try {
          const me = await api<Me>('GET', '/me');
          setUser(me);
          if (savedMode === 'provider' && me.provider_status === 'approved') setModeState('provider');
        } catch {
          // Jeton expiré ou serveur injoignable : retour à l'écran de connexion.
          setAuthToken(null);
        }
      }
      setLoading(false);
    })();
  }, [signOut]);

  // Le catalogue (villes, catégories) est public et change rarement : chargé une fois.
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api<Catalog>('GET', '/catalog')
        .then((c) => !cancelled && setCatalog(c))
        .catch(() => !cancelled && setTimeout(load, 4000));
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const value = useMemo<Session>(() => {
    const t = (key: TKey, vars?: Record<string, string | number>) => translate(lang, key, vars);
    return {
      loading,
      user,
      catalog,
      lang,
      rtl: lang === 'ar',
      mode,
      t,
      errorText: (e) => {
        const code = (e as { code?: string })?.code;
        const key = `e_${code}`;
        if (code && hasKey(key)) return t(key);
        return (e as Error)?.message || t('e_generic');
      },
      label: (item) =>
        'name_fr' in item ? (lang === 'ar' ? item.name_ar : item.name_fr) : lang === 'ar' ? item.ar : item.fr,
      signIn: async (token, me) => {
        setAuthToken(token);
        await storage.set('token', token);
        setUser(me);
      },
      signOut,
      refreshUser: async () => {
        try {
          const me = await api<Me>('GET', '/me');
          setUser(me);
          return me;
        } catch {
          return null;
        }
      },
      setLang: async (next) => {
        setLangState(next);
        await storage.set('lang', next);
        if (user) api('PATCH', '/me', { lang: next }).catch(() => {});
      },
      setMode: async (next) => {
        setModeState(next);
        await storage.set('mode', next);
      },
    };
  }, [loading, user, catalog, lang, mode, signOut]);

  return <Ctx value={value}>{children}</Ctx>;
}
