import { useMemo, useState } from 'react';
import { ClipboardList, Copy, Eraser, FileText, Languages, ListChecks, Sparkles, StickyNote, Trash2, Wand2 } from 'lucide-react';
import { useApp } from '../context/app';
import { api } from '../lib/api';
import { providerViews } from '../lib/ai/client';
import { db } from '../lib/db';
import { useDbVersion } from '../lib/hooks';
import type { ClipboardEntry } from '../lib/types';
import { Badge, Confirm, Empty, Field, PageHeader, Panel, Spinner, Switch } from '../components/ui';
import { timeAgo } from '../lib/utils';

type Action = 'summarize' | 'translate' | 'analyze' | 'extract';

const ACTIONS: { id: Action; label: string; icon: typeof Sparkles; hint: string }[] = [
  { id: 'summarize', label: 'Summarize', icon: ListChecks, hint: 'Short bullet summary' },
  { id: 'translate', label: 'Translate', icon: Languages, hint: 'Needs an AI provider' },
  { id: 'analyze', label: 'Analyze', icon: Sparkles, hint: 'Key points and risks' },
  { id: 'extract', label: 'Extract data', icon: FileText, hint: 'Emails, URLs, numbers (local)' },
];

function sentenceSplit(text: string): string[] {
  return text.replace(/\s+/g, ' ').split(/(?<=[.!?…])\s+/).map((s) => s.trim()).filter(Boolean);
}

function localSummary(text: string): string {
  const sentences = sentenceSplit(text);
  if (sentences.length <= 3) return sentences.join(' ');
  const freq = new Map<string, number>();
  for (const w of text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || []) freq.set(w, (freq.get(w) || 0) + 1);
  const scored = sentences.map((s, i) => {
    const words = s.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || [];
    const score = words.reduce((a, w) => a + (freq.get(w) || 0), 0) / Math.max(4, words.length) + (i === 0 ? 2 : 0);
    return { s, i, score };
  }).sort((a, b) => b.score - a.score).slice(0, Math.min(5, Math.max(2, Math.round(sentences.length * 0.25)))).sort((a, b) => a.i - b.i);
  return scored.map((x) => x.s).join(' ');
}

function localAnalyze(text: string): string {
  const chars = text.length;
  const words = (text.match(/[\p{L}\p{N}]+/gu) || []).length;
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).length;
  const emails = (text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/g) || []).length;
  const urls = (text.match(/https?:\/\/[^\s)]+/g) || []).length;
  const numbers = (text.match(/\b\d[\d.,]*\b/g) || []).length;
  const freq = new Map<string, number>();
  const stop = new Set(['this', 'that', 'with', 'from', 'have', 'will', 'your', 'about', 'there', 'their', 'which', 'would', 'could', 'should', 'when', 'what', 'they', 'them', 'then', 'than', 'into', 'also', 'been', 'were', 'more', 'most', 'some', 'such', 'only', 'over', 'very', 'just', 'like', 'each', 'other', 'because', 'while']);
  for (const w of text.toLowerCase().match(/[\p{L}]{4,}/gu) || []) if (!stop.has(w)) freq.set(w, (freq.get(w) || 0) + 1);
  const top = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([w, n]) => `${w} (${n})`).join(', ');
  return [
    `Characters: ${chars}`,
    `Words: ${words}`,
    `Non-empty lines: ${lines}`,
    `Estimated reading time: ${Math.max(1, Math.round(words / 220))} min`,
    `Emails: ${emails} · URLs: ${urls} · Numbers: ${numbers}`,
    top ? `Frequent words: ${top}` : '',
    '',
    'This is a local statistical analysis, not an AI interpretation. Connect a provider for key points, tone and action items.',
  ].filter(Boolean).join('\n');
}

function localExtract(text: string): string {
  const take = (re: RegExp, transform?: (s: string) => string) => [...new Set((text.match(re) || []).map((s) => (transform ? transform(s) : s)))];
  const emails = take(/[\w.+-]+@[\w-]+\.[\w.-]+/g);
  const urls = take(/https?:\/\/[^\s)]+/g, (s) => s.replace(/[.,;]+$/, ''));
  const phones = take(/(?:\+?\d[\d\s().-]{7,}\d)/g, (s) => s.trim());
  const dates = take(/\b(?:\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2},? \d{4})\b/gi);
  const money = take(/(?:[$€£₫]\s?\d[\d.,]*|\d[\d.,]*\s?(?:USD|EUR|VND|₫))/gi);
  const hashtags = take(/#[\p{L}\p{N}_]+/gu);
  const sections: [string, string[]][] = [
    ['Emails', emails], ['URLs', urls], ['Phone numbers', phones], ['Dates', dates], ['Amounts', money], ['Hashtags', hashtags],
  ];
  const body = sections.filter(([, v]) => v.length).map(([k, v]) => `${k} (${v.length})\n${v.map((x) => `• ${x}`).join('\n')}`).join('\n\n');
  return body || 'No emails, URLs, phone numbers, dates, amounts or hashtags were found.';
}

