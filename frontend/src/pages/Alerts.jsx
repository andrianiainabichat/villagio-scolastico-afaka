import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth, useToast } from '../lib/contexts.jsx';
import { useFetch, useSectors } from '../lib/hooks.js';
import { nf } from '../lib/format.js';
import { Badge, Empty, ErrorBox, PageHeader, ResetButton, Select, Spinner } from '../components/ui.jsx';

const T = { out_of_stock: ['out', 'Rupture'], low_stock: ['low', 'Stock faible'], reorder: ['info', 'À réapprovisionner'] };

export default function Alerts() {
  const { user, can } = useAuth();
  const toast = useToast();
  const { sectors } = useSectors();
  const [sector, setSector] = useState('');
  const [busy, setBusy] = useState(false);
  const { data, loading, error, reload } = useFetch('/alerts', { sector_id: sector }, can('stock.read'));

  const refresh = async () => {
    setBusy(true);
    try { const r = await api('/alerts/refresh', { method: 'POST' }); toast.success(`${r.checked} ligne(s) de stock vérifiée(s).`); reload(); window.dispatchEvent(new Event('afaka:refresh-alerts')); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const alerts = data?.alerts || [];
  const n = (t) => alerts.filter((a) => a.alert_type === t).length;
  return (
    <>
      <PageHeader title="Alertes" subtitle="Détection automatique : rupture, stock sous le seuil minimal et besoin de réapprovisionnement."
        actions={can('products.write') && <button className="btn-ghost" onClick={refresh} disabled={busy}>{busy ? <Spinner /> : <RefreshCw className="h-4 w-4" />}Recalculer</button>} />
      {user.role !== 'responsable' && (
        <div className="mb-4 flex flex-wrap items-center gap-2"><div className="w-56"><Select value={sector} onChange={(e) => setSector(e.target.value)} aria-label="Secteur"><option value="">Tous les secteurs</option>{sectors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></div><ResetButton onClick={() => setSector('')} active={!!sector} /></div>
      )}
      <ErrorBox message={error} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {[['Ruptures', n('out_of_stock'), 'text-danger'], ['Stocks faibles', n('low_stock'), 'text-warn'], ['À réapprovisionner', n('reorder'), 'text-info']].map(([l, v, c]) => (
          <div key={l} className="card flex items-center justify-between p-3"><span className="text-sm text-muted">{l}</span><span className={`font-display text-3xl font-bold ${c}`}>{v}</span></div>
        ))}
      </div>
      <div className="card overflow-x-auto">
        {loading ? <div className="p-8 text-center"><Spinner className="mx-auto" /></div> : alerts.length === 0 ? <Empty title="Aucune alerte">Tous les stocks sont au-dessus de leur seuil.</Empty> : (
          <table className="w-full"><thead><tr><th className="th">Type</th><th className="th">Produit</th><th className="th">Secteur</th><th className="th">Quantité</th><th className="th">Détail</th></tr></thead>
            <tbody>{alerts.map((a) => (
              <tr key={a.id}><td className="td"><Badge tone={T[a.alert_type][0]}>{T[a.alert_type][1]}</Badge></td><td className="td font-medium">{a.product_name}</td><td className="td">{a.sector_name}</td>
                <td className="td">{nf(a.quantity_at_alert)} {a.unit}</td><td className="td text-muted">{a.message}</td></tr>
            ))}</tbody></table>
        )}
      </div>
    </>
  );
}
