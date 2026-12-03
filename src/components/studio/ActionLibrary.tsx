import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Search, X } from 'lucide-react';
import type { ActionDef, StudioAction } from '../../lib/studio';
import { createActionFromDef, ACTION_LIBRARY } from '../../lib/studio';
import { Field, Modal } from '../ui';
import { cx } from '../../lib/utils';

interface ActionLibraryProps {
  open: boolean;
  onClose: () => void;
  onAdd: (action: StudioAction) => void;
}

const CATEGORY_LABELS: Record<string, string> = {
  input: 'Input',
  text: 'Text',
  application: 'Application',
  music: 'Music',
  system: 'System',
  logic: 'Logic',
  ai: 'AI',
  network: 'Network',
  messaging: 'Messaging',
};

export function ActionLibrary({ open, onClose, onAdd }: ActionLibraryProps) {
  const [q, setQ] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const filtered = useMemo(() => {
    const cat = selectedCategory === 'all' ? undefined : selectedCategory as any;
    return ACTION_LIBRARY.filter((a) => {
      const matchCat = !cat || a.category === cat;
      const matchQ = !q || a.name.toLowerCase().includes(q.toLowerCase()) || a.description.toLowerCase().includes(q.toLowerCase());
      return matchCat && matchQ;
    });
  }, [q, selectedCategory]);

  const categories = useMemo(() => [
    { id: 'all', label: 'All Actions' },
    ...Object.entries(CATEGORY_LABELS).map(([id, label]) => ({ id, label })),
  ], []);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add Action"
      wide
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancel</button>
        </>
      }
    >
      <div className="flex flex-col h-[600px]">
        <div className="flex flex-wrap items-center gap-2 border-b border-line/70 px-4 py-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-mute" />
            <input
              className="field pl-8 text-sm"
              placeholder="Search actions…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <div className="flex-1 overflow-x-auto px-2 no-scrollbar">
            <div className="flex gap-1">
              {categories.map((c) => (
                <button
                  key={c.id}
                  className={cx(
                    'rounded-full border px-3 py-1.5 text-xs whitespace-nowrap transition',
                    selectedCategory === c.id
                      ? 'border-accent bg-accent/10 text-accent-ink'
                      : 'border-line/50 text-mute hover:border-accent/50'
                  )}
                  onClick={() => setSelectedCategory(c.id)}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center text-mute text-sm">
              <X size={24} className="mb-2 opacity-30" />
              <p>No actions match your search.</p>
            </div>
          ) : (
            <div className="grid gap-2">
              {filtered.map((def) => (
                <ActionLibraryItem
                  key={def.id}
                  def={def}
                  onAdd={onAdd}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

/* ========================================================================
   ActionLibraryPanel — sidebar column variant (desktop builder layout).
   Grouped by category with counts, expand/collapse, search, click or drag
   to add. Only actions defined in ACTION_LIBRARY (the Action Registry)
   can be added.
   ======================================================================== */

export function ActionLibraryPanel({ onAdd }: { onAdd: (action: StudioAction) => void }) {
  const [q, setQ] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const groups = useMemo(() => {
    const query = q.trim().toLowerCase();
    return Object.entries(CATEGORY_LABELS)
      .map(([id, label]) => {
        const all = ACTION_LIBRARY.filter((a) => a.category === id);
        const items = query
          ? all.filter((a) => a.name.toLowerCase().includes(query) || a.description.toLowerCase().includes(query))
          : all;
        return { id, label, count: all.length, items };
      })
      .filter((g) => g.items.length > 0);
  }, [q]);

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-line/70 px-3 py-2.5">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-sm font-semibold text-ink">Action Library</span>
          <span className="text-[10px] text-mute">{ACTION_LIBRARY.length} actions</span>
        </div>
        <div className="relative">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-mute" />
          <input
            className="field pl-8 text-sm"
            placeholder="Search actions…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-2">
        {groups.length === 0 && (
          <div className="py-10 text-center text-xs text-mute">No actions match your search.</div>
        )}
        {groups.map((g) => {
          const isCollapsed = !!collapsed[g.id] && !q.trim();
          return (
            <div key={g.id} className="mb-1">
              <button
                className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left hover:bg-raised/50"
                onClick={() => setCollapsed((c) => ({ ...c, [g.id]: !c[g.id] }))}
              >
                {isCollapsed ? <ChevronRight size={13} className="text-mute" /> : <ChevronDown size={13} className="text-mute" />}
                <span className="flex-1 text-xs font-semibold text-ink">{g.label}</span>
                <span className="text-[10px] text-mute">{g.count}</span>
              </button>
              {!isCollapsed && (
                <div className="space-y-1.5 px-1 pb-1">
                  {g.items.map((def) => (
                    <div
                      key={def.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('application/x-studio-action-def', def.id);
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                      title="Click or drag into the canvas to add"
                    >
                      <ActionLibraryItem def={def} onAdd={onAdd} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface ActionLibraryItemProps {
  def: ActionDef;
  onAdd: (action: StudioAction) => void;
}

function ActionLibraryItem({ def, onAdd }: ActionLibraryItemProps) {
  return (
    <div
      className="group rounded-lg border border-line/70 bg-raised/40 p-3 hover:border-accent/50 hover:bg-accent/5 transition cursor-pointer"
      onClick={() => onAdd(createActionFromDef(def))}
    >
      <div className="flex items-start justify-between gap-3 mb-2">
        <div className="flex items-center gap-2">
          <div className={cx('rounded p-1.5', `bg-${def.color.split(' ')[0]}/10 text-${def.color.split(' ')[0]}`)}>
            <span aria-hidden>{def.icon === 'Smartphone' ? '📱' : def.icon === 'TextCursor' ? '⌨️' : def.icon === 'Clipboard' ? '📋' : def.icon === 'Clock' ? '🕒' : def.icon === 'MapPin' ? '📍' : def.icon === 'Type' ? '📝' : def.icon === 'Merge' ? '🔗' : def.icon === 'Scissors' ? '✂️' : def.icon === 'Edit' ? '✏️' : def.icon === 'Mic' ? '🔊' : def.icon === 'Layout' ? '📱' : def.icon === 'LinkExternal' ? '🔗' : def.icon === 'Compass' ? '🧭' : def.icon === 'Music' ? '🎵' : def.icon === 'Play' ? '▶️' : def.icon === 'Pause' ? '⏸️' : def.icon === 'SkipForward' ? '⏭️' : def.icon === 'SkipBack' ? '⏮️' : def.icon === 'ListMusic' ? '📋' : def.icon === 'Battery' ? '🔋' : def.icon === 'Sun' ? '☀️' : def.icon === 'Volume2' ? '🔊' : def.icon === 'Moon' ? '🌙' : def.icon === 'BatteryLow' ? '🪫' : def.icon === 'GitBranch' ? '🌿' : def.icon === 'RefreshCw' ? '🔄' : def.icon === 'Layers' ? '📑' : def.icon === 'Timer' ? '⏱️' : def.icon === 'Save' ? '💾' : def.icon === 'Database' ? '🗄️' : def.icon === 'Sparkles' ? '✨' : def.icon === 'LayoutList' ? '📋' : def.icon === 'Languages' ? '🌐' : def.icon === 'Search' ? '🔍' : def.icon === 'PenTool' ? '🖊️' : def.icon === 'Globe' ? '🌐' : def.icon === 'Inbox' ? '📥' : def.icon === 'MessageCircle' ? '💬' : def.icon === 'Edit3' ? '✏️' : def.icon === 'FileText' ? '📄' : '📦'}</span>
          </div>
          <div>
            <div className="text-sm font-semibold text-ink">{def.name}</div>
            <div className="text-[10px] text-mute">{def.category.toUpperCase()}</div>
          </div>
        </div>
        <div className="rounded border border-line/50 bg-raised/30 px-2 py-0.5 text-[9px] text-mute">
          {def.compatibility === 'web' ? 'Web' : def.compatibility === 'shortcuts' ? 'Shortcuts' : def.compatibility === 'api' ? 'API' : def.compatibility === 'permission' ? 'Permission' : 'Unsupported'}
        </div>
      </div>
      <div className="text-xs text-mute line-clamp-2">{def.description}</div>
      {Object.keys(def.inputs || {}).length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {Object.entries(def.inputs as Record<string, any>).map(([key, inputDef]) => (
            <span key={key} className="rounded border border-line/50 bg-raised/20 px-2 py-0.5 text-[10px] text-mute">{inputDef.label || key}</span>
          ))}
        </div>
      )}
    </div>
  );
}
