import { useEffect, useState } from 'react';
import { Eye, Pencil, Plus, Power } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth, useToast } from '../lib/contexts.jsx';
import { useFetch, useSectors } from '../lib/hooks.js';
import { fdate, nf } from '../lib/format.js';
import { Person } from '../components/Avatar.jsx';
import { Badge, Confirm, Empty, ErrorBox, Field, Input, Modal, PageHeader, Pagination, ResetButton, SearchBox, Select, Spinner, StockBadge, Textarea, useDebounced } from '../components/ui.jsx';

const KIND = { entry: 'Entrée', exit: 'Sortie', adjustment: 'Ajustement', transfer_in: 'Transfert entrant', transfer_out: 'Transfert sortant' };
const EMPTY = { name: '', reference: '', category_id: '', unit: 'unité', min_threshold: 0, description: '', sector_ids: [] };

function ProductForm({ open, product, categories, sectors, onClose, onSaved }) {
  const toast = useToast();
  const { user } = useAuth();
  const [f, setF] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { if (open) { setErr(''); setF(product ? { ...EMPTY, ...product, category_id: product.category_id || '', reference: product.reference || '', description: product.description || '' } : EMPTY); } }, [open, product]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const toggleSector = (id) => setF({ ...f, sector_ids: f.sector_ids.includes(id) ? f.sector_ids.filter((x) => x !== id) : [...f.sector_ids, id] });
  const save = async () => {
    setBusy(true); setErr('');
    try {
      const body = { ...f, category_id: f.category_id || null, min_threshold: Number(f.min_threshold) };
      if (product) await api(`/products/${product.id}`, { method: 'PATCH', body }); else await api('/products', { method: 'POST', body });
      toast.success(product ? 'Produit modifié.' : 'Produit enregistré.'); onSaved(); onClose();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} title={product ? 'Modifier le produit' : 'Nouveau produit'} onClose={onClose} footer={(
      <><button className="btn-ghost" onClick={onClose}>Annuler</button><button className="btn-primary" onClick={save} disabled={busy || !f.name.trim()}>{busy && <Spinner />}Enregistrer</button></>
    )}>
      <ErrorBox message={err} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nom du produit *" className="sm:col-span-2"><Input value={f.name} onChange={set('name')} maxLength={160} /></Field>
        <Field label="Référence (facultatif)"><Input value={f.reference} onChange={set('reference')} maxLength={60} /></Field>
        <Field label="Catégorie"><Select value={f.category_id} onChange={set('category_id')}><option value="">—</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <Field label="Unité de mesure *"><Input value={f.unit} onChange={set('unit')} placeholder="kg, L, boîte…" maxLength={30} /></Field>
        <Field label="Seuil d’alerte minimal" hint="Alerte quand le stock est inférieur ou égal."><Input type="number" min="0" step="any" value={f.min_threshold} onChange={set('min_threshold')} /></Field>
        <Field label="Description" className="sm:col-span-2"><Textarea value={f.description} onChange={set('description')} maxLength={1000} /></Field>
        {!product && user.role !== 'responsable' && (
          <fieldset className="sm:col-span-2"><legend className="label">Secteurs concernés</legend>
            <div className="flex flex-wrap gap-3">{sectors.map((s) => (
              <label key={s.id} className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#FFC926]" checked={f.sector_ids.includes(s.id)} onChange={() => toggleSector(s.id)} />{s.name}</label>
            ))}</div></fieldset>
        )}
      </div>
    </Modal>
  );
}

function ProductDetail({ id, onClose }) {
  const { data, loading, error } = useFetch(`/products/${id}`, null, !!id);
  return (
    <Modal open={!!id} title={data?.product?.name || 'Produit'} onClose={onClose} wide>
      {loading && <Spinner className="mx-auto" />}<ErrorBox message={error} />
      {data && (
        <>
          <dl className="mb-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
            {[['Catégorie', data.product.category_name || '—'], ['Référence', data.product.reference || '—'], ['Unité', data.product.unit], ['Seuil minimal', nf(data.product.min_threshold)], ['État', data.product.is_active ? 'Actif' : 'Désactivé']].map(([k, v]) => (
              <div key={k}><dt className="text-muted">{k}</dt><dd className="font-medium">{v}</dd></div>))}
            {data.product.description && <div className="sm:col-span-3"><dt className="text-muted">Description</dt><dd>{data.product.description}</dd></div>}
          </dl>
          <h3 className="mb-1 text-lg font-semibold">Stock par secteur</h3>
          <div className="mb-4 flex flex-wrap gap-2">{data.stocks.length ? data.stocks.map((s) => <Badge key={s.sector_id} tone="accent">{s.sector_name} : {nf(s.quantity)} {data.product.unit}</Badge>) : <span className="text-sm text-muted">Aucun secteur</span>}</div>
          <h3 className="mb-1 text-lg font-semibold">Historique du produit</h3>
          <div className="max-h-72 overflow-auto rounded-md border border-line">
            {data.history.length === 0 ? <Empty title="Aucun mouvement" /> : (
              <table className="w-full"><thead><tr><th className="th">Date</th><th className="th">Type</th><th className="th">Secteur</th><th className="th">Variation</th><th className="th">Stock après</th><th className="th">Par</th></tr></thead>
                <tbody>{data.history.map((h) => (<tr key={h.id}><td className="td">{fdate(h.movement_date)}</td><td className="td">{KIND[h.movement_type]}</td><td className="td">{h.sector_name}</td>
                  <td className={`td font-semibold ${h.delta < 0 ? 'text-danger' : 'text-ok'}`}>{h.delta > 0 ? '+' : ''}{nf(h.delta)}</td><td className="td">{nf(h.quantity_after)}</td><td className="td"><Person id={h.user_id} version={h.user_photo} name={h.user_name} size={22} /></td></tr>))}</tbody></table>
            )}
          </div>
        </>
      )}
    </Modal>
  );
}

