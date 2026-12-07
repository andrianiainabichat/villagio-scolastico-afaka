import { useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth, useToast } from '../lib/contexts.jsx';
import { useFetch } from '../lib/hooks.js';
import { Badge, Confirm, Empty, ErrorBox, Field, Input, Modal, PageHeader, ResetButton, SearchBox, Spinner, Tabs, Textarea, useDebounced } from '../components/ui.jsx';

function SupplierModal({ item, open, onClose, onSaved }) {
  const toast = useToast();
  const blank = { name: '', contact_name: '', phone: '', email: '', address: '', notes: '', is_active: true };
  const [f, setF] = useState(blank); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setErr(''); setF(item ? { ...blank, ...Object.fromEntries(Object.entries(item).map(([k, v]) => [k, v ?? ''])) } : blank); } }, [open, item]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    setBusy(true); setErr('');
    try {
      const body = { ...f, is_active: !!f.is_active };
      if (item) await api(`/suppliers/${item.id}`, { method: 'PATCH', body }); else await api('/suppliers', { method: 'POST', body });
      toast.success('Fournisseur enregistré.'); onSaved(); onClose();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} title={item ? 'Modifier le fournisseur' : 'Nouveau fournisseur'} onClose={onClose} footer={<><button className="btn-ghost" onClick={onClose}>Annuler</button><button className="btn-primary" disabled={busy || !f.name.trim()} onClick={save}>{busy && <Spinner />}Enregistrer</button></>}>
      <ErrorBox message={err} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nom *" className="sm:col-span-2"><Input value={f.name} onChange={set('name')} /></Field>
        <Field label="Contact"><Input value={f.contact_name} onChange={set('contact_name')} /></Field>
        <Field label="Téléphone"><Input value={f.phone} onChange={set('phone')} /></Field>
        <Field label="Email" className="sm:col-span-2"><Input type="email" value={f.email} onChange={set('email')} /></Field>
        <Field label="Adresse" className="sm:col-span-2"><Textarea value={f.address} onChange={set('address')} /></Field>
        <Field label="Notes" className="sm:col-span-2"><Textarea value={f.notes} onChange={set('notes')} /></Field>
        {item && <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" className="h-4 w-4 accent-[#FFC926]" checked={!!f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} />Fournisseur actif</label>}
      </div>
    </Modal>
  );
}

function Suppliers() {
  const { can } = useAuth();
  const [search, setSearch] = useState('');
  const q = useDebounced(search);
  const { data, loading, error, reload } = useFetch('/suppliers', { search: q });
  const toast = useToast();
  const [edit, setEdit] = useState(undefined);
  const [del, setDel] = useState(null);
  const write = can('suppliers.write');
  const remove = async () => {
    try { await api(`/suppliers/${del.id}`, { method: 'DELETE' }); toast.success('Fournisseur supprimé.'); setDel(null); reload(); } catch (e) { toast.error(e.message); setDel(null); }
  };
  const rows = data?.suppliers || [];
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchBox className="w-full max-w-xs" value={search} onChange={setSearch} placeholder="Rechercher un fournisseur…" />
        <ResetButton onClick={() => setSearch('')} active={!!search} />
        {write && <button className="btn-primary ml-auto" onClick={() => setEdit(null)}><Plus className="h-4 w-4" />Nouveau fournisseur</button>}
      </div>
      <ErrorBox message={error} />
      <div className="card overflow-x-auto">
        {loading && !data ? <div className="p-8 text-center"><Spinner className="mx-auto" /></div> : rows.length === 0 ? <Empty title="Aucun fournisseur">Ajoutez vos fournisseurs pour les associer aux entrées de stock.</Empty> : (
          <table className="w-full"><thead><tr><th className="th">Nom</th><th className="th">Contact</th><th className="th">Téléphone</th><th className="th">Email</th><th className="th">Entrées liées</th><th className="th">État</th>{write && <th className="th" />}</tr></thead>
            <tbody>{rows.map((s) => (<tr key={s.id}><td className="td font-medium">{s.name}</td><td className="td">{s.contact_name || '—'}</td><td className="td">{s.phone || '—'}</td><td className="td">{s.email || '—'}</td><td className="td">{s.movements_count}</td><td className="td">{s.is_active ? <Badge tone="ok">Actif</Badge> : <Badge>Inactif</Badge>}</td>
              {write && <td className="td text-right"><button className="rounded p-1.5 hover:bg-surface2" aria-label="Modifier" onClick={() => setEdit(s)}><Pencil className="h-4 w-4" /></button><button className="rounded p-1.5 hover:bg-surface2" aria-label="Supprimer" title="Supprimer" onClick={() => setDel(s)}><Trash2 className="h-4 w-4 text-danger" /></button></td>}</tr>))}</tbody></table>
        )}
      </div>
      <SupplierModal open={edit !== undefined} item={edit} onClose={() => setEdit(undefined)} onSaved={reload} />
      <Confirm open={!!del} danger title="Supprimer ce fournisseur ?" message={`« ${del?.name} » sera supprimé définitivement.${del?.movements_count ? ` Les ${del.movements_count} entrée(s) de stock déjà enregistrées sont conservées, mais n'afficheront plus ce fournisseur.` : ''}`} confirmLabel="Supprimer" onConfirm={remove} onClose={() => setDel(null)} />
    </>
  );
}

