import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { api } from './api';

/**
 * Charge une ressource du serveur et la recharge à chaque retour sur l'écran.
 * `pollMs` ajoute un rafraîchissement périodique tant que l'écran est affiché.
 */
export function useResource<T>(path: string | null, opts: { pollMs?: number } = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const alive = useRef(true);

  const reload = useCallback(async () => {
    if (!path) return;
    try {
      const d = await api<T>('GET', path);
      if (alive.current) {
        setData(d);
        setError(null);
      }
    } catch (e) {
      if (alive.current) setError(e);
    } finally {
      if (alive.current) setLoading(false);
    }
  }, [path]);

  useFocusEffect(
    useCallback(() => {
      alive.current = true;
      void reload();
      const timer = opts.pollMs ? setInterval(reload, opts.pollMs) : null;
      return () => {
        alive.current = false;
        if (timer) clearInterval(timer);
      };
    }, [reload, opts.pollMs]),
  );

  return { data, error, loading, reload, setData };
}

/** Lance une action serveur en suivant son état, pour désactiver le bouton et afficher l'erreur. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true);
    setError(null);
    try {
      return await fn();
    } catch (e) {
      setError(e);
      return undefined;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, run, clearError: () => setError(null) };
}
