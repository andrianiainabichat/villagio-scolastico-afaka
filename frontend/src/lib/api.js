// En production, VITE_API_URL doit pointer vers l'API publique. En développement, le proxy Vite sert "/api".
const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
if (import.meta.env.PROD && !BASE) {
  console.error("VITE_API_URL n'est pas défini : l'application ne pourra pas joindre l'API.");
}

const KEY = 'afaka-token';
export const tokenStore = {
  get: () => localStorage.getItem(KEY) || sessionStorage.getItem(KEY),
  set: (t, remember) => { tokenStore.clear(); (remember ? localStorage : sessionStorage).setItem(KEY, t); },
  clear: () => { localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); },
};

function qs(params) {
  const p = new URLSearchParams();
  Object.entries(params || {}).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') p.append(k, v); });
  const s = p.toString();
  return s ? `?${s}` : '';
}

async function request(path, { method = 'GET', body, params, form } = {}) {
  const headers = {};
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  let res;
  try {
    res = await fetch(`${BASE}/api${path}${qs(params)}`, { method, headers, body: payload });
  } catch {
    throw Object.assign(new Error("Impossible de joindre le serveur. Vérifiez votre connexion."), { status: 0 });
  }
  return res;
}

export async function api(path, opts = {}) {
  const res = await request(path, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && tokenStore.get() && !path.startsWith('/auth/login')) {
      tokenStore.clear();
      window.dispatchEvent(new Event('afaka:logout'));
    }
    throw Object.assign(new Error(data.error || `Erreur ${res.status}`), { status: res.status, data });
  }
  return data;
}

/** Récupère un fichier protégé (photo) avec le jeton ; renvoie un Blob ou null s'il n'existe pas. */
export async function fetchBlob(path) {
  const res = await request(path);
  if (!res.ok) return null;
  return res.blob();
}

export async function download(path, params, fallbackName) {
  const res = await request(path, { params });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Échec de l'export.");
  }
  const blob = await res.blob();
  const cd = res.headers.get('Content-Disposition') || '';
  const name = (cd.match(/filename="([^"]+)"/) || [])[1] || fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
