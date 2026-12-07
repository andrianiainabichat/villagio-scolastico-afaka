import { useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileSpreadsheet, FileUp, Trash2, Upload } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth, useToast } from '../lib/contexts.jsx';
import { useFetch, useSectors } from '../lib/hooks.js';
import { fdatetime, nf } from '../lib/format.js';
import { Badge, Confirm, Empty, ErrorBox, Field, PageHeader, Select, Spinner } from '../components/ui.jsx';

const STATUS = { new: ['ok', 'Nouveau'], existing: ['info', 'Existant'], duplicate: ['muted', 'Doublon'], invalid: ['out', 'Erreur'] };
const STEPS = ['Fichier', 'Colonnes', 'Vérification', 'Rapport'];
const NATURE = { none: 'Aucun mouvement — créer/mettre à jour les produits seulement', entry: 'Toutes les lignes sont des ENTRÉES de stock', exit: 'Toutes les lignes sont des SORTIES de stock' };

function Stepper({ step }) {
  return (
    <ol className="mb-5 flex flex-wrap gap-2">
      {STEPS.map((s, i) => (
        <li key={s} className={`flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold ${i === step ? 'bg-accent text-onaccent' : i < step ? 'bg-ok/15 text-ok' : 'bg-surface2 text-muted'}`}>
          <span className="grid h-5 w-5 place-items-center rounded-full bg-black/10 text-xs">{i + 1}</span>{s}
        </li>
      ))}
    </ol>
  );
}

