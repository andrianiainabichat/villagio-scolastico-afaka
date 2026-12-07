import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, TrendingDown, TrendingUp } from 'lucide-react';
import { useAuth } from '../lib/contexts.jsx';
import { useFetch, useSectors } from '../lib/hooks.js';
import { addDaysISO, fdate, nf, todayISO } from '../lib/format.js';
import { Badge, Empty, ErrorBox, Field, Input, PageHeader, Select, Spinner, Tabs } from '../components/ui.jsx';

const TREND = { up: ['out', 'En hausse'], down: ['ok', 'En baisse'], stable: ['muted', 'Stable'], new: ['info', 'Nouvelle conso.'] };

function Overview({ sector }) {
  const { data, loading, error } = useFetch('/analytics/overview', { sector_id: sector });
  if (loading && !data) return <Spinner className="mx-auto my-10" />;
  if (error) return <ErrorBox message={error} />;
  const { items, anomalies, warnings, monthly, settings } = data;
  const top = [...items].sort((a, b) => b.window_total - a.window_total).filter((i) => i.window_total > 0).slice(0, 8);
  return (
    <div className="space-y-5">
      {warnings.map((w) => <p key={w} className="flex items-start gap-2 rounded-md border border-warn bg-warn/10 p-3 text-sm"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" />{w}</p>)}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card p-4"><h2 className="mb-3 text-xl font-semibold">Consommation mensuelle (sorties)</h2>
          {monthly.length === 0 ? <Empty title="Pas encore de sorties" /> : <div className="h-60"><ResponsiveContainer><BarChart data={monthly}><CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--line))" /><XAxis dataKey="month" tick={{ fill: 'rgb(var(--muted))', fontSize: 12 }} /><YAxis tick={{ fill: 'rgb(var(--muted))', fontSize: 12 }} /><Tooltip contentStyle={{ background: 'rgb(var(--surface))', border: '1px solid rgb(var(--line))', borderRadius: 8 }} /><Bar dataKey="total" name="Quantité sortie" fill="#FFC926" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>}
        </div>
        <div className="card p-4"><h2 className="mb-3 text-xl font-semibold">Plus consommés ({settings.forecast_window_days} derniers jours)</h2>
          {top.length === 0 ? <Empty title="Aucune sortie récente" /> : <div className="h-60"><ResponsiveContainer><BarChart data={top} layout="vertical" margin={{ left: 20 }}><CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--line))" /><XAxis type="number" tick={{ fill: 'rgb(var(--muted))', fontSize: 12 }} /><YAxis type="category" dataKey="name" width={120} tick={{ fill: 'rgb(var(--ink))', fontSize: 12 }} /><Tooltip contentStyle={{ background: 'rgb(var(--surface))', border: '1px solid rgb(var(--line))', borderRadius: 8 }} /><Bar dataKey="window_total" name="Sorties" fill="#c4452d" radius={[0, 4, 4, 0]} /></BarChart></ResponsiveContainer></div>}
        </div>
      </div>
      <div className="card overflow-x-auto">
        <h2 className="border-b border-line px-4 py-3 text-xl font-semibold">Consommation, tendance et prévisions par produit</h2>
        {items.length === 0 ? <Empty title="Aucun produit" /> : (
          <table className="w-full"><thead><tr><th className="th">Produit</th><th className="th">Stock</th><th className="th">Conso./jour</th><th className="th">Conso./mois (est.)</th><th className="th">Tendance</th><th className="th">Jours restants</th><th className="th">Épuisement estimé</th><th className="th">Réapprovisionner avant</th><th className="th">À commander ({settings.forecast_horizon_days} j)</th></tr></thead>
            <tbody>{items.map((i) => (
              <tr key={i.product_id}>
                <td className="td font-medium">{i.name}</td><td className="td">{nf(i.quantity)} {i.unit}</td>
                <td className="td">{i.enough_data ? nf(i.daily_avg) : '—'}</td><td className="td">{i.enough_data ? nf(i.monthly_estimate, 1) : '—'}</td>
                <td className="td">{i.enough_data ? <Badge tone={TREND[i.trend][0]}>{i.trend === 'up' ? <TrendingUp className="mr-1 h-3 w-3" /> : i.trend === 'down' ? <TrendingDown className="mr-1 h-3 w-3" /> : null}{TREND[i.trend][1]}{i.trend_pct !== null && i.trend !== 'stable' ? ` ${i.trend_pct > 0 ? '+' : ''}${i.trend_pct}%` : ''}</Badge> : '—'}</td>
                {i.enough_data ? (<>
                  <td className="td">{i.days_left === null ? '—' : nf(i.days_left, 0)}</td><td className="td">{fdate(i.run_out_date)}</td><td className="td">{fdate(i.reorder_date)}</td><td className="td font-semibold">{i.to_order === null ? '—' : `${nf(i.to_order, 0)} ${i.unit}`}</td>
                </>) : <td className="td text-xs text-warn" colSpan={4}>Données insuffisantes — aucune prévision. {i.warning}</td>}
              </tr>))}</tbody></table>
        )}
      </div>
      <div className="card">
        <h2 className="border-b border-line px-4 py-3 text-xl font-semibold">Anomalies détectées</h2>
        {anomalies.length === 0 ? <Empty title="Aucune anomalie">Aucune sortie ne dépasse nettement l’habitude du produit (ou historique insuffisant).</Empty> : (
          <ul className="divide-y divide-line">{anomalies.map((a, idx) => <li key={idx} className="px-4 py-2.5 text-sm"><strong>{a.name}</strong> : sortie de {nf(a.quantity)} {a.unit} le {fdate(a.date)}, alors que la moyenne est de {nf(a.usual)} {a.unit}.</li>)}</ul>
        )}
      </div>
      <p className="text-xs text-muted">Méthode : moyenne des sorties sur {settings.forecast_window_days} jours, délai de réapprovisionnement de {settings.lead_time_days} jours, minimum {settings.min_history_days} jours d’historique. Paramétrable par l’administrateur.</p>
    </div>
  );
}

