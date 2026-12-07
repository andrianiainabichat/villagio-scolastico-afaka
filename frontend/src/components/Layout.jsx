import { useCallback, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, Package, ArrowLeftRight, Truck, FileUp, TrendingUp, History, Users, Building2, Settings,
  Bell, Menu, X, Sun, Moon, LogOut, Archive,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth, useTheme } from '../lib/contexts.jsx';
import AccountModal from './AccountModal.jsx';
import AssistantWidget from './AssistantWidget.jsx';
import Avatar from './Avatar.jsx';
import ErrorBoundary from './ErrorBoundary.jsx';

const NAV = [
  { to: '/', label: 'Tableau de bord', icon: LayoutDashboard, end: true },
  { to: '/alerts', label: 'Alertes', icon: Bell },
  { to: '/products', label: 'Produits', icon: Package, perm: 'products.read' },
  { to: '/stock', label: 'Mouvements de stock', icon: ArrowLeftRight, perm: 'stock.read' },
  { to: '/referentials', label: 'Fournisseurs & catégories', icon: Truck, perm: 'suppliers.read' },
  { to: '/import', label: 'Importation', icon: FileUp, perm: 'import.run' },
  { to: '/analytics', label: 'Analyses & prévisions', icon: TrendingUp, perm: 'analytics.read' },
  { to: '/history', label: 'Historique & rapports', icon: History, perm: 'history.read' },
  { to: '/archives', label: 'Archives annuelles', icon: Archive, perm: 'archive.read' },
  { to: '/users', label: 'Utilisateurs', icon: Users, perm: 'users.manage', admin: true },
  { to: '/sectors', label: 'Secteurs', icon: Building2, perm: 'sectors.manage', admin: true },
  { to: '/settings', label: 'Paramètres & journal', icon: Settings, perm: 'settings.manage', admin: true },
];

