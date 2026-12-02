import { useEffect, useMemo } from 'react';
import { ArrowDown, ArrowUp, LayoutGrid, RotateCcw } from 'lucide-react';
import { useApp } from '../context/app';
import { db, defaultWidgets } from '../lib/db';
import { useDbVersion } from '../lib/hooks';
import type { WidgetConfig, WidgetSize, WidgetType } from '../lib/types';
import { WIDGET_META, WidgetBoard } from '../components/widgets/WidgetBoard';
import { Badge, PageHeader, Panel, Segmented, Switch } from '../components/ui';
import { cx } from '../lib/utils';

const TYPES = Object.keys(WIDGET_META) as WidgetType[];

function sizeLabel(s: WidgetSize) {
  return s === 'sm' ? 'Small' : s === 'md' ? 'Medium' : 'Large';
}

export default function Widgets() {
  const { toast } = useApp();
  const version = useDbVersion();

  useEffect(() => {
    const seen = new Set<WidgetType>();
    const keep: WidgetConfig[] = [];
    for (const w of db.widgets) {
      if (WIDGET_META[w.type] && !seen.has(w.type)) {
        seen.add(w.type);
        keep.push(w);
      }
    }
    let changed = keep.length !== db.widgets.length;
    let order = Math.max(-1, ...keep.map((w) => w.order)) + 1;
    for (const type of TYPES) {
      if (seen.has(type)) continue;
      keep.push({ id: `w-${type}`, type, size: 'md', visible: false, order: order++ });
      changed = true;
    }
    if (changed) {
      db.data.widgets = keep;
      db.save();
    }
  }, []);

  const configs = useMemo(() => {
    void version;
    return [...db.widgets].filter((w) => WIDGET_META[w.type]).sort((a, b) => a.order - b.order);
  }, [version]);
  const byType = useMemo(() => new Map(configs.map((c) => [c.type, c])), [configs]);
  const visible = configs.filter((c) => c.visible).length;

  const ensure = (type: WidgetType): WidgetConfig => {
    const existing = db.widgets.find((w) => w.type === type);
    if (existing) return existing;
    const doc: WidgetConfig = { id: `w-${type}`, type, size: 'md', visible: false, order: Math.max(-1, ...db.widgets.map((w) => w.order)) + 1 };
    db.data.widgets.push(doc);
    db.save();
    return doc;
  };

  const toggle = (type: WidgetType, on: boolean) => {
    const c = ensure(type);
    db.update('widgets', c.id, { visible: on });
    db.log('widget.toggle', `${on ? 'Added' : 'Removed'} widget \"${WIDGET_META[type].label}\"`);
  };

  const resize = (type: WidgetType, size: WidgetSize) => {
    const c = ensure(type);
    db.update('widgets', c.id, { size });
  };

  const move = (type: WidgetType, dir: -1 | 1) => {
    const list = [...configs];
    const i = list.findIndex((c) => c.type === type);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    const a = list[i], b = list[j];
    db.data.widgets = db.widgets.map((w) => {
      if (w.id === a.id) return { ...w, order: b.order };
      if (w.id === b.id) return { ...w, order: a.order };
      return w;
    });
    // Normalize to avoid duplicate order values after swaps.
    const sorted = [...db.data.widgets].sort((x, y) => x.order - y.order);
    sorted.forEach((w, idx) => { w.order = idx; });
    db.save();
  };

  const reset = () => {
    db.data.widgets = defaultWidgets();
    db.save();
    db.log('widget.reset', 'Reset the widget board to the default layout');
    toast('Widget board reset');
  };

  return (
    <>
      <PageHeader title="Widget Builder" crumbs={[{ label: 'Personal tools' }, { label: 'Widget Builder' }]}
        subtitle="Choose what appears on your dashboard, resize cards and change their order. Layout is saved in this browser."
        actions={<button className="btn" onClick={reset}><RotateCcw size={15} /> Reset defaults</button>} />

      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-info/30 bg-info/10 px-3.5 py-2.5 text-sm text-info">
        <LayoutGrid size={15} /> {visible} of {TYPES.length} widgets visible. The board is rendered on the Dashboard and updates instantly.
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <Panel title="Widgets" action={<Badge tone="accent">{visible} visible</Badge>} flush>
          <ul className="divide-y divide-line/60">
            {TYPES.map((type, idx) => {
              const meta = WIDGET_META[type];
              const Icon = meta.icon;
              const c = byType.get(type);
              const on = !!c?.visible;
              return (
                <li key={type} className={cx('px-4 py-3', !on && 'opacity-70')}>
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line bg-raised/50 text-accent"><Icon size={15} /></span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium">{meta.label}</span>
                        {on && <Badge tone="good">on dashboard</Badge>}
                      </div>
                      <p className="mt-0.5 text-xs text-mute">{meta.description}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <Segmented value={c?.size || 'md'} onChange={(s) => resize(type, s)} items={(['sm', 'md', 'lg'] as WidgetSize[]).map((s) => ({ id: s, label: sizeLabel(s) }))} />
                        <div className="ml-auto flex items-center gap-1">
                          <button className="btn btn-ghost btn-sm" onClick={() => move(type, -1)} disabled={idx === 0} aria-label="Move up"><ArrowUp size={13} /></button>
                          <button className="btn btn-ghost btn-sm" onClick={() => move(type, 1)} disabled={idx === TYPES.length - 1} aria-label="Move down"><ArrowDown size={13} /></button>
                          <Switch checked={on} onChange={(v) => toggle(type, v)} label={`Show ${meta.label}`} />
                        </div>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Live preview</h2>
            <span className="text-xs text-mute">This is the same board the Dashboard renders.</span>
          </div>
          <WidgetBoard preview />
        </div>
      </div>
    </>
  );
}