function Compare({ sector }) {
  const [bTo, setBTo] = useState(todayISO());
  const [bFrom, setBFrom] = useState(addDaysISO(todayISO(), -29));
  const [aTo, setATo] = useState(addDaysISO(todayISO(), -30));
  const [aFrom, setAFrom] = useState(addDaysISO(todayISO(), -59));
  const { data, loading, error } = useFetch('/analytics/compare', { sector_id: sector, a_from: aFrom, a_to: aTo, b_from: bFrom, b_to: bTo });
  return (
    <>
      <div className="card mb-4 grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Période A — du"><Input type="date" value={aFrom} onChange={(e) => setAFrom(e.target.value)} /></Field>
        <Field label="Période A — au"><Input type="date" value={aTo} onChange={(e) => setATo(e.target.value)} /></Field>
        <Field label="Période B — du"><Input type="date" value={bFrom} onChange={(e) => setBFrom(e.target.value)} /></Field>
        <Field label="Période B — au"><Input type="date" value={bTo} max={todayISO()} onChange={(e) => setBTo(e.target.value)} /></Field>
      </div>
      <ErrorBox message={error} />
      <div className="card overflow-x-auto">
        {loading && !data ? <Spinner className="mx-auto my-8" /> : !data?.rows.length ? <Empty title="Aucune sortie sur ces périodes" /> : (
          <table className="w-full"><thead><tr><th className="th">Produit</th><th className="th">Sorties période A</th><th className="th">Sorties période B</th><th className="th">Écart</th><th className="th">Variation</th></tr></thead>
            <tbody>{data.rows.map((r) => (<tr key={r.product_id}><td className="td font-medium">{r.name}</td><td className="td">{nf(r.period_a)} {r.unit}</td><td className="td">{nf(r.period_b)} {r.unit}</td>
              <td className={`td font-semibold ${r.delta > 0 ? 'text-danger' : r.delta < 0 ? 'text-ok' : ''}`}>{r.delta > 0 ? '+' : ''}{nf(r.delta)}</td><td className="td">{r.pct === null ? '—' : `${r.pct > 0 ? '+' : ''}${r.pct} %`}</td></tr>))}</tbody></table>
        )}
      </div>
    </>
  );
}

export default function Analytics() {
  const { user } = useAuth();
  const { sectors } = useSectors();
  const [sector, setSector] = useState('');
  const [tab, setTab] = useState('overview');
  return (
    <>
      <PageHeader title="Analyses & prévisions" subtitle="Calculs statistiques simples sur vos mouvements réels — aucune donnée inventée."
        actions={user.role !== 'responsable' && <div className="w-52"><Select value={sector} onChange={(e) => setSector(e.target.value)} aria-label="Secteur"><option value="">Tous les secteurs</option>{sectors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></div>} />
      <Tabs tabs={[{ value: 'overview', label: 'Vue d’ensemble' }, { value: 'compare', label: 'Comparer deux périodes' }]} value={tab} onChange={setTab} />
      {tab === 'overview' ? <Overview sector={sector} /> : <Compare sector={sector} />}
    </>
  );
}
