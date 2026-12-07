import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, Archive, ArrowDownRight, ArrowUpRight, Boxes, UserCheck, Package, PackageX, ArrowDownToLine, ArrowUpFromLine } from 'lucide-react';
import { useAuth } from '../lib/contexts.jsx';
import { useFetch, useSectors } from '../lib/hooks.js';
import { addDaysISO, fdate, nf, todayISO } from '../lib/format.js';
import Avatar from '../components/Avatar.jsx';
import { Badge, Empty, ErrorBox, Field, PageHeader, ResetButton, Select, Input, Spinner, StatCard } from '../components/ui.jsx';

const PRESETS = [
  { label: '7 j', from: () => addDaysISO(todayISO(), -6) },
  { label: '30 j', from: () => addDaysISO(todayISO(), -29) },
  { label: '90 j', from: () => addDaysISO(todayISO(), -89) },
  { label: 'Cette année', from: () => `${todayISO().slice(0, 4)}-01-01` },
];
const ALERT_TONE = { out_of_stock: ['out', 'Rupture'], low_stock: ['low', 'Stock faible'], reorder: ['info', 'À réapprovisionner'] };

export function MovementList({ title, icon: Icon, rows, empty }) {
  return (
    <div className="card">
      <h2 className="flex items-center gap-2 border-b border-line px-4 py-3 text-xl font-semibold"><Icon className="h-5 w-5" />{title}</h2>
      {rows.length === 0 ? <Empty title={empty} /> : (
        <ul className="divide-y divide-line">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <Avatar id={r.user_id} version={r.user_photo} name={r.user_name} size={28} />
              <div className="min-w-0 flex-1"><p className="truncate font-medium">{r.product_name}</p><p className="truncate text-xs text-muted">{r.sector_name} · {fdate(r.movement_date)} · {r.user_name}</p></div>
              <span className="shrink-0 font-semibold">{nf(r.quantity)} {r.unit}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Série complète jour par jour (jours sans mouvement = 0) ; regroupée par semaine si la période est longue. */
function buildSeries(evolution, from, to) {
  const map = new Map(evolution.map((e) => [String(e.date).slice(0, 10), e]));
  const pts = [];
  for (let d = from, n = 0; d <= to && n < 800; d = addDaysISO(d, 1), n += 1) pts.push({ date: d, entries: Number(map.get(d)?.entries || 0), exits: Number(map.get(d)?.exits || 0) });
  if (pts.length <= 92) return pts.map((p) => ({ ...p, label: fdate(p.date).slice(0, 5) }));
  const weeks = [];
  for (let i = 0; i < pts.length; i += 7) {
    const chunk = pts.slice(i, i + 7);
    weeks.push({ date: chunk[0].date, entries: chunk.reduce((a, c) => a + c.entries, 0), exits: chunk.reduce((a, c) => a + c.exits, 0), label: fdate(chunk[0].date).slice(0, 5), weekly: true });
  }
  return weeks;
}

function Variation({ cur, prev, goodWhenUp }) {
  if (!prev) return <span className="text-xs text-muted">pas de période précédente</span>;
  const pct = Math.round(((cur - prev) / prev) * 1000) / 10;
  const up = pct >= 0;
  const good = pct === 0 ? null : up === goodWhenUp;
  const tone = good === null ? 'bg-surface2 text-muted' : good ? 'bg-ok/15 text-ok' : 'bg-danger/15 text-danger';
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return <span className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-bold ${tone}`}><Icon className="h-3.5 w-3.5" />{up ? '+' : ''}{pct} %</span>;
}

function FlowTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-xl border border-white/60 bg-white/85 px-3 py-2 text-sm shadow-lg backdrop-blur dark:border-white/10 dark:bg-neutral-800/90">
      <p className="mb-1 text-xs font-semibold text-muted">{p.weekly ? `Semaine du ${fdate(p.date)}` : fdate(p.date)}</p>
      {payload.map((x) => <p key={x.dataKey} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: x.stroke }} />{x.dataKey === 'entries' ? 'Entrées' : 'Sorties'} : <strong>{nf(x.value)}</strong></p>)}
    </div>
  );
}

/** Évolution des entrées et sorties : aires dégradées, totaux et variation par rapport à la période précédente. */
function FlowChart({ evolution, previous, from, to }) {
  const [view, setView] = useState('both');
  const series = buildSeries(evolution, from, to);
  const totals = evolution.reduce((a, e) => ({ entries: a.entries + Number(e.entries), exits: a.exits + Number(e.exits) }), { entries: 0, exits: 0 });
  const prev = { entries: Number(previous?.entries || 0), exits: Number(previous?.exits || 0) };
  const tick = { fill: 'rgb(var(--muted))', fontSize: 12 };
  return (
    <div className="glass p-4 lg:col-span-2">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-semibold"><ArrowUpRight className="h-5 w-5 text-ok" />Évolution des mouvements</h2>
          <p className="text-xs text-muted">Du {fdate(from)} au {fdate(to)}{series.some((p) => p.weekly) ? ' (regroupé par semaine)' : ''}</p>
        </div>
        <div className="inline-flex rounded-lg border border-line bg-surface/70 p-0.5 text-xs font-semibold" role="tablist" aria-label="Affichage">
          {[['both', 'Les deux'], ['entries', 'Entrées'], ['exits', 'Sorties']].map(([v, l]) => (
            <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)} className={`rounded-md px-3 py-1.5 ${view === v ? 'bg-accent text-onaccent shadow' : 'text-muted hover:text-ink'}`}>{l}</button>
          ))}
        </div>
      </div>
      <div className="mb-3 flex flex-wrap gap-x-8 gap-y-2">
        <div><p className="text-xs text-muted">Entrées</p><p className="flex items-center gap-2 font-display text-3xl font-bold text-ok">{nf(totals.entries)} <Variation cur={totals.entries} prev={prev.entries} goodWhenUp /></p></div>
        <div><p className="text-xs text-muted">Sorties</p><p className="flex items-center gap-2 font-display text-3xl font-bold text-danger">{nf(totals.exits)} <Variation cur={totals.exits} prev={prev.exits} goodWhenUp={false} /></p></div>
        <div><p className="text-xs text-muted">Solde</p><p className="font-display text-3xl font-bold">{totals.entries - totals.exits > 0 ? '+' : ''}{nf(totals.entries - totals.exits)}</p></div>
      </div>
      {evolution.length === 0 ? <Empty title="Aucun mouvement sur la période">Les entrées et sorties enregistrées apparaîtront ici.</Empty> : (
        <div className="h-60">
          <ResponsiveContainer>
            <AreaChart data={series} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <defs>
                <linearGradient id="gEntries" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#2a8654" stopOpacity={0.4} /><stop offset="100%" stopColor="#2a8654" stopOpacity={0.02} /></linearGradient>
                <linearGradient id="gExits" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#c4452d" stopOpacity={0.38} /><stop offset="100%" stopColor="#c4452d" stopOpacity={0.02} /></linearGradient>
              </defs>
              <CartesianGrid vertical={false} strokeDasharray="4 4" stroke="rgb(var(--line))" />
              <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={false} minTickGap={24} />
              <YAxis tick={tick} tickLine={false} axisLine={false} width={48} />
              <Tooltip content={<FlowTooltip />} cursor={{ stroke: 'rgb(var(--muted))', strokeDasharray: '4 4' }} />
              {view !== 'exits' && <Area type="monotone" dataKey="entries" stroke="#2a8654" strokeWidth={3} fill="url(#gEntries)" dot={false} activeDot={{ r: 6, stroke: '#fff', strokeWidth: 3 }} />}
              {view !== 'entries' && <Area type="monotone" dataKey="exits" stroke="#c4452d" strokeWidth={3} fill="url(#gExits)" dot={false} activeDot={{ r: 6, stroke: '#fff', strokeWidth: 3 }} />}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

const DONUT = [['#FFD34D', '#F2B400'], ['#E0644A', '#B33A24'], ['#5B9BD5', '#2F6DA8'], ['#5FC18A', '#2A8654'], ['#A98BD6', '#7653B0'], ['#8A8A85', '#55554F']];

/** Répartition des produits par secteur : anneau en verre dépoli, total au centre, légende chiffrée. */
function SectorDonut({ rows }) {
  const data = rows.map((r) => ({ name: r.name, value: r.products, quantity: r.quantity }));
  const total = data.reduce((s, r) => s + r.value, 0);
  return (
    <div className="glass p-4">
      <h2 className="mb-1 flex items-center gap-2 text-xl font-semibold"><Boxes className="h-5 w-5 text-info" />Répartition par secteur</h2>
      <p className="mb-2 text-xs text-muted">Nombre de produits suivis dans chaque secteur</p>
      {total === 0 ? <Empty title="Aucun produit rattaché à un secteur" /> : (
        <>
          <div className="relative h-48">
            <ResponsiveContainer>
              <PieChart>
                <defs>
                  {DONUT.map(([a, b], i) => (<linearGradient key={i} id={`donut${i}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor={a} /><stop offset="100%" stopColor={b} /></linearGradient>))}
                </defs>
                <Pie data={data} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="92%" paddingAngle={data.filter((d) => d.value > 0).length > 1 ? 3 : 0} cornerRadius={8} stroke="none" startAngle={90} endAngle={-270}>
                  {data.map((_, i) => <Cell key={i} fill={`url(#donut${i % DONUT.length})`} />)}
                </Pie>
                <Tooltip formatter={(v, n) => [`${v} produit(s)`, n]} contentStyle={{ background: 'rgb(var(--surface))', border: '1px solid rgb(var(--line))', borderRadius: 12 }} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
              <div><p className="font-display text-4xl font-bold leading-none">{nf(total, 0)}</p><p className="text-xs text-muted">produits</p></div>
            </div>
          </div>
          <ul className="mt-3 space-y-2">
            {data.map((d, i) => (
              <li key={d.name} className="flex items-center gap-3 text-sm">
                <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: `linear-gradient(135deg, ${DONUT[i % DONUT.length][0]}, ${DONUT[i % DONUT.length][1]})` }} />
                <span className="flex-1 truncate font-medium">{d.name}</span>
                <span className="text-right"><strong>{nf(d.value, 0)}</strong><span className="block text-xs text-muted">{Math.round((d.value / total) * 1000) / 10} %</span></span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export default function Dashboard() {
  const { user, can } = useAuth();
  const { sectors } = useSectors();
  const [sector, setSector] = useState('');
  const [from, setFrom] = useState(addDaysISO(todayISO(), -29));
  const [to, setTo] = useState(todayISO());
  const { data, loading, error } = useFetch('/dashboard', { sector_id: sector, from, to }, can('stock.read'));
  const arch = useFetch('/archives', null, can('archive.manage'));
  const pendingYears = arch.data?.pending_years || [];
  const accountsReq = useFetch('/users/pending-count', null, can('users.manage'));
  const waiting = Number(accountsReq.data?.pending || 0);
  const resets = Number(accountsReq.data?.resets || 0);

  if (!can('stock.read')) return <Empty title="Bienvenue">Votre rôle n’a pas accès au tableau de bord.</Empty>;
  const k = data?.kpis;
  return (
    <>
      <PageHeader title="Tableau de bord" subtitle={`Bonjour ${user.full_name.split(' ')[0]} — vue d’ensemble des stocks${user.role === 'responsable' ? ` du secteur ${user.sector_name}` : ''}.`} />
      <div className="card mb-5 p-3">
        <div className="flex flex-wrap items-end gap-3">
          {user.role !== 'responsable' && (
            <Field label="Secteur" className="w-48"><Select value={sector} onChange={(e) => setSector(e.target.value)}><option value="">Tous les secteurs</option>{sectors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
          )}
          <div>
            <span className="label">Période des graphiques</span>
            <div className="flex flex-wrap gap-1">
              {PRESETS.map((p) => (
                <button key={p.label} type="button" onClick={() => { setFrom(p.from()); setTo(todayISO()); }}
                  className={`rounded-md border px-3 py-2 text-sm font-semibold ${from === p.from() && to === todayISO() ? 'border-accent bg-accent text-onaccent' : 'border-line bg-surface hover:bg-surface2'}`}>{p.label}</button>
              ))}
            </div>
          </div>
          <Field label="Du" className="w-40"><Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="Au" className="w-40"><Input type="date" value={to} min={from} max={todayISO()} onChange={(e) => setTo(e.target.value)} /></Field>
          <ResetButton onClick={() => { setSector(''); setFrom(addDaysISO(todayISO(), -29)); setTo(todayISO()); }} active={!!sector || from !== addDaysISO(todayISO(), -29) || to !== todayISO()} />
          {loading && <Spinner className="mb-2" />}
        </div>
        <p className="mt-2 text-xs text-muted">Les compteurs montrent l’<strong>état actuel</strong> du stock. La période ne concerne que les graphiques « Évolution des mouvements » et « Produits les plus consommés ».</p>
      </div>
      {(waiting > 0 || resets > 0) && (
        <Link to="/users" className="mb-4 flex items-center gap-3 rounded-md border border-warn bg-warn/10 p-3 text-sm hover:bg-warn/20">
          <UserCheck className="h-5 w-5 shrink-0 text-warn" />
          <span>{waiting > 0 && <><strong>{waiting}</strong> demande(s) d’accès à valider. </>}{resets > 0 && <><strong>{resets}</strong> demande(s) de mot de passe oublié. </>}<span className="font-semibold underline">Ouvrir les utilisateurs</span></span>
        </Link>
      )}
      {pendingYears.length > 0 && (
        <Link to="/archives" className="mb-4 flex items-center gap-3 rounded-md border border-warn bg-warn/10 p-3 text-sm hover:bg-warn/20">
          <Archive className="h-5 w-5 shrink-0 text-warn" />
          <span>L’année <strong>{pendingYears.join(', ')}</strong> est terminée et n’est pas encore archivée. <span className="font-semibold underline">Clôturer maintenant</span></span>
        </Link>
      )}
      <ErrorBox message={error} />
      {k && (
        <>
          <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Produits suivis" value={nf(k.total_products, 0)} icon={Package} />
            <StatCard label="Stock faible" value={nf(k.low_products, 0)} icon={AlertTriangle} tone="low" />
            <StatCard label="En rupture" value={nf(k.out_products, 0)} icon={PackageX} tone="out" />
            <StatCard label="Quantité totale (toutes unités)" value={nf(k.total_quantity, 0)} icon={Boxes} tone="ok" />
          </div>

          <div className="mb-5 grid gap-4 lg:grid-cols-3">
            <FlowChart evolution={data.evolution} previous={data.previous} from={data.range.from} to={data.range.to} />
            <SectorDonut rows={data.by_sector} />
          </div>

          <div className="mb-5 grid gap-4 lg:grid-cols-2">
            <div className="card p-4">
              <h2 className="mb-3 text-xl font-semibold">Produits les plus consommés</h2>
              {data.top_consumed.length === 0 ? <Empty title="Aucune sortie sur la période" /> : (
                <div style={{ height: 40 + data.top_consumed.length * 36 }}><ResponsiveContainer>
                  <BarChart data={data.top_consumed} layout="vertical" margin={{ left: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--line))" />
                    <XAxis type="number" tick={{ fill: 'rgb(var(--muted))', fontSize: 12 }} /><YAxis type="category" dataKey="name" width={130} tick={{ fill: 'rgb(var(--ink))', fontSize: 12 }} />
                    <Tooltip contentStyle={{ background: 'rgb(var(--surface))', border: '1px solid rgb(var(--line))', borderRadius: 8 }} />
                    <Bar dataKey="total" name="Quantité sortie" fill="#c4452d" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer></div>
              )}
            </div>
            <div className="card">
              <div className="flex items-center justify-between border-b border-line px-4 py-3"><h2 className="flex items-center gap-2 text-xl font-semibold">Alertes en cours <span className="rounded-full bg-danger px-2 text-sm font-bold leading-6 text-white">{data.alerts_count}</span></h2><Link to="/alerts" className="text-sm font-semibold text-info hover:underline">Tout voir</Link></div>
              {data.alerts.length === 0 ? <Empty title="Aucune alerte">Tous les stocks sont au-dessus de leur seuil.</Empty> : (
                <ul className="divide-y divide-line">{data.alerts.map((a) => (
                  <li key={a.id} className="flex items-start gap-3 px-4 py-2.5 text-sm"><Badge tone={ALERT_TONE[a.alert_type][0]}>{ALERT_TONE[a.alert_type][1]}</Badge><span>{a.message}</span></li>
                ))}</ul>
              )}
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <MovementList title="Dernières entrées" icon={ArrowDownToLine} rows={data.last_entries} empty="Aucune entrée enregistrée" />
            <MovementList title="Dernières sorties" icon={ArrowUpFromLine} rows={data.last_exits} empty="Aucune sortie enregistrée" />
          </div>
        </>
      )}
    </>
  );
}
