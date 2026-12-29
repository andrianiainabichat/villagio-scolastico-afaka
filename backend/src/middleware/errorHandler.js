import multer from 'multer';
import { env } from '../config/env.js';
import { describeDbError } from '../utils/errors.js';

export function notFound(_req, res) {
  res.status(404).json({ error: 'Ressource introuvable.' });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  if (err instanceof multer.MulterError) {
    const photo = (req.originalUrl || '').includes('/auth/photo');
    const msg = err.code === 'LIMIT_FILE_SIZE' ? (photo ? 'Photo trop volumineuse (400 Ko maximum).' : `Fichier trop volumineux (maximum ${env.maxUploadMb} Mo).`) : 'Téléversement invalide.';
    return res.status(400).json({ error: msg });
  }
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Corps de requête JSON invalide.' });
  if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message, details: err.details });
  // Violations de contraintes PostgreSQL
  if (err.code === '23505') return res.status(409).json({ error: 'Cet enregistrement existe déjà (doublon).' });
  if (err.code === '23503') return res.status(409).json({ error: "Opération impossible : des données liées existent." });
  if (err.code === '23514') {
    console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl} contrainte ${err.constraint} :`, err.detail || err.message);
    return res.status(409).json({ error: `Opération refusée : ${describeDbError(err)}.` });
  }
  console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`, err);
  res.status(500).json({ error: 'Erreur interne du serveur.' });
}
