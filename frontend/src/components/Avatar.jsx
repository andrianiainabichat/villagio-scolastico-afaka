import { useEffect, useState } from 'react';
import { fetchBlob } from '../lib/api.js';

const cache = new Map(); // "id:version" -> Promise<url|null>
const COLORS = ['#c4452d', '#2a8654', '#3276b2', '#d6800a', '#7a4fa3', '#1f8a8a', '#a8547a'];

const initials = (name = '?') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '?';

function load(id, version) {
  const key = `${id}:${version}`;
  if (!cache.has(key)) cache.set(key, fetchBlob(`/users/${id}/photo`).then((b) => (b ? URL.createObjectURL(b) : null)).catch(() => null));
  return cache.get(key);
}

/** Photo de profil (ou initiales). `version` = photo_updated_at : change quand la photo change. */
export default function Avatar({ id, version, name, size = 32, className = '' }) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let alive = true;
    setSrc(null);
    if (id && version) load(id, version).then((u) => alive && setSrc(u));
    return () => { alive = false; };
  }, [id, version]);
  const style = { width: size, height: size, fontSize: Math.max(10, size * 0.4) };
  if (src) return <img src={src} alt={name || ''} style={style} className={`shrink-0 rounded-full object-cover ring-1 ring-line ${className}`} />;
  return (
    <span aria-hidden style={{ ...style, background: COLORS[(id || 0) % COLORS.length] }} className={`grid shrink-0 place-items-center rounded-full font-bold text-white ${className}`} title={name}>
      {initials(name)}
    </span>
  );
}

/** Avatar + nom sur une ligne (colonnes « Par », « Utilisateur »). */
export function Person({ id, version, name, size = 24 }) {
  return <span className="inline-flex items-center gap-2"><Avatar id={id} version={version} name={name} size={size} /><span>{name || '—'}</span></span>;
}
