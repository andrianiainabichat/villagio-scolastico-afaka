import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, AtSign, CheckCircle2, FileText, Lock, Mail, ShieldAlert, User } from 'lucide-react';
import AuthShell from '../components/AuthShell.jsx';
import { api } from '../lib/api.js';
import { ErrorBox, Spinner } from '../components/ui.jsx';

const Row = ({ icon: Icon, children, top = false }) => <label className={`neo-field ${top ? '!h-auto !items-start !py-4' : ''}`}><Icon className="h-5 w-5 shrink-0 text-muted" aria-hidden />{children}</label>;

export default function Register() {
  const [open, setOpen] = useState(null);
  const [f, setF] = useState({ full_name: '', username: '', email: '', password: '', registration_note: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  useEffect(() => { api('/auth/config').then((c) => setOpen(c.registration_open)).catch(() => setOpen(true)); }, []);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try { const d = await api('/auth/register', { method: 'POST', body: f }); setDone(d.message); }
    catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  };

  const footer = (
    <p className="text-center text-sm text-muted">
      Déjà un compte ? <Link to="/login" className="font-bold text-ink underline decoration-accent decoration-2 underline-offset-4">Se connecter</Link>
    </p>
  );

  if (open === false) {
    return (
      <AuthShell footer={footer}>
        <div className="neo-field !h-auto flex-col gap-3 !py-6 text-center"><ShieldAlert className="h-10 w-10 text-warn" /><p className="font-display text-xl font-bold">Inscriptions fermées</p><p className="text-sm">Les demandes d’accès sont actuellement fermées. Les comptes sont créés par l’administrateur : contactez-le.</p></div>
      </AuthShell>
    );
  }
  if (done) {
    return (
      <AuthShell footer={footer}>
        <div className="neo-field !h-auto flex-col gap-3 !py-6 text-center"><CheckCircle2 className="h-10 w-10 text-ok" /><p className="font-display text-xl font-bold">Demande envoyée</p><p className="text-sm">{done}</p></div>
      </AuthShell>
    );
  }
  return (
    <AuthShell footer={footer}>
      <form onSubmit={submit} className="space-y-3.5" noValidate>
        <div className="text-center"><p className="font-display text-2xl font-bold">Demander un accès</p><p className="text-xs tracking-[0.18em] text-muted">COMPTE CONSULTANT · LECTURE SEULE</p></div>
        <ErrorBox message={err} />
        <Row icon={User}><input value={f.full_name} onChange={set('full_name')} placeholder="Nom complet" autoComplete="name" aria-label="Nom complet" required /></Row>
        <Row icon={AtSign}><input value={f.username} onChange={set('username')} placeholder="Nom d’utilisateur" autoComplete="username" aria-label="Nom d’utilisateur" required /></Row>
        <Row icon={Mail}><input type="email" value={f.email} onChange={set('email')} placeholder="Email" autoComplete="email" aria-label="Email" required /></Row>
        <Row icon={Lock}><input type="password" value={f.password} onChange={set('password')} placeholder="Mot de passe (8 caractères, lettres + chiffres)" autoComplete="new-password" aria-label="Mot de passe" required /></Row>
        <Row icon={FileText} top><textarea value={f.registration_note} onChange={set('registration_note')} rows={2} maxLength={300} placeholder="Motif de la demande (ex. : consultant, visite d’évaluation…)" aria-label="Motif de la demande" className="w-full resize-none bg-transparent text-base outline-none placeholder:text-muted" required /></Row>
        <p className="px-1 text-xs text-muted">Votre compte restera inactif jusqu’à validation par l’administrateur. Il aura un accès en lecture seule, sauf décision contraire de l’administrateur.</p>
        <button type="submit" className="neo-btn" disabled={busy || !f.registration_note.trim()}>
          {busy ? <Spinner className="!text-[#333]" /> : 'Envoyer la demande'}
          <span className="neo-arrow"><ArrowRight className="h-5 w-5" /></span>
        </button>
      </form>
    </AuthShell>
  );
}
