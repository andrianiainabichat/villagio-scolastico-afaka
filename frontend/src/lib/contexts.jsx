import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, AlertTriangle, X } from 'lucide-react';
import { api, tokenStore } from './api.js';

/* ---------- Thème clair / sombre ---------- */
const ThemeCtx = createContext(null);
export const useTheme = () => useContext(ThemeCtx);

export function ThemeProvider({ children }) {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try { localStorage.setItem('afaka-theme', dark ? 'dark' : 'light'); } catch { /* ignore */ }
  }, [dark]);
  const value = useMemo(() => ({ dark, toggle: () => setDark((d) => !d) }), [dark]);
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

/* ---------- Notifications ---------- */
const ToastCtx = createContext(null);
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((type, message) => {
    const id = Math.random().toString(36).slice(2);
    setItems((l) => [...l, { id, type, message }]);
    setTimeout(() => setItems((l) => l.filter((t) => t.id !== id)), type === 'error' ? 7000 : 4000);
  }, []);
  const value = useMemo(() => ({ success: (m) => push('success', m), error: (m) => push('error', m) }), [push]);
  return (
    <ToastCtx.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed right-4 top-16 z-[100] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`pointer-events-auto flex items-start gap-3 rounded-lg border bg-surface p-3 shadow-lg ${t.type === 'error' ? 'border-danger' : 'border-ok'}`}>
            {t.type === 'error' ? <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger" /> : <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-ok" />}
            <p className="flex-1 text-sm">{t.message}</p>
            <button onClick={() => setItems((l) => l.filter((x) => x.id !== t.id))} aria-label="Fermer"><X className="h-4 w-4 text-muted" /></button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- Authentification ---------- */
const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!tokenStore.get());

  useEffect(() => {
    if (!tokenStore.get()) return;
    api('/auth/me').then((d) => setUser(d.user)).catch(() => tokenStore.clear()).finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    const h = () => setUser(null);
    window.addEventListener('afaka:logout', h);
    return () => window.removeEventListener('afaka:logout', h);
  }, []);

  const login = useCallback(async (identifier, password, remember, portal) => {
    const d = await api('/auth/login', { method: 'POST', body: { identifier, password, remember, portal } });
    tokenStore.set(d.token, remember);
    setUser(d.user);
  }, []);
  const logout = useCallback(async () => {
    try { await api('/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
    tokenStore.clear();
    setUser(null);
  }, []);
  const can = useCallback((perm) => !!user?.permissions?.includes(perm), [user]);
  const refresh = useCallback(() => api('/auth/me').then((d) => setUser(d.user)), []);
  const value = useMemo(() => ({ user, loading, login, logout, can, refresh }), [user, loading, login, logout, can, refresh]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
