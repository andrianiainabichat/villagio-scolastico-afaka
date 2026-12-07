import { useEffect, useState } from 'react';
import { FileSpreadsheet, FileText, Trash2 } from 'lucide-react';
import { api, download } from '../lib/api.js';
import { useAuth, useToast } from '../lib/contexts.jsx';
import { useFetch, useSectors } from '../lib/hooks.js';
import { fdate, nf } from '../lib/format.js';
import { Person } from '../components/Avatar.jsx';
import { Badge, Confirm, Empty, ErrorBox, Field, Input, PageHeader, Pagination, Select, Spinner } from '../components/ui.jsx';

const TONE = { entry: 'ok', exit: 'out', transfer: 'info', adjustment: 'low', import: 'accent' };

export default function History() {
  const { user, can } = useAuth();
  const toast = useToast();
  const { sectors } = useSectors();
  const users = useFetch('/history/users');
  const prods = useFetch('/products', { pageSize: 500 });
  const arch = useFetch('/archives', null, can('archive.read'));
  const [del, setDel] = useState(null);
  const [f, setF] = useState({ archive: 'active', kind: 'all', from: '', to: '', product_id: '', sector_id: '', user_id: '' });
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState('');
  useEffect(() => setPage(1), [f]);
  const { data, loading, error, reload } = useFetch('/history', { ...f, page, pageSize: 25 });
  const remove = async () => {
    try { await api(`/history/${del.kind}/${del.id}`, { method: 'DELETE' }); toast.success('Ligne supprimée de l’historique.'); setDel(null); reload(); }
    catch (e) { toast.error(e.message); setDel(null); }
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const exportIt = async (format) => {
    setBusy(format);
    try { await download('/reports/export', { ...f, format, report: 'history' }, `historique.${format}`); } catch (e) { toast.error(e.message); } finally { setBusy(''); }
  };
  const rows = data?.rows || [];
  return (
    <>
      <PageHeader title="Historique & rapports" subtitle="Entrées, sorties, transferts, ajustements et importations."
        actions={can('reports.export') && (<>
          <button className="btn-ghost" disabled={!!busy} onClick={() => exportIt('xlsx')}>{busy === 'xlsx' ? <Spinner /> : <FileSpreadsheet className="h-4 w-4" />}Excel</button>
          <button className="btn-ghost" disabled={!!busy} onClick={() => exportIt('pdf')}>{busy === 'pdf' ? <Spinner /> : <FileText className="h-4 w-4" />}PDF</button>
          <button className="btn-dark" disabled={!!busy} onClick={async () => { setBusy('stock'); try { await download('/reports/export', { format: 'xlsx', report: 'stock', sector_id: f.sector_id }, 'stock.xlsx'); } catch (e) { toast.error(e.message); } finally { setBusy(''); } }}>État des stocks (Excel)</button>
        </>)} />
      <div className="card mb-4 grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-4">
        {can('archive.read') && <Field label="Période"><Select value={f.archive} onChange={set('archive')}><option value="active">Année en cours (actif)</option>{(arch.data?.closings || []).map((c) => <option key={c.year} value={c.year}>Archive {c.year}</option>)}<option value="all">Tout (actif + archives)</option></Select></Field>}
        <Field label="Type d’opération"><Select value={f.kind} onChange={set('kind')}><option value="all">Toutes</option><option value="entry">Entrées</option><option value="exit">Sorties</option><option value="transfer">Transferts</option><option value="adjustment">Ajustements</option><option value="import">Importations</option></Select></Field>
        <Field label="Du"><Input type="date" value={f.from} onChange={set('from')} /></Field>
        <Field label="Au"><Input type="date" value={f.to} onChange={set('to')} /></Field>
        <Field label="Produit"><Select value={f.product_id} onChange={set('product_id')}><option value="">Tous</option>{(prods.data?.products || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
        {user.role !== 'responsable' && <Field label="Secteur"><Select value={f.sector_id} onChange={set('sector_id')}><option value="">Tous</option>{sectors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>}
        <Field label="Utilisateur"><Select value={f.user_id} onChange={set('user_id')}><option value="">Tous</option>{(users.data?.users || []).map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}</Select></Field>
        <div className="flex items-end"><button className="btn-ghost" onClick={() => setF({ archive: 'active', kind: 'all', from: '', to: '', product_id: '', sector_id: '', user_id: '' })}>Réinitialiser</button></div>
      </div>
      <ErrorBox message={error} />
      <div className="card overflow-x-auto">
        {loading && !data ? <div className="p-8 text-center"><Spinner className="mx-auto" /></div> : rows.length === 0 ? <Empty title="Aucune opération">Aucun résultat pour ces filtres.</Empty> : (
          <table className="w-full"><thead><tr><th className="th">Date</th><th className="th">Type</th><th className="th">Produit</th><th className="th">Secteur</th><th className="th">Quantité</th><th className="th">Utilisateur</th><th className="th">Détail</th>{can('history.delete') && <th className="th" />}</tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={`${r.kind}-${r.id}`}><td className="td whitespace-nowrap">{fdate(r.event_date)}</td><td className="td"><Badge tone={TONE[r.kind]}>{r.kind_label}</Badge></td><td className="td font-medium">{r.product_name || '—'}</td><td className="td">{r.sector_label}</td>
                <td className="td whitespace-nowrap">{r.kind === 'import' ? '—' : r.kind === 'adjustment' ? `${r.delta > 0 ? '+' : ''}${nf(r.delta)} ${r.unit}` : `${nf(r.quantity)} ${r.unit}`}</td>
                <td className="td"><Person id={r.user_id} version={r.user_photo} name={r.user_name} /></td><td className="td text-xs text-muted">{[r.supplier_name && `Fournisseur : ${r.supplier_name}`, r.reason, r.comment].filter(Boolean).join(' — ') || '—'}</td>
                {can('history.delete') && <td className="td text-right"><button className="rounded p-1.5 hover:bg-surface2" aria-label="Supprimer cette ligne" title="Supprimer" onClick={() => setDel(r)}><Trash2 className="h-4 w-4 text-danger" /></button></td>}</tr>))}</tbody></table>
        )}
        <Pagination page={page} pageSize={25} total={data?.total || 0} onPage={setPage} />
      </div>
      <Confirm open={!!del} danger title="Supprimer cette ligne d’historique ?" message={`${del?.kind_label} du ${fdate(del?.event_date)} (${del?.product_name || del?.reason || ''}). Seule la ligne d’historique est supprimée : le stock actuel n’est PAS modifié, et les calculs de consommation/prévision en tiendront compte. L’action est enregistrée dans le journal d’audit.`} confirmLabel="Supprimer" onConfirm={remove} onClose={() => setDel(null)} />
    </>
  );
}
