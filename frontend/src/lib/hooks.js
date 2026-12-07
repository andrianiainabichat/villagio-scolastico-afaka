import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

/** Charge une ressource ; renvoie { data, loading, error, reload }. */
export function useFetch(path, params, enabled = true) {
  const [state, setState] = useState({ data: null, loading: enabled, error: '' });
  const key = JSON.stringify([path, params]);
  const load = useCallback(() => {
    if (!enabled) return Promise.resolve();
    setState((s) => ({ ...s, loading: true, error: '' }));
    return api(path, { params }).then((data) => setState({ data, loading: false, error: '' }))
      .catch((e) => setState({ data: null, loading: false, error: e.message }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load };
}

export const useSectors = () => {
  const r = useFetch('/sectors');
  return { sectors: r.data?.sectors || [], ...r };
};
