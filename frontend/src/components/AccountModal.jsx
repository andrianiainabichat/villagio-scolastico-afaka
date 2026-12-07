import { useEffect, useRef, useState } from 'react';
import { Camera, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { resizeToSquare } from '../lib/image.js';
import Avatar from './Avatar.jsx';
import { useAuth, useToast } from '../lib/contexts.jsx';
import { ErrorBox, Field, Input, Modal, Spinner } from './ui.jsx';

/** Mon compte : informations personnelles + changement de mot de passe. `forced` : mot de passe temporaire à remplacer. */
export default function AccountModal({ open, onClose, forced = false }) {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const [p, setP] = useState({ full_name: '', email: '' });
  const [pw, setPw] = useState({ current_password: '', new_password: '', confirm: '' });
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const fileRef = useRef(null);
  useEffect(() => { if (open) { setP({ full_name: user.full_name, email: user.email }); setErr(''); } }, [open, user]);

  const pickPhoto = async (file) => {
    if (!file) return;
    setBusy('photo'); setErr('');
    try {
      const blob = await resizeToSquare(file);
      const form = new FormData(); form.append('photo', blob, 'photo.jpg');
      await api('/auth/photo', { method: 'PUT', form });
      await refresh(); toast.success('Photo de profil mise à jour.');
    } catch (e) { setErr(e.message); } finally { setBusy(''); if (fileRef.current) fileRef.current.value = ''; }
  };
  const removePhoto = async () => {
    setBusy('photo'); setErr('');
    try { await api('/auth/photo', { method: 'DELETE' }); await refresh(); toast.success('Photo retirée.'); }
    catch (e) { setErr(e.message); } finally { setBusy(''); }
  };
  const saveProfile = async () => {
    setBusy('profile'); setErr('');
    try { await api('/auth/profile', { method: 'PATCH', body: p }); await refresh(); toast.success('Informations mises à jour.'); }
    catch (e) { setErr(e.message); } finally { setBusy(''); }
  };
  const savePassword = async () => {
    if (pw.new_password !== pw.confirm) { setErr('La confirmation ne correspond pas au nouveau mot de passe.'); return; }
    setBusy('pw'); setErr('');
    try {
      await api('/auth/change-password', { method: 'POST', body: { current_password: pw.current_password, new_password: pw.new_password } });
      setPw({ current_password: '', new_password: '', confirm: '' });
      await refresh(); toast.success('Mot de passe modifié.');
      if (!forced) onClose();
    } catch (e) { setErr(e.message); } finally { setBusy(''); }
  };

  return (
    <Modal open={open} title={forced ? 'Choisissez votre nouveau mot de passe' : 'Mon compte'} onClose={forced ? () => {} : onClose}
      footer={forced ? null : <button className="btn-ghost" onClick={onClose}>Fermer</button>}>
      <ErrorBox message={err} />
      {forced && <p className="mb-3 rounded-md border border-warn bg-warn/10 p-3 text-sm">Vous vous êtes connecté avec un mot de passe temporaire. Pour continuer, choisissez un mot de passe personnel.</p>}
      {!forced && (
        <section className="mb-6">
          <h3 className="mb-2 text-lg font-semibold">Mes informations</h3>
          <div className="mb-4 flex items-center gap-4">
            <Avatar id={user.id} version={user.photo_updated_at} name={user.full_name} size={72} />
            <div className="space-y-1">
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => pickPhoto(e.target.files?.[0])} />
              <button type="button" className="btn-ghost" disabled={busy === 'photo'} onClick={() => fileRef.current?.click()}>{busy === 'photo' ? <Spinner /> : <Camera className="h-4 w-4" />}{user.photo_updated_at ? 'Changer la photo' : 'Ajouter une photo'}</button>
              {user.photo_updated_at && <button type="button" className="btn-ghost ml-2" disabled={busy === 'photo'} onClick={removePhoto}><Trash2 className="h-4 w-4 text-danger" />Retirer</button>}
              <p className="text-xs text-muted">Visible par l’administrateur et vos collègues, pour savoir qui fait quoi.</p>
            </div>
          </div>
          <p className="mb-3 text-xs text-muted">Identifiant : <strong>{user.username}</strong> · Rôle : <strong>{user.role_label}</strong>{user.sector_name ? ` · Secteur : ${user.sector_name}` : ''}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nom complet"><Input value={p.full_name} onChange={(e) => setP({ ...p, full_name: e.target.value })} /></Field>
            <Field label="Email"><Input type="email" value={p.email} onChange={(e) => setP({ ...p, email: e.target.value })} /></Field>
          </div>
          <div className="mt-3 text-right"><button className="btn-dark" onClick={saveProfile} disabled={busy === 'profile'}>{busy === 'profile' && <Spinner className="!text-current" />}Enregistrer mes informations</button></div>
        </section>
      )}
      <section>
        {!forced && <h3 className="mb-2 text-lg font-semibold">Mot de passe</h3>}
        <div className="space-y-3">
          <Field label={forced ? 'Mot de passe temporaire' : 'Mot de passe actuel'}><Input type="password" autoComplete="current-password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} /></Field>
          <Field label="Nouveau mot de passe" hint="8 caractères minimum, avec des lettres et des chiffres."><Input type="password" autoComplete="new-password" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} /></Field>
          <Field label="Confirmer le nouveau mot de passe"><Input type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} /></Field>
        </div>
        <div className="mt-3 text-right"><button className="btn-primary" onClick={savePassword} disabled={busy === 'pw' || !pw.current_password || !pw.new_password}>{busy === 'pw' && <Spinner />}Changer le mot de passe</button></div>
      </section>
    </Modal>
  );
}
