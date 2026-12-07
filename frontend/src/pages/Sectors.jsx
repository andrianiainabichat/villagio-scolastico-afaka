import { useEffect, useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { api } from '../lib/api.js';
import { useToast } from '../lib/contexts.jsx';
import { useFetch } from '../lib/hooks.js';
import { Badge, Empty, ErrorBox, Field, Input, Modal, PageHeader, Spinner, Textarea } from '../components/ui.jsx';

export default function Sectors() {
  const toast = useToast();
  const { data, loading, error, reload } = useFetch('/sectors');
  const [edit, setEdit] = useState(undefined);
  const [f, setF] = useState({ name: '', description: '', is_active: true });
  const [err, setErr] = useState('');
  useEffect(() => { if (edit !== undefined) { setErr(''); setF({ name: edit?.name || '', description: edit?.description || '', is_active: edit ? edit.is_active : true }); } }, [edit]);
  const save = async () => {
    try {
      if (edit) await api(`/sectors/${edit.id}`, { method: 'PATCH', body: f }); else await api('/sectors', { method: 'POST', body: f });
      toast.success('Secteur enregistré.'); setEdit(undefined); reload();
    } catch (e) { setErr(e.message); }
  };
  const rows = data?.sectors || [];
  return (
    <>
      <PageHeader title="Secteurs" subtitle="Infirmerie, Cantine, Grossiste… Chaque secteur a ses propres quantités en stock." actions={<button className="btn-primary" onClick={() => setEdit(null)}><Plus className="h-4 w-4" />Nouveau secteur</button>} />
      <ErrorBox message={error} />
      <div className="card overflow-x-auto">
        {loading && !data ? <div className="p-8 text-center"><Spinner className="mx-auto" /></div> : rows.length === 0 ? <Empty title="Aucun secteur" /> : (
          <table className="w-full"><thead><tr><th className="th">Secteur</th><th className="th">Description</th><th className="th">Produits suivis</th><th className="th">Utilisateurs actifs</th><th className="th">État</th><th className="th" /></tr></thead>
            <tbody>{rows.map((s) => (<tr key={s.id}><td className="td font-medium">{s.name}</td><td className="td text-muted">{s.description || '—'}</td><td className="td">{s.products_count}</td><td className="td">{s.users_count}</td><td className="td">{s.is_active ? <Badge tone="ok">Actif</Badge> : <Badge>Inactif</Badge>}</td>
              <td className="td text-right"><button className="rounded p-1.5 hover:bg-surface2" aria-label="Modifier" onClick={() => setEdit(s)}><Pencil className="h-4 w-4" /></button></td></tr>))}</tbody></table>
        )}
      </div>
      <Modal open={edit !== undefined} title={edit ? 'Modifier le secteur' : 'Nouveau secteur'} onClose={() => setEdit(undefined)} footer={<><button className="btn-ghost" onClick={() => setEdit(undefined)}>Annuler</button><button className="btn-primary" disabled={!f.name.trim()} onClick={save}>Enregistrer</button></>}>
        <ErrorBox message={err} />
        <div className="space-y-3">
          <Field label="Nom *"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Description"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
          {edit && <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#FFC926]" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} />Secteur actif</label>}
        </div>
      </Modal>
    </>
  );
}