export default function ImportPage() {
  const { user, can } = useAuth();
  const toast = useToast();
  const { sectors } = useSectors();
  const hist = useFetch('/imports');
  const fileRef = useRef(null);
  const [del, setDel] = useState(null);
  const removeImport = async () => {
    try { await api(`/history/import/${del.id}`, { method: 'DELETE' }); toast.success('Importation supprimée de l’historique.'); setDel(null); hist.reload(); }
    catch (e) { toast.error(e.message); setDel(null); }
  };
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [parsed, setParsed] = useState(null);
  const [mapping, setMapping] = useState({});
  const [sector, setSector] = useState(user.role === 'responsable' ? String(user.sector_id) : '');
  const [nature, setNature] = useState('none');
  const [analysis, setAnalysis] = useState(null);
  const [excluded, setExcluded] = useState(new Set());
  const [reviewed, setReviewed] = useState(false);
  const [confirmDup, setConfirmDup] = useState(false);
  const [report, setReport] = useState(null);

  const reset = () => { setStep(0); setParsed(null); setAnalysis(null); setReport(null); setExcluded(new Set()); setReviewed(false); setConfirmDup(false); setErr(''); setNature('none'); if (fileRef.current) fileRef.current.value = ''; };
  const cancel = async () => { if (parsed && !report) api(`/imports/${parsed.import_id}`, { method: 'DELETE' }).catch(() => {}); reset(); };

  const upload = async (file) => {
    if (!file) return;
    setBusy(true); setErr('');
    try {
      const form = new FormData(); form.append('file', file);
      const d = await api('/imports/parse', { method: 'POST', form });
      setParsed(d); setMapping(d.mapping); setStep(1);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  const options = () => ({ sector_id: Number(sector), nature, mapping });
  const analyze = async () => {
    setBusy(true); setErr('');
    try {
      const d = await api(`/imports/${parsed.import_id}/analyze`, { method: 'POST', body: options() });
      setAnalysis(d); setExcluded(new Set()); setStep(2);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const commit = async () => {
    setBusy(true); setErr('');
    try {
      const d = await api(`/imports/${parsed.import_id}/commit`, { method: 'POST', body: { ...options(), excluded_lines: [...excluded], reviewed, confirm_duplicate_file: confirmDup } });
      setReport(d.report); setStep(3); hist.reload(); toast.success('Importation terminée.');
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  const toggle = (line) => setExcluded((s) => { const n = new Set(s); if (n.has(line)) n.delete(line); else n.add(line); return n; });
  const importable = analysis ? analysis.rows.filter((r) => ['new', 'existing'].includes(r.status) && !excluded.has(r.line)).length : 0;

  return (
    <>
      <PageHeader title="Importation intelligente" subtitle="Excel (.xlsx), CSV ou PDF avec texte. Les colonnes sont reconnues automatiquement ; rien n’est enregistré avant votre validation." />
      <Stepper step={step} />
      <Confirm open={!!del} danger title="Supprimer cette importation de l’historique ?" message={`« ${del?.filename} » : seule la ligne d’historique est supprimée. Les produits et mouvements déjà enregistrés par cette importation sont conservés.`} confirmLabel="Supprimer" onConfirm={removeImport} onClose={() => setDel(null)} />
      <ErrorBox message={err} />

      {step === 0 && (
        <>
          <div className="card flex flex-col items-center gap-3 border-dashed p-10 text-center"
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); upload(e.dataTransfer.files?.[0]); }}>
            <FileUp className="h-10 w-10 text-muted" />
            <p className="font-medium">Glissez un fichier ici ou choisissez-le</p>
            <p className="text-sm text-muted">Formats : .xlsx, .csv, .pdf — 5 Mo maximum. Les documents scannés (images) ne sont pas lus : OCR non pris en charge.</p>
            <input ref={fileRef} type="file" accept=".xlsx,.csv,.pdf" className="hidden" id="file" onChange={(e) => upload(e.target.files?.[0])} />
            <button className="btn-primary" disabled={busy} onClick={() => fileRef.current?.click()}>{busy ? <Spinner /> : <Upload className="h-4 w-4" />}Choisir un fichier</button>
          </div>
          <h2 className="mb-2 mt-8 text-xl font-semibold">Historique des importations</h2>
          <div className="card overflow-x-auto">
            {(hist.data?.imports || []).length === 0 ? <Empty title="Aucune importation" /> : (
              <table className="w-full"><thead><tr><th className="th">Date</th><th className="th">Fichier</th><th className="th">Secteur</th><th className="th">Par</th><th className="th">Produits créés</th><th className="th">Mouvements</th><th className="th">Erreurs</th><th className="th">Statut</th>{can('history.delete') && <th className="th" />}</tr></thead>
                <tbody>{hist.data.imports.map((i) => (<tr key={i.id}><td className="td">{fdatetime(i.created_at)}</td><td className="td font-medium">{i.filename}</td><td className="td">{i.sector_name || '—'}</td><td className="td">{i.user_name}</td>
                  <td className="td">{i.report?.created ?? '—'}</td><td className="td">{i.report?.movements ?? '—'}</td><td className="td">{i.report?.errors ?? '—'}</td>
                  <td className="td"><Badge tone={i.status === 'completed' ? 'ok' : i.status === 'failed' ? 'out' : 'muted'}>{{ completed: 'Terminée', failed: 'Échec', cancelled: 'Annulée' }[i.status]}</Badge></td>
                  {can('history.delete') && <td className="td text-right"><button className="rounded p-1.5 hover:bg-surface2" aria-label="Supprimer" title="Supprimer de l'historique" onClick={() => setDel(i)}><Trash2 className="h-4 w-4 text-danger" /></button></td>}</tr>))}</tbody></table>
            )}
          </div>
        </>
      )}

      {step === 1 && parsed && (
        <div className="space-y-4">
          <div className="card p-4">
            <p className="flex items-center gap-2 font-medium"><FileSpreadsheet className="h-5 w-5" />{parsed.filename} <Badge>{parsed.total_rows} ligne(s)</Badge></p>
            {parsed.warnings.map((w) => <p key={w} className="mt-2 flex items-start gap-2 text-sm text-warn"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{w}</p>)}
          </div>
          <div className="card p-4">
            <h2 className="mb-1 text-xl font-semibold">Correspondance des colonnes</h2>
            <p className="mb-3 text-sm text-muted">Corrigez si besoin. Seul le nom du produit est obligatoire.</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries(parsed.fields).map(([field, label]) => (
                <Field key={field} label={`${label}${field === 'name' ? ' *' : ''}`}>
                  <Select value={mapping[field] ?? ''} onChange={(e) => setMapping({ ...mapping, [field]: e.target.value === '' ? null : Number(e.target.value) })}>
                    <option value="">— Ignorer —</option>{parsed.headers.map((h, i) => <option key={i} value={i}>{h}</option>)}
                  </Select>
                </Field>
              ))}
            </div>
          </div>
          <div className="card overflow-x-auto">
            <h2 className="border-b border-line px-4 py-3 text-xl font-semibold">Aperçu du fichier</h2>
            <table className="w-full"><thead><tr>{parsed.headers.map((h, i) => <th key={i} className="th">{h}</th>)}</tr></thead>
              <tbody>{parsed.sample.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="td">{String(c)}</td>)}</tr>)}</tbody></table>
          </div>
          <div className="card grid gap-4 p-4 sm:grid-cols-2">
            {user.role !== 'responsable' ? (
              <Field label="Secteur concerné *"><Select value={sector} onChange={(e) => setSector(e.target.value)}><option value="">Choisir…</option>{sectors.filter((s) => s.is_active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
            ) : <Field label="Secteur"><input className="input" disabled value={user.sector_name} /></Field>}
            <Field label="Nature des quantités du fichier *" hint="Sans colonne « type de mouvement », les quantités ne sont enregistrées que selon votre choix explicite.">
              <Select value={nature} onChange={(e) => setNature(e.target.value)}>{Object.entries(NATURE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
            </Field>
          </div>
          <div className="flex justify-between"><button className="btn-ghost" onClick={cancel}>Annuler</button><button className="btn-primary" disabled={busy || mapping.name === null || mapping.name === undefined || !sector} onClick={analyze}>{busy && <Spinner />}Analyser le fichier</button></div>
        </div>
      )}

      {step === 2 && analysis && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[['Analysées', analysis.summary.analyzed], ['Nouveaux', analysis.summary.new], ['Existants', analysis.summary.existing], ['Doublons', analysis.summary.duplicates], ['Erreurs', analysis.summary.invalid], ['Mouvements', analysis.summary.with_movement]].map(([l, v]) => (
              <div key={l} className="card p-3"><p className="text-xs text-muted">{l}</p><p className="font-display text-2xl font-semibold">{v}</p></div>
            ))}
          </div>
          {analysis.already_imported && <p className="flex items-start gap-2 rounded-md border border-warn bg-warn/10 p-3 text-sm"><AlertTriangle className="h-4 w-4 shrink-0 text-warn" />Ce fichier a déjà été importé le {fdatetime(analysis.already_imported.completed_at)}. Réimporter ses mouvements les enregistrerait une seconde fois.</p>}
          {analysis.requires_review && <label className="flex items-start gap-2 rounded-md border border-warn bg-warn/10 p-3 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#FFC926]" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} />J’ai relu chaque ligne extraite du PDF et je confirme qu’elles sont correctes.</label>}
          <div className="card max-h-[28rem] overflow-auto">
            <table className="w-full"><thead className="sticky top-0"><tr><th className="th">Importer</th><th className="th">Ligne</th><th className="th">Statut</th><th className="th">Produit</th><th className="th">Quantité</th><th className="th">Mouvement</th><th className="th">Catégorie</th><th className="th">Date</th><th className="th">Remarques</th></tr></thead>
              <tbody>{analysis.rows.map((r) => {
                const ok = ['new', 'existing'].includes(r.status);
                return (<tr key={r.line} className={!ok ? 'bg-surface2/50' : ''}>
                  <td className="td"><input type="checkbox" className="h-4 w-4 accent-[#FFC926]" disabled={!ok} checked={ok && !excluded.has(r.line)} onChange={() => toggle(r.line)} aria-label={`Importer la ligne ${r.line}`} /></td>
                  <td className="td">{r.line}</td><td className="td"><Badge tone={STATUS[r.status][0]}>{STATUS[r.status][1]}</Badge></td><td className="td font-medium">{r.name || '—'}</td>
                  <td className="td">{r.quantity === null ? '—' : `${nf(r.quantity)} ${r.unit || ''}`}</td><td className="td">{r.movement ? (r.movement === 'entry' ? 'Entrée' : 'Sortie') : '—'}</td>
                  <td className="td">{r.category || '—'}</td><td className="td">{r.date}</td>
                  <td className="td text-xs">{r.errors.map((e) => <p key={e} className="text-danger">{e}</p>)}{r.warnings.map((w) => <p key={w} className="text-warn">{w}</p>)}</td></tr>);
              })}</tbody></table>
          </div>
          {analysis.already_imported && nature !== 'none' && <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#FFC926]" checked={confirmDup} onChange={(e) => setConfirmDup(e.target.checked)} />Je confirme vouloir enregistrer à nouveau les mouvements de ce fichier.</label>}
          <div className="flex flex-wrap justify-between gap-2"><button className="btn-ghost" onClick={() => setStep(1)}>Retour</button>
            <button className="btn-primary" disabled={busy || importable === 0 || (analysis.requires_review && !reviewed) || (analysis.already_imported && nature !== 'none' && !confirmDup)} onClick={commit}>{busy && <Spinner />}Valider et importer {importable} ligne(s)</button></div>
        </div>
      )}

      {step === 3 && report && (
        <div className="card p-6">
          <h2 className="mb-4 flex items-center gap-2 text-2xl font-semibold"><CheckCircle2 className="h-6 w-6 text-ok" />Rapport d’importation</h2>
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[['Lignes analysées', report.analyzed], ['Produits existants', report.existing], ['Nouveaux produits', report.new], ['Produits créés', report.created], ['Produits mis à jour', report.updated], ['Mouvements enregistrés', report.movements], ['Lignes ignorées', report.ignored], ['Erreurs', report.errors]].map(([l, v]) => (
              <div key={l} className="rounded-md bg-surface2 p-3"><dt className="text-xs text-muted">{l}</dt><dd className="font-display text-3xl font-semibold">{v}</dd></div>))}
          </dl>
          {report.error_lines?.length > 0 && (<><h3 className="mb-1 mt-5 text-lg font-semibold">Lignes en erreur (non importées)</h3><ul className="list-disc space-y-1 pl-5 text-sm">{report.error_lines.map((l) => <li key={l.line}>Ligne {l.line}{l.name ? ` (${l.name})` : ''} : {l.errors.join(' ; ')}</li>)}</ul></>)}
          <div className="mt-6"><button className="btn-primary" onClick={reset}>Nouvelle importation</button></div>
        </div>
      )}
    </>
  );
}
