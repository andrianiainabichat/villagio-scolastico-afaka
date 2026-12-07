import { useState } from 'react';
import { Archive, FileSpreadsheet, FileText, RotateCcw, Lock } from 'lucide-react';
import { api, download } from '../lib/api.js';
import { useAuth, useToast } from '../lib/contexts.jsx';
import { useFetch } from '../lib/hooks.js';
import { fdate, fdatetime, nf } from '../lib/format.js';
import { Person } from '../components/Avatar.jsx';
import { Badge, Confirm, Empty, ErrorBox, Field, Input, Modal, PageHeader, Pagination, Spinner } from '../components/ui.jsx';

const TONE = { entry: 'ok', exit: 'out', transfer: 'info', adjustment: 'low', import: 'accent' };

function YearDetail({ year, onBack }) {
  const toast = useToast();
  const { data, loading, error } = useFetch(`/archives/${year}`);
  const [page, setPage] = useState(1);
  const hist = useFetch('/history', { archive: year, page, pageSize: 25 });
  const [busy, setBusy] = useState('');
  const exp = async (key, params, name) => {
    setBusy(key);
    try { await download('/reports/export', params, name); } catch (e) { toast.error(e.message); } finally { setBusy(''); }
  };
  if (loading && !data) return <Spinner className="mx-auto my-10" />;
  if (error) return <ErrorBox message={error} />;
  const t = data.closing.totals;
  const rows = hist.data?.rows || [];
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <button className="btn-ghost" onClick={onBack}>← Toutes les archives</button>
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost" disabled={!!busy} onClick={() => exp('s', { format: 'xlsx', report: 'archive_stock', year }, `stock-cloture-${year}.xlsx`)}>{busy === 's' ? <Spinner /> : <FileSpreadsheet className="h-4 w-4" />}Stock de clôture (Excel)</button>
          <button className="btn-ghost" disabled={!!busy} onClick={() => exp('x', { format: 'xlsx', report: 'history', archive: year }, `historique-${year}.xlsx`)}>{busy === 'x' ? <Spinner /> : <FileSpreadsheet className="h-4 w-4" />}Opérations (Excel)</button>
          <button className="btn-ghost" disabled={!!busy} onClick={() => exp('p', { format: 'pdf', report: 'history', archive: year }, `historique-${year}.pdf`)}>{busy === 'p' ? <Spinner /> : <FileText className="h-4 w-4" />}Opérations (PDF)</button>
        </div>
      </div>
      <p className="mb-4 flex items-center gap-2 text-sm text-muted"><Lock className="h-4 w-4" />Archive {year} — clôturée le {fdatetime(data.closing.closed_at)}{data.closing.closed_by_name ? ` par ${data.closing.closed_by_name}` : ''}. Lecture seule.</p>
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[['Entrées', t.entries], ['Sorties', t.exits], ['Transferts', t.transfers], ['Ajustements', t.adjustments], ['Importations', t.imports]].map(([l, v]) => (
          <div key={l} className="card p-3"><p className="text-xs text-muted">{l}</p><p className="font-display text-2xl font-semibold">{nf(v, 0)}</p></div>))}
      </div>

      <h2 className="mb-2 text-xl font-semibold">Stock de clôture au 31/12/{year} <span className="text-sm font-normal text-muted">— reporté comme stock d’ouverture {Number(year) + 1}</span></h2>
      <div className="card mb-6 max-h-96 overflow-auto">
        {data.snapshot.length === 0 ? <Empty title="Aucun stock enregistré à cette date" /> : (
          <table className="w-full"><thead className="sticky top-0"><tr><th className="th">Secteur</th><th className="th">Produit</th><th className="th">Catégorie</th><th className="th">Quantité</th></tr></thead>
            <tbody>{data.snapshot.map((s, i) => (<tr key={i}><td className="td">{s.sector_name}</td><td className="td font-medium">{s.product_name}</td><td className="td">{s.category_name || '—'}</td><td className="td font-semibold">{nf(s.quantity)} {s.unit}</td></tr>))}</tbody></table>
        )}
      </div>

      <h2 className="mb-2 text-xl font-semibold">Opérations archivées</h2>
      <div className="card overflow-x-auto">
        {hist.loading && !hist.data ? <Spinner className="mx-auto my-8" /> : rows.length === 0 ? <Empty title="Aucune opération" /> : (
          <table className="w-full"><thead><tr><th className="th">Date</th><th className="th">Type</th><th className="th">Produit</th><th className="th">Secteur</th><th className="th">Quantité</th><th className="th">Utilisateur</th></tr></thead>
            <tbody>{rows.map((r) => (<tr key={`${r.kind}-${r.id}`}><td className="td whitespace-nowrap">{fdate(r.event_date)}</td><td className="td"><Badge tone={TONE[r.kind]}>{r.kind_label}</Badge></td><td className="td font-medium">{r.product_name || '—'}</td><td className="td">{r.sector_label}</td>
              <td className="td whitespace-nowrap">{r.kind === 'import' ? '—' : `${r.kind === 'adjustment' ? (r.delta > 0 ? '+' : '') + nf(r.delta) : nf(r.quantity)} ${r.unit || ''}`}</td><td className="td"><Person id={r.user_id} version={r.user_photo} name={r.user_name} /></td></tr>))}</tbody></table>
        )}
        <Pagination page={page} pageSize={25} total={hist.data?.total || 0} onPage={setPage} />
      </div>
    </>
  );
}

