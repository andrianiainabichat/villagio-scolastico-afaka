import { seed } from './seed.js';
import { pool } from './pool.js';

seed()
  .then(() => pool.end())
  .catch((e) => { console.error('ERREUR :', e.message); process.exit(1); });