const TARGETS = ['Vietnamese', 'English', 'Japanese', 'Korean', 'French', 'Spanish', 'German', 'Chinese'];

export default function Clipboard() {
  const { toast } = useApp();
  const version = useDbVersion();
  const providers = useMemo(() => { void version; return providerViews(); }, [version]);
  const usable = providers.filter((p) => p.hasKey);
  const [providerId, setProviderId] = useState('');
  const [text, setText] = useState('');
  const [target, setTarget] = useState('Vietnamese');
  const [result, setResult] = useState('');
  const [engine, setEngine] = useState('');
  const [busy, setBusy] = useState<Action | ''>('');
  const [saveHistory, setSaveHistory] = useState(false);
  const [clear, setClear] = useState(false);

  const history = useMemo(() => { void version; return [...db.clipboard].sort((a, b) => b.createdAt.localeCompare(a.createdAt)); }, [version]);

  const run = async (action: Action) => {
    if (!text.trim()) return toast('Paste or type some text first', 'err');
    setBusy(action);
    setResult('');
    setEngine('');
    try {
      let output = '';
      let usedEngine = '';
      const ai = usable.length > 0;
      if (action === 'extract') {
        output = localExtract(text);
        usedEngine = 'local-extraction';
      } else if (action === 'translate') {
        if (!ai) throw new Error('Translate needs an AI provider. Set a provider key in the project .env file (see AI Integrations).');
        const r = await api.post<{ text: string; provider: string; model: string }>('/ai/complete', {
          prompt: `Translate the following text to ${target}. Return only the translation, no commentary.\n\n${text}`,
          providerId: providerId || undefined,
          maxTokens: 1600,
        });
        output = r.text;
        usedEngine = `${r.provider} · ${r.model}`;
      } else if (action === 'summarize') {
        if (ai) {
          const r = await api.post<{ text: string; provider: string; model: string }>('/ai/complete', {
            prompt: `Summarize the following text in 3-5 concise bullet points, in the same language as the text. Keep only facts that appear in the text.\n\n${text}`,
            providerId: providerId || undefined,
            maxTokens: 900,
          });
          output = r.text;
          usedEngine = `${r.provider} · ${r.model}`;
        } else {
          output = localSummary(text);
          usedEngine = 'local-heuristic (not AI)';
        }
      } else if (action === 'analyze') {
        if (ai) {
          const r = await api.post<{ text: string; provider: string; model: string }>('/ai/complete', {
            prompt: `Analyze the following text. List: key points, tone, risks/open questions, and action items. Be concise and do not invent facts.\n\n${text}`,
            providerId: providerId || undefined,
            maxTokens: 1200,
          });
          output = r.text;
          usedEngine = `${r.provider} · ${r.model}`;
        } else {
          output = localAnalyze(text);
          usedEngine = 'local-statistics (not AI)';
        }
      }
      setResult(output);
      setEngine(usedEngine);
      if (saveHistory) {
        db.insert('clipboard', { id: db.uid(), action, input: text.slice(0, 20000), output: output.slice(0, 20000), engine: usedEngine, createdAt: new Date().toISOString() });
      }
    } catch (e: any) {
      toast(e.message, 'err');
    } finally {
      setBusy('');
    }
  };

  const copy = (value: string) => navigator.clipboard?.writeText(value).then(() => toast('Copied'), () => toast('Copy failed', 'err'));

  const toNote = (body = result || text) => {
    if (!body.trim()) return toast('Nothing to save', 'err');
    const title = body.trim().split(/\r?\n/)[0].slice(0, 70) || 'Clipboard note';
    db.insert('notes', { id: db.uid(), title, body, tags: ['clipboard'], pinned: false, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), source: 'user' });
    db.log('note.create', `Created note from Clipboard AI: "${title}"`);
    toast('Saved to Notes & Tasks');
  };

  const loadEntry = (e: ClipboardEntry) => { setText(e.input); setResult(e.output); setEngine(e.engine); };

  return (
    <>
      <PageHeader title="Clipboard AI" crumbs={[{ label: 'Personal tools' }, { label: 'Clipboard AI' }]}
        subtitle="Paste text, then summarize, translate, analyze or extract structured data. iOS does not let a website read the clipboard in the background, so you always paste it yourself." />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)]">
        <div className="space-y-4">
          <Panel title={<span className="flex items-center gap-2"><ClipboardList size={15} /> Input</span>} action={<span className="text-xs text-mute">{text.length.toLocaleString()} chars</span>}>
            <textarea className="field min-h-48 resize-y font-mono text-xs leading-relaxed" value={text} maxLength={50000} onChange={(e) => setText(e.target.value)}
              placeholder="Paste an email, article, meeting notes, a log line…" />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button className="btn btn-sm" onClick={() => navigator.clipboard?.readText().then(setText, () => toast('The browser blocked clipboard read. Paste manually with Ctrl/Cmd+V.', 'info'))}><ClipboardList size={13} /> Paste from clipboard</button>
              <button className="btn btn-sm" onClick={() => { setText(''); setResult(''); setEngine(''); }}><Eraser size={13} /> Clear</button>
              <span className="ml-auto text-xs text-mute">{text.split(/\s+/).filter(Boolean).length} words</span>
            </div>
          </Panel>

          <Panel title="Actions" action={usable.length === 0 ? <Badge tone="warn">No AI provider</Badge> : <Badge tone="good">{usable.length} provider(s) ready</Badge>}>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <select className="field !w-auto !py-1.5 text-sm" value={providerId} onChange={(e) => setProviderId(e.target.value)} aria-label="AI provider">
                <option value="">Default provider</option>
                {usable.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.model}</option>)}
              </select>
              <select className="field !w-auto !py-1.5 text-sm" value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Translate to">
                {TARGETS.map((t) => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {ACTIONS.map((a) => (
                <button key={a.id} className="btn flex-col items-start gap-1 py-3 text-left" onClick={() => run(a.id)} disabled={!!busy} title={a.hint}>
                  <span className="flex items-center gap-1.5 text-sm font-medium">{busy === a.id ? <Spinner /> : <a.icon size={14} />}{a.label}</span>
                  <span className="text-[11px] font-normal text-mute">{a.hint}</span>
                </button>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between gap-3 border-t border-line/60 pt-3">
              <div><div className="text-sm">Save results to local history</div><div className="text-xs text-mute">Off by default. History is stored on the server.</div></div>
              <Switch checked={saveHistory} onChange={setSaveHistory} label="Save clipboard results" />
            </div>
          </Panel>

          {result && (
            <Panel title={<span className="flex items-center gap-2"><Sparkles size={15} className="text-accent" /> Result</span>} action={<Badge tone={engine.includes('local') ? 'warn' : 'accent'}>{engine}</Badge>}>
              <pre className="max-h-[420px] overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-line bg-raised/40 p-3 font-sans text-sm leading-relaxed">{result}</pre>
              <div className="mt-3 flex flex-wrap gap-2">
                <button className="btn btn-sm" onClick={() => copy(result)}><Copy size={13} /> Copy</button>
                <button className="btn btn-sm" onClick={() => toNote(result)}><StickyNote size={13} /> Save as note</button>
                <button className="btn btn-sm" onClick={() => { setText(result); setResult(''); }}><Wand2 size={13} /> Use as new input</button>
              </div>
            </Panel>
          )}
        </div>

        <Panel title="History" flush action={history.length > 0 ? <button className="btn btn-sm btn-danger" onClick={() => setClear(true)}><Trash2 size={13} /> Clear</button> : undefined}>
          {history.length === 0 ? (
            <Empty icon={<ClipboardList size={24} />} title="No saved results">Turn on “Save results to local history” before running an action.</Empty>
          ) : (
            <ul className="max-h-[70dvh] divide-y divide-line/60 overflow-y-auto">
              {history.map((h) => (
                <li key={h.id} className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Badge tone="info">{h.action}</Badge>
                    <span className="truncate text-[11px] text-mute">{h.engine}</span>
                    <span className="ml-auto shrink-0 text-[11px] text-mute">{timeAgo(h.createdAt)}</span>
                  </div>
                  <div className="mt-1 line-clamp-2 text-sm">{h.input}</div>
                  <div className="mt-1 line-clamp-2 text-xs text-mute">{h.output}</div>
                  <div className="mt-2 flex gap-1">
                    <button className="btn btn-sm" onClick={() => loadEntry(h)}>Open</button>
                    <button className="btn btn-sm" onClick={() => copy(h.output)}><Copy size={12} /> Copy result</button>
                    <button className="btn btn-sm" onClick={() => toNote(h.output)}><StickyNote size={12} /></button>
                    <button className="btn btn-sm btn-danger ml-auto" onClick={() => db.remove('clipboard', h.id)} aria-label="Delete"><Trash2 size={12} /></button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="mt-4 rounded-lg border border-line bg-raised/40 p-3 text-xs text-mute">
        <b className="text-ink">Why no automatic clipboard sync?</b> Safari only exposes the clipboard after a user gesture, and iOS does not allow background reading. The “Paste from clipboard” button is a real browser permission prompt, not a background listener.
      </div>

      <Confirm open={clear} title="Clear clipboard history?" message="All saved inputs and results will be removed from this browser." onCancel={() => setClear(false)}
        onConfirm={async () => { await db.clear('clipboard'); setClear(false); toast('Clipboard history cleared'); }} />
    </>
  );
}