export default function Archives() {
  const { can } = useAuth();
  const toast = useToast();
  const { data, loading, error, reload } = useFetch('/archives');
  const [year, setYear] = useState(null);
  const [closeYear, setCloseYear] = useState(null);
  const [typed, setTyped] = useState('');
  const [note, setNote] = useState('');
  const [reopen, setReopen] = useState(null);
  const [busy, setBusy] = useState(false);
  const manage = can('archive.manage');

  const doClose = async () => {
    setBusy(true);
    try {
      await api('/archives/close', { method: 'POST', body: { year: closeYear, note } });
      toast.success(`Année ${closeYear} archivée. Le stock actuel est conservé comme stock d'ouverture.`);
      setCloseYear(null); setTyped(''); setNote(''); reload();
      window.dispatchEvent(new Event('afaka:refresh-alerts'));
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const doReopen = async () => {
    try { await api(`/archives/${reopen}`, { method: 'DELETE' }); toast.success(`Archive ${reopen} annulée : ses opérations sont de nouveau actives.`); setReopen(null); reload(); }
    catch (e) { toast.error(e.message); setReopen(null); }
  };

  if (year) return (<><PageHeader title={`Archive ${year}`} subtitle="Consultation en lecture seule des données de l’année clôturée." /><YearDetail year={year} onBack={() => setYear(null)} /></>);
  const closings = data?.closings || [];
  const pending = data?.pending_years || [];
  const latest = closings[0]?.year;
  return (
    <>
      <PageHeader title="Archives annuelles" subtitle="À chaque nouvelle année, clôturez la précédente : ses opérations quittent les listes courantes mais restent consultables et exportables." />
      <div className="card mb-5 p-4 text-sm">
        <p className="mb-1 font-semibold">Comment ça marche ?</p>
        <ul className="list-disc space-y-1 pl-5 text-muted">
          <li>Le <strong className="text-ink">stock actuel est conservé</strong> : il devient le stock d’ouverture de la nouvelle année. Rien n’est dupliqué ni remis à zéro.</li>
          <li>Les entrées, sorties, transferts, ajustements et importations de l’année sont <strong className="text-ink">archivés</strong> : l’historique courant ne contient plus que l’année en cours.</li>
          <li>Une <strong className="text-ink">photographie du stock au 31/12</strong> est enregistrée. Le tableau de bord et les prévisions continuent d’utiliser tout l’historique (y compris archivé) pour rester justes en janvier.</li>
        </ul>
      </div>
      <ErrorBox message={error} />
      {loading && !data ? <Spinner className="mx-auto my-10" /> : (
        <>
          {pending.length > 0 && (
            <div className="mb-5 space-y-2">
              {pending.map((y) => (
                <div key={y} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-warn bg-warn/10 p-3">
                  <p className="text-sm"><strong>Année {y}</strong> terminée — non archivée.</p>
                  {manage ? <button className="btn-primary" onClick={() => setCloseYear(y)}><Archive className="h-4 w-4" />Clôturer {y}</button> : <Badge tone="low">En attente d’un administrateur</Badge>}
                </div>))}
            </div>
          )}
          {closings.length === 0 && pending.length === 0 ? <Empty title="Aucune archive pour l’instant">Les années terminées apparaîtront ici dès qu’elles contiendront des opérations (année en cours : {data.current_year}).</Empty> : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {closings.map((c) => (
                <div key={c.year} className="card p-4">
                  <div className="mb-2 flex items-center justify-between"><h2 className="font-display text-3xl font-bold">{c.year}</h2><Badge tone="muted"><Lock className="mr-1 h-3 w-3" />Archivée</Badge></div>
                  <p className="mb-3 text-xs text-muted">Clôturée le {fdatetime(c.closed_at)}{c.closed_by_name ? ` par ${c.closed_by_name}` : ''}</p>
                  <dl className="mb-4 grid grid-cols-2 gap-2 text-sm">
                    <div><dt className="text-muted">Entrées</dt><dd className="font-semibold">{nf(c.totals.entries, 0)}</dd></div>
                    <div><dt className="text-muted">Sorties</dt><dd className="font-semibold">{nf(c.totals.exits, 0)}</dd></div>
                    <div><dt className="text-muted">Transferts</dt><dd className="font-semibold">{nf(c.totals.transfers, 0)}</dd></div>
                    <div><dt className="text-muted">Lignes de stock</dt><dd className="font-semibold">{nf(c.totals.snapshot_lines, 0)}</dd></div>
                  </dl>
                  <div className="flex flex-wrap gap-2">
                    <button className="btn-dark" onClick={() => setYear(c.year)}>Consulter</button>
                    {manage && c.year === latest && <button className="btn-ghost" onClick={() => setReopen(c.year)}><RotateCcw className="h-4 w-4" />Annuler</button>}
                  </div>
                </div>))}
            </div>
          )}
        </>
      )}

      <Modal open={!!closeYear} title={`Clôturer l’année ${closeYear}`} onClose={() => setCloseYear(null)} footer={(
        <><button className="btn-ghost" onClick={() => setCloseYear(null)}>Annuler</button><button className="btn-primary" disabled={busy || typed !== String(closeYear)} onClick={doClose}>{busy && <Spinner />}Clôturer et archiver</button></>
      )}>
        <p className="mb-3 text-sm">Cette opération archive toutes les opérations jusqu’au 31/12/{closeYear}, enregistre le stock à cette date et <strong>conserve le stock actuel</strong> (aucun doublon). Vous pourrez l’annuler tant qu’aucune année plus récente n’est clôturée.</p>
        <Field label="Note (facultatif)" className="mb-3"><Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Ex. : inventaire physique du 02/01" /></Field>
        <Field label={`Pour confirmer, tapez ${closeYear}`}><Input value={typed} onChange={(e) => setTyped(e.target.value)} inputMode="numeric" /></Field>
      </Modal>
      <Confirm open={!!reopen} title={`Annuler l’archive ${reopen} ?`} message="Les opérations de cette année redeviendront actives (visibles dans l'historique courant) et la photographie du stock sera supprimée." confirmLabel="Annuler l'archive" onConfirm={doReopen} onClose={() => setReopen(null)} />
    </>
  );
}
