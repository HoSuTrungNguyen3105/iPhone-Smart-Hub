import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle, Bot, CalendarDays, CheckCircle2, CheckSquare, Circle, Copy, Edit3, ListChecks, Pin, Plus,
  Search, Sparkles, StickyNote, Trash2, Wand2,
} from 'lucide-react';
import { useApp } from '../context/app';
import { api } from '../lib/api';
import { providerViews } from '../lib/ai/client';
import { db } from '../lib/db';
import { useDbVersion } from '../lib/hooks';
import type { Note, Task, TaskPriority, TaskStatus } from '../lib/types';
import { Badge, Confirm, DemoTag, Empty, Field, Modal, PageHeader, Panel, Spinner, Tabs } from '../components/ui';
import { cx, fmtDateTime, timeAgo } from '../lib/utils';

type Tab = 'notes' | 'tasks' | 'ai';

interface NoteForm { id?: string; title: string; body: string; tags: string; pinned: boolean }
interface TaskForm {
  id?: string; title: string; notes: string; category: string; priority: TaskPriority; status: TaskStatus; dueAt: string;
}

const blankNote = (): NoteForm => ({ title: '', body: '', tags: '', pinned: false });
const blankTask = (): TaskForm => ({ title: '', notes: '', category: 'General', priority: 'medium', status: 'todo', dueAt: '' });

const PRIORITY_TONE: Record<TaskPriority, string> = { high: 'bad', medium: 'warn', low: 'mute' };
const STATUS_TONE: Record<TaskStatus, string> = { todo: 'mute', doing: 'info', done: 'good' };

function isOverdue(t: Task) {
  return t.status !== 'done' && !!t.dueAt && new Date(t.dueAt).getTime() < Date.now();
}

