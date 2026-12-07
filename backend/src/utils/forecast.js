// Calculs statistiques simples et gratuits (consommation, tendances, prévisions, anomalies).
import { addDays, daysBetween } from './text.js';

/**
 * exits: [{ date:'YYYY-MM-DD', qty:number }], today:'YYYY-MM-DD'
 * options: { windowDays, minHistoryDays, minExits }
 */
export function computeConsumption(exits, today, { windowDays = 30, minHistoryDays = 14, minExits = 3 } = {}) {
  const from = addDays(today, -(windowDays - 1));
  const inWindow = exits.filter((e) => e.date >= from && e.date <= today);
  const total = inWindow.reduce((s, e) => s + e.qty, 0);
  const allDates = exits.map((e) => e.date).sort();
  const firstDate = allDates[0] || null;
  const historyDays = firstDate ? daysBetween(firstDate, today) + 1 : 0;
  const effectiveWindow = Math.max(1, Math.min(windowDays, historyDays));
  const dailyAvg = total / effectiveWindow;
  const enoughData = exits.length >= minExits && historyDays >= minHistoryDays;
  return {
    total,
    dailyAvg,
    monthlyEstimate: dailyAvg * 30,
    exitsCount: exits.length,
    historyDays,
    enoughData,
    warning: enoughData
      ? null
      : `Historique insuffisant (${exits.length} sortie(s) sur ${historyDays} jour(s)) : au moins ${minExits} sorties sur ${minHistoryDays} jours sont nécessaires.`,
  };
}

export function computeTrend(currentTotal, previousTotal, thresholdPct = 20) {
  if (previousTotal <= 0) {
    return { pct: null, trend: currentTotal > 0 ? 'new' : 'stable' };
  }
  const pct = ((currentTotal - previousTotal) / previousTotal) * 100;
  const trend = pct >= thresholdPct ? 'up' : pct <= -thresholdPct ? 'down' : 'stable';
  return { pct: Math.round(pct * 10) / 10, trend };
}

export function computeForecast({ quantity, dailyAvg, leadTimeDays = 7, horizonDays = 30, today }) {
  if (!(dailyAvg > 0)) {
    return { daysLeft: null, runOutDate: null, reorderDate: null, neededForHorizon: 0, toOrder: 0 };
  }
  const daysLeft = quantity / dailyAvg;
  const runOutDate = addDays(today, Math.floor(daysLeft));
  const reorderDate = addDays(today, Math.max(0, Math.floor(daysLeft - leadTimeDays)));
  const neededForHorizon = dailyAvg * horizonDays;
  const toOrder = Math.max(0, Math.ceil(neededForHorizon - quantity));
  return { daysLeft: Math.round(daysLeft * 10) / 10, runOutDate, reorderDate, neededForHorizon: Math.round(neededForHorizon * 10) / 10, toOrder };
}

/** Sorties anormales : écart > z * écart-type (au moins 5 observations). */
export function detectAnomalies(values, zScore = 3) {
  if (values.length < 5) return [];
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;
  const std = Math.sqrt(variance);
  if (std === 0) return [];
  return values
    .map((v, index) => ({ index, value: v, z: (v - mean) / std }))
    .filter((x) => x.z > zScore)
    .map((x) => ({ ...x, mean: Math.round(mean * 100) / 100 }));
}
