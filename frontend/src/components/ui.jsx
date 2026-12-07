import { useEffect, useRef, useState } from 'react';
import { X, Loader2, ChevronLeft, ChevronRight, Inbox, Search, RotateCcw } from 'lucide-react';

export const Spinner = ({ className = '' }) => <Loader2 className={`h-5 w-5 animate-spin text-muted ${className}`} aria-label="Chargement" />;

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="page-title">{title}</h1>
        {subtitle && <p className="mt-1.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Field({ label, hint, error, children, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-muted">{hint}</span>}
      {error && <span className="mt-1 block text-xs text-danger">{error}</span>}
    </label>
  );
}

export const Input = (props) => <input className="input" {...props} />;
export const Textarea = (props) => <textarea className="input min-h-[80px]" {...props} />;
export function Select({ children, ...props }) {
  return <select className="input" {...props}>{children}</select>;
}

const TONES = {
  ok: 'bg-ok/15 text-ok', low: 'bg-warn/20 text-warn', out: 'bg-danger/15 text-danger', info: 'bg-info/15 text-info',
  muted: 'bg-surface2 text-muted', accent: 'bg-accent/30 text-ink',
};
export const Badge = ({ tone = 'muted', children }) => <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${TONES[tone]}`}>{children}</span>;

export const StockBadge = ({ status }) => (
  status === 'out' ? <Badge tone="out">Rupture</Badge> : status === 'low' ? <Badge tone="low">Stock faible</Badge> : <Badge tone="ok">Normal</Badge>
);

export function Modal({ open, title, onClose, children, footer, wide = false }) {
  const ref = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose; // toujours la dernière version, sans relancer l'effet ci-dessous
  // Se déclenche UNIQUEMENT à l'ouverture : sinon le focus revenait au 1er champ à chaque lettre saisie.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && closeRef.current();
    document.addEventListener('keydown', onKey);
    const first = ref.current?.querySelector('input:not([disabled]), select:not([disabled]), textarea:not([disabled])');
    if (first && !ref.current.contains(document.activeElement)) first.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className={`card flex max-h-[92vh] w-full flex-col rounded-b-none shadow-2xl sm:rounded-b-lg ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'}`}>
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 className="text-xl font-semibold">{title}</h2>
          <button onClick={onClose} className="rounded p-1 hover:bg-surface2" aria-label="Fermer"><X className="h-5 w-5" /></button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Confirm({ open, title, message, confirmLabel = 'Confirmer', danger = false, busy = false, onConfirm, onClose }) {
  return (
    <Modal open={open} title={title} onClose={onClose} footer={(
      <>
        <button className="btn-ghost" onClick={onClose}>Annuler</button>
        <button className={danger ? 'btn-danger' : 'btn-primary'} onClick={onConfirm} disabled={busy}>{busy && <Spinner className="!text-current" />}{confirmLabel}</button>
      </>
    )}>
      <p className="text-sm">{message}</p>
    </Modal>
  );
}

export function Empty({ title = 'Aucune donnée', children }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
      <Inbox className="h-9 w-9 text-muted" />
      <p className="font-medium">{title}</p>
      {children && <p className="max-w-md text-sm text-muted">{children}</p>}
    </div>
  );
}

export function Pagination({ page, pageSize, total, onPage }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return null;
  return (
    <div className="flex items-center justify-center gap-4 border-t border-line px-3 py-3 text-sm">
      <button className="btn-ghost !px-3" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Page précédente"><ChevronLeft className="h-5 w-5" /></button>
      <span className="text-center text-muted"><strong className="text-ink">Page {page}/{pages}</strong><span className="block text-xs">{total} résultat(s)</span></span>
      <button className="btn-ghost !px-3" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Page suivante"><ChevronRight className="h-5 w-5" /></button>
    </div>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="mb-4 flex gap-1 overflow-x-auto border-b border-line" role="tablist">
      {tabs.map((t) => (
        <button key={t.value} role="tab" aria-selected={value === t.value} onClick={() => onChange(t.value)}
          className={`-mb-px whitespace-nowrap border-b-4 px-4 py-2 font-display text-lg font-semibold ${value === t.value ? 'border-bar text-ink dark:border-accent' : 'border-transparent text-muted hover:text-ink'}`}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function StatCard({ label, value, icon: Icon, tone = 'accent' }) {
  const bg = { accent: 'bg-accent text-onaccent', out: 'bg-danger text-white', low: 'bg-warn text-white', ok: 'bg-ok text-white' }[tone];
  return (
    <div className="card flex items-center gap-4 p-4">
      <div className={`grid h-12 w-12 shrink-0 place-items-center rounded-lg ${bg}`}><Icon className="h-6 w-6" /></div>
      <div className="min-w-0"><p className="truncate text-sm text-muted">{label}</p><p className="font-display text-3xl font-semibold leading-tight">{value}</p></div>
    </div>
  );
}

export function useDebounced(value, delay = 300) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), delay); return () => clearTimeout(t); }, [value, delay, setV]);
  return v;
}

export const ErrorBox = ({ message }) => message ? <div className="mb-3 rounded-md border border-danger/50 bg-danger/10 px-3 py-2 text-sm text-danger" role="alert">{message}</div> : null;

/** Champ de recherche avec icône et croix d'effacement. */
export function SearchBox({ value, onChange, placeholder = 'Rechercher…', className = '' }) {
  return (
    <div className={`relative ${className}`}>
      <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted" />
      <input className="input pl-9 pr-9" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} aria-label={placeholder} />
      {value && <button type="button" onClick={() => onChange('')} className="absolute right-2 top-2 rounded p-0.5 text-muted hover:bg-surface2 hover:text-ink" aria-label="Effacer la recherche"><X className="h-4 w-4" /></button>}
    </div>
  );
}

/** Bouton « Réinitialiser » : actif seulement si un filtre est modifié. */
export function ResetButton({ onClick, active = true }) {
  return (
    <button type="button" className="btn-ghost" onClick={onClick} disabled={!active} title="Remettre la recherche et les filtres à zéro">
      <RotateCcw className="h-4 w-4" />Réinitialiser
    </button>
  );
}
