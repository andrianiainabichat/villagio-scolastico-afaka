import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import { query } from './db/pool.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { authenticate } from './middleware/auth.js';
import authRoutes from './routes/auth.js';
import adminRoutes from './routes/admin.js';
import catalogRoutes from './routes/catalog.js';
import stockRoutes from './routes/stock.js';
import insightRoutes from './routes/insights.js';
import importRoutes from './routes/imports.js';
import archiveRoutes from './routes/archives.js';

export const app = express();
app.disable('x-powered-by');
if (env.trustProxy) app.set('trust proxy', env.trustProxy);
app.use(helmet());
app.use(cors({
  origin(origin, cb) {
    // Requêtes sans Origin (curl, tests, même domaine) acceptées ; sinon liste blanche stricte.
    if (!origin || env.corsOrigins.includes(origin)) return cb(null, true);
    return cb(new Error('Origine non autorisée par CORS'));
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));
app.use(express.json({ limit: '1mb' }));
app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 1500, standardHeaders: true, legacyHeaders: false, message: { error: 'Trop de requêtes. Réessayez plus tard.' } }));

app.get('/api/health', async (_req, res) => {
  try {
    await query('SELECT 1');
    res.json({ status: 'ok' });
  } catch {
    res.status(503).json({ status: 'database_unavailable' });
  }
});

app.use('/api/auth', authRoutes);
// Tout ce qui suit exige un utilisateur authentifié (jeton JWT valide + compte actif)
app.use('/api', authenticate);
app.use('/api', adminRoutes);
app.use('/api', catalogRoutes);
app.use('/api', stockRoutes);
app.use('/api', insightRoutes);
app.use('/api', importRoutes);
app.use('/api', archiveRoutes);
app.use(notFound);
app.use((err, req, res, next) => {
  if (err.message === 'Origine non autorisée par CORS') return res.status(403).json({ error: err.message });
  return errorHandler(err, req, res, next);
});
