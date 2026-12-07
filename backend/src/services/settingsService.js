import { query } from '../db/pool.js';

export const SETTING_DEFS = {
  forecast_window_days: { label: 'Période de calcul de la consommation (jours)', def: 30, min: 7, max: 365 },
  forecast_horizon_days: { label: 'Horizon de prévision des besoins (jours)', def: 30, min: 7, max: 365 },
  lead_time_days: { label: "Délai moyen de réapprovisionnement (jours)", def: 7, min: 0, max: 120 },
  trend_threshold_pct: { label: "Seuil de variation pour une tendance (%)", def: 20, min: 5, max: 200 },
  min_history_days: { label: "Historique minimal pour une prévision (jours)", def: 14, min: 3, max: 180 },
  registration_open: { label: "Autoriser les demandes d'inscription (consultants, soumises à validation)", def: 1, min: 0, max: 1 },
  anomaly_zscore: { label: "Sensibilité des anomalies (écarts-types)", def: 3, min: 1.5, max: 6 },
};

export async function getSettings(client = { query }) {
  const { rows } = await client.query('SELECT key, value FROM settings');
  const stored = Object.fromEntries(rows.map((r) => [r.key, Number(r.value)]));
  return Object.fromEntries(Object.entries(SETTING_DEFS).map(([k, d]) => [k, Number.isFinite(stored[k]) ? stored[k] : d.def]));
}
