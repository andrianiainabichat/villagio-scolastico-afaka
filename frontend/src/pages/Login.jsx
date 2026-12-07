import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Eye, EyeOff, Lock, ShieldCheck, User, Users } from 'lucide-react';
import AuthShell from '../components/AuthShell.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/contexts.jsx';
import { ErrorBox, Spinner } from '../components/ui.jsx';

export default function Login() {
  const { login } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [forgot, setForgot] = useState(false);
  const [forgotMsg, setForgotMsg] = useState('');
  const [open, setOpen] = useState(false);
  const [portal, setPortal] = useState('user');
  const admin = portal === 'admin';
  const choose = (p) => { setPortal(p); setErr(''); setForgot(false); setForgotMsg(''); };

  useEffect(() => { api('/auth/config').then((c) => setOpen(c.registration_open)).catch(() => {}); }, []);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try { await login(identifier.trim(), password, remember, portal); } catch (ex) { setErr(ex.message); setBusy(false); }
  };
  const sendForgot = async () => {
    setBusy(true); setErr('');
    try { const r = await api('/auth/forgot-password', { method: 'POST', body: { identifier: identifier.trim() } }); setForgotMsg(r.message); }
    catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  };

  return (
    <AuthShell
      footer={(
        <p className="text-center text-sm text-muted">
          {admin ? 'Espace réservé à l’administrateur de l’application.' : open ? <>Pas encore de compte ? <Link to="/register" className="font-bold text-ink underline decoration-accent decoration-2 underline-offset-4">S’inscrire</Link></> : 'Accès réservé aux comptes créés par l’administrateur.'}
        </p>
      )}
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div className="neo-seg" role="tablist" aria-label="Type de compte">
          <button type="button" role="tab" aria-selected={!admin} onClick={() => choose('user')}><Users className="h-5 w-5" />Utilisateur</button>
          <button type="button" role="tab" aria-selected={admin} onClick={() => choose('admin')}><ShieldCheck className="h-5 w-5" />Administrateur</button>
        </div>
        <p className="px-1 text-center text-xs text-muted">{admin ? 'Accès complet : utilisateurs, secteurs, paramètres et archives.' : 'Gestionnaire de stock · Responsable de secteur · Consultant'}</p>
        <ErrorBox message={err} />
        <label className="neo-field">
          <User className="h-5 w-5 shrink-0 text-muted" aria-hidden />
          <input value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="Nom d’utilisateur ou email" autoComplete="username" required aria-label="Nom d’utilisateur ou email" />
        </label>
        <label className="neo-field">
          <Lock className="h-5 w-5 shrink-0 text-muted" aria-hidden />
          <input type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Mot de passe" autoComplete="current-password" required aria-label="Mot de passe" />
          <button type="button" onClick={() => setShow((s) => !s)} className="text-muted hover:text-ink" aria-label={show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}>
            {show ? <Eye className="h-5 w-5" /> : <EyeOff className="h-5 w-5" />}
          </button>
        </label>
        <div className="flex items-center justify-between px-1 text-sm">
          <label className="flex cursor-pointer items-center gap-2 font-medium">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-5 w-5 rounded accent-[#FFC926]" />
            Se souvenir de moi
          </label>
          <button type="button" onClick={() => { setForgot((f) => !f); setForgotMsg(''); }} className="font-semibold text-info hover:underline">Mot de passe oublié ?</button>
        </div>
        {forgot && (
          <div className="rounded-2xl bg-accent/25 px-4 py-3 text-sm" role="note">
            {admin ? (
              <p>Le mot de passe de l’administrateur se réinitialise sur le serveur de l’application, avec la commande <code className="rounded bg-black/10 px-1">npm run admin:reset</code> (voir le README).</p>
            ) : forgotMsg ? (
              <p className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" />{forgotMsg}</p>
            ) : (
              <>
                <p className="mb-2">Saisissez votre identifiant ci-dessus : l’administrateur sera prévenu et vous communiquera un mot de passe temporaire.</p>
                <button type="button" className="btn-dark w-full" disabled={busy || !identifier.trim()} onClick={sendForgot}>{busy && <Spinner className="!text-current" />}Prévenir l’administrateur</button>
              </>
            )}
          </div>
        )}
        <button type="submit" className="neo-btn" disabled={busy || !identifier || !password}>
          {busy && !forgot ? <Spinner className="!text-[#333]" /> : 'Se connecter'}
          <span className="neo-arrow"><ArrowRight className="h-5 w-5" /></span>
        </button>
      </form>
    </AuthShell>
  );
}