function Categories() {
  const { can } = useAuth();
  const toast = useToast();
  const { data, loading, error, reload } = useFetch('/categories');
  const [edit, setEdit] = useState(undefined);
  const [f, setF] = useState({ name: '', description: '' });
  const [err, setErr] = useState('');
  const [del, setDel] = useState(null);
  const write = can('categories.write');
  useEffect(() => { if (edit !== undefined) { setErr(''); setF({ name: edit?.name || '', description: edit?.description || '' }); } }, [edit]);
  const save = async () => {
    try {
      if (edit) await api(`/categories/${edit.id}`, { method: 'PATCH', body: f }); else await api('/categories', { method: 'POST', body: f });
      toast.success('Catégorie enregistrée.'); setEdit(undefined); reload();
    } catch (e) { setErr(e.message); }
  };
  const remove = async () => { try { await api(`/categories/${del.id}`, { method: 'DELETE' }); toast.success('Catégorie supprimée.'); setDel(null); reload(); } catch (e) { toast.error(e.message); setDel(null); } };
  const rows = data?.categories || [];
  return (
    <>
      {write && <div className="mb-3"><button className="btn-primary" onClick={() => setEdit(null)}><Plus className="h-4 w-4" />Nouvelle catégorie</button></div>}
      <ErrorBox message={error} />
      <div className="card overflow-x-auto">
        {loading && !data ? <div className="p-8 text-center"><Spinner className="mx-auto" /></div> : rows.length === 0 ? <Empty title="Aucune catégorie" /> : (
          <table className="w-full"><thead><tr><th className="th">Catégorie</th><th className="th">Description</th><th className="th">Produits</th>{write && <th className="th" />}</tr></thead>
            <tbody>{rows.map((c) => (<tr key={c.id}><td className="td font-medium">{c.name}</td><td className="td text-muted">{c.description || '—'}</td><td className="td">{c.products_count}</td>
              {write && <td className="td text-right"><button className="rounded p-1.5 hover:bg-surface2" aria-label="Modifier" onClick={() => setEdit(c)}><Pencil className="h-4 w-4" /></button><button className="rounded p-1.5 hover:bg-surface2" aria-label="Supprimer" onClick={() => setDel(c)}><Trash2 className="h-4 w-4 text-danger" /></button></td>}</tr>))}</tbody></table>
        )}
      </div>
      <Modal open={edit !== undefined} title={edit ? 'Modifier la catégorie' : 'Nouvelle catégorie'} onClose={() => setEdit(undefined)} footer={<><button className="btn-ghost" onClick={() => setEdit(undefined)}>Annuler</button><button className="btn-primary" disabled={!f.name.trim()} onClick={save}>Enregistrer</button></>}>
        <ErrorBox message={err} />
        <div className="space-y-3"><Field label="Nom *"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field><Field label="Description"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field></div>
      </Modal>
      <Confirm open={!!del} danger title="Supprimer la catégorie ?" message={`« ${del?.name} » sera supprimée (possible uniquement si aucun produit ne l'utilise).`} confirmLabel="Supprimer" onConfirm={remove} onClose={() => setDel(null)} />
    </>
  );
}

export default function Referentials() {
  const [tab, setTab] = useState('suppliers');
  return (
    <>
      <PageHeader title="Fournisseurs & catégories" subtitle="Référentiels utilisés par les produits et les entrées de stock." />
      <Tabs tabs={[{ value: 'suppliers', label: 'Fournisseurs' }, { value: 'categories', label: 'Catégories' }]} value={tab} onChange={setTab} />
      {tab === 'suppliers' ? <Suppliers /> : <Categories />}
    </>
  );
}
