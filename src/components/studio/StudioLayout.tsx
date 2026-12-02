import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Undo, Redo, Plus, Save, Check, Download, Share2, Menu as MenuIcon, Sparkles, X, CornerDownLeft, HardDrive, Bot, Layout, List, Save as SaveIcon, Download as DownloadIcon, Trash2, Copy as CopyIconL } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../../lib/api';
import { db } from '../../lib/db';
import type { Shortcut } from '../../lib/types';
import {
  type StudioAction,
  type StudioState,
  blankStudioState,
  addAction,
  removeAction,
  duplicateAction,
  moveAction,
  patchAction,
  redo,
  setWorkflowDescription,
  setWorkflowName,
  undo,
} from '../../lib/studio';
import { ACTION_LIBRARY, ActionDef } from '../../lib/studio';
import { cx } from '../../lib/utils';
import { Badge, Confirm, Field, Loading, Menu, Modal, PageHeader, Panel, Spinner } from '../ui';
import { AIChatPanel } from './AIChatPanel';
import { ActionLibrary } from './ActionLibrary';

export interface StudioLayoutProps {
  initialState: StudioState;
  onSave: (workflow: any) => void;
  onExport: (workflow: any) => void;
}

export function StudioLayout({ initialState, onSave, onExport }: StudioLayoutProps) {
  const nav = useNavigate();
  const [state, setState] = useState<StudioState>(initialState);
  const [showActionLibrary, setShowActionLibrary] = useState(false);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<StudioAction | null>(null);
  const [mobileTab, setMobileTab] = useState<'canvas' | 'ai'>('canvas');
  const [isMobile, setIsMobile] = useState(false);

  const { workflow } = state;
  const actionCount = workflow.actions.length;

  useEffect(() => {
    setIsMobile(window.innerWidth < 768);
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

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
    setShowActionLibrary(false);
  }, []);

  const handleRemoveAction = useCallback((actionId: string) => {
    setState((s) => removeAction(s, actionId));
  }, []);

  const handleDuplicateAction = useCallback((actionId: string) => {
    setState((s) => duplicateAction(s, actionId));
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

  const handleSave = useCallback(() => {
    onSave(state.workflow);
  }, [state.workflow, onSave]);

  const handleExport = useCallback(() => {
    onExport(state.workflow);
  }, [state.workflow, onExport]);

  const handleDeleteConfirm = useCallback(async () => {
    if (!deleteConfirm) return;
    setState((s) => removeAction(s, deleteConfirm.id));
    setDeleteConfirm(null);
  }, [deleteConfirm]);

  const canUndo = state.historyIndex > 0;
  const canRedo = state.historyIndex < state.history.length - 1;

  if (isMobile) {
    return (
      <div className="flex flex-col h-screen overflow-hidden bg-bg safe-top safe-bottom">
        {/* Mobile Top Bar */}
        <header className="flex items-center justify-between gap-2 border-b border-line/70 bg-panel/95 backdrop-blur-md px-2 py-2 z-20">
          <button className="btn btn-ghost btn-sm" onClick={() => nav('/shortcuts', { replace: true })} title="Back">
            <X size={16} />
          </button>
          <div className="flex-1 flex items-center gap-2">
            <HardDrive size={16} className="text-mute" />
            <span className="text-xs font-semibold text-ink truncate">{workflow.name}</span>
          </div>
          <div className="flex items-center gap-1">
            <button className="btn btn-ghost btn-sm" onClick={handleSave} title="Save">
              <SaveIcon size={14} />
            </button>
          </div>
        </header>

        {/* Mobile Tab Selector */}
        <div className="border-b border-line/60 bg-panel/80 px-2 py-1 z-10">
          <div className="flex gap-1">
            <button
              className={cx('flex-1 py-2 text-xs font-medium rounded-md transition', mobileTab === 'canvas' ? 'bg-accent text-accent-ink' : 'bg-raised/50 text-mute')}
              onClick={() => setMobileTab('canvas')}
            >
              <Layout size={14} className="mr-1" /> Canvas
            </button>
            <button
              className={cx('flex-1 py-2 text-xs font-medium rounded-md transition', mobileTab === 'ai' ? 'bg-accent text-accent-ink' : 'bg-raised/50 text-mute')}
              onClick={() => setMobileTab('ai')}
            >
              <Bot size={14} className="mr-1" /> AI
            </button>
          </div>
        </div>

        {/* Mobile Content */}
        <div className="flex-1 overflow-hidden relative">
          {mobileTab === 'canvas' ? (
            <div className="h-full overflow-y-auto px-1 py-0.5 bg-bg relative">
              <div className="absolute inset-0 pointer-events-none" style={{
                backgroundImage: `radial-gradient(rgb(var(--line) / 0.15) 1px, transparent 1px), linear-gradient(rgb(var(--line) / 0.1) 1px, transparent 1px), linear-gradient(90deg, rgb(var(--line) / 0.1) 1px, transparent 1px)`,
                backgroundSize: '20px 20px',
              }} />
              <div className="space-y-2 px-1">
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
                    onSelect={() => setState((s) => ({ ...s, selectedActionId: action.id }))}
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
              onGenerate={(actions) => {
                setState((s) => {
                  let ns = s;
                  for (const a of actions) ns = addAction(ns, a);
                  return ns;
                });
                setMobileTab('canvas');
              }}
            />
          )}
        </div>

        {/* Mobile Bottom Navigation */}
        <nav className="border-t border-line/70 bg-panel/95 backdrop-blur-md px-2 py-1 z-30 safe-bottom">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <button className="flex items-center gap-1 text-[11px] text-mute" onClick={handleUndo} disabled={!canUndo}>
                <Undo size={13} /> Undo
              </button>
              <button className="flex items-center gap-1 text-[11px] text-mute" onClick={handleRedo} disabled={!canRedo}>
                <Redo size={13} /> Redo
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button className="flex items-center gap-1 text-[11px] font-medium text-accent" onClick={() => setShowActionLibrary(true)}>
                <Plus size={13} /> Add
              </button>
              <button className="flex items-center gap-1 text-[11px] font-medium text-accent" onClick={handleExport}>
                <DownloadIcon size={13} /> Export
              </button>
            </div>
          </div>
        </nav>
      </div>
    );
  }

  /* Desktop Layout */
  return (
    <div className="flex flex-col h-full">
      {/* Top Navigation */}
      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-line/70 bg-panel/90 backdrop-blur px-4 py-2.5 sm:px-6 safe-top">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1.5 rounded-lg border border-line bg-raised px-2 py-1">
            <HardDrive size={16} className="text-mute" />
            <span className="text-xs font-semibold text-ink">iPhone Smart Hub</span>
          </div>
          <span className="text-xs font-medium text-mute truncate max-w-xs">{workflow.name}</span>
        </div>

        <div className="flex items-center gap-2">
          <button className="btn btn-sm" disabled={!canUndo} onClick={handleUndo} title="Undo"><Undo size={15} /></button>
          <button className="btn btn-sm" disabled={!canRedo} onClick={handleRedo} title="Redo"><Redo size={15} /></button>
          <button className="btn btn-primary btn-sm" onClick={() => setShowActionLibrary(true)} title="Add Action">
            <Plus size={15} /> Add Action
          </button>
          <button className="btn btn-sm" onClick={handleSave} title="Save"><Save size={15} /> Save</button>
          <button className="btn btn-sm" onClick={() => {}} title="Validate"><Check size={15} /></button>
          <button className="btn btn-sm" onClick={handleExport} title="Export / Download"><Download size={15} /> Export</button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Left: AI Assistant Panel */}
        <aside className="flex flex-col min-w-[320px] max-w-[420px] border-r border-line/70 bg-panel/80 flex-shrink-0 h-[calc(100vh-4.5rem)] overflow-y-auto">
          <AIChatPanel
            workflow={workflow}
            onGenerate={(actions) => {
              setState((s) => {
                let ns = s;
                for (const a of actions) ns = addAction(ns, a);
                return ns;
              });
            }}
          />
        </aside>

        {/* Right: Workflow Canvas */}
        <div className="flex-1 flex flex-col min-w-0 bg-bg relative">
          <div className="absolute inset-0 pointer-events-none" style={{
            backgroundImage: `radial-gradient(rgb(var(--line) / 0.15) 1px, transparent 1px)`,
            backgroundSize: '24px 24px',
          }} />
          <div className="absolute inset-0 pointer-events-none" style={{
            backgroundImage: `linear-gradient(rgb(var(--line) / 0.1) 1px, transparent 1px), linear-gradient(90deg, rgb(var(--line) / 0.1) 1px, transparent 1px)`,
            backgroundSize: '24px 24px',
          }} />

          <div className="flex-1 overflow-y-auto p-6">
            <div className="max-w-3xl mx-auto">
              {/* Workflow header */}
              <div className="mb-6 flex items-center justify-between gap-3">
                <div>
                  <input
                    className="text-xl font-semibold text-ink bg-transparent border-none focus:ring-0 w-full"
                    value={workflow.name}
                    onChange={(e) => handleSetName(e.target.value)}
                    placeholder="Shortcut name"
                  />
                  <textarea
                    className="mt-1 w-full text-sm text-mute bg-transparent border-none focus:ring-0 resize-y"
                    value={workflow.description}
                    onChange={(e) => handleSetDescription(e.target.value)}
                    placeholder="Describe what this Shortcut does…"
                    rows={2}
                  />
                </div>
                <div className="flex items-center gap-1.5 text-xs text-mute">
                  <Badge>{actionCount} action{actionCount !== 1 ? 's' : ''}</Badge>
                  <span className="flex items-center gap-1">
                    <Sparkles size={12} className="text-accent" />
                    <span>AI-assisted</span>
                  </span>
                </div>
              </div>

              {workflow.actions.length === 0 && (
                <div className="flex flex-col items-center justify-center py-24 text-center">
                  <div className="rounded-full border border-line/50 bg-raised/30 p-4 text-mute">
                    <CornerDownLeft size={32} />
                  </div>
                  <h3 className="mt-4 text-sm font-medium text-ink">No actions yet</h3>
                  <p className="text-xs text-mute max-w-xs">
                    Add actions from the left AI panel or click “Add Action” to build your Shortcut visually.
                  </p>
                  <button className="mt-4 btn btn-primary" onClick={() => setShowActionLibrary(true)}>
                    <Plus size={15} /> Add first action
                  </button>
                </div>
              )}

              <div className="space-y-3" id="workflow-canvas">
                {workflow.actions.map((action, index) => (
                  <ActionBlock
                    key={action.id}
                    action={action}
                    index={index}
                    total={workflow.actions.length}
                    selected={state.selectedActionId === action.id}
                    dragOver={dragOverIndex === index}
                    onSelect={() => setState((s) => ({ ...s, selectedActionId: action.id }))}
                    onRemove={() => setDeleteConfirm(action)}
                    onDuplicate={() => handleDuplicateAction(action.id)}
                    onPatch={(patch) => handlePatchAction(action.id, patch)}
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
                      if (draggedId && draggedId !== action.id) {
                        const currentIndex = workflow.actions.findIndex((a) => a.id === action.id);
                        handleMoveAction(draggedId, currentIndex);
                      }
                      setDragOverIndex(null);
                    }}
                    variables={state.workflow.variables}
                    allActions={workflow.actions}
                  />
                ))}
              </div>

              <div className="pt-4 flex justify-end">
                <button className="btn btn-primary" onClick={() => setShowActionLibrary(true)}>
                  <Plus size={15} /> Add Action
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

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
    </div>
  );
}

