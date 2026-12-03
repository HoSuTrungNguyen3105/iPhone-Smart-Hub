import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Undo, Redo, Plus, Save, Check, Download, Play, X, Trash2, Copy, ChevronDown,
  Zap, Flag, GripVertical, ZoomIn, ZoomOut, Maximize, Bot, Layout, HardDrive, ArrowLeft,
  PanelLeft, BookOpen, ShieldCheck, AlertTriangle, CheckCircle2, Info,
  CornerDownLeft, Save as SaveIcon, Download as DownloadIcon, Loader2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { db } from '../../lib/db';
import { useApp } from '../../context/app';
import type { Shortcut } from '../../lib/types';
import {
  type ActionDef,
  type StudioAction,
  type StudioState,
  type StudioTrigger,
  type StudioWorkflow,
  type CompatibilityReport,
  ACTION_LIBRARY,
  ACTION_MAP,
  DEFAULT_TRIGGER,
  TRIGGER_KIND_OPTIONS,
  actionCompatStatus,
  addAction,
  blankStudioState,
  buildInstallationGuide,
  canRedo as studioCanRedo,
  canUndo as studioCanUndo,
  checkCompatibility,
  createActionFromDef,
  duplicateAction,
  missingRequiredFields,
  moveAction,
  patchAction,
  redo,
  removeAction,
  serializeWorkflowActions,
  setWorkflowDescription,
  setWorkflowName,
  setWorkflowTrigger,
  summarizeActionConfig,
  triggerKindOption,
  undo,
} from '../../lib/studio';
import { cx, timeAgo } from '../../lib/utils';
import { Badge, Confirm, Field, Modal } from '../ui';
import { AIChatPanel } from './AIChatPanel';
import { ActionLibrary, ActionLibraryPanel } from './ActionLibrary';
import type { StudioSaveOptions } from '../../pages/Studio';

export interface StudioLayoutProps {
  initialState: StudioState;
  onSave: (workflow: StudioWorkflow, opts?: StudioSaveOptions) => Promise<Shortcut>;
  onExport: (payload: unknown, filename: string) => Promise<void>;
}

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';
type Selection = 'trigger' | 'end' | string | null; // string = StudioAction id

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Simulated per-action output for Test Run. Everything here is a simulation. */
function simulateOutput(action: StudioAction): string {
  const c = action.config || {};
  switch (action.type) {
    case 'show_notification': return `Notification shown: "${c.NotificationActionTitle || 'Notification'}" — ${c.NotificationActionBody || ''} (simulated)`;
    case 'set_wifi': return `Wi-Fi turned ${c.Mode === 'Off' ? 'Off' : 'On'} (simulated — no real device change)`;
    case 'set_airplane_mode': return `Airplane Mode turned ${c.Mode === 'On' ? 'On' : 'Off'} (simulated)`;
    case 'get_current_location': return 'Location resolved: 37.3318, -122.0312 (simulated coordinates)';
    case 'get_battery_level': return 'Battery level: 82% (simulated)';
    case 'get_current_date': return `Current date: ${new Date().toLocaleString()} (from this browser)`;
    case 'speak_text': return `Spoke aloud: "${c.text || ''}" (simulated)`;
    case 'open_app': return `Opened ${c.appName || 'the app'} (simulated)`;
    case 'open_url': case 'open_safari': return `Opened ${c.url || 'URL'} (simulated)`;
    case 'wait': return `Waited ${c.seconds ?? 5}s (simulated, shortened)`;
    case 'ask_ai': case 'summarize_text': case 'generate_content': return 'AI response generated (simulated sample output)';
    case 'set_low_power_mode': return `Low Power Mode ${c.enabled === false ? 'disabled' : 'enabled'} (simulated)`;
    default: return `${action.name} completed (simulated)`;
  }
}

interface RunResult { key: string; name: string; output: string }