export default function Notes() {
  const { toast } = useApp();
  const [params, setParams] = useSearchParams();
  const version = useDbVersion();
  const [tab, setTab] = useState<Tab>('notes');
  const [q, setQ] = useState('');
  const [taskStatus, setTaskStatus] = useState<'all' | TaskStatus>('all');
  const [noteForm, setNoteForm] = useState<NoteForm | null>(params.get('new') ? blankNote() : null);
  const [taskForm, setTaskForm] = useState<TaskForm | null>(null);
  const [delNote, setDelNote] = useState<Note | null>(null);
  const [delTask, setDelTask] = useState<Task | null>(null);
  const [saving, setSaving] = useState(false);

  const providers = useMemo(() => { void version; return providerViews().filter((p) => p.hasKey); }, [version]);
  const [providerId, setProviderId] = useState('');
  const [aiBusy, setAiBusy] = useState('');
  const [aiResult, setAiResult] = useState('');
  const [aiEngine, setAiEngine] = useState('');

  const notes = useMemo(() => {
    void version;
    return [...db.notes].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt));
  }, [version]);
  const tasks = useMemo(() => {
    void version;
    return [...db.tasks].sort((a, b) => {
      if (a.status === 'done' && b.status !== 'done') return 1;
      if (b.status === 'done' && a.status !== 'done') return -1;
      const ad = a.dueAt ? new Date(a.dueAt).getTime() : Infinity;
      const bd = b.dueAt ? new Date(b.dueAt).getTime() : Infinity;
      return ad - bd || b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [version]);

  useEffect(() => {
    if (params.get('new')) {
      setNoteForm(blankNote());
      const next = new URLSearchParams(params);
      next.delete('new');
      setParams(next, { replace: true });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dq = q.trim().toLowerCase();
  const shownNotes = notes.filter((n) => !dq || n.title.toLowerCase().includes(dq) || n.body.toLowerCase().includes(dq) || n.tags.some((t) => t.toLowerCase().includes(dq)));
  const shownTasks = tasks.filter((t) => (taskStatus === 'all' || t.status === taskStatus) && (!dq || t.title.toLowerCase().includes(dq) || t.notes.toLowerCase().includes(dq) || t.category.toLowerCase().includes(dq)));

  const open = tasks.filter((t) => t.status !== 'done').length;
  const overdue = tasks.filter(isOverdue).length;
  const done = tasks.filter((t) => t.status === 'done').length;

  const saveNote = () => {
    if (!noteForm) return;
    if (!noteForm.title.trim() && !noteForm.body.trim()) return toast('Add a title or some content', 'err');
    setSaving(true);
    try {
      const at = new Date().toISOString();
      const tags = noteForm.tags.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 12);
      if (noteForm.id) {
        db.update('notes', noteForm.id, { title: noteForm.title.trim() || 'Untitled note', body: noteForm.body, tags, pinned: noteForm.pinned, updatedAt: at });
        db.log('note.update', `Updated note \"${noteForm.title.trim() || 'Untitled'}\"`, { id: noteForm.id });
        toast('Note updated');
      } else {
        const doc: Note = { id: db.uid(), title: noteForm.title.trim() || 'Untitled note', body: noteForm.body, tags, pinned: noteForm.pinned, createdAt: at, updatedAt: at, source: 'user' };
        db.insert('notes', doc);
        db.log('note.create', `Created note \"${doc.title}\"`, { id: doc.id });
        toast('Note created');
      }
      setNoteForm(null);
    } catch (e: any) {
      toast(e.message, 'err');
    } finally {
      setSaving(false);
    }
  };

  const saveTask = () => {
    if (!taskForm) return;
    if (!taskForm.title.trim()) return toast('Task title is required', 'err');
    setSaving(true);
    try {
      const at = new Date().toISOString();
      const existing = taskForm.id ? db.get('tasks', taskForm.id) : undefined;
      const dueAt = taskForm.dueAt ? new Date(taskForm.dueAt).toISOString() : null;
      const completedAt = taskForm.status === 'done' ? (existing?.completedAt || at) : null;
      const patch = {
        title: taskForm.title.trim(), notes: taskForm.notes, category: taskForm.category.trim() || 'General',
        priority: taskForm.priority, status: taskForm.status, dueAt, completedAt, updatedAt: at,
      };
      if (taskForm.id) {
        db.update('tasks', taskForm.id, patch);
        db.log('task.update', `Updated task \"${patch.title}\"`, { id: taskForm.id });
        toast('Task updated');
      } else {
        const doc: Task = { id: db.uid(), ...patch, createdAt: at, source: 'user' };
        db.insert('tasks', doc);
        db.log('task.create', `Created task \"${doc.title}\"`, { id: doc.id });
        toast('Task created');
      }
      setTaskForm(null);
    } catch (e: any) {
      toast(e.message, 'err');
    } finally {
      setSaving(false);
    }
  };

  const toggleTask = (t: Task) => {
    const at = new Date().toISOString();
    const next: TaskStatus = t.status === 'done' ? 'todo' : 'done';
    db.update('tasks', t.id, { status: next, completedAt: next === 'done' ? at : null, updatedAt: at });
    db.log('task.status', `${next === 'done' ? 'Completed' : 'Reopened'} task \"${t.title}\"`, { id: t.id });
  };

  const editNote = (n: Note) => setNoteForm({ id: n.id, title: n.title, body: n.body, tags: n.tags.join(', '), pinned: n.pinned });
  const editTask = (t: Task) => setTaskForm({ id: t.id, title: t.title, notes: t.notes, category: t.category, priority: t.priority, status: t.status, dueAt: t.dueAt ? t.dueAt.slice(0, 16) : '' });
  const copy = (value: string) => navigator.clipboard?.writeText(value).then(() => toast('Copied'), () => toast('Copy failed', 'err'));

  const runAi = async (kind: 'notes' | 'actions' | 'week') => {
    setAiBusy(kind);
    setAiResult('');
    setAiEngine('');
    try {
      const notesText = notes.slice(0, 20).map((n) => `## ${n.title}\n${n.body}`).join('\n\n').slice(0, 12000);
      const tasksText = tasks.map((t) => `- [${t.status}] ${t.title} | priority=${t.priority} | due=${t.dueAt || 'none'} | ${t.notes}`).join('\n').slice(0, 8000);
      const prompt = kind === 'notes'
        ? `Summarize the following personal notes into 5-8 concise bullet points. Keep only facts from the notes. Reply in the same language as the notes.\n\n${notesText}`
        : kind === 'actions'
          ? `Extract concrete action items from these notes. Output a checklist. Do not invent tasks.\n\n${notesText}`
          : `Build a realistic plan for the next 7 days from these tasks. Respect due dates and priorities; group by day. Do not invent tasks.\n\n${tasksText}`;
      if (providers.length === 0) {
        let local = '';
        if (kind === 'notes') {
          local = notes.length ? notes.slice(0, 8).map((n) => `• ${n.title} — ${n.body.replace(/\s+/g, ' ').slice(0, 140)}`).join('\n') : 'No notes yet.';
          setAiEngine('local-list (not AI)');
        } else if (kind === 'actions') {
          const openTasks = tasks.filter((t) => t.status !== 'done');
          local = openTasks.length ? openTasks.map((t) => `☐ ${t.title}${t.dueAt ? ` — due ${fmtDateTime(t.dueAt)}` : ''}`).join('\n') : 'No open tasks.';
          setAiEngine('local-list (not AI)');
        } else {
          const upcoming = tasks.filter((t) => t.status !== 'done').sort((a, b) => (a.dueAt || '9999').localeCompare(b.dueAt || '9999'));
          local = upcoming.length ? upcoming.map((t) => `• ${t.priority.toUpperCase()} · ${t.title}${t.dueAt ? ` — ${fmtDateTime(t.dueAt)}` : ''}`).join('\n') : 'No open tasks to plan.';
          setAiEngine('local-list (not AI)');
        }
        setAiResult(`${local}\n\nNo AI provider is connected, so this is a deterministic local list, not a model summary.`);
      } else {
        const r = await api.post<{ text: string; provider: string; model: string }>('/ai/complete', { prompt, providerId: providerId || undefined, maxTokens: 1200 });
        setAiResult(r.text);
        setAiEngine(`${r.provider} · ${r.model}`);
      }
    } catch (e: any) {
      toast(e.message, 'err');
    } finally {
      setAiBusy('');
    }
  };

  const saveAiAsNote = () => {
    if (!aiResult.trim()) return;
    const at = new Date().toISOString();
    db.insert('notes', { id: db.uid(), title: 'AI summary', body: aiResult, tags: ['ai-summary'], pinned: false, createdAt: at, updatedAt: at, source: 'user' });
    db.log('note.create', 'Saved an AI summary as a note');
    toast('Saved as a note');
  };

  return (
    <>
      <PageHeader title="Notes & Tasks" crumbs={[{ label: 'Personal tools' }, { label: 'Notes & Tasks' }]}
        subtitle="A local notes and task system. Everything is stored in this browser; AI summaries only run when you press a button."
        actions={<><button className="btn" onClick={() => setTaskForm(blankTask())}><CheckSquare size={15} /> New task</button><button className="btn btn-primary" onClick={() => setNoteForm(blankNote())}><Plus size={15} /> New note</button></>} />

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ['Notes', notes.length, <StickyNote key="n" size={15} />, 'mute'],
          ['Open tasks', open, <Circle key="o" size={15} />, open ? 'info' : 'mute'],
          ['Overdue', overdue, <AlertTriangle key="v" size={15} />, overdue ? 'bad' : 'mute'],
          ['Completed', done, <CheckCircle2 key="c" size={15} />, 'good'],
        ].map(([label, value, icon, tone]) => (
          <div key={String(label)} className="glass rounded-xl p-3.5">
            <div className="flex items-center gap-1.5 text-xs text-mute"><span className={cx(tone === 'bad' && 'text-bad', tone === 'good' && 'text-good')}>{icon}</span>{label}</div>
            <div className={cx('mt-1 font-mono text-2xl font-semibold', tone === 'bad' && 'text-bad')}>{value}</div>
          </div>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[180px] flex-1">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-mute" />
          <input className="field pl-8" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tab === 'tasks' ? 'Search tasks…' : 'Search notes…'} />
        </div>
        <Tabs value={tab} onChange={setTab} items={[{ id: 'notes', label: `Notes (${notes.length})` }, { id: 'tasks', label: `Tasks (${open})` }, { id: 'ai', label: <span className="flex items-center gap-1"><Sparkles size={13} />AI summaries</span> }]} />
      </div>

      {tab === 'notes' && (
        shownNotes.length === 0 ? (
          <Panel><Empty icon={<StickyNote size={26} />} title={notes.length ? 'No notes match your search' : 'No notes yet'}>Notes are local. Use “New note” to capture something.</Empty></Panel>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {shownNotes.map((n) => (
              <article key={n.id} className="glass flex flex-col rounded-xl p-4">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <h3 className="flex items-center gap-1.5 truncate font-semibold">{n.pinned && <Pin size={13} className="shrink-0 text-accent" />}{n.title}</h3>
                    <div className="text-[11px] text-mute">{timeAgo(n.updatedAt)}{n.source === 'demo' && <> · <DemoTag /></>}</div>
                  </div>
                  <button className={cx('btn btn-ghost btn-sm', n.pinned && 'text-accent')} onClick={() => db.update('notes', n.id, { pinned: !n.pinned, updatedAt: new Date().toISOString() })} title={n.pinned ? 'Unpin' : 'Pin'}><Pin size={13} /></button>
                </div>
                <p className="mt-2 line-clamp-5 whitespace-pre-wrap text-sm text-mute">{n.body || 'No content'}</p>
                {n.tags.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{n.tags.map((t) => <Badge key={t} tone="mute">#{t}</Badge>)}</div>}
                <div className="mt-auto flex gap-1 pt-3">
                  <button className="btn btn-sm" onClick={() => editNote(n)}><Edit3 size={12} /> Edit</button>
                  <button className="btn btn-sm" onClick={() => copy(`${n.title}\n\n${n.body}`)}><Copy size={12} /></button>
                  <button className="btn btn-sm btn-danger ml-auto" onClick={() => setDelNote(n)}><Trash2 size={12} /></button>
                </div>
              </article>
            ))}
          </div>
        )
      )}

      {tab === 'tasks' && (
        <Panel flush action={
          <div className="flex flex-wrap items-center gap-1">
            {(['all', 'todo', 'doing', 'done'] as const).map((s) => (
              <button key={s} onClick={() => setTaskStatus(s)} className={cx('rounded px-2 py-1 text-xs font-medium', taskStatus === s ? 'bg-accent text-accent-ink' : 'text-mute hover:text-ink')}>{s === 'all' ? 'All' : s}</button>
            ))}
          </div>
        }>
          {shownTasks.length === 0 ? (
            <Empty icon={<CheckSquare size={26} />} title={tasks.length ? 'No tasks match' : 'No tasks yet'}>Create a task with a priority and optional due date.</Empty>
          ) : (
            <ul className="divide-y divide-line/60">
              {shownTasks.map((t) => (
                <li key={t.id} className={cx('flex items-start gap-3 px-4 py-3', t.status === 'done' && 'opacity-70')}>
                  <button className={cx('mt-0.5 shrink-0', t.status === 'done' ? 'text-good' : 'text-mute hover:text-accent')} onClick={() => toggleTask(t)} aria-label={t.status === 'done' ? 'Reopen task' : 'Complete task'}>
                    {t.status === 'done' ? <CheckCircle2 size={20} /> : <Circle size={20} />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cx('font-medium', t.status === 'done' && 'line-through')}>{t.title}</span>
                      <Badge tone={PRIORITY_TONE[t.priority]}>{t.priority}</Badge>
                      <Badge tone={STATUS_TONE[t.status]}>{t.status}</Badge>
                      {isOverdue(t) && <Badge tone="bad"><AlertTriangle size={10} /> overdue</Badge>}
                      {t.source === 'demo' && <DemoTag />}
                    </div>
                    {t.notes && <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-xs text-mute">{t.notes}</p>}
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-mute">
                      <span>{t.category}</span>
                      {t.dueAt && <span className="flex items-center gap-1"><CalendarDays size={11} /> {fmtDateTime(t.dueAt)}</span>}
                      {t.completedAt && <span className="flex items-center gap-1 text-good"><CheckCircle2 size={11} /> completed {timeAgo(t.completedAt)}</span>}
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button className="btn btn-sm" onClick={() => editTask(t)}><Edit3 size={12} /></button>
                    <button className="btn btn-sm btn-danger" onClick={() => setDelTask(t)}><Trash2 size={12} /></button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}

      {tab === 'ai' && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)]">
          <Panel title={<span className="flex items-center gap-2"><Bot size={15} />Summaries & planning</span>} action={providers.length ? <Badge tone="good">{providers.length} provider(s)</Badge> : <Badge tone="warn">No AI provider</Badge>}>
            {providers.length > 0 && (
              <Field label="Provider">
                <select className="field" value={providerId} onChange={(e) => setProviderId(e.target.value)}>
                  <option value="">Default provider</option>
                  {providers.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.model}</option>)}
                </select>
              </Field>
            )}
            <div className="mt-3 space-y-2">
              <button className="btn w-full justify-start" onClick={() => runAi('notes')} disabled={!!aiBusy}>{aiBusy === 'notes' ? <Spinner /> : <ListChecks size={15} />} Summarize all notes</button>
              <button className="btn w-full justify-start" onClick={() => runAi('actions')} disabled={!!aiBusy}>{aiBusy === 'actions' ? <Spinner /> : <Wand2 size={15} />} Extract action items</button>
              <button className="btn w-full justify-start" onClick={() => runAi('week')} disabled={!!aiBusy}>{aiBusy === 'week' ? <Spinner /> : <CalendarDays size={15} />} Plan the next 7 days</button>
            </div>
            {providers.length === 0 && <p className="mt-3 text-xs text-mute">Without a provider these buttons produce an honest local list. Set a provider key in the project .env file (see AI Integrations) for real summaries.</p>}
          </Panel>
          <Panel title={<span className="flex items-center gap-2"><Sparkles size={15} className="text-accent" />Result</span>} action={aiEngine ? <Badge tone={aiEngine.includes('local') ? 'warn' : 'accent'}>{aiEngine}</Badge> : undefined}>
            {aiResult ? (
              <>
                <pre className="max-h-[60dvh] overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-line bg-raised/40 p-3 font-sans text-sm leading-relaxed">{aiResult}</pre>
                <div className="mt-3 flex gap-2">
                  <button className="btn btn-sm" onClick={() => copy(aiResult)}><Copy size={13} /> Copy</button>
                  <button className="btn btn-sm" onClick={saveAiAsNote}><StickyNote size={13} /> Save as note</button>
                  <button className="btn btn-sm ml-auto" onClick={() => { setAiResult(''); setAiEngine(''); }}>Clear</button>
                </div>
              </>
            ) : (
              <Empty icon={<Sparkles size={24} />} title="Nothing generated yet">Choose an action on the left. Results are not stored unless you save them.</Empty>
            )}
          </Panel>
        </div>
      )}

      <Modal open={!!noteForm} onClose={() => setNoteForm(null)} title={noteForm?.id ? 'Edit note' : 'New note'} wide
        footer={<><button className="btn" onClick={() => setNoteForm(null)}>Cancel</button><button className="btn btn-primary" onClick={saveNote} disabled={saving}>{saving && <Spinner />}{noteForm?.id ? 'Save note' : 'Create note'}</button></>}>
        {noteForm && (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveNote(); }}>
            <Field label="Title"><input className="field" autoFocus value={noteForm.title} maxLength={120} onChange={(e) => setNoteForm({ ...noteForm, title: e.target.value })} /></Field>
            <Field label="Content"><textarea className="field min-h-52 resize-y" value={noteForm.body} maxLength={40000} onChange={(e) => setNoteForm({ ...noteForm, body: e.target.value })} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Tags" hint="Comma-separated"><input className="field" value={noteForm.tags} onChange={(e) => setNoteForm({ ...noteForm, tags: e.target.value })} placeholder="work, ideas" /></Field>
              <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={noteForm.pinned} onChange={(e) => setNoteForm({ ...noteForm, pinned: e.target.checked })} /> Pin to the top</label>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={!!taskForm} onClose={() => setTaskForm(null)} title={taskForm?.id ? 'Edit task' : 'New task'} wide
        footer={<><button className="btn" onClick={() => setTaskForm(null)}>Cancel</button><button className="btn btn-primary" onClick={saveTask} disabled={saving}>{saving && <Spinner />}{taskForm?.id ? 'Save task' : 'Create task'}</button></>}>
        {taskForm && (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveTask(); }}>
            <Field label="Task"><input className="field" autoFocus value={taskForm.title} maxLength={160} onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })} /></Field>
            <Field label="Notes"><textarea className="field min-h-24 resize-y" value={taskForm.notes} maxLength={5000} onChange={(e) => setTaskForm({ ...taskForm, notes: e.target.value })} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Category"><input className="field" value={taskForm.category} maxLength={40} onChange={(e) => setTaskForm({ ...taskForm, category: e.target.value })} /></Field>
              <Field label="Due date"><input className="field" type="datetime-local" value={taskForm.dueAt} onChange={(e) => setTaskForm({ ...taskForm, dueAt: e.target.value })} /></Field>
              <Field label="Priority">
                <select className="field" value={taskForm.priority} onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value as TaskPriority })}>
                  <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>
                </select>
              </Field>
              <Field label="Status">
                <select className="field" value={taskForm.status} onChange={(e) => setTaskForm({ ...taskForm, status: e.target.value as TaskStatus })}>
                  <option value="todo">To do</option><option value="doing">Doing</option><option value="done">Done</option>
                </select>
              </Field>
            </div>
          </form>
        )}
      </Modal>

      <Confirm open={!!delNote} title="Delete note?" message={<>“{delNote?.title}” will be removed from this browser.</>} onCancel={() => setDelNote(null)}
        onConfirm={() => { if (delNote) { db.remove('notes', delNote.id); db.log('note.delete', `Deleted note \"${delNote.title}\"`); setDelNote(null); toast('Note deleted'); } }} />
      <Confirm open={!!delTask} title="Delete task?" message={<>“{delTask?.title}” will be removed from this browser.</>} onCancel={() => setDelTask(null)}
        onConfirm={() => { if (delTask) { db.remove('tasks', delTask.id); db.log('task.delete', `Deleted task \"${delTask.title}\"`); setDelTask(null); toast('Task deleted'); } }} />
    </>
  );
}
