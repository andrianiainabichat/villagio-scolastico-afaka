import pg from 'pg';
import { env } from '../config/env.js';

// NUMERIC (1700) -> nombre JS ; COUNT/BIGINT (20) -> entier JS ; DATE (1082) -> 'YYYY-MM-DD'
pg.types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v)));
pg.types.setTypeParser(20, (v) => (v === null ? null : parseInt(v, 10)));
pg.types.setTypeParser(1082, (v) => v);

export const pool = new pg.Pool({
  connectionString: env.databaseUrl,
  ssl: env.dbSsl ? { rejectUnauthorized: false } : false,
  // En serverless (Vercel), chaque instance garde peu de connexions : utilisez l'adresse « pooler » de votre base.
  max: Number(process.env.DB_POOL_MAX || (process.env.VERCEL ? 3 : 10)),
  idleTimeoutMillis: process.env.VERCEL ? 10000 : 30000,
});
pool.on('error', (err) => console.error('Connexion PostgreSQL inactive interrompue :', err.message));

export const query = (text, params) => pool.query(text, params);

export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  } finally {
    client.release();
  }
}