export default function Layout() {
  const { user, logout, can } = useAuth();
  const { dark, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const [pwd, setPwd] = useState(false);
  const [alerts, setAlerts] = useState({ total: 0, out_of_stock: 0, low_stock: 0, reorder: 0 });
  const [accounts, setAccounts] = useState(0);
  const location = useLocation();

  const loadAlerts = useCallback(() => {
    if (!can('stock.read')) return;
    api('/alerts/count').then(setAlerts).catch(() => {});
  }, [can]);
  const loadAccounts = useCallback(() => {
    if (can('users.manage')) api('/users/pending-count').then((d) => setAccounts(Number(d.pending) + Number(d.resets))).catch(() => {});
  }, [can]);
  useEffect(() => { loadAccounts(); }, [loadAccounts, location.pathname]);
  useEffect(() => { loadAlerts(); }, [loadAlerts, location.pathname]);
  useEffect(() => {
    const id = setInterval(() => { loadAlerts(); loadAccounts(); }, 60000);
    window.addEventListener('afaka:refresh-alerts', loadAlerts);
    return () => { clearInterval(id); window.removeEventListener('afaka:refresh-alerts', loadAlerts); };
  }, [loadAlerts, loadAccounts]);

  const items = NAV.filter((n) => !n.perm || can(n.perm));
  const link = ({ isActive }) =>
    `flex items-center gap-3 rounded-md px-3 py-2 text-[15px] font-medium transition-colors ${isActive ? 'bg-accent text-onaccent' : 'text-barink/80 hover:bg-white/10 hover:text-barink'}`;

  return (
    <div className="flex h-full flex-col">
      <header className="z-30 flex h-14 shrink-0 items-center gap-3 bg-bar px-3 text-barink shadow">
        <button className="rounded p-2 hover:bg-white/10 lg:hidden" onClick={() => setOpen(true)} aria-label="Ouvrir le menu"><Menu className="h-5 w-5" /></button>
        <img src="/logo.png" alt="" className="h-9 w-9 rounded-full bg-white p-0.5" />
        <div className="min-w-0 leading-tight">
          <p className="truncate font-display text-xl font-bold text-accent">Villagio Scolastico AFAKA</p>
          <p className="hidden truncate text-xs text-barink/70 sm:block">Gestion des stocks · Village Scolaire AFAKA</p>
        </div>
        <div className="ml-auto flex items-center gap-1">
          <div className="mr-2 hidden text-right leading-tight sm:block">
            <p className="text-sm font-semibold">{user.full_name}</p>
            <p className="text-xs text-barink/70">{user.role_label}{user.sector_name ? ` · ${user.sector_name}` : ''}</p>
          </div>
          {can('stock.read') && (
            <NavLink to="/alerts" className="relative rounded p-2 hover:bg-white/10" aria-label={`${alerts.total} alerte(s)`} title={`${alerts.total} alerte(s) : ${alerts.out_of_stock} rupture(s), ${alerts.low_stock} stock(s) faible(s)`}>
              <Bell className="h-5 w-5" />
              {alerts.total > 0 && <span className="absolute -right-0.5 -top-0.5 grid min-w-[1.25rem] place-items-center rounded-full bg-danger px-1 text-[11px] font-bold leading-5 text-white">{alerts.total > 99 ? '99+' : alerts.total}</span>}
            </NavLink>
          )}
          <button onClick={() => setPwd(true)} className="rounded-full p-1 hover:bg-white/10" aria-label="Mon compte" title="Mon compte"><Avatar id={user.id} version={user.photo_updated_at} name={user.full_name} size={32} /></button>
          <button onClick={toggle} className="rounded p-2 hover:bg-white/10" aria-label={dark ? 'Passer au thème clair' : 'Passer au thème sombre'} title="Thème clair / sombre">
            {dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          </button>
          <button onClick={logout} className="flex items-center gap-2 rounded px-2 py-2 text-sm font-medium hover:bg-white/10"><LogOut className="h-5 w-5" /><span className="hidden sm:inline">Déconnexion</span></button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {open && <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setOpen(false)} />}
        <aside className={`fixed inset-y-0 left-0 z-50 w-72 transform bg-bar px-3 py-3 transition-transform lg:static lg:z-0 lg:w-64 lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}>
          <div className="mb-3 flex items-center justify-between lg:hidden">
            <span className="font-display text-lg font-semibold text-accent">Menu</span>
            <button className="rounded p-2 text-barink hover:bg-white/10" onClick={() => setOpen(false)} aria-label="Fermer le menu"><X className="h-5 w-5" /></button>
          </div>
          <nav className="flex flex-col gap-1 overflow-y-auto">
            {items.map((n, i) => (
              <div key={n.to}>
                {n.admin && !items[i - 1]?.admin && <p className="mb-1 mt-4 px-3 text-xs font-semibold text-barink/50">Administration</p>}
                <NavLink to={n.to} end={n.end} className={link} onClick={() => setOpen(false)}><n.icon className="h-5 w-5 shrink-0" />{n.label}{n.to === '/users' && accounts > 0 && <span className="ml-auto rounded-full bg-warn px-2 text-xs font-bold leading-5 text-white" title="Demandes en attente">{accounts}</span>}{n.to === '/alerts' && alerts.total > 0 && <span className="ml-auto rounded-full bg-danger px-2 text-xs font-bold leading-5 text-white">{alerts.total}</span>}</NavLink>
              </div>
            ))}
          </nav>
        </aside>
        <main className="min-w-0 flex-1 overflow-y-auto p-4 pb-24 sm:p-6 sm:pb-24"><div className="mx-auto max-w-7xl"><ErrorBoundary key={location.pathname}><Outlet /></ErrorBoundary></div></main>
      </div>
      <AccountModal open={pwd || !!user.must_change_password} forced={!!user.must_change_password} onClose={() => setPwd(false)} />
      {can('assistant.use') && <AssistantWidget />}
    </div>
  );
}
