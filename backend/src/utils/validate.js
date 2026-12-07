import { HttpError } from './errors.js';
import { addDays, cleanText, parseDate, parseNumber, todayISO } from './text.js';

const bad = (msg) => new HttpError(400, msg);

export const v = {
  string(val, label, { required = true, min = 1, max = 255 } = {}) {
    const s = cleanText(val, max + 1);
    if (!s) {
      if (required) throw bad(`${label} est obligatoire.`);
      return null;
    }
    if (s.length < min) throw bad(`${label} est trop court (minimum ${min} caractères).`);
    if (s.length > max) throw bad(`${label} est trop long (maximum ${max} caractères).`);
    return s;
  },
  text(val, label, { required = false, max = 2000 } = {}) {
    const s = val === null || val === undefined ? '' : String(val).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim();
    if (!s) {
      if (required) throw bad(`${label} est obligatoire.`);
      return null;
    }
    if (s.length > max) throw bad(`${label} est trop long (maximum ${max} caractères).`);
    return s;
  },
  number(val, label, { required = true, min, max, positive = false } = {}) {
    if (val === null || val === undefined || val === '') {
      if (required) throw bad(`${label} est obligatoire.`);
      return null;
    }
    const n = parseNumber(val);
    if (n === null) throw bad(`${label} doit être un nombre valide.`);
    if (positive && n <= 0) throw bad(`${label} doit être supérieur à 0.`);
    if (min !== undefined && n < min) throw bad(`${label} doit être ≥ ${min}.`);
    if (max !== undefined && n > max) throw bad(`${label} doit être ≤ ${max}.`);
    return Math.round(n * 1000) / 1000;
  },
  int(val, label, { required = true, min = 1 } = {}) {
    if (val === null || val === undefined || val === '') {
      if (required) throw bad(`${label} est obligatoire.`);
      return null;
    }
    const n = Number(val);
    if (!Number.isInteger(n) || n < min) throw bad(`${label} est invalide.`);
    return n;
  },
  date(val, label, { required = false, allowFuture = false } = {}) {
    if (val === null || val === undefined || val === '') {
      if (required) throw bad(`${label} est obligatoire.`);
      return todayISO();
    }
    const d = parseDate(val);
    if (!d) throw bad(`${label} est invalide (format AAAA-MM-JJ).`);
    // +1 jour de tolérance : le navigateur et le serveur peuvent être dans des fuseaux horaires différents
    if (!allowFuture && d > addDays(todayISO(), 1)) throw bad(`${label} ne peut pas être dans le futur.`);
    return d;
  },
  oneOf(val, label, list, { required = true } = {}) {
    if ((val === null || val === undefined || val === '') && !required) return null;
    if (!list.includes(val)) throw bad(`${label} est invalide.`);
    return val;
  },
  email(val, label = 'Email') {
    const s = v.string(val, label, { max: 160 }).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)) throw bad(`${label} est invalide.`);
    return s;
  },
  username(val) {
    const s = v.string(val, "Nom d'utilisateur", { min: 3, max: 40 }).toLowerCase();
    if (!/^[a-z0-9._-]+$/.test(s)) throw bad("Le nom d'utilisateur ne peut contenir que lettres, chiffres, point, tiret et underscore.");
    return s;
  },
  password(val) {
    const s = String(val ?? '');
    if (s.length < 8) throw bad('Le mot de passe doit contenir au moins 8 caractères.');
    if (s.length > 128) throw bad('Le mot de passe est trop long.');
    if (!/[A-Za-z]/.test(s) || !/\d/.test(s)) throw bad('Le mot de passe doit contenir au moins une lettre et un chiffre.');
    return s;
  },
  bool(val, def = false) {
    if (val === undefined || val === null || val === '') return def;
    return val === true || val === 'true' || val === 1 || val === '1';
  },
};

export function pagination(query, { defaultSize = 25, maxSize = 200 } = {}) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const pageSize = Math.min(maxSize, Math.max(1, parseInt(query.pageSize, 10) || defaultSize));
  return { page, pageSize, offset: (page - 1) * pageSize };
}