function canUndo(s: StudioState): boolean {
  return s.historyIndex > 0;
}
function canRedo(s: StudioState): boolean {
  return s.historyIndex < s.history.length - 1;
}

/* ========================================================================
   Action Block – individual action card in the workflow canvas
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
          <CopyIconL size={mobile ? 16 : 13} />
        </button>
        <button className={cx('btn btn-ghost btn-danger', mobile ? 'btn-sm' : 'btn-xs')} onClick={(e) => { e.stopPropagation(); onRemove(); }} title="Delete">
          <Trash2 size={mobile ? 16 : 13} />
        </button>
      </div>

      {/* Drag handle */}
      <div className={cx('flex items-center gap-2 border-b border-line/70', mobile ? 'px-4 py-2.5' : 'px-3 py-2')} style={{ backgroundColor: `rgb(${def?.color || 'var(--mute)'} / 0.08)` }}>
        <span className={cx('cursor-grab active:cursor-grabbing', mobile ? 'text-[11px]' : 'text-[9px]', 'text-mute')}>⠿</span>
        <div className="flex items-center gap-1">
          <span className={cx('font-medium', mobile ? 'text-sm' : 'text-xs', def ? `text-${def.color.split(' ')[0]}` : 'text-mute')}>{action.name}</span>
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
                    onChange={(e) => onPatch({ config: { ...configValue, [key]: e.target.value } })}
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
              onChange={(e) => onPatch({ config: { ...configValue, [firstConfigKey]: e.target.value } })}
            />
          </div>
        )}
      </div>

      {/* Bottom bar (normal flow so content never gets covered) */}
      <div className={cx('border-t border-line/40 flex items-center justify-between', mobile ? 'px-4 py-2' : 'px-3 py-1.5')}>
        <span className={cx('text-mute', mobile ? 'text-[11px]' : 'text-[9px]')}>{def?.description || 'No description'}</span>
        <div className="flex gap-1">
          <button className={cx('btn btn-ghost', mobile ? 'btn-sm' : 'btn-xs')} onClick={(e) => { e.stopPropagation(); setShowProps((s) => !s); }}>{showProps ? 'Hide' : 'Config'}</button>
          <button className={cx('btn btn-ghost', mobile ? 'btn-sm' : 'btn-xs')} onClick={(e) => { e.stopPropagation(); onDuplicate(); }} title="Duplicate">
            <CopyIconL size={mobile ? 14 : 11} />
          </button>
          <button className={cx('btn btn-ghost btn-danger', mobile ? 'btn-sm' : 'btn-xs')} onClick={(e) => { e.stopPropagation(); onRemove(); }} title="Delete">
            <Trash2 size={mobile ? 14 : 11} />
          </button>
        </div>
      </div>
    </div>
  );
}

function CopyIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  );
}
function TrashIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="3 6 5 6 21 6" /><path d="M19 6v14c0 1.1-0.9 2-2 2H7c-1.1 0-2-0.9-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  );
}
