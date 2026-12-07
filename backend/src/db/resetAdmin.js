// Réinitialise le mot de passe d'un administrateur (à utiliser sur le serveur, en cas d'oubli).
//   npm run admin:reset                          -> utilise ADMIN_EMAIL et ADMIN_PASSWORD du fichier .env
//   npm run admin:reset -- admin@exemple.org Nouveau123
import bcrypt from 'bcryptjs';
import { pool } from './pool.js';

const email = (process.argv[2] || process.env.ADMIN_EMAIL || '').toLowerCase();
const password = process.argv[3] || process.env.ADMIN_PASSWORD || '';
try {
  if (!email || password.length < 8 || !/\d/.test(password) || !/[A-Za-z]/.test(password)) {
    throw new Error('Indiquez un email administrateur et un mot de passe (8 caractères minimum, lettres et chiffres).');
  }
  const { rows } = await pool.query(
    `UPDATE users SET password_hash = $2, status = 'active', must_change_password = false, updated_at = now()
      WHERE lower(email) = $1 AND role_id = (SELECT id FROM roles WHERE code = 'admin') RETURNING id`,
    [email, await bcrypt.hash(password, 12)]);
  if (!rows[0]) throw new Error(`Aucun administrateur avec l'email ${email}.`);
  console.log(`✔ Mot de passe réinitialisé pour ${email}.`);
} catch (e) {
  console.error('ERREUR :', e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
