import { Fragment, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Bot, MessageSquarePlus, Send, Trash2, Wand2, PanelLeft, User, AlertCircle } from 'lucide-react';
import { api } from '../lib/api';
import { useFetch } from '../lib/hooks';
import type { Conversation, ConversationSummary, Provider } from '../lib/types';
import { useApp } from '../context/app';
import { Badge, Confirm, DemoTag, Empty, PageHeader, Spinner } from '../components/ui';
import { cx, timeAgo } from '../lib/utils';

/** Tiny safe markdown: **bold**, *italic*, `code`, line breaks. No HTML injection. */
function Md({ text }: { text: string }) {
  const lines = text.split('\n');
  const inline = (s: string) => s.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g).map((p, i) => {
    if (/^\*\*[^*]+\*\*$/.test(p)) return <strong key={i}>{p.slice(2, -2)}</strong>;
    if (/^`[^`]+`$/.test(p)) return <code key={i} className="rounded bg-line/60 px-1 font-mono text-[0.85em]">{p.slice(1, -1)}</code>;
    if (/^\*[^*]+\*$/.test(p)) return <em key={i}>{p.slice(1, -1)}</em>;
    return <Fragment key={i}>{p}</Fragment>;
  });
  return <>{lines.map((l, i) => <Fragment key={i}>{inline(l)}{i < lines.length - 1 && <br />}</Fragment>)}</>;
}

export default function Assistant() {
  const { toast } = useApp();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const list = useFetch<ConversationSummary[]>('/conversations');
  const providers = useFetch<Provider[]>('/providers');
  const [conv, setConv] = useState<Conversation | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [pending, setPending] = useState('');
  const [providerId, setProviderId] = useState('');
  const [listOpen, setListOpen] = useState(false);
  const [del, setDel] = useState<ConversationSummary | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const cid = params.get('c');
  const promptParam = params.get('prompt');

  useEffect(() => {
    if (!cid) { setConv(null); return; }
    api.get<Conversation>(`/conversations/${cid}`).then(setConv).catch(() => { setConv(null); setParams({}); });
  }, [cid, setParams]);
  useEffect(() => {
    if (!promptParam) return;
    setText(promptParam);
    const next = new URLSearchParams(params);
    next.delete('prompt');
    setParams(next, { replace: true });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [promptParam]);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [conv?.messages.length, pending]);

  const usable = (providers.data ?? []).filter((p) => p.hasKey && p.enabled);
  const send = async () => {
    const msg = text.trim();
    if (!msg || sending) return;
    setSending(true); setPending(msg); setText('');
    try {
      const c = await api.post<Conversation>('/assistant/chat', { conversationId: conv?.id, message: msg, providerId: providerId || undefined });
      setConv(c);
      if (!cid) setParams({ c: c.id }, { replace: true });
      list.reload();
    } catch (e: any) {
      toast(e.message, 'err'); setText(msg);
    } finally { setSending(false); setPending(''); }
  };
  const toWorkflow = (source?: string) => {
    const lastUser = source ?? [...(conv?.messages ?? [])].reverse().find((m) => m.role === 'user')?.content ?? '';
    nav(`/composer?prompt=${encodeURIComponent(lastUser.slice(0, 1800))}`);
  };
  const confirmDelete = async () => {
    if (!del) return;
    await api.del(`/conversations/${del.id}`);
    if (del.id === cid) setParams({});
    setDel(null); list.reload(); toast('Conversation deleted');
  };

  return (
    <>
      <PageHeader title="AI Assistant" crumbs={[{ label: 'AI Center' }, { label: 'AI Assistant' }]}
        subtitle="Chats are stored in this browser. Messages go directly to the provider you configured; there is no server proxy."
        actions={<button className="btn md:hidden" onClick={() => setListOpen((o) => !o)}><PanelLeft size={15} /> History</button>} />
      <div className="glass grid h-[calc(100dvh-13rem)] min-h-[420px] overflow-hidden rounded-xl md:grid-cols-[260px_minmax(0,1fr)]">
        <aside className={cx('flex min-h-0 flex-col border-r border-line/70 md:flex', listOpen ? 'flex' : 'hidden')}>
          <div className="p-2"><button className="btn w-full" onClick={() => { setParams({}); setListOpen(false); }}><MessageSquarePlus size={15} /> New chat</button></div>
          <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
            {(list.data ?? []).map((c) => (
              <li key={c.id} className="group relative">
                <button onClick={() => { setParams({ c: c.id }); setListOpen(false); }} className={cx('mb-0.5 w-full rounded-md px-2.5 py-2 pr-8 text-left', c.id === cid ? 'bg-accent/10' : 'hover:bg-line/40')}>
                  <div className="flex items-center gap-1.5"><span className="truncate text-sm font-medium">{c.title}</span>{c.source === 'demo' && <DemoTag />}</div>
                  <div className="truncate text-xs text-mute">{timeAgo(c.updatedAt)} · {c.messageCount} msgs</div>
                </button>
                <button className="absolute right-1.5 top-2 rounded p-1 text-mute opacity-60 hover:text-bad sm:opacity-0 sm:group-hover:opacity-100" onClick={() => setDel(c)} aria-label="Delete conversation"><Trash2 size={13} /></button>
              </li>
            ))}
            {list.data?.length === 0 && <li className="px-2 py-6 text-center text-xs text-mute">No conversations yet</li>}
          </ul>
        </aside>

        <section className={cx('min-h-0 min-w-0 flex-col', listOpen ? 'hidden md:flex' : 'flex')}>
          <div className="flex flex-wrap items-center gap-2 border-b border-line/70 px-3 py-2">
            <select className="field !w-auto !py-1.5 text-sm" value={providerId} onChange={(e) => setProviderId(e.target.value)} aria-label="AI provider">
              <option value="">Provider: default</option>
              {usable.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            {usable.length === 0 && <Badge tone="warn"><AlertCircle size={11} /> No provider connected</Badge>}
            <button className="btn btn-sm ml-auto" disabled={!conv} onClick={() => toWorkflow()} title="Send your last message to the AI Action Composer"><Wand2 size={14} /> Turn into workflow</button>
          </div>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 py-4 sm:px-5">
            {!conv && !pending && (
              <Empty icon={<Bot size={28} />} title="Ask anything about your iPhone automations">
                Try: "How can I get a reminder when my battery drops under 20%?" The assistant knows what a web app can and cannot do on iOS. Device events must come from a Shortcuts Personal Automation that opens the trigger URL.
                {usable.length === 0 && <div className="mt-3 text-warn">No AI provider is connected: replies will be a notice, not an AI answer. Add one in AI Integrations.</div>}
              </Empty>
            )}
            {[...(conv?.messages ?? []), ...(pending ? [{ role: 'user' as const, content: pending, ts: '' }] : [])].map((m, i) => (
              <div key={i} className={cx('flex gap-2.5', m.role === 'user' && 'flex-row-reverse')}>
                <div className={cx('grid h-7 w-7 shrink-0 place-items-center rounded-full', m.role === 'user' ? 'bg-line' : 'bg-accent/15 text-accent')}>{m.role === 'user' ? <User size={14} /> : <Bot size={14} />}</div>
                <div className={cx('max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed', m.role === 'user' ? 'bg-accent text-accent-ink' : 'border border-line bg-raised/60', (m as any).error && 'border-bad/40')}>
                  <Md text={m.content} />
                  {m.role === 'assistant' && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-mute">
                      {(m as any).offline && <Badge tone="warn">not an AI answer</Badge>}
                      {(m as any).model && <span>{(m as any).provider} · {(m as any).model}</span>}
                      <button className="underline underline-offset-2 hover:text-ink" onClick={() => toWorkflow(conv!.messages[i - 1]?.content)}>Make workflow from the question</button>
                    </div>
                  )}
                </div>
              </div>
            ))}
            {sending && <div className="flex items-center gap-2 pl-10 text-sm text-mute"><Spinner /> Thinking…</div>}
            <div ref={end} />
          </div>
          <form className="flex items-end gap-2 border-t border-line/70 p-3" onSubmit={(e) => { e.preventDefault(); send(); }}>
            <textarea className="field max-h-40 min-h-[42px] flex-1 resize-none" rows={1} placeholder="Message the assistant…" value={text} maxLength={4000}
              onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(min-width: 768px)').matches) { e.preventDefault(); send(); } }} />
            <button className="btn btn-primary h-[42px]" disabled={sending || !text.trim()} aria-label="Send">{sending ? <Spinner /> : <Send size={16} />}</button>
          </form>
        </section>
      </div>
      <Confirm open={!!del} title="Delete conversation?" message={<>“{del?.title}” will be removed permanently.</>} onCancel={() => setDel(null)} onConfirm={confirmDelete} />
    </>
  );
}
