import { query } from '../db/pool.js';
import { getSettings } from './settingsService.js';
import { computeConsumption, computeForecast } from '../utils/forecast.js';
import { todayISO } from '../utils/text.js';

const fmt = (n) => (Math.round(n * 100) / 100).toLocaleString('fr-FR');

/** Recalcule les alertes (rupture / stock faible / réapprovisionnement) d'un couple produit-secteur. */
export async function refreshAlerts(client, productId, sectorId) {
  const { rows } = await client.query(
    `SELECT s.quantity, p.min_threshold, p.name, p.unit, p.is_active, sec.name AS sector_name
       FROM stocks s JOIN products p ON p.id = s.product_id JOIN sectors sec ON sec.id = s.sector_id
      WHERE s.product_id = $1 AND s.sector_id = $2`,
    [productId, sectorId],
  );
  const row = rows[0];
  const wanted = {};
  if (row && row.is_active) {
    const q = row.quantity;
    const label = `${row.name} (${row.sector_name})`;
    if (q <= 0) wanted.out_of_stock = `Rupture de stock : ${label}.`;
    else if (row.min_threshold > 0 && q <= row.min_threshold) {
      wanted.low_stock = `Stock faible : ${label} — ${fmt(q)} ${row.unit} restant(s), seuil ${fmt(row.min_threshold)}.`;
    }
    if (wanted.out_of_stock || wanted.low_stock) {
      wanted.reorder = `Réapprovisionnement nécessaire : ${label}.`;
    } else {
      const settings = await getSettings(client);
      const today = todayISO();
      const { rows: ex } = await client.query(
        `SELECT movement_date::text AS date, SUM(quantity) AS qty FROM stock_movements
          WHERE movement_type = 'exit' AND product_id = $1 AND sector_id = $2 GROUP BY movement_date`,
        [productId, sectorId],
      );
      const cons = computeConsumption(ex.map((e) => ({ date: e.date, qty: e.qty })), today, {
        windowDays: settings.forecast_window_days,
        minHistoryDays: settings.min_history_days,
      });
      if (cons.enoughData) {
        const f = computeForecast({ quantity: q, dailyAvg: cons.dailyAvg, leadTimeDays: settings.lead_time_days, horizonDays: settings.forecast_horizon_days, today });
        if (f.daysLeft !== null && f.daysLeft <= settings.lead_time_days) {
          wanted.reorder = `Réapprovisionnement conseillé : ${label} — environ ${f.daysLeft} jour(s) de stock au rythme actuel.`;
        }
      }
    }
  }
  const types = ['out_of_stock', 'low_stock', 'reorder'];
  for (const type of types) {
    if (wanted[type]) {
      await client.query(
        `INSERT INTO alerts (product_id, sector_id, alert_type, message, quantity_at_alert)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (product_id, sector_id, alert_type) WHERE status = 'open'
         DO UPDATE SET message = EXCLUDED.message, quantity_at_alert = EXCLUDED.quantity_at_alert`,
        [productId, sectorId, type, wanted[type], row.quantity],
      );
    } else {
      await client.query(
        `UPDATE alerts SET status = 'resolved', resolved_at = now()
          WHERE product_id = $1 AND sector_id = $2 AND alert_type = $3 AND status = 'open'`,
        [productId, sectorId, type],
      );
    }
  }
}

export async function refreshAllAlerts() {
  const { rows } = await query('SELECT product_id, sector_id FROM stocks');
  const client = { query };
  for (const r of rows) await refreshAlerts(client, r.product_id, r.sector_id);
  return rows.length;
}

export async function refreshProductAlerts(client, productId) {
  const { rows } = await client.query('SELECT sector_id FROM stocks WHERE product_id = $1', [productId]);
  for (const r of rows) await refreshAlerts(client, productId, r.sector_id);
}
