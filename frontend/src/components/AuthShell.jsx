import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../lib/contexts.jsx';

/** Décor et structure communs aux pages Connexion / Inscription. */
export default function AuthShell({ children, footer }) {
  const { dark, toggle } = useTheme();
  return (
    <div className="auth-bg">
      <div className="auth-blob -left-24 -top-24 h-72 w-72" />
      <div className="auth-blob -right-16 top-1/3 h-44 w-44" />
      <div className="auth-blob -bottom-20 -left-16 h-56 w-56" />
      <div className="auth-blob -bottom-24 -right-20 h-72 w-72" />
      <button onClick={toggle} className="neo-round absolute right-4 top-4 z-10" aria-label={dark ? 'Thème clair' : 'Thème sombre'}>
        {dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
      </button>
      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-md flex-col items-center px-6 py-10">
        <div className="auth-tile grid h-36 w-36 place-items-center rounded-[2.4rem]">
          <img src="/logo.png" alt="Logo Associazione Mondobimbi ODV" className="h-28 w-28 object-contain" />
        </div>
        <h1 className="mt-7 text-center font-display text-4xl font-bold tracking-[0.08em]" title="Villagio Scolastico AFAKA">VSA INVENTORY</h1>
        <p className="mt-2 text-center text-xs font-semibold tracking-[0.22em] text-muted sm:text-sm">GESTION INTELLIGENTE DES STOCKS</p>
        <div className="mt-8 w-full">{children}</div>
        <div className="mt-auto w-full pt-8">
          {footer}
        </div>
      </div>
    </div>
  );
}
