import { useMemo, useState } from 'react';
import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, SlidersHorizontal } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth, useToast } from '../lib/contexts.jsx';
import { useFetch, useSectors } from '../lib/hooks.js';
import { nf, todayISO } from '../lib/format.js';
import { Empty, ErrorBox, Field, Input, PageHeader, ResetButton, SearchBox, Select, Spinner, StockBadge, Tabs, Textarea, useDebounced } from '../components/ui.jsx';

const TYPES = {
  entry: { label: 'Entrée', icon: ArrowDownToLine, perm: 'movement.entry', url: '/stock/entries' },
  exit: { label: 'Sortie', icon: ArrowUpFromLine, perm: 'movement.exit', url: '/stock/exits' },
  transfer: { label: 'Transfert', icon: ArrowLeftRight, perm: 'transfer.create', url: '/stock/transfers' },
  adjustment: { label: 'Ajustement', icon: SlidersHorizontal, perm: 'adjustment.create', url: '/stock/adjustments' },
};

function MovementForm({ type, onDone }) {
  const { user } = useAuth();
  const toast = useToast();
  const { sectors } = useSectors();
  const prods = useFetch('/products', { active: 'true', pageSize: 500 });
  const sup = useFetch('/suppliers', null, type === 'entry');
  const stock = useFetch('/stock');
  const resp = user.role === 'responsable';
  const [f, setF] = useState({ product_id: '', sector_id: resp ? user.sector_id : '', to_sector_id: '', quantity: '', date: todayISO(), supplier_id: '', reason: '', comment: '', new_quantity: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const current = useMemo(() => {
    const row = (stock.data?.stock || []).find((s) => String(s.product_id) === String(f.product_id) && String(s.sector_id) === String(f.sector_id));
    return row ? row.quantity : 0;
  }, [stock.data, f.product_id, f.sector_id]);
  const product = (prods.data?.products || []).find((p) => String(p.id) === String(f.product_id));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const base = { product_id: Number(f.product_id), date: f.date, comment: f.comment };
      let body;
      if (type === 'entry') body = { ...base, sector_id: Number(f.sector_id), quantity: Number(f.quantity), supplier_id: f.supplier_id ? Number(f.supplier_id) : null };
      if (type === 'exit') body = { ...base, sector_id: Number(f.sector_id), quantity: Number(f.quantity), reason: f.reason };
      if (type === 'transfer') body = { ...base, from_sector_id: Number(f.sector_id), to_sector_id: Number(f.to_sector_id), quantity: Number(f.quantity) };
      if (type === 'adjustment') body = { product_id: base.product_id, date: f.date, sector_id: Number(f.sector_id), new_quantity: Number(f.new_quantity), reason: f.reason };
      await api(TYPES[type].url, { method: 'POST', body });
      toast.success(`${TYPES[type].label} enregistré(e).`);
      setF({ ...f, quantity: '', new_quantity: '', reason: '', comment: '' });
      stock.reload(); onDone();
      window.dispatchEvent(new Event('afaka:refresh-alerts'));
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  };

  const sectorLabel = type === 'entry' ? 'Secteur destinataire' : type === 'transfer' ? 'Secteur source' : 'Secteur concerné';
  return (
    <form onSubmit={submit} className="card max-w-3xl p-5">
      <ErrorBox message={err} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Produit *" className="sm:col-span-2">
          <Select value={f.product_id} onChange={set('product_id')} required><option value="">Choisir un produit…</option>{(prods.data?.products || []).map((p) => <option key={p.id} value={p.id}>{p.name} ({p.unit})</option>)}</Select>
        </Field>
        {!resp && <Field label={`${sectorLabel} *`}><Select value={f.sector_id} onChange={set('sector_id')} required><option value="">Choisir…</option>{sectors.filter((s) => s.is_active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>}
        {resp && <Field label="Secteur"><Input value={user.sector_name || ''} disabled /></Field>}
        {type === 'transfer' && <Field label="Secteur destinataire *"><Select value={f.to_sector_id} onChange={set('to_sector_id')} required><option value="">Choisir…</option>{sectors.filter((s) => s.is_active && String(s.id) !== String(f.sector_id)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>}
        {f.product_id && f.sector_id && <p className="self-end pb-2 text-sm text-muted sm:col-span-1">Stock actuel : <strong className="text-ink">{nf(current)} {product?.unit}</strong></p>}
        {type !== 'adjustment' && <Field label="Quantité *"><Input type="number" min="0.001" step="any" value={f.quantity} onChange={set('quantity')} required /></Field>}
        {type === 'adjustment' && <Field label="Quantité réellement constatée *" hint="Le stock sera remplacé par cette valeur."><Input type="number" min="0" step="any" value={f.new_quantity} onChange={set('new_quantity')} required /></Field>}
        <Field label="Date *"><Input type="date" max={todayISO()} value={f.date} onChange={set('date')} required /></Field>
        {type === 'entry' && <Field label="Fournisseur"><Select value={f.supplier_id} onChange={set('supplier_id')}><option value="">—</option>{(sup.data?.suppliers || []).filter((s) => s.is_active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>}
        {type === 'exit' && <Field label="Motif *"><Input value={f.reason} onChange={set('reason')} placeholder="Consommation, distribution, perte…" maxLength={200} required /></Field>}
        {type === 'adjustment' && <Field label="Justification obligatoire *" className="sm:col-span-2"><Input value={f.reason} onChange={set('reason')} placeholder="Ex. : inventaire physique du 05/12" minLength={5} maxLength={300} required /></Field>}
        {type !== 'adjustment' && <Field label="Commentaire" className="sm:col-span-2"><Textarea value={f.comment} onChange={set('comment')} maxLength={500} /></Field>}
      </div>
      <div className="mt-5 flex justify-end"><button className="btn-primary" disabled={busy}>{busy && <Spinner />}Enregistrer {TYPES[type].label.toLowerCase()}</button></div>
    </form>
  );
}

function CurrentStock() {
  const { user } = useAuth();
  const { sectors } = useSectors();
  const [sector, setSector] = useState('');
  const [search, setSearch] = useState('');
  const q = useDebounced(search);
  const { data, loading, error } = useFetch('/stock', { sector_id: sector, search: q });
  const rows = data?.stock || [];
  return (
    <>
      <div className="mb-3 flex flex-wrap gap-3">
        <SearchBox className="w-full max-w-xs" value={search} onChange={setSearch} placeholder="Rechercher un produit…" />
        {user.role !== 'responsable' && <div className="w-52"><Select value={sector} onChange={(e) => setSector(e.target.value)} aria-label="Secteur"><option value="">Tous les secteurs</option>{sectors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></div>}
        <ResetButton onClick={() => { setSearch(''); setSector(''); }} active={!!search || !!sector} />
      </div>
      <ErrorBox message={error} />
      <div className="card overflow-x-auto">
        {loading && !data ? <div className="p-8 text-center"><Spinner className="mx-auto" /></div> : rows.length === 0 ? <Empty title="Aucun stock">Enregistrez une entrée ou importez un fichier pour commencer.</Empty> : (
          <table className="w-full"><thead><tr><th className="th">Secteur</th><th className="th">Produit</th><th className="th">Catégorie</th><th className="th">Quantité</th><th className="th">Seuil</th><th className="th">État</th></tr></thead>
            <tbody>{rows.map((r) => (<tr key={`${r.product_id}-${r.sector_id}`}><td className="td">{r.sector_name}</td><td className="td font-medium">{r.product_name}</td><td className="td">{r.category_name || '—'}</td><td className="td font-semibold">{nf(r.quantity)} {r.unit}</td><td className="td">{nf(r.min_threshold)}</td><td className="td"><StockBadge status={r.status} /></td></tr>))}</tbody></table>
        )}
      </div>
    </>
  );
}

export default function Stock() {
  const { can } = useAuth();
  const [tab, setTab] = useState('stock');
  const [version, setVersion] = useState(0);
  const tabs = [{ value: 'stock', label: 'Stock actuel' }, ...Object.entries(TYPES).filter(([, t]) => can(t.perm)).map(([value, t]) => ({ value, label: t.label }))];
  return (
    <>
      <PageHeader title="Mouvements de stock" subtitle="Entrées, sorties, transferts entre secteurs et ajustements justifiés." />
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      {tab === 'stock' ? <CurrentStock key={version} /> : <MovementForm key={tab} type={tab} onDone={() => setVersion((v) => v + 1)} />}
    </>
  );
}
