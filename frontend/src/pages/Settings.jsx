import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { useToast } from '../lib/contexts.jsx';
import { useFetch } from '../lib/hooks.js';
import { fdatetime } from '../lib/format.js';
import { actionLabel } from '../lib/labels.js';
import { Person } from '../components/Avatar.jsx';
import { Empty, ErrorBox, Field, Input, PageHeader, Spinner, Tabs } from '../components/ui.jsx';

function Params() {
  const toast = useToast();
  const { data, error } = useFetch('/settings');
  const [v, setV] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setV(data.values); }, [data]);
  const save = async () => {
    setBusy(true);
    try { await api('/settings', { method: 'PUT', body: v }); toast.success('Paramètres enregistrés.'); } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  if (!data) return <><ErrorBox message={error} /><Spinner className="mx-auto my-8" /></>;
  return (
    <div className="card max-w-3xl p-5">
      <p className="mb-4 text-sm text-muted">Ces paramètres pilotent les prévisions, les tendances et les alertes de réapprovisionnement.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {Object.entries(data.definitions).map(([k, d]) => (
          d.min === 0 && d.max === 1
            ? <label key={k} className="flex items-start gap-3 rounded-md border border-line p-3 text-sm sm:col-span-2"><input type="checkbox" className="mt-0.5 h-5 w-5 accent-[#FFC926]" checked={Number(v[k]) === 1} onChange={(e) => setV({ ...v, [k]: e.target.checked ? 1 : 0 })} /><span><strong>{d.label}</strong><span className="block text-xs text-muted">Décochez pour fermer les inscriptions : le lien « S’inscrire » disparaît et seuls les comptes créés par l’administrateur peuvent se connecter.</span></span></label>
            : <Field key={k} label={d.label} hint={`Entre ${d.min} et ${d.max}`}><Input type="number" min={d.min} max={d.max} step="any" value={v[k] ?? ''} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></Field>
        ))}
      </div>
      <div className="mt-5 flex justify-end"><button className="btn-primary" onClick={save} disabled={busy}>{busy && <Spinner />}Enregistrer</button></div>
    </div>
  );
}

function Audit() {
  const { data, loading, error } = useFetch('/audit');
  const rows = data?.entries || [];
  return (
    <>
      <ErrorBox message={error} />
      <div className="card overflow-x-auto">
        {loading && !data ? <Spinner className="mx-auto my-8" /> : rows.length === 0 ? <Empty title="Journal vide" /> : (
          <table className="w-full"><thead><tr><th className="th">Date</th><th className="th">Utilisateur</th><th className="th">Action</th><th className="th">Objet</th><th className="th">Détails</th><th className="th">IP</th></tr></thead>
            <tbody>{rows.map((r) => (<tr key={r.id}><td className="td whitespace-nowrap">{fdatetime(r.created_at)}</td><td className="td">{r.user_name ? <Person id={r.user_id} version={r.user_photo} name={r.user_name} /> : '—'}</td><td className="td"><span className="font-medium">{actionLabel(r.action)}</span><span className="block font-mono text-[11px] text-muted">{r.action}</span></td><td className="td">{r.entity ? `${r.entity} #${r.entity_id ?? ''}` : '—'}</td><td className="td max-w-xs truncate text-xs text-muted" title={r.details ? JSON.stringify(r.details) : ''}>{r.details ? JSON.stringify(r.details) : '—'}</td><td className="td text-xs">{r.ip || '—'}</td></tr>))}</tbody></table>
        )}
      </div>
    </>
  );
}

export default function Settings() {
  const [tab, setTab] = useState('params');
  return (
    <>
      <PageHeader title="Paramètres & journal" subtitle="Réglages des prévisions et journal des opérations sensibles (200 dernières)." />
      <Tabs tabs={[{ value: 'params', label: 'Paramètres' }, { value: 'audit', label: 'Journal d’audit' }]} value={tab} onChange={setTab} />
      {tab === 'params' ? <Params /> : <Audit />}
    </>
  );
}
