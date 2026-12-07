import { useEffect, useState } from 'react';
import { Activity, Copy, KeyRound, Pencil, Plus, Trash2, UserCheck } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth, useToast } from '../lib/contexts.jsx';
import { useFetch, useSectors } from '../lib/hooks.js';
import { fdatetime, nf } from '../lib/format.js';
import { actionLabel } from '../lib/labels.js';
import Avatar from '../components/Avatar.jsx';
import { Badge, Confirm, Empty, ErrorBox, Field, Input, Modal, PageHeader, Select, Spinner } from '../components/ui.jsx';

const ST = { active: ['ok', 'Actif'], pending: ['low', 'En attente'], disabled: ['out', 'Désactivé'] };
const ROLES = [['admin', 'Administrateur'], ['gestionnaire', 'Gestionnaire de stock'], ['responsable', 'Responsable de secteur'], ['consultant', 'Consultant (lecture seule)']];

export default function Users() {
  const { user: me } = useAuth();
  const toast = useToast();
  const { sectors } = useSectors();
  const { data, loading, error, reload } = useFetch('/users');
  const [edit, setEdit] = useState(undefined);
  const [f, setF] = useState({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [pwd, setPwd] = useState(null);
  const [newPwd, setNewPwd] = useState('');
  const [issued, setIssued] = useState('');
  const [del, setDel] = useState(null);
  const [act, setAct] = useState(null);
  const activity = useFetch(act ? `/users/${act.id}/activity` : '/users/0/activity', null, !!act);

  useEffect(() => {
    if (edit === undefined) return;
    setErr('');
    setF(edit
      ? { full_name: edit.full_name, username: edit.username, email: edit.email, role: edit.role, sector_id: edit.sector_id || '', status: edit.status === 'pending' ? 'active' : edit.status }
      : { full_name: '', username: '', email: '', password: '', role: 'responsable', sector_id: '', status: 'active' });
  }, [edit]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const save = async () => {
    setBusy(true); setErr('');
    try {
      const body = { ...f, sector_id: f.sector_id ? Number(f.sector_id) : null };
      if (edit) await api(`/users/${edit.id}`, { method: 'PATCH', body }); else await api('/users', { method: 'POST', body });
      toast.success(edit?.status === 'pending' ? `${edit.full_name} peut maintenant se connecter.` : 'Utilisateur enregistré.');
      setEdit(undefined); reload(); window.dispatchEvent(new Event('afaka:refresh-alerts'));
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const issue = async () => {
    setBusy(true);
    try {
      const r = await api(`/users/${pwd.id}/reset-password`, { method: 'POST', body: newPwd ? { password: newPwd } : {} });
      setIssued(r.temporary_password || newPwd); reload();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const doDelete = async () => {
    try {
      const r = await api(`/users/${del.id}`, { method: 'DELETE' });
      toast.success(r.mode === 'deleted' ? 'Compte supprimé.' : 'Compte supprimé : son nom reste visible dans l’historique de ses opérations.');
      setDel(null); reload(); window.dispatchEvent(new Event('afaka:refresh-alerts'));
    } catch (e) { toast.error(e.message); setDel(null); }
  };
  const closePwd = () => { setPwd(null); setNewPwd(''); setIssued(''); };
  const copy = async () => { try { await navigator.clipboard.writeText(issued); toast.success('Mot de passe copié.'); } catch { toast.error('Copie impossible : sélectionnez le texte manuellement.'); } };

  const rows = data?.users || [];
  return (
    <>
      <PageHeader title="Utilisateurs" subtitle="L’accès est réservé : vous créez les comptes, validez les demandes d’accès et gérez les mots de passe oubliés." actions={<button className="btn-primary" onClick={() => setEdit(null)}><Plus className="h-4 w-4" />Nouvel utilisateur</button>} />
      <ErrorBox message={error} />
      <div className="card overflow-x-auto">
        {loading && !data ? <div className="p-8 text-center"><Spinner className="mx-auto" /></div> : rows.length === 0 ? <Empty title="Aucun utilisateur" /> : (
          <table className="w-full"><thead><tr><th className="th">Nom</th><th className="th">Identifiant</th><th className="th">Rôle</th><th className="th">Secteur</th><th className="th">Statut</th><th className="th">Dernière connexion</th><th className="th" /></tr></thead>
            <tbody>{rows.map((u) => (
              <tr key={u.id}>
                <td className="td"><div className="flex items-center gap-3"><Avatar id={u.id} version={u.photo_updated_at} name={u.full_name} size={36} /><div className="min-w-0"><p className="font-medium">{u.full_name}{u.id === me.id && <span className="ml-2 text-xs text-muted">(vous)</span>}</p><p className="text-xs text-muted">{u.email}</p></div></div>
                  {u.status === 'pending' && u.registration_note && <p className="mt-1 max-w-xs text-xs italic text-muted">« {u.registration_note} »</p>}</td>
                <td className="td">{u.username}</td><td className="td">{u.role_label}</td><td className="td">{u.sector_name || '—'}</td>
                <td className="td"><div className="flex flex-wrap gap-1"><Badge tone={ST[u.status][0]}>{ST[u.status][1]}</Badge>
                  {u.status === 'active' && u.reset_requested_at && <Badge tone="low">Mot de passe oublié · {fdatetime(u.reset_requested_at)}</Badge>}
                  {u.must_change_password && <Badge tone="info">Mot de passe temporaire</Badge>}</div></td>
                <td className="td text-xs">{fdatetime(u.last_login_at)}</td>
                <td className="td"><div className="flex justify-end gap-1">
                  {u.status === 'pending' && <button className="btn-primary !px-2 !py-1 text-xs" onClick={() => setEdit(u)}><UserCheck className="h-4 w-4" />Valider…</button>}
                  <button className="rounded p-1.5 hover:bg-surface2" aria-label="Modifier" onClick={() => setEdit(u)}><Pencil className="h-4 w-4" /></button>
                  <button className="rounded p-1.5 hover:bg-surface2" aria-label="Activité" title="Qui a fait quoi : activité de cette personne" onClick={() => setAct(u)}><Activity className="h-4 w-4" /></button>
                  <button className={`rounded p-1.5 hover:bg-surface2 ${u.reset_requested_at ? 'ring-2 ring-warn' : ''}`} aria-label="Mot de passe temporaire" title="Donner un mot de passe temporaire" onClick={() => setPwd(u)}><KeyRound className="h-4 w-4" /></button>
                  {u.id !== me.id && <button className="rounded p-1.5 hover:bg-surface2" aria-label="Supprimer le compte" title="Supprimer le compte" onClick={() => setDel(u)}><Trash2 className="h-4 w-4 text-danger" /></button>}
                </div></td></tr>))}</tbody></table>
        )}
      </div>

      <Modal open={edit !== undefined} title={edit?.status === 'pending' ? `Valider la demande de ${edit.full_name}` : edit ? 'Modifier l’utilisateur' : 'Nouvel utilisateur'} onClose={() => setEdit(undefined)} footer={<><button className="btn-ghost" onClick={() => setEdit(undefined)}>Annuler</button><button className="btn-primary" disabled={busy} onClick={save}>{busy && <Spinner />}{edit?.status === 'pending' ? 'Valider le compte' : 'Enregistrer'}</button></>}>
        <ErrorBox message={err} />
        {edit?.status === 'pending' && <p className="mb-3 rounded-md bg-surface2 p-3 text-sm">Motif indiqué : <em>« {edit.registration_note || '—'} »</em><br /><span className="text-muted">Choisissez le rôle à accorder. Un consultant reste en lecture seule ; pour un responsable, indiquez son secteur.</span></p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nom complet *" className="sm:col-span-2"><Input name="vsa-full-name" autoComplete="off" value={f.full_name || ''} onChange={set('full_name')} /></Field>
          <Field label="Nom d’utilisateur *"><Input name="vsa-username" autoComplete="off" value={f.username || ''} onChange={set('username')} /></Field>
          <Field label="Email *"><Input type="email" name="vsa-email" autoComplete="off" value={f.email || ''} onChange={set('email')} /></Field>
          {!edit && <Field label="Mot de passe *" className="sm:col-span-2" hint="8 caractères minimum, lettres et chiffres."><Input type="password" value={f.password || ''} onChange={set('password')} autoComplete="new-password" /></Field>}
          <Field label="Rôle *"><Select value={f.role || ''} onChange={set('role')}>{ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
          <Field label={`Secteur${f.role === 'responsable' ? ' *' : ''}`}><Select value={f.sector_id || ''} onChange={set('sector_id')}><option value="">—</option>{sectors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
          <Field label="Statut"><Select value={f.status || 'active'} onChange={set('status')} disabled={edit?.id === me.id}><option value="active">Actif</option><option value="pending">En attente</option><option value="disabled">Désactivé</option></Select></Field>
        </div>
      </Modal>

      <Confirm open={!!del} danger title="Supprimer ce compte ?" confirmLabel="Supprimer le compte" onConfirm={doDelete} onClose={() => setDel(null)}
        message={`${del?.full_name} (${del?.role_label}) ne pourra plus se connecter. Si cette personne n'a effectué aucune opération, son compte est effacé ; sinon il est conservé sans accès pour que son nom reste visible dans l'historique (qui a fait quoi). Cette action ne peut pas être annulée.`} />

      <Modal open={!!act} title={`Activité — ${act?.full_name}`} onClose={() => setAct(null)} wide footer={<button className="btn-ghost" onClick={() => setAct(null)}>Fermer</button>}>
        {!act ? null : activity.loading && !activity.data ? <Spinner className="mx-auto" /> : activity.error ? <ErrorBox message={activity.error} /> : activity.data && (
          <>
            <div className="mb-4 flex items-center gap-3"><Avatar id={act.id} version={act.photo_updated_at} name={act.full_name} size={56} />
              <div><p className="font-display text-xl font-semibold">{act.full_name}</p><p className="text-sm text-muted">{act.role_label}{act.sector_name ? ` · ${act.sector_name}` : ''} · dernière connexion : {fdatetime(act.last_login_at)}</p></div></div>
            <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              {[['Connexions', activity.data.counts.logins], ['Entrées', activity.data.counts.entries], ['Sorties', activity.data.counts.exits], ['Transferts', activity.data.counts.transfers], ['Ajustements', activity.data.counts.adjustments], ['Importations', activity.data.counts.imports]].map(([l, v]) => (
                <div key={l} className="rounded-md bg-surface2 p-2 text-center"><p className="text-xs text-muted">{l}</p><p className="font-display text-xl font-semibold">{nf(v, 0)}</p></div>))}
            </div>
            <h3 className="mb-1 text-lg font-semibold">Dernières actions</h3>
            <div className="max-h-72 overflow-auto rounded-md border border-line">
              {activity.data.entries.length === 0 ? <Empty title="Aucune action enregistrée" /> : (
                <table className="w-full"><thead><tr><th className="th">Date</th><th className="th">Action</th><th className="th">Objet</th></tr></thead>
                  <tbody>{activity.data.entries.map((e) => (<tr key={e.id}><td className="td whitespace-nowrap text-xs">{fdatetime(e.created_at)}</td><td className="td font-medium">{actionLabel(e.action)}</td><td className="td text-xs text-muted">{e.entity ? `${e.entity} #${e.entity_id ?? ''}` : '—'}</td></tr>))}</tbody></table>
              )}
            </div>
          </>
        )}
      </Modal>

      <Modal open={!!pwd} title={`Mot de passe temporaire — ${pwd?.full_name}`} onClose={closePwd} footer={issued ? <button className="btn-primary" onClick={closePwd}>Terminé</button> : <><button className="btn-ghost" onClick={closePwd}>Annuler</button><button className="btn-primary" disabled={busy || (newPwd && newPwd.length < 8)} onClick={issue}>{busy && <Spinner />}{newPwd ? 'Enregistrer ce mot de passe' : 'Générer un mot de passe'}</button></>}>
        {issued ? (
          <>
            <p className="mb-2 text-sm">Communiquez ce mot de passe à <strong>{pwd?.full_name}</strong> (il ne sera plus affiché). À sa prochaine connexion, il devra obligatoirement en choisir un nouveau.</p>
            <div className="flex items-center gap-2 rounded-md border border-line bg-surface2 p-3"><code className="flex-1 select-all break-all text-lg font-bold">{issued}</code><button className="btn-ghost" onClick={copy}><Copy className="h-4 w-4" />Copier</button></div>
          </>
        ) : (
          <>
            {pwd?.reset_requested_at && <p className="mb-3 rounded-md border border-warn bg-warn/10 p-3 text-sm">Cet utilisateur a signalé un mot de passe oublié le {fdatetime(pwd.reset_requested_at)}.</p>}
            <p className="mb-3 text-sm text-muted">Laissez vide pour que l’application génère un mot de passe aléatoire, ou saisissez-en un vous-même.</p>
            <Field label="Mot de passe temporaire (facultatif)" hint="8 caractères minimum, lettres et chiffres."><Input type="text" value={newPwd} onChange={(e) => setNewPwd(e.target.value)} autoComplete="off" /></Field>
          </>
        )}
      </Modal>
    </>
  );
}
