import { query } from '../db/pool.js';
import { getSettings } from './settingsService.js';
import { computeConsumption, computeForecast, computeTrend, detectAnomalies } from '../utils/forecast.js';
import { addDays, todayISO } from '../utils/text.js';

export async function overview({ sectorId = null, productId = null } = {}) {
  const settings = await getSettings();
  const today = todayISO();
  const W = settings.forecast_window_days;
  const since = addDays(today, -Math.max(190, W * 2 + 1));
  const stocks = await query(
    `SELECT p.id, p.name, p.unit, p.min_threshold, c.name AS category_name, SUM(s.quantity) AS quantity
       FROM products p JOIN stocks s ON s.product_id = p.id LEFT JOIN categories c ON c.id = p.category_id
      WHERE p.is_active AND ($1::int IS NULL OR s.sector_id = $1) AND ($2::int IS NULL OR p.id = $2)
      GROUP BY p.id, c.name ORDER BY p.name`,
    [sectorId, productId],
  );
  const exits = await query(
    `SELECT m.id, m.product_id, m.movement_date::text AS date, m.quantity AS qty
       FROM stock_movements m
      WHERE m.movement_type = 'exit' AND m.movement_date >= $1::date AND ($2::int IS NULL OR m.sector_id = $2)
      ORDER BY m.movement_date LIMIT 50000`,
    [since, sectorId],
  );
  const byProduct = new Map();
  for (const e of exits.rows) {
    if (!byProduct.has(e.product_id)) byProduct.set(e.product_id, []);
    byProduct.get(e.product_id).push(e);
  }
  const prevFrom = addDays(today, -(2 * W - 1));
  const prevTo = addDays(today, -W);
  const items = [];
  const anomalies = [];
  const warnings = [];
  for (const p of stocks.rows) {
    const ex = byProduct.get(p.id) || [];
    const cons = computeConsumption(ex, today, { windowDays: W, minHistoryDays: settings.min_history_days });
    const prevTotal = ex.filter((e) => e.date >= prevFrom && e.date <= prevTo).reduce((s, e) => s + e.qty, 0);
    const curTotal = ex.filter((e) => e.date > prevTo).reduce((s, e) => s + e.qty, 0);
    const trend = computeTrend(curTotal, prevTotal, settings.trend_threshold_pct);
    const fc = cons.enoughData
      ? computeForecast({ quantity: p.quantity, dailyAvg: cons.dailyAvg, leadTimeDays: settings.lead_time_days, horizonDays: settings.forecast_horizon_days, today })
      : null;
    items.push({
      product_id: p.id, name: p.name, unit: p.unit, category_name: p.category_name, quantity: p.quantity,
      daily_avg: Math.round(cons.dailyAvg * 100) / 100,
      monthly_estimate: Math.round(cons.monthlyEstimate * 10) / 10,
      window_total: Math.round(curTotal * 100) / 100,
      previous_total: Math.round(prevTotal * 100) / 100,
      trend: trend.trend, trend_pct: trend.pct,
      enough_data: cons.enoughData, warning: cons.warning,
      days_left: fc?.daysLeft ?? null, run_out_date: fc?.runOutDate ?? null,
      reorder_date: fc?.reorderDate ?? null, needed_horizon: fc?.neededForHorizon ?? null, to_order: fc?.toOrder ?? null,
    });
    if (ex.length >= 5) {
      const found = detectAnomalies(ex.map((e) => e.qty), settings.anomaly_zscore);
      for (const a of found) anomalies.push({ product_id: p.id, name: p.name, unit: p.unit, date: ex[a.index].date, quantity: a.value, usual: a.mean });
    }
  }
  const insufficient = items.filter((i) => !i.enough_data).length;
  if (insufficient) warnings.push(`${insufficient} produit(s) n'ont pas assez d'historique de sorties : aucune prévision n'est affichée pour eux.`);

  const monthly = new Map();
  for (const e of exits.rows) {
    const k = e.date.slice(0, 7);
    monthly.set(k, (monthly.get(k) || 0) + e.qty);
  }
  const months = [...monthly.entries()].sort().slice(-6).map(([month, total]) => ({ month, total: Math.round(total * 100) / 100 }));
  return { settings, today, items, anomalies: anomalies.slice(0, 30), warnings, monthly: months };
}

export async function comparePeriods({ sectorId, aFrom, aTo, bFrom, bTo }) {
  const { rows } = await query(
    `SELECT p.id AS product_id, p.name, p.unit,
            COALESCE(SUM(m.quantity) FILTER (WHERE m.movement_date BETWEEN $2::date AND $3::date), 0) AS period_a,
            COALESCE(SUM(m.quantity) FILTER (WHERE m.movement_date BETWEEN $4::date AND $5::date), 0) AS period_b
       FROM stock_movements m JOIN products p ON p.id = m.product_id
      WHERE m.movement_type = 'exit' AND ($1::int IS NULL OR m.sector_id = $1)
        AND (m.movement_date BETWEEN $2::date AND $3::date OR m.movement_date BETWEEN $4::date AND $5::date)
      GROUP BY p.id ORDER BY p.name`,
    [sectorId, aFrom, aTo, bFrom, bTo],
  );
  return rows.map((r) => ({
    ...r,
    delta: Math.round((r.period_b - r.period_a) * 100) / 100,
    pct: r.period_a > 0 ? Math.round(((r.period_b - r.period_a) / r.period_a) * 1000) / 10 : null,
  }));
}