export default function Products() {
  const { user, can } = useAuth();
  const toast = useToast();
  const { sectors } = useSectors();
  const cats = useFetch('/categories');
  const [search, setSearch] = useState('');
  const q = useDebounced(search);
  const DEFAULT_F = { category_id: '', sector_id: '', status: '', active: 'true' };
  const [f, setF] = useState(DEFAULT_F);
  const dirty = !!search || JSON.stringify(f) !== JSON.stringify(DEFAULT_F);
  const reset = () => { setSearch(''); setF(DEFAULT_F); };
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [q, f]);
  const { data, loading, error, reload } = useFetch('/products', { search: q, ...f, page, pageSize: 20 });
  const [edit, setEdit] = useState(undefined);
  const [detail, setDetail] = useState(null);
  const [toggle, setToggle] = useState(null);
  const categories = cats.data?.categories || [];
  const write = can('products.write');

  const doToggle = async () => {
    try { await api(`/products/${toggle.id}/active`, { method: 'PATCH', body: { is_active: !toggle.is_active } }); toast.success(toggle.is_active ? 'Produit désactivé.' : 'Produit réactivé.'); setToggle(null); reload(); }
    catch (e) { toast.error(e.message); }
  };
  const products = data?.products || [];
  return (
    <>
      <PageHeader title="Produits" subtitle="Catalogue des produits et niveaux de stock." actions={write && <button className="btn-primary" onClick={() => setEdit(null)}><Plus className="h-4 w-4" />Nouveau produit</button>} />
      <div className="card mb-4 grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-6">
        <SearchBox className="lg:col-span-2" value={search} onChange={setSearch} placeholder="Rechercher un nom ou une référence…" />
        <Select value={f.category_id} onChange={(e) => setF({ ...f, category_id: e.target.value })} aria-label="Catégorie"><option value="">Toutes catégories</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        {user.role !== 'responsable' && <Select value={f.sector_id} onChange={(e) => setF({ ...f, sector_id: e.target.value })} aria-label="Secteur"><option value="">Tous secteurs</option>{sectors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}
        <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} aria-label="État du stock"><option value="">Tous états</option><option value="low">Stock faible</option><option value="out">En rupture</option></Select>
        <Select value={f.active} onChange={(e) => setF({ ...f, active: e.target.value })} aria-label="Activité"><option value="true">Actifs</option><option value="false">Désactivés</option><option value="">Tous</option></Select>
        <ResetButton onClick={reset} active={dirty} />
      </div>
      <ErrorBox message={error} />
      <div className="card overflow-x-auto">
        {loading && !data ? <div className="p-8 text-center"><Spinner className="mx-auto" /></div> : products.length === 0 ? <Empty title="Aucun produit">{write ? 'Créez un produit ou importez un fichier Excel/CSV.' : 'Aucun produit ne correspond à ces critères.'}</Empty> : (
          <table className="w-full"><thead><tr><th className="th">Produit</th><th className="th">Catégorie</th><th className="th">Stock</th><th className="th">Seuil</th><th className="th">État</th><th className="th w-32 text-right">Actions</th></tr></thead>
            <tbody>{products.map((p) => (
              <tr key={p.id} className={p.is_active ? '' : 'opacity-60'}>
                <td className="td"><p className="font-medium">{p.name}</p>{p.reference && <p className="text-xs text-muted">Réf. {p.reference}</p>}</td>
                <td className="td">{p.category_name || '—'}</td>
                <td className="td"><p className="font-semibold">{nf(p.total_quantity)} {p.unit}</p><p className="text-xs text-muted">{p.stocks.map((s) => `${s.sector_name} ${nf(s.quantity)}`).join(' · ')}</p></td>
                <td className="td">{nf(p.min_threshold)}</td>
                <td className="td">{p.is_active ? <StockBadge status={p.status} /> : <Badge>Désactivé</Badge>}</td>
                <td className="td"><div className="flex justify-end gap-1">
                  <button className="rounded p-1.5 hover:bg-surface2" title="Détails et historique" aria-label="Détails" onClick={() => setDetail(p.id)}><Eye className="h-4 w-4" /></button>
                  {write && <button className="rounded p-1.5 hover:bg-surface2" title="Modifier" aria-label="Modifier" onClick={() => setEdit(p)}><Pencil className="h-4 w-4" /></button>}
                  {write && <button className="rounded p-1.5 hover:bg-surface2" title={p.is_active ? 'Désactiver' : 'Réactiver'} aria-label="Activer ou désactiver" onClick={() => setToggle(p)}><Power className={`h-4 w-4 ${p.is_active ? 'text-danger' : 'text-ok'}`} /></button>}
                </div></td>
              </tr>))}</tbody></table>
        )}
        <Pagination page={page} pageSize={20} total={data?.total || 0} onPage={setPage} />
      </div>
      <ProductForm open={edit !== undefined} product={edit} categories={categories} sectors={sectors} onClose={() => setEdit(undefined)} onSaved={reload} />
      <ProductDetail id={detail} onClose={() => setDetail(null)} />
      <Confirm open={!!toggle} danger={toggle?.is_active} title={toggle?.is_active ? 'Désactiver ce produit ?' : 'Réactiver ce produit ?'} message={toggle?.is_active ? `« ${toggle?.name} » ne pourra plus recevoir de mouvements. Son historique est conservé.` : `« ${toggle?.name} » pourra de nouveau être utilisé.`} confirmLabel={toggle?.is_active ? 'Désactiver' : 'Réactiver'} onConfirm={doToggle} onClose={() => setToggle(null)} />
    </>
  );
}