export function StudioLayout({ initialState, onSave, onExport }: StudioLayoutProps) {
  const nav = useNavigate();
  const { toast } = useApp();
  const [state, setState] = useState<StudioState>(initialState);
  const [showActionLibrary, setShowActionLibrary] = useState(false);
  const [showLibraryColumn, setShowLibraryColumn] = useState(true);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<StudioAction | null>(null);
  const [mobileTab, setMobileTab] = useState<'canvas' | 'ai'>('canvas');
  const [showAiDrawer, setShowAiDrawer] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [isWide, setIsWide] = useState(false);
  const [specialSel, setSpecialSel] = useState<'trigger' | 'end' | null>(null);
  const [zoom, setZoom] = useState(1);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [run, setRun] = useState<{ current: string | null; results: RunResult[]; done: boolean } | null>(null);
  const [exportResult, setExportResult] = useState<{ ok: boolean; report: CompatibilityReport } | null>(null);

  const { workflow } = state;
  const actionCount = workflow.actions.length;
  const trigger: StudioTrigger = workflow.trigger || DEFAULT_TRIGGER;
  const compat = useMemo(() => checkCompatibility(workflow), [workflow]);
  const guide = useMemo(() => buildInstallationGuide(workflow), [workflow]);

  const selection: Selection = specialSel ?? state.selectedActionId;

  useEffect(() => {
    const update = () => {
      setIsMobile(window.innerWidth < 768);
      setIsWide(window.innerWidth >= 1280);
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  /* ------------------------------ autosave ------------------------------ */
  const draftIdRef = useRef<string | null>(null);
  const savingRef = useRef(false);
  const lastSavedSigRef = useRef<string | null>(null);
  const [saveTick, setSaveTick] = useState(0);
  const stateRef = useRef(state);
  stateRef.current = state;
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;

  const workflowSignature = useMemo(() => JSON.stringify({
    n: workflow.name,
    d: workflow.description,
    t: workflow.trigger || null,
    a: workflow.actions.map((a) => ({ type: a.type, name: a.name, config: a.config })),
  }), [workflow]);
  const sigRef = useRef(workflowSignature);
  sigRef.current = workflowSignature;

  useEffect(() => {
    // Never autosave the pristine initial workflow.
    if (lastSavedSigRef.current === null) { lastSavedSigRef.current = workflowSignature; return; }
    if (workflowSignature === lastSavedSigRef.current) return;
    if (!stateRef.current.workflow.name.trim()) { setSaveStatus('error'); return; }
    const t = setTimeout(async () => {
      if (savingRef.current) return; // in-flight save; its completion retriggers us if edits arrived meanwhile
      savingRef.current = true;
      setSaveStatus('saving');
      const sigAtSend = sigRef.current;
      try {
        const saved = await onSaveRef.current(stateRef.current.workflow, { existingId: draftIdRef.current, activate: false });
        draftIdRef.current = saved.id;
        lastSavedSigRef.current = sigAtSend;
        setLastSavedAt(new Date().toISOString());
        setSaveStatus('saved');
        // Edits arrived while this save was in flight -> run one more pass.
        if (sigRef.current !== sigAtSend) setSaveTick((n) => n + 1);
      } catch {
        // No retry loop: status shows the failure and the NEXT edit retries.
        setSaveStatus('error');
      } finally {
        savingRef.current = false;
      }
    }, 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workflowSignature, saveTick]);

  /* ------------------------------ handlers ------------------------------ */
  const handleUndo = useCallback(() => {
    const u = undo(state);
    if (u) setState(u);
  }, [state]);

  const handleRedo = useCallback(() => {
    const r = redo(state);
    if (r) setState(r);
  }, [state]);

  const handleAddAction = useCallback((action: StudioAction) => {
    setState((s) => addAction(s, action));
    setSpecialSel(null);
    setShowActionLibrary(false);
  }, []);

  const handleAddDefAt = useCallback((def: ActionDef, index?: number) => {
    const action = createActionFromDef(def);
    setState((s) => {
      let ns = addAction(s, action);
      if (index !== undefined) ns = moveAction(ns, action.id, index);
      return ns;
    });
    setSpecialSel(null);
  }, []);

  const handleRemoveAction = useCallback((actionId: string) => {
    setState((s) => removeAction(s, actionId));
  }, []);

  const handleDuplicateAction = useCallback((actionId: string) => {
    setState((s) => duplicateAction(s, actionId));
    setSpecialSel(null);
  }, []);

  const handleMoveAction = useCallback((actionId: string, newIndex: number) => {
    setState((s) => moveAction(s, actionId, newIndex));
    setDragOverIndex(null);
  }, []);

  const handlePatchAction = useCallback((actionId: string, patch: Partial<StudioAction>) => {
    setState((s) => patchAction(s, actionId, patch));
  }, []);

  const handleSetName = useCallback((name: string) => {
    setState((s) => setWorkflowName(s, name));
  }, []);

  const handleSetDescription = useCallback((desc: string) => {
    setState((s) => setWorkflowDescription(s, desc));
  }, []);

  const handleSetTrigger = useCallback((t: StudioTrigger) => {
    setState((s) => setWorkflowTrigger(s, t));
  }, []);

  const handleTriggerHint = useCallback((t: StudioTrigger) => {
    setState((s) => {
      const cur = s.workflow.trigger;
      if (cur && cur.kind !== 'manual' && cur.kind !== t.kind) return s; // keep an explicit choice
      if (cur && cur.kind === t.kind) return s;
      return setWorkflowTrigger(s, t);
    });
  }, []);

  const handleGenerate = useCallback((actions: StudioAction[]) => {
    setState((s) => {
      let ns = s;
      for (const a of actions) ns = addAction(ns, a);
      return ns;
    });
    setSpecialSel(null);
  }, []);

  const selectAction = useCallback((id: string) => {
    setSpecialSel(null);
    setState((s) => ({ ...s, selectedActionId: id }));
  }, []);

  const selectNodeKey = useCallback((key: string | null) => {
    if (!key) return;
    if (key === 'trigger') { setSpecialSel('trigger'); return; }
    if (key === 'end') { setSpecialSel('end'); return; }
    selectAction(key);
  }, [selectAction]);

  const clearSelection = useCallback(() => {
    setSpecialSel(null);
    setState((s) => ({ ...s, selectedActionId: null }));
  }, []);

  const handleMainSave = useCallback(async () => {
    if (!workflow.name.trim()) {
      toast('Give the workflow a name before saving.', 'err');
      return;
    }
    setSaveStatus('saving');
    try {
      const saved = await onSave(workflow, { existingId: draftIdRef.current, activate: true });
      draftIdRef.current = saved.id;
      lastSavedSigRef.current = sigRef.current;
      setLastSavedAt(new Date().toISOString());
      setSaveStatus('saved');
      toast(`Saved "${workflow.name}" to My Shortcuts`);
      nav('/shortcuts', { replace: true });
    } catch (e: any) {
      setSaveStatus('error');
      toast(e?.message || 'Save failed', 'err');
    }
  }, [workflow, onSave, nav, toast]);

  const handleTestRun = useCallback(async () => {
    if (run && !run.done) return;
    const results: RunResult[] = [];
    setRun({ current: 'trigger', results: [], done: false });
    await delay(450);
    for (const action of stateRef.current.workflow.actions) {
      setRun({ current: action.id, results: [...results], done: false });
      await delay(600);
      const missing = missingRequiredFields(action);
      results.push({
        key: action.id,
        name: action.name,
        output: missing.length > 0
          ? `Skipped in simulation — missing configuration: ${missing.join(', ')}`
          : simulateOutput(action),
      });
      setRun({ current: action.id, results: [...results], done: false });
    }
    setRun({ current: 'end', results: [...results], done: false });
    await delay(400);
    setRun({ current: null, results: [...results], done: true });
    db.log('studio.test-run', `Simulated test run of "${stateRef.current.workflow.name}"`, {
      actionCount: stateRef.current.workflow.actions.length,
      simulated: true,
    });
  }, [run]);

  const handleExportClick = useCallback(() => {
    const report = checkCompatibility(stateRef.current.workflow);
    if (!report.allGood) {
      setExportResult({ ok: false, report });
      return;
    }
    const wf = stateRef.current.workflow;
    const payload = {
      format: 'iphone-smart-hub/studio@1',
      exportedAt: new Date().toISOString(),
      workflow: {
        id: wf.id,
        name: wf.name,
        description: wf.description,
        trigger: wf.trigger || DEFAULT_TRIGGER,
        actions: serializeWorkflowActions(wf),
      },
      compatibility: {
        total: report.total,
        supported: report.supported,
        requiresSetup: report.setup,
        unsupported: report.unsupported,
        invalidConfiguration: report.invalid,
        permissions: report.permissions,
        setupRequirements: report.setupRequirements,
      },
      installationGuide: buildInstallationGuide(wf),
    };
    void onExport(payload, `studio-${(wf.name || 'shortcut').replace(/\s+/g, '-')}.json`);
    setExportResult({ ok: true, report });
  }, [onExport]);

  const handleDeleteConfirm = useCallback(async () => {
    if (!deleteConfirm) return;
    setState((s) => removeAction(s, deleteConfirm.id));
    setDeleteConfirm(null);
  }, [deleteConfirm]);

  const canUndoNow = studioCanUndo(state);
  const canRedoNow = studioCanRedo(state);

  const saveStatusText = saveStatus === 'saving'
    ? 'Saving…'
    : saveStatus === 'error'
      ? 'Autosave failed — will retry on the next change'
      : saveStatus === 'saved' && lastSavedAt
        ? `Saved ${timeAgo(lastSavedAt)}`
        : 'Not saved yet';

  const sharedModals = (
    <>
      {deleteConfirm && (
        <Confirm
          open={true}
          title="Delete action?"
          message={`Remove “${deleteConfirm.name}” from this Shortcut?`}
          onCancel={() => setDeleteConfirm(null)}
          onConfirm={handleDeleteConfirm}
        />
      )}
      {showActionLibrary && (
        <ActionLibrary
          open={true}
          onClose={() => setShowActionLibrary(false)}
          onAdd={handleAddAction}
        />
      )}
      {exportResult && (
        <Modal
          open={true}
          onClose={() => setExportResult(null)}
          title={exportResult.ok ? 'Package exported' : 'Export blocked'}
          footer={
            exportResult.ok ? (
              <button className="btn btn-primary" onClick={() => setExportResult(null)}>Done</button>
            ) : (
              <>
                <button className="btn" onClick={() => setExportResult(null)}>Close</button>
                {exportResult.report.issues.find((i) => i.status === 'unsupported' || i.status === 'invalid')?.nodeKey && (
                  <button
                    className="btn btn-primary"
                    onClick={() => {
                      const first = exportResult.report.issues.find((i) => i.status === 'unsupported' || i.status === 'invalid');
                      if (first) selectNodeKey(first.nodeKey);
                      setExportResult(null);
                    }}
                  >
                    Go to first problem
                  </button>
                )}
              </>
            )
          }
        >
          {exportResult.ok ? (
            <div className="space-y-3 text-sm">
              <p>
                The export package (JSON, format <code className="text-xs">iphone-smart-hub/studio@1</code>) has been downloaded.
                This is a <strong>template package</strong> — it is <strong>not</strong> an Apple Shortcut file and nothing was
                installed on your iPhone.
              </p>
              <p className="text-mute">
                Status: <Badge tone="info">Package exported — install manually on the iPhone</Badge>
              </p>
              <div>
                <div className="mb-1.5 flex items-center gap-1.5 font-medium"><BookOpen size={14} /> Installation Guide</div>
                <ol className="list-decimal space-y-1 pl-5 text-mute">
                  {guide.map((step, i) => <li key={i}>{step}</li>)}
                </ol>
              </div>
            </div>
          ) : (
            <div className="space-y-3 text-sm">
              <p>
                This workflow is <strong>not ready to export</strong>. Fix the problems below first — no file was created and
                nothing was marked as exported.
              </p>
              <div className="flex flex-wrap gap-1.5">
                {exportResult.report.unsupported > 0 && <Badge tone="bad">Unsupported: {exportResult.report.unsupported}</Badge>}
                {exportResult.report.invalid > 0 && <Badge tone="bad">Invalid Configuration: {exportResult.report.invalid}</Badge>}
                {exportResult.report.setup > 0 && <Badge tone="warn">Requires Setup: {exportResult.report.setup}</Badge>}
              </div>
              <ul className="space-y-1.5">
                {exportResult.report.issues
                  .filter((i) => i.status === 'unsupported' || i.status === 'invalid')
                  .map((issue, i) => (
                    <li key={i} className="flex gap-2 rounded-md border border-line/60 bg-raised/40 px-2.5 py-2">
                      <AlertTriangle size={14} className="mt-0.5 shrink-0 text-bad" />
                      <span><strong>{issue.actionName}:</strong> {issue.message}</span>
                    </li>
                  ))}
              </ul>
            </div>
          )}
        </Modal>
      )}
    </>
  );

  /* ================================ Mobile ================================ */
  if (isMobile) {
    return (
      <div className="flex h-screen h-dvh w-full flex-col overflow-hidden bg-bg safe-top safe-bottom">
        <header className="flex items-center justify-between gap-2 border-b border-line/70 bg-panel/95 backdrop-blur-md px-2 py-2 z-20">
          <button className="btn btn-ghost btn-sm min-h-[40px] min-w-[40px] shrink-0" onClick={() => nav('/shortcuts', { replace: true })} title="Back to My Shortcuts" aria-label="Back to My Shortcuts">
            <ArrowLeft size={16} />
          </button>
          <div className="flex-1 flex items-center gap-2 min-w-0">
            <HardDrive size={16} className="text-mute shrink-0" />
            <span className="text-xs font-semibold text-ink truncate">{workflow.name}</span>
            <span className={cx('text-[10px] shrink-0', saveStatus === 'error' ? 'text-bad' : 'text-mute')}>{saveStatusText}</span>
          </div>
          <div className="flex items-center gap-1">
            <button className="btn btn-ghost btn-sm min-h-[40px] min-w-[40px] shrink-0" onClick={handleMainSave} title="Save" aria-label="Save">
              <SaveIcon size={14} />
            </button>
          </div>
        </header>

        <div className="border-b border-line/60 bg-panel/80 px-2 py-1 z-10">
          <div className="flex gap-1">
            <button
              className={cx('min-h-[40px] flex-1 py-2 text-xs font-medium rounded-md transition', mobileTab === 'canvas' ? 'bg-accent text-accent-ink' : 'bg-raised/50 text-mute')}
              onClick={() => setMobileTab('canvas')}
            >
              <Layout size={14} className="mr-1" /> Canvas
            </button>
            <button
              className={cx('min-h-[40px] flex-1 py-2 text-xs font-medium rounded-md transition', mobileTab === 'ai' ? 'bg-accent text-accent-ink' : 'bg-raised/50 text-mute')}
              onClick={() => setMobileTab('ai')}
            >
              <Bot size={14} className="mr-1" /> AI
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-hidden relative">
          {mobileTab === 'canvas' ? (
            <div className="relative h-full min-w-0 overflow-x-hidden overflow-y-auto bg-bg px-1 py-0.5">
              <div className="absolute inset-0 pointer-events-none" style={{
                backgroundImage: `radial-gradient(rgb(var(--line) / 0.15) 1px, transparent 1px), linear-gradient(rgb(var(--line) / 0.1) 1px, transparent 1px), linear-gradient(90deg, rgb(var(--line) / 0.1) 1px, transparent 1px)`,
                backgroundSize: '20px 20px',
              }} />
              <div className="relative min-w-0 space-y-2 px-1">
                {workflow.actions.length === 0 && (
                  <div className="flex flex-col items-center justify-center py-16 text-center">
                    <div className="rounded-full border border-line/50 bg-raised/30 p-3 text-mute">
                      <CornerDownLeft size={24} />
                    </div>
                    <h3 className="mt-3 text-sm font-medium text-ink">No actions yet</h3>
                    <p className="text-[11px] text-mute max-w-xs">Tap "+" to add your first action.</p>
                  </div>
                )}
                {workflow.actions.map((action, index) => (
                  <ActionBlock
                    key={action.id}
                    action={action}
                    index={index}
                    total={workflow.actions.length}
                    selected={state.selectedActionId === action.id}
                    dragOver={false}
                    mobile
                    onSelect={() => selectAction(action.id)}
                    onRemove={() => setDeleteConfirm(action)}
                    onDuplicate={() => handleDuplicateAction(action.id)}
                    onPatch={(patch) => handlePatchAction(action.id, patch)}
                    onDragStart={() => {}}
                    onDragOver={() => {}}
                    onDragLeave={() => {}}
                    onDrop={() => {}}
                    variables={state.workflow.variables}
                    allActions={workflow.actions}
                  />
                ))}
              </div>
            </div>
          ) : (
            <AIChatPanel
              workflow={workflow}
              onGenerate={(actions) => { handleGenerate(actions); setMobileTab('canvas'); }}
              onTriggerHint={handleTriggerHint}
            />
          )}
        </div>

        <nav className="border-t border-line/70 bg-panel/95 backdrop-blur-md px-2 py-1 z-30 safe-bottom">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1">
              <button className="flex min-h-[40px] items-center gap-1 px-2 text-[11px] text-mute" onClick={handleUndo} disabled={!canUndoNow}>
                <Undo size={13} /> Undo
              </button>
              <button className="flex min-h-[40px] items-center gap-1 px-2 text-[11px] text-mute" onClick={handleRedo} disabled={!canRedoNow}>
                <Redo size={13} /> Redo
              </button>
            </div>
            <div className="flex items-center gap-1">
              <button className="flex min-h-[40px] items-center gap-1 px-2 text-[11px] font-medium text-accent" onClick={() => setShowActionLibrary(true)}>
                <Plus size={13} /> Add
              </button>
              <button className="flex min-h-[40px] items-center gap-1 px-2 text-[11px] font-medium text-accent" onClick={handleTestRun}>
                <Play size={13} /> Test
              </button>
              <button className="flex min-h-[40px] items-center gap-1 px-2 text-[11px] font-medium text-accent" onClick={handleExportClick}>
                <DownloadIcon size={13} /> Export
              </button>
            </div>
          </div>
        </nav>
        {sharedModals}
      </div>
    );
  }

  /* ================================ Desktop ================================ */
  const selectedAction = selection && selection !== 'trigger' && selection !== 'end'
    ? workflow.actions.find((a) => a.id === selection) || null
    : null;

  return (
    <div className="flex h-screen h-dvh w-full flex-col overflow-hidden bg-bg safe-top safe-bottom">
      {/* Toolbar */}
      <header className="sticky z-20 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line/70 bg-panel/90 backdrop-blur p-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button className="btn btn-sm shrink-0" onClick={() => nav('/shortcuts')} title="Back to My Shortcuts" aria-label="Back to My Shortcuts">
            <ArrowLeft size={15} /> <span className="hidden lg:inline">My Shortcuts</span>
          </button>
          <div className="hidden items-center gap-1.5 rounded-lg border border-line bg-raised px-2 py-1 shrink-0 xl:flex">
            <HardDrive size={16} className="text-mute" />
            <span className="text-xs font-semibold text-ink">iPhone Smart Hub</span>
          </div>
          <input
            className="min-w-0 max-w-[170px] flex-1 rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-semibold text-ink hover:border-line focus:border-accent focus:outline-none lg:max-w-[280px]"
            value={workflow.name}
            onChange={(e) => handleSetName(e.target.value)}
            placeholder="Shortcut name"
            aria-label="Workflow name"
          />
          <span className={cx('hidden items-center gap-1 text-[11px] shrink-0 lg:flex', saveStatus === 'error' ? 'text-bad' : 'text-mute')}>
            {saveStatus === 'saving' ? <Loader2 size={11} className="animate-spin" /> : saveStatus === 'saved' ? <Check size={11} className="text-good" /> : null}
            {saveStatusText}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button className="btn btn-sm" disabled={!canUndoNow} onClick={handleUndo} title="Undo"><Undo size={15} /></button>
          <button className="btn btn-sm" disabled={!canRedoNow} onClick={handleRedo} title="Redo"><Redo size={15} /></button>
          {!isWide && (
            <button className={cx('btn btn-sm', showAiDrawer && 'btn-primary')} onClick={() => setShowAiDrawer((v) => !v)} title="Toggle AI Assistant" aria-expanded={showAiDrawer}>
              <Bot size={15} /> AI Assistant
            </button>
          )}
          {isWide && (
            <button className={cx('btn btn-sm', showLibraryColumn && 'btn-primary')} onClick={() => setShowLibraryColumn((v) => !v)} title="Toggle Action Library">
              <PanelLeft size={15} />
            </button>
          )}
          <button className="btn btn-sm" onClick={() => setShowActionLibrary(true)} title="Add Action">
            <Plus size={15} /> Add Action
          </button>
          <button className="btn btn-sm" onClick={handleTestRun} disabled={!!run && !run.done} title="Simulated test run">
            <Play size={15} /> Test Run
          </button>
          <button className="btn btn-sm" onClick={handleMainSave} title="Save to My Shortcuts"><Save size={15} /> Save</button>
          <button className="btn btn-primary btn-sm" onClick={handleExportClick} title="Export to iPhone">
            <Download size={15} /> Export to iPhone
          </button>
        </div>
      </header>

      {/* Main Workspace: AI | Library | Canvas+Checks | Configuration */}
      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        {/* Left: AI Assistant Panel — fixed column on wide screens only */}
        {isWide && (
          <aside className="flex min-h-0 w-[340px] shrink-0 flex-col overflow-y-auto border-r border-line/70 bg-panel/80">
            <AIChatPanel
              workflow={workflow}
              onGenerate={handleGenerate}
              onTriggerHint={handleTriggerHint}
            />
          </aside>
        )}

        {/* AI Assistant as a slide-over drawer below 1280px so it never squeezes the canvas */}
        {!isWide && showAiDrawer && (
          <>
            <div className="absolute inset-0 z-30 bg-black/50" onClick={() => setShowAiDrawer(false)} aria-hidden />
            <aside className="absolute inset-y-0 left-0 z-40 flex w-[340px] max-w-[88vw] flex-col bg-panel shadow-2xl" aria-label="AI Assistant">
              <div className="flex items-center justify-between border-b border-line/70 px-3 py-2">
                <span className="flex items-center gap-1.5 text-sm font-semibold text-ink"><Bot size={15} className="text-accent" /> AI Assistant</span>
                <button className="btn btn-ghost btn-sm min-h-[40px] min-w-[40px]" onClick={() => setShowAiDrawer(false)} title="Close AI Assistant" aria-label="Close AI Assistant">
                  <X size={16} />
                </button>
              </div>
              <div className="flex min-h-0 flex-1 flex-col">
                <AIChatPanel
                  workflow={workflow}
                  onGenerate={(actions) => { handleGenerate(actions); setShowAiDrawer(false); }}
                  onTriggerHint={handleTriggerHint}
                />
              </div>
            </aside>
          </>
        )}

        {/* Action Library column (wide screens; drawer/modal otherwise) */}
        {isWide && showLibraryColumn && (
          <aside className="min-h-0 w-[290px] shrink-0 overflow-hidden border-r border-line/70 bg-panel/60">
            <ActionLibraryPanel onAdd={handleAddAction} />
          </aside>
        )}

        {/* Center: Canvas + Compatibility + Guide */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-bg">
          <div
            className="flex-1 overflow-auto relative"
            onDragOver={(e) => { if (e.dataTransfer.types.includes('application/x-studio-action-def')) e.preventDefault(); }}
            onDrop={(e) => {
              const defId = e.dataTransfer.getData('application/x-studio-action-def');
              const def = defId ? ACTION_MAP[defId] : undefined;
              if (def) { e.preventDefault(); handleAddDefAt(def); }
            }}
          >
            <div className="absolute inset-0 pointer-events-none" style={{
              backgroundImage: `radial-gradient(rgb(var(--line) / 0.15) 1px, transparent 1px)`,
              backgroundSize: '24px 24px',
            }} />
            {/* Zoom controls */}
            <div className="absolute right-3 top-3 z-10 flex items-center gap-1 rounded-lg border border-line bg-panel/90 px-1 py-0.5">
              <button className="btn btn-ghost btn-xs" title="Zoom out" onClick={() => setZoom((z) => Math.max(0.6, Math.round((z - 0.1) * 10) / 10))}><ZoomOut size={13} /></button>
              <span className="w-10 text-center text-[11px] text-mute">{Math.round(zoom * 100)}%</span>
              <button className="btn btn-ghost btn-xs" title="Zoom in" onClick={() => setZoom((z) => Math.min(1.3, Math.round((z + 0.1) * 10) / 10))}><ZoomIn size={13} /></button>
              <button className="btn btn-ghost btn-xs" title="Fit / reset zoom" onClick={() => setZoom(1)}><Maximize size={13} /></button>
            </div>

            <div className="relative mx-auto max-w-xl px-4 py-5" style={{ transform: `scale(${zoom})`, transformOrigin: 'top center' }}>
              {/* Workflow header */}
              <div className="mb-5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="truncate text-lg font-semibold text-ink">{workflow.name || 'Untitled Shortcut'}</h2>
                  <Badge>{actionCount} action{actionCount !== 1 ? 's' : ''}</Badge>
                </div>
                <textarea
                  className="mt-1 w-full resize-y rounded-md border border-transparent bg-transparent px-1 py-0.5 text-sm text-mute hover:border-line focus:border-accent focus:outline-none"
                  value={workflow.description}
                  onChange={(e) => handleSetDescription(e.target.value)}
                  placeholder="Describe what this Shortcut does…"
                  rows={2}
                />
              </div>

              {/* Test Run results */}
              {run && (
                <div className="mb-4 rounded-xl border border-info/40 bg-info/5 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                      <Play size={13} /> Test Run — Simulation
                    </span>
                    {run.done && (
                      <button className="btn btn-ghost btn-xs" onClick={() => setRun(null)} title="Dismiss"><X size={13} /></button>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-warn">
                    Simulation — this does <strong>not</strong> run on your iPhone. It only previews the flow with sample data.
                  </p>
                  <ul className="mt-2 space-y-1">
                    {run.results.map((r) => (
                      <li key={r.key} className="flex gap-2 text-xs">
                        <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-good" />
                        <span className="min-w-0"><strong>{r.name}:</strong> <span className="text-mute break-words">{r.output}</span></span>
                      </li>
                    ))}
                    {!run.done && (
                      <li className="flex items-center gap-2 text-xs text-mute">
                        <Loader2 size={13} className="animate-spin" /> Running…
                      </li>
                    )}
                  </ul>
                </div>
              )}

              {/* Node chain: Trigger → Actions → End */}
              <div id="workflow-canvas">
                <TriggerNodeCard
                  trigger={trigger}
                  selected={selection === 'trigger'}
                  running={run?.current === 'trigger'}
                  onSelect={() => setSpecialSel('trigger')}
                />
                <NodeConnector />
                {workflow.actions.length === 0 && (
                  <div className="flex flex-col items-center justify-center py-10 text-center">
                    <div className="rounded-full border border-line/50 bg-raised/30 p-4 text-mute">
                      <CornerDownLeft size={28} />
                    </div>
                    <h3 className="mt-3 text-sm font-medium text-ink">No actions yet</h3>
                    <p className="text-xs text-mute max-w-xs">
                      Ask the AI Assistant, pick from the Action Library, or click “Add Action”.
                    </p>
                    <button className="mt-3 btn btn-primary btn-sm" onClick={() => setShowActionLibrary(true)}>
                      <Plus size={14} /> Add first action
                    </button>
                  </div>
                )}
                {workflow.actions.map((action, index) => (
                  <div key={action.id}>
                    <NodeCard
                      action={action}
                      index={index}
                      total={workflow.actions.length}
                      selected={selection === action.id}
                      dragOver={dragOverIndex === index}
                      running={run?.current === action.id}
                      runDone={!!run?.results.some((r) => r.key === action.id)}
                      onSelect={() => selectAction(action.id)}
                      onRemove={() => setDeleteConfirm(action)}
                      onDuplicate={() => handleDuplicateAction(action.id)}
                      onMoveUp={index > 0 ? () => handleMoveAction(action.id, index - 1) : undefined}
                      onMoveDown={index < workflow.actions.length - 1 ? () => handleMoveAction(action.id, index + 1) : undefined}
                      onDragStart={(e: React.DragEvent) => {
                        e.dataTransfer.setData('application/x-studio-action-id', action.id);
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onDragOver={(e: React.DragEvent) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        setDragOverIndex(index);
                      }}
                      onDragLeave={() => setDragOverIndex(null)}
                      onDrop={(e: React.DragEvent) => {
                        e.preventDefault();
                        const draggedId = e.dataTransfer.getData('application/x-studio-action-id');
                        const defId = e.dataTransfer.getData('application/x-studio-action-def');
                        if (draggedId && draggedId !== action.id) {
                          handleMoveAction(draggedId, index);
                        } else if (defId && ACTION_MAP[defId]) {
                          handleAddDefAt(ACTION_MAP[defId], index);
                        }
                        setDragOverIndex(null);
                      }}
                    />
                    <NodeConnector />
                  </div>
                ))}
                <EndNodeCard
                  selected={selection === 'end'}
                  running={run?.current === 'end'}
                  onSelect={() => setSpecialSel('end')}
                />
                <div className="pt-4 flex justify-center">
                  <button className="btn" onClick={() => setShowActionLibrary(true)}>
                    <Plus size={15} /> Add Action
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom: Compatibility Check + Installation Guide */}
          <div className="grid shrink-0 grid-cols-1 gap-px border-t border-line/70 bg-line/40 lg:grid-cols-2">
            <CompatPanel report={compat} onSelectNode={selectNodeKey} />
            <GuidePanel steps={guide} />
          </div>
        </div>

        {/* Right: Configuration Panel + My Workflows — fixed column on wide screens only */}
        {isWide && (
        <aside className="flex min-h-0 w-[320px] shrink-0 flex-col overflow-y-auto border-l border-line/70 bg-panel/80">
          <ConfigPanel
            workflow={workflow}
            trigger={trigger}
            selection={selection}
            selectedAction={selectedAction}
            onPatchAction={handlePatchAction}
            onSetTrigger={handleSetTrigger}
            onSetName={handleSetName}
          />
          <div className="border-t border-line/70 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-ink">My Workflows</span>
              <button className="text-[11px] text-accent hover:underline" onClick={() => nav('/shortcuts')}>See all →</button>
            </div>
            <div className="rounded-lg border border-line/60 bg-raised/40 px-2.5 py-2">
              <div className="truncate text-xs font-medium text-ink">{workflow.name || 'Untitled Shortcut'}</div>
              <div className="text-[10px] text-mute">
                {actionCount} action{actionCount !== 1 ? 's' : ''} · {saveStatusText}
              </div>
            </div>
            <button className="btn btn-primary mt-2 w-full" onClick={handleExportClick}>
              <Download size={15} /> Export to iPhone
            </button>
          </div>
        </aside>
        )}

        {/* Configuration as a slide-over drawer below 1280px: opens when a node is selected */}
        {!isWide && selection && (
          <>
            <div className="absolute inset-0 z-30 bg-black/50" onClick={clearSelection} aria-hidden />
            <aside className="absolute inset-y-0 right-0 z-40 flex w-[320px] max-w-[88vw] flex-col overflow-y-auto bg-panel shadow-2xl" aria-label="Configuration">
              <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line/70 bg-panel px-3 py-2">
                <span className="text-sm font-semibold text-ink">Configuration</span>
                <button className="btn btn-ghost btn-sm min-h-[40px] min-w-[40px]" onClick={clearSelection} title="Close configuration" aria-label="Close configuration">
                  <X size={16} />
                </button>
              </div>
              <ConfigPanel
                workflow={workflow}
                trigger={trigger}
                selection={selection}
                selectedAction={selectedAction}
                onPatchAction={handlePatchAction}
                onSetTrigger={handleSetTrigger}
                onSetName={handleSetName}
              />
            </aside>
          </>
        )}
      </div>

      {sharedModals}
    </div>
  );
}

/* ========================================================================
   Canvas node chain pieces
   ======================================================================== */

function NodeConnector() {
  return (
    <div className="flex justify-center" aria-hidden>
      <div className="flex flex-col items-center">
        <div className="h-3.5 w-px bg-line" />
        <ChevronDown size={13} className="text-mute" style={{ marginTop: -5 }} />
      </div>
    </div>
  );
}

function TriggerNodeCard({ trigger, selected, running, onSelect }: {
  trigger: StudioTrigger;
  selected: boolean;
  running?: boolean;
  onSelect: () => void;
}) {
  const opt = triggerKindOption(trigger.kind);
  return (
    <div
      className={cx(
        'relative rounded-xl border bg-panel p-3 shadow-sm transition-all cursor-pointer',
        selected ? 'border-accent shadow-accent/20' : 'border-line hover:border-accent/50',
        running && 'ring-2 ring-info/60',
      )}
      onClick={onSelect}
    >
      <div className="flex items-center gap-2.5">
        <span className="rounded-lg bg-accent/15 p-2 text-accent"><Zap size={16} /></span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-ink">Trigger</span>
            <Badge tone={trigger.kind === 'manual' ? 'good' : 'warn'}>
              {trigger.kind === 'manual' ? 'Manual' : 'Personal Automation'}
            </Badge>
            {running && <Loader2 size={13} className="animate-spin text-info" />}
          </div>
          <div className="truncate text-xs text-mute">{trigger.label || opt.label}</div>
        </div>
        <CheckCircle2 size={16} className="shrink-0 text-good" />
      </div>
    </div>
  );
}

function EndNodeCard({ selected, running, onSelect }: {
  selected: boolean;
  running?: boolean;
  onSelect: () => void;
}) {
  return (
    <div
      className={cx(
        'relative mx-auto w-fit rounded-full border bg-panel px-5 py-2 shadow-sm transition-all cursor-pointer',
        selected ? 'border-accent shadow-accent/20' : 'border-line hover:border-accent/50',
        running && 'ring-2 ring-info/60',
      )}
      onClick={onSelect}
    >
      <span className="flex items-center gap-2 text-sm font-medium text-ink">
        <Flag size={15} className="text-good" /> End
        {running && <Loader2 size={13} className="animate-spin text-info" />}
      </span>
    </div>
  );
}

interface NodeCardProps {
  action: StudioAction;
  index: number;
  total: number;
  selected: boolean;
  dragOver: boolean;
  running?: boolean;
  runDone?: boolean;
  onSelect: () => void;
  onRemove: () => void;
  onDuplicate: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onDragStart: (e: React.DragEvent) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDragLeave: () => void;
  onDrop: (e: React.DragEvent) => void;
}

function NodeCard({
  action, index, total, selected, dragOver, running, runDone,
  onSelect, onRemove, onDuplicate, onMoveUp, onMoveDown,
  onDragStart, onDragOver, onDragLeave, onDrop,
}: NodeCardProps) {
  const def = ACTION_MAP[action.type];
  const status = actionCompatStatus(action);
  const missing = missingRequiredFields(action);
  const summary = summarizeActionConfig(action);
  return (
    <div
      className={cx(
        'relative group rounded-xl border bg-panel shadow-sm transition-all',
        selected ? 'border-accent shadow-accent/20' : 'border-line hover:border-accent/50',
        dragOver && 'border-accent/60 bg-accent/5',
        !def && 'opacity-70',
        running && 'ring-2 ring-info/60',
      )}
      style={def ? { borderLeft: `3px solid rgb(${def.color})` } : undefined}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onClick={onSelect}
    >
      <div className="flex items-start gap-2 p-3">
        <span
          className="mt-0.5 cursor-grab text-mute active:cursor-grabbing"
          draggable
          onDragStart={onDragStart}
          title="Drag to reorder"
        >
          <GripVertical size={15} />
        </span>
        <span
          className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ background: `rgb(${def?.color || '148 163 184'})` }}
          aria-hidden
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold text-ink">{action.name}</span>
            <span className="shrink-0 text-[10px] text-mute">{index + 1} / {total}</span>
            {running
              ? <Loader2 size={14} className="shrink-0 animate-spin text-info" />
              : status === 'supported'
                ? <CheckCircle2 size={14} className="shrink-0 text-good" />
                : status === 'setup'
                  ? <Info size={14} className="shrink-0 text-warn" />
                  : <AlertTriangle size={14} className="shrink-0 text-bad" />}
            {runDone && !running && <Badge tone="info">ran</Badge>}
          </div>
          <div className="mt-0.5 break-words text-xs text-mute">{summary}</div>
          {missing.length > 0 && (
            <div className="mt-1 text-[11px] text-bad">Missing: {missing.join(', ')}</div>
          )}
          {!def && (
            <div className="mt-1 text-[11px] text-bad">Not in the Action Registry — replace or remove this action.</div>
          )}
        </div>
        <div className="flex shrink-0 gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
          {onMoveUp && (
            <button className="btn btn-ghost btn-xs" title="Move up" onClick={(e) => { e.stopPropagation(); onMoveUp(); }}>↑</button>
          )}
          {onMoveDown && (
            <button className="btn btn-ghost btn-xs" title="Move down" onClick={(e) => { e.stopPropagation(); onMoveDown(); }}>↓</button>
          )}
          <button className="btn btn-ghost btn-xs" title="Duplicate" onClick={(e) => { e.stopPropagation(); onDuplicate(); }}>
            <Copy size={12} />
          </button>
          <button className="btn btn-ghost btn-danger btn-xs" title="Delete" onClick={(e) => { e.stopPropagation(); onRemove(); }}>
            <Trash2 size={12} />
          </button>
        </div>
      </div>
    </div>
  );
}

/* ========================================================================
   Compatibility Check panel (below the canvas)
   ======================================================================== */

function CompatPanel({ report, onSelectNode }: { report: CompatibilityReport; onSelectNode: (key: string | null) => void }) {
  return (
    <section className="max-h-60 overflow-y-auto bg-panel/80 p-3">
      <div className="mb-2 flex items-center gap-2">
        <ShieldCheck size={15} className="text-accent" />
        <span className="text-sm font-semibold text-ink">Compatibility Check</span>
        {report.allGood
          ? <Badge tone="good">All good!</Badge>
          : <Badge tone="bad">Needs attention</Badge>}
      </div>
      <div className="flex flex-wrap gap-1.5 text-[11px]">
        <Badge>{report.total} action{report.total !== 1 ? 's' : ''}</Badge>
        <Badge tone="good">Supported: {report.supported}</Badge>
        {report.setup > 0 && <Badge tone="warn">Requires Setup: {report.setup}</Badge>}
        {report.unsupported > 0 && <Badge tone="bad">Unsupported: {report.unsupported}</Badge>}
        {report.invalid > 0 && <Badge tone="bad">Invalid Configuration: {report.invalid}</Badge>}
      </div>
      {report.permissions.length > 0 && (
        <div className="mt-2">
          <div className="text-[11px] font-medium text-mute">Permissions to grant on the iPhone</div>
          <ul className="mt-0.5 list-disc pl-4 text-[11px] text-mute">
            {report.permissions.map((p, i) => <li key={i}>{p}</li>)}
          </ul>
        </div>
      )}
      {report.issues.length > 0 && (
        <ul className="mt-2 space-y-1">
          {report.issues.map((issue, i) => (
            <li key={i}>
              <button
                className="flex w-full gap-2 rounded-md border border-line/50 bg-raised/40 px-2 py-1.5 text-left text-[11px] hover:border-accent/50"
                onClick={() => onSelectNode(issue.nodeKey)}
                disabled={!issue.nodeKey}
              >
                {issue.status === 'supported' || issue.status === 'setup'
                  ? <Info size={12} className="mt-0.5 shrink-0 text-warn" />
                  : <AlertTriangle size={12} className="mt-0.5 shrink-0 text-bad" />}
                <span className="min-w-0"><strong>{issue.actionName}:</strong> <span className="text-mute">{issue.message}</span></span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {report.allGood && report.issues.length === 0 && (
        <p className="mt-2 text-[11px] text-mute">All actions are supported and fully configured.</p>
      )}
    </section>
  );
}

/* ========================================================================
   Installation Guide panel (below the canvas)
   ======================================================================== */

function GuidePanel({ steps }: { steps: string[] }) {
  return (
    <section className="max-h-60 overflow-y-auto bg-panel/80 p-3">
      <div className="mb-2 flex items-center gap-2">
        <BookOpen size={15} className="text-accent" />
        <span className="text-sm font-semibold text-ink">Installation Guide</span>
      </div>
      <ol className="list-decimal space-y-1 pl-5 text-xs text-mute">
        {steps.map((step, i) => <li key={i}>{step}</li>)}
      </ol>
      <p className="mt-2 text-[11px] text-mute">
        This app cannot install Shortcuts on your iPhone directly — follow these steps in the Shortcuts app.
      </p>
    </section>
  );
}

/* ========================================================================
   Configuration Panel (right column) — schema-driven, 3 tabs
   ======================================================================== */

function ConfigPanel({ workflow, trigger, selection, selectedAction, onPatchAction, onSetTrigger, onSetName }: {
  workflow: StudioWorkflow;
  trigger: StudioTrigger;
  selection: Selection;
  selectedAction: StudioAction | null;
  onPatchAction: (actionId: string, patch: Partial<StudioAction>) => void;
  onSetTrigger: (t: StudioTrigger) => void;
  onSetName: (name: string) => void;
}) {
  const [tab, setTab] = useState<'config' | 'about' | 'compat'>('config');

  /* ---- Trigger node ---- */
  if (selection === 'trigger') {
    const opt = triggerKindOption(trigger.kind);
    return (
      <div className="p-3">
        <div className="mb-3 flex items-center gap-2">
          <span className="rounded-lg bg-accent/15 p-1.5 text-accent"><Zap size={14} /></span>
          <span className="text-sm font-semibold text-ink">Trigger</span>
        </div>
        <div className="space-y-3">
          <Field label="Starts when">
            <select
              className="field"
              value={trigger.kind}
              onChange={(e) => {
                const kind = e.target.value as StudioTrigger['kind'];
                const o = triggerKindOption(kind);
                onSetTrigger({ kind, label: kind === 'manual' ? 'Run manually' : o.label, config: { ...(trigger.config || {}) } });
              }}
            >
              {TRIGGER_KIND_OPTIONS.map((o) => (
                <option key={o.kind} value={o.kind}>{o.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Label">
            <input
              className="field"
              value={trigger.label}
              onChange={(e) => onSetTrigger({ ...trigger, label: e.target.value })}
              placeholder={opt.label}
            />
          </Field>
          <div className="flex gap-2 rounded-md border border-line/60 bg-raised/40 px-2.5 py-2 text-xs text-mute">
            <Info size={14} className="mt-0.5 shrink-0 text-info" />
            <span>{opt.hint}</span>
          </div>
          {trigger.kind !== 'manual' && (
            <div className="flex gap-2 rounded-md border border-warn/30 bg-warn/10 px-2.5 py-2 text-xs text-warn">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>
                Requires Setup: create a Personal Automation (“{opt.automation}”) in the Shortcuts app that runs this
                Shortcut. The Shortcut itself cannot detect this event.
              </span>
            </div>
          )}
        </div>
      </div>
    );
  }

  /* ---- End node ---- */
  if (selection === 'end') {
    return (
      <div className="p-3">
        <div className="mb-2 flex items-center gap-2">
          <span className="rounded-lg bg-good/15 p-1.5 text-good"><Flag size={14} /></span>
          <span className="text-sm font-semibold text-ink">End</span>
        </div>
        <p className="text-xs text-mute">
          The workflow ends here, after the last action. The result of the final action is what the Shortcut returns
          to whatever ran it (you, Siri, or a Personal Automation).
        </p>
      </div>
    );
  }

  /* ---- No selection: workflow summary ---- */
  if (!selectedAction) {
    return (
      <div className="p-3">
        <div className="mb-2 text-sm font-semibold text-ink">Configuration</div>
        <p className="text-xs text-mute">
          Select the Trigger, an action, or the End node in the canvas to configure it here.
        </p>
        <div className="mt-3 space-y-2">
          <Field label="Workflow name">
            <input className="field" value={workflow.name} onChange={(e) => onSetName(e.target.value)} placeholder="Shortcut name" />
          </Field>
          <div className="flex flex-wrap gap-1.5 pt-1">
            <Badge>{workflow.actions.length} actions</Badge>
            <Badge tone={trigger.kind === 'manual' ? 'good' : 'warn'}>{triggerKindOption(trigger.kind).label}</Badge>
          </div>
        </div>
      </div>
    );
  }

  /* ---- Action node ---- */
  const action = selectedAction;
  const def = ACTION_MAP[action.type];
  const status = actionCompatStatus(action);
  const missing = missingRequiredFields(action);

  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-2 border-b border-line/70 px-3 py-2.5">
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: `rgb(${def?.color || '148 163 184'})` }} />
        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{action.name}</span>
        {status === 'supported'
          ? <CheckCircle2 size={15} className="shrink-0 text-good" />
          : status === 'setup'
            ? <Info size={15} className="shrink-0 text-warn" />
            : <AlertTriangle size={15} className="shrink-0 text-bad" />}
      </div>
      <div className="flex gap-1 border-b border-line/70 px-3 py-1.5">
        {([
          { id: 'config', label: 'Configuration' },
          { id: 'about', label: 'About' },
          { id: 'compat', label: 'Compatibility' },
        ] as const).map((t) => (
          <button
            key={t.id}
            className={cx(
              'rounded-md px-2 py-1 text-[11px] font-medium transition',
              tab === t.id ? 'bg-accent text-accent-ink' : 'text-mute hover:bg-raised/60',
            )}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="p-3">
        {tab === 'config' && (
          <div className="space-y-3">
            <Field label="Action name">
              <input
                className="field"
                value={action.name}
                onChange={(e) => onPatchAction(action.id, { name: e.target.value })}
              />
            </Field>
            {!def && (
              <div className="flex gap-2 rounded-md border border-bad/30 bg-bad/10 px-2.5 py-2 text-xs text-bad">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                <span>“{action.type}” is not in the Action Registry. It cannot be configured or exported — remove it or replace it with a library action.</span>
              </div>
            )}
            {def && Object.keys(def.inputs).length === 0 && (
              <p className="text-xs text-mute">This action has no settings.</p>
            )}
            {def && Object.entries(def.inputs).map(([key, input]) => {
              const value = action.config?.[key];
              const isMissing = !!input.required && (value === undefined || value === null || (typeof value === 'string' && value.trim() === ''));
              const set = (v: any) => onPatchAction(action.id, { config: { ...(action.config || {}), [key]: v } });
              return (
                <div key={key}>
                  <Field label={`${input.label}${input.required ? ' *' : ''}`} hint={isMissing ? undefined : input.placeholder}>
                    {input.type === 'select' ? (
                      <select className="field" value={value ?? ''} onChange={(e) => set(e.target.value)}>
                        <option value="">Select…</option>
                        {(input.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
                      </select>
                    ) : input.type === 'checkbox' ? (
                      <label className="flex items-center gap-2 pt-1 text-sm">
                        <input type="checkbox" checked={!!value} onChange={(e) => set(e.target.checked)} />
                        {input.label}
                      </label>
                    ) : input.type === 'number' ? (
                      <input
                        className="field"
                        type="number"
                        value={value ?? ''}
                        onChange={(e) => set(e.target.value === '' ? '' : Number(e.target.value))}
                      />
                    ) : /(prompt|body|content|text|parts|payload)/i.test(key) ? (
                      <textarea
                        className="field min-h-[64px] resize-y"
                        value={value ?? ''}
                        placeholder={input.placeholder}
                        onChange={(e) => set(e.target.value)}
                      />
                    ) : (
                      <input
                        className="field"
                        value={value ?? ''}
                        placeholder={input.placeholder}
                        onChange={(e) => set(e.target.value)}
                      />
                    )}
                  </Field>
                  {isMissing && <div className="mt-1 text-[11px] font-medium text-bad">Required — this field must be filled in.</div>}
                </div>
              );
            })}
          </div>
        )}

        {tab === 'about' && (
          <div className="space-y-3 text-xs">
            {!def && <p className="text-mute">No registry information for this action type.</p>}
            {def && (
              <>
                <p className="text-mute">{def.description}</p>
                <div className="flex flex-wrap gap-1.5">
                  <Badge>{def.category}</Badge>
                  <Badge tone={def.compatibility === 'web' ? 'good' : def.compatibility === 'shortcuts' ? 'info' : def.compatibility === 'api' ? 'warn' : def.compatibility === 'permission' ? 'warn' : 'bad'}>
                    {def.compatibility}
                  </Badge>
                </div>
                {Object.keys(def.outputs).length > 0 && (
                  <div>
                    <div className="mb-1 font-medium text-ink">Outputs</div>
                    <ul className="space-y-1">
                      {Object.entries(def.outputs).map(([k, v]) => (
                        <li key={k} className="flex gap-2">
                          <code className="shrink-0 rounded border border-line/50 bg-raised/40 px-1.5 py-0.5 text-[10px]">{`{{${k}}}`}</code>
                          <span className="text-mute">{v}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {def.alternative && (
                  <div>
                    <div className="mb-1 font-medium text-ink">Tip</div>
                    <p className="text-mute">{def.alternative}</p>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {tab === 'compat' && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-medium text-ink">Status:</span>
              {status === 'supported' && <Badge tone="good">Supported</Badge>}
              {status === 'setup' && <Badge tone="warn">Requires Setup</Badge>}
              {status === 'unsupported' && <Badge tone="bad">Unsupported</Badge>}
              {status === 'invalid' && <Badge tone="bad">Invalid Configuration</Badge>}
            </div>
            {!def && <p className="text-bad">This action type is not in the Action Registry, so it cannot run in Apple Shortcuts.</p>}
            {def?.reason && <p className="text-mute">{def.reason}</p>}
            {def?.alternative && (
              <p className="text-mute"><strong className="text-ink">Alternative:</strong> {def.alternative}</p>
            )}
            {missing.length > 0 && (
              <div className="rounded-md border border-bad/30 bg-bad/10 px-2.5 py-2 text-bad">
                Missing required configuration: {missing.join(', ')}. Fill these in the Configuration tab.
              </div>
            )}
            {status === 'supported' && (
              <p className="text-mute">This action is supported in Apple Shortcuts and fully configured.</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ========================================================================
   Action Block – individual action card used by the mobile layout
   (unchanged from the previous Studio layout).
   ======================================================================== */

interface ActionBlockProps {
  action: StudioAction;
  index: number;
  total: number;
  selected: boolean;
  dragOver: boolean;
  mobile?: boolean;
  onSelect: () => void;
  onRemove: () => void;
  onDuplicate: () => void;
  onPatch: (patch: Partial<StudioAction>) => void;
  onDragStart: (e: React.DragEvent) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDragLeave: () => void;
  onDrop: (e: React.DragEvent) => void;
  variables: any[];
  allActions: StudioAction[];
}

function ActionBlock({
  action, index, total, selected, dragOver, mobile = false, onSelect, onRemove, onDuplicate,
  onPatch, onDragStart, onDragOver, onDragLeave, onDrop, variables, allActions,
}: ActionBlockProps) {
  const def = ACTION_LIBRARY.find((a) => a.id === action.type);
  const [showProps, setShowProps] = useState(false);
  const [configValue, setConfigValue] = useState<Record<string, any>>(action.config);

  const p = mobile ? 'p-4' : 'p-3';
  const rounded = mobile ? 'rounded-2xl' : 'rounded-xl';
  const shadow = mobile ? 'shadow-md' : 'shadow-sm';

  const outputVars = variables.filter((v) => v.sourceActionId === action.id);
  const inputSuggestions = allActions
    .filter((a) => a.id !== action.id)
    .flatMap((a) => {
      const av = variables.filter((v) => v.sourceActionId === a.id);
      return av.map((v) => ({ label: `{{${v.name}}} (from ${a.name})`, value: `{{${v.name}}}` }));
    })
    .concat({ label: '{{shortcut_input}}', value: '{{shortcut_input}}' });
  void inputSuggestions;

  const configKeys = Object.keys(configValue);
  const firstConfigKey = configKeys[0];

  return (
    <div
      className={cx(
        `relative group ${rounded} border ${shadow} transition-all`,
        selected ? 'border-accent shadow-accent/20' : 'border-line bg-panel',
        dragOver ? 'border-accent/50 bg-accent/5' : '',
        !def ? 'opacity-50' : ''
      )}
      style={{ borderColor: `rgb(${def?.color || 'var(--line)'})` }}
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onClick={onSelect}
    >
      <div className="absolute top-0 right-0 z-10 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity px-2 py-1">
        <button className={cx('btn btn-ghost', mobile ? 'btn-sm' : 'btn-xs')} onClick={(e) => { e.stopPropagation(); setShowProps((s) => !s); }} title="Configure">
          <X size={mobile ? 16 : 13} />
        </button>
        <button className={cx('btn btn-ghost', mobile ? 'btn-sm' : 'btn-xs')} onClick={(e) => { e.stopPropagation(); onDuplicate(); }} title="Duplicate">
          <Copy size={mobile ? 16 : 13} />
        </button>
        <button className={cx('btn btn-ghost btn-danger', mobile ? 'btn-sm' : 'btn-xs')} onClick={(e) => { e.stopPropagation(); onRemove(); }} title="Delete">
          <Trash2 size={mobile ? 16 : 13} />
        </button>
      </div>

      {/* Drag handle */}
      <div className={cx('flex items-center gap-2 border-b border-line/70', mobile ? 'px-4 py-2.5' : 'px-3 py-2')} style={{ backgroundColor: `rgb(${def?.color || 'var(--mute)'} / 0.08)` }}>
        <span className={cx('cursor-grab active:cursor-grabbing shrink-0', mobile ? 'text-[11px]' : 'text-[9px]', 'text-mute')}>⠿</span>
        <div className="flex min-w-0 items-center gap-1">
          <span className={cx('truncate font-medium', mobile ? 'text-sm' : 'text-xs', 'text-mute')}>{action.name}</span>
          {action.compatibility && <Badge tone={action.compatibility === 'web' ? 'good' : action.compatibility === 'shortcuts' ? 'info' : action.compatibility === 'api' ? 'warn' : 'bad'}>{action.compatibility}</Badge>}
        </div>
        <span className={cx('ml-auto', mobile ? 'text-[11px]' : 'text-[9px]', 'text-mute')}>{index + 1} / {total}</span>
      </div>

      <div className={p}>
        {/* Configuration - collapsed by default, expanded when selected or showProps */}
        {(selected || showProps) && (
          <div className="space-y-2.5">
            {configKeys.map((key) => {
              const defInput = def?.inputs?.[key];
              const value = configValue[key];
              return (
                <Field key={key} label={defInput?.label || key} hint={defInput?.placeholder}>
                  <input
                    className={cx('field', mobile ? 'text-base' : 'text-sm')}
                    value={value ?? ''}
                    onChange={(e) => { setConfigValue({ ...configValue, [key]: e.target.value }); onPatch({ config: { ...configValue, [key]: e.target.value } }); }}
                  />
                </Field>
              );
            })}
            {outputVars.length > 0 && (
              <div className="pt-1 border-t border-line/50">
                <span className="text-[10px] font-medium text-mute mb-1 block">Outputs</span>
                <div className="flex flex-wrap gap-1.5">
                  {outputVars.map((v) => (
                    <span key={v.id} className="rounded border border-line/50 bg-raised/30 px-2 py-1 text-[10px] text-mute">{'{'}{v.name}{'}'}</span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Quick inline edit for the main config field */}
        {!showProps && !selected && firstConfigKey && configKeys.length === 1 && (
          <div className="pt-2">
            <input
              className={cx('w-full', mobile ? 'text-base' : 'text-sm', mobile ? 'text-mute' : 'text-mute italic')}
              value={configValue[firstConfigKey] || ''}
              placeholder={def?.inputs?.[firstConfigKey]?.placeholder || 'Configure…'}
              onClick={(e) => { e.stopPropagation(); setShowProps(true); }}
              onChange={(e) => { setConfigValue({ ...configValue, [firstConfigKey]: e.target.value }); onPatch({ config: { ...configValue, [firstConfigKey]: e.target.value } }); }}
            />
          </div>
        )}
      </div>

      {/* Bottom bar (normal flow so content never gets covered) */}
      <div className={cx('border-t border-line/40 flex items-center justify-between', mobile ? 'px-4 py-2' : 'px-3 py-1.5')}>
        <span className={cx('min-w-0 truncate text-mute', mobile ? 'text-[11px]' : 'text-[9px]')}>{def?.description || 'No description'}</span>
        <div className="flex shrink-0 gap-1">
          <button className={cx('btn btn-ghost', mobile ? 'btn-sm' : 'btn-xs')} onClick={(e) => { e.stopPropagation(); setShowProps((s) => !s); }}>{showProps ? 'Hide' : 'Config'}</button>
          <button className={cx('btn btn-ghost', mobile ? 'btn-sm' : 'btn-xs')} onClick={(e) => { e.stopPropagation(); onDuplicate(); }} title="Duplicate">
            <Copy size={mobile ? 14 : 11} />
          </button>
          <button className={cx('btn btn-ghost btn-danger', mobile ? 'btn-sm' : 'btn-xs')} onClick={(e) => { e.stopPropagation(); onRemove(); }} title="Delete">
            <Trash2 size={mobile ? 14 : 11} />
          </button>
        </div>
      </div>
    </div>
  );
}
