import { migrate } from './migrate.js';
import { pool } from './pool.js';

migrate()
  .then(() => pool.end())
  .catch((e) => { console.error('ERREUR :', e.message); process.exit(1); });
