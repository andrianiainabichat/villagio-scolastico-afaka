import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './lib/contexts.jsx';
import { Spinner } from './components/ui.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Products from './pages/Products.jsx';
import Stock from './pages/Stock.jsx';
import Referentials from './pages/Referentials.jsx';
import ImportPage from './pages/Import.jsx';
import Analytics from './pages/Analytics.jsx';
import History from './pages/History.jsx';
import Users from './pages/Users.jsx';
import Sectors from './pages/Sectors.jsx';
import Settings from './pages/Settings.jsx';
import Alerts from './pages/Alerts.jsx';
import Archives from './pages/Archives.jsx';

function Guard({ perm, children }) {
  const { can } = useAuth();
  return !perm || can(perm) ? children : <Navigate to="/" replace />;
}

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return <div className="grid h-full place-items-center"><Spinner className="h-8 w-8" /></div>;
  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="alerts" element={<Alerts />} />
        <Route path="products" element={<Guard perm="products.read"><Products /></Guard>} />
        <Route path="stock" element={<Guard perm="stock.read"><Stock /></Guard>} />
        <Route path="referentials" element={<Guard perm="suppliers.read"><Referentials /></Guard>} />
        <Route path="import" element={<Guard perm="import.run"><ImportPage /></Guard>} />
        <Route path="analytics" element={<Guard perm="analytics.read"><Analytics /></Guard>} />
        <Route path="history" element={<Guard perm="history.read"><History /></Guard>} />
        <Route path="archives" element={<Guard perm="archive.read"><Archives /></Guard>} />
        <Route path="users" element={<Guard perm="users.manage"><Users /></Guard>} />
        <Route path="sectors" element={<Guard perm="sectors.manage"><Sectors /></Guard>} />
        <Route path="settings" element={<Guard perm="settings.manage"><Settings /></Guard>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
      <Route path="/login" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
