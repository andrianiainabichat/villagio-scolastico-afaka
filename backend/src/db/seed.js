// Initialise rôles, permissions, secteurs, catégories et le compte administrateur. Idempotent.
import bcrypt from 'bcryptjs';
import { pool } from './pool.js';
import { ROLES, PERMISSIONS, ROLE_PERMISSIONS } from './permissionsMap.js';
import { normalizeText } from '../utils/text.js';

export async function seed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const r of ROLES) {
      await client.query('INSERT INTO roles (code, label) VALUES ($1,$2) ON CONFLICT (code) DO UPDATE SET label = EXCLUDED.label', [r.code, r.label]);
    }
    for (const [code, label] of PERMISSIONS) {
      await client.query('INSERT INTO permissions (code, label) VALUES ($1,$2) ON CONFLICT (code) DO UPDATE SET label = EXCLUDED.label', [code, label]);
    }
    for (const [role, perms] of Object.entries(ROLE_PERMISSIONS)) {
      await client.query('DELETE FROM role_permissions WHERE role_id = (SELECT id FROM roles WHERE code = $1)', [role]);
      await client.query(
        `INSERT INTO role_permissions (role_id, permission_id)
         SELECT (SELECT id FROM roles WHERE code = $1), id FROM permissions WHERE code = ANY($2::text[])`, [role, perms]);
    }
    for (const [code, name, description] of [
      ['infirmerie', 'Infirmerie', 'Médicaments et matériel de soins'],
      ['cantine', 'Cantine', 'Denrées alimentaires et consommables de cuisine'],
      ['grossiste', 'Grossiste', 'Stock central de marchandises en gros'],
    ]) {
      await client.query('INSERT INTO sectors (code, name, description) VALUES ($1,$2,$3) ON CONFLICT (code) DO NOTHING', [code, name, description]);
    }
    for (const name of ['Médicaments', 'Matériel médical', 'Denrées alimentaires', 'Boissons', 'Produits d’entretien', 'Fournitures']) {
      await client.query('INSERT INTO categories (name, normalized_name) VALUES ($1,$2) ON CONFLICT (normalized_name) DO NOTHING', [name, normalizeText(name)]);
    }
    const email = process.env.ADMIN_EMAIL?.toLowerCase();
    const password = process.env.ADMIN_PASSWORD;
    const existing = await client.query("SELECT 1 FROM users u JOIN roles r ON r.id = u.role_id WHERE r.code = 'admin' LIMIT 1");
    if (!existing.rows[0]) {
      if (!email || !password) throw new Error('Définissez ADMIN_EMAIL et ADMIN_PASSWORD pour créer le premier administrateur.');
      if (password.length < 8 || !/\d/.test(password) || !/[A-Za-z]/.test(password)) throw new Error('ADMIN_PASSWORD : 8 caractères minimum, avec lettres et chiffres.');
      await client.query(
        `INSERT INTO users (full_name, username, email, password_hash, role_id, status)
         VALUES ($1,$2,$3,$4,(SELECT id FROM roles WHERE code = 'admin'),'active')`,
        [process.env.ADMIN_FULL_NAME || 'Administrateur', (process.env.ADMIN_USERNAME || 'admin').toLowerCase(), email, await bcrypt.hash(password, 12)]);
      console.log(`✔ Administrateur créé : ${email}`);
    } else {
      console.log('Un administrateur existe déjà : aucun compte créé.');
    }
    await client.query('COMMIT');
    console.log('✔ Données de base prêtes.');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}
