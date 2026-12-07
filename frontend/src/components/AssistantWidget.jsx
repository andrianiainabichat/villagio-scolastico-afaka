import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, RotateCcw, Send, User, X } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/contexts.jsx';
import { useFetch, useSectors } from '../lib/hooks.js';
import { fdate, nf } from '../lib/format.js';
import { Spinner } from './ui.jsx';

const WELCOME = {
  from: 'bot',
  answer: "Bonjour ! Je suis l'assistant d'AFAKA. Je réponds à partir des **données réelles** de vos stocks et je peux aussi vous expliquer comment utiliser l'application. Je ne modifie jamais vos stocks.\n\nPosez votre question comme vous voulez : « ce qui manque à la cantine », « quand le riz sera fini ? », « comment importer un fichier ? »…",
};

const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v);
const fmtCell = (v) => (v === null || v === undefined || v === '' ? '—' : typeof v === 'number' ? nf(v) : isDate(v) ? fdate(v) : String(v));

/** Mise en forme minimale : **gras**, *italique*, retours à la ligne. */
function Rich({ text }) {
  return (
    <div className="space-y-1 break-words">
      {String(text).split('\n').map((line, i) => (
        <p key={i} className={line.trim() === '' ? 'h-1' : ''}>
          {line.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((part, j) => {
            if (part.startsWith('**') && part.endsWith('**')) return <strong key={j}>{part.slice(2, -2)}</strong>;
            if (part.startsWith('*') && part.endsWith('*') && part.length > 2) return <em key={j}>{part.slice(1, -1)}</em>;
            return part;
          })}
        </p>
      ))}
    </div>
  );
}

export default function AssistantWidget() {
  const { user } = useAuth();
  const { sectors } = useSectors();
  const sug = useFetch('/assistant/suggestions');
  const [open, setOpen] = useState(false);
  const [sector, setSector] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [msgs, setMsgs] = useState([WELCOME]);
  const [context, setContext] = useState(null);
  const end = useRef(null);
  const input = useRef(null);

  useEffect(() => { if (open) { end.current?.scrollIntoView({ behavior: 'smooth' }); input.current?.focus(); } }, [msgs, open]);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const ask = async (q) => {
    const question = (q ?? text).trim();
    if (!question || busy) return;
    setText(''); setBusy(true);
    setMsgs((m) => [...m, { from: 'me', answer: question }]);
    try {
      const r = await api('/assistant/ask', { method: 'POST', body: { question, sector_id: sector || undefined, context } });
      setContext(r.context || null);
      setMsgs((m) => [...m, { from: 'bot', ...r }]);
    } catch (e) { setMsgs((m) => [...m, { from: 'bot', answer: e.message }]); } finally { setBusy(false); }
  };
  const clear = () => { setMsgs([WELCOME]); setContext(null); };
  const lastBot = [...msgs].reverse().find((m) => m.from === 'bot');
  const chips = (lastBot?.followups?.length ? lastBot.followups : sug.data?.suggestions || []).slice(0, 5);

  return (
    <>
      {!open && (
        <button onClick={() => setOpen(true)} aria-label="Ouvrir l'assistant" title="Assistant"
          className="fixed bottom-4 right-4 z-40 grid h-12 w-12 place-items-center rounded-full bg-accent text-onaccent shadow-lg ring-2 ring-bar/20 transition hover:scale-110">
          <Bot className="h-6 w-6" />
        </button>
      )}
      {open && (
        <section role="dialog" aria-label="Assistant" className="fixed inset-x-2 bottom-2 z-50 flex h-[min(38rem,calc(100vh-5rem))] flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-2xl sm:inset-x-auto sm:bottom-5 sm:right-5 sm:w-[26rem]">
          <header className="flex items-center gap-2 bg-bar px-3 py-2.5 text-barink">
            <div className="grid h-8 w-8 place-items-center rounded-full bg-accent text-onaccent"><Bot className="h-5 w-5" /></div>
            <div className="min-w-0 flex-1 leading-tight"><p className="font-display text-lg font-bold">Assistant AFAKA</p><p className="truncate text-xs text-barink/70">Stocks et aide sur l’application</p></div>
            <button onClick={clear} className="rounded p-1.5 hover:bg-white/10" title="Nouvelle conversation" aria-label="Nouvelle conversation"><RotateCcw className="h-4 w-4" /></button>
            <button onClick={() => setOpen(false)} className="rounded p-1.5 hover:bg-white/10" aria-label="Fermer l'assistant"><X className="h-5 w-5" /></button>
          </header>
          {user.role !== 'responsable' && (
            <div className="flex items-center gap-2 border-b border-line bg-surface2 px-3 py-1.5 text-xs">
              <span className="text-muted">Secteur :</span>
              <select className="rounded border border-line bg-surface px-2 py-1 text-xs" value={sector} onChange={(e) => setSector(e.target.value)} aria-label="Secteur">
                <option value="">Tous</option>{sectors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          )}
          <div className="flex-1 space-y-3 overflow-y-auto p-3 text-sm">
            {msgs.map((m, i) => (
              <div key={i} className={`flex gap-2 ${m.from === 'me' ? 'flex-row-reverse' : ''}`}>
                <div className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${m.from === 'me' ? 'bg-bar text-barink' : 'bg-accent text-onaccent'}`}>{m.from === 'me' ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}</div>
                <div className={`min-w-0 max-w-[88%] rounded-lg px-3 py-2 ${m.from === 'me' ? 'bg-surface2' : 'border border-line'}`}>
                  <Rich text={m.answer} />
                  {m.table && m.table.rows?.length > 0 && (
                    <div className="mt-2 max-h-64 overflow-auto rounded border border-line">
                      <table className="w-full text-xs"><thead className="sticky top-0"><tr>{m.table.columns.map((c) => <th key={c.key} className="th !px-2 !py-1">{c.label}</th>)}</tr></thead>
                        <tbody>{m.table.rows.map((r, j) => <tr key={j}>{m.table.columns.map((c) => <td key={c.key} className="td !px-2 !py-1.5">{fmtCell(r[c.key])}</td>)}</tr>)}</tbody></table>
                    </div>
                  )}
                  {m.link && <Link to={m.link} onClick={() => window.innerWidth < 640 && setOpen(false)} className="mt-2 inline-block text-xs font-semibold text-info hover:underline">Ouvrir la page concernée →</Link>}
                </div>
              </div>
            ))}
            {busy && <div className="flex items-center gap-2 text-muted"><Spinner /> Je cherche…</div>}
            <div ref={end} />
          </div>
          {chips.length > 0 && (
            <div className="flex gap-1.5 overflow-x-auto border-t border-line px-3 py-2">
              {chips.map((s) => <button key={s} className="shrink-0 rounded-full border border-line bg-surface2 px-3 py-1 text-xs hover:border-accent" onClick={() => ask(s)} disabled={busy}>{s}</button>)}
            </div>
          )}
          <form onSubmit={(e) => { e.preventDefault(); ask(); }} className="flex gap-2 border-t border-line p-2.5">
            <input ref={input} className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Posez votre question…" maxLength={300} aria-label="Votre question" />
            <button className="btn-primary !px-3" disabled={busy || !text.trim()} aria-label="Envoyer"><Send className="h-4 w-4" /></button>
          </form>
        </section>
      )}
    </>
  );
}
