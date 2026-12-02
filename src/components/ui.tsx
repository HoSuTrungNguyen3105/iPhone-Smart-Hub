import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ChevronRight, Loader2, X, MoreHorizontal, FlaskConical } from 'lucide-react';
import { cx } from '../lib/utils';
import { SUPPORT } from '../lib/catalog';
import type { SupportLevel } from '../lib/types';

const TONES: Record<string, string> = {
  good: 'border-good/30 bg-good/10 text-good',
  warn: 'border-warn/30 bg-warn/10 text-warn',
  bad: 'border-bad/30 bg-bad/10 text-bad',
  info: 'border-info/30 bg-info/10 text-info',
  accent: 'border-accent/30 bg-accent/10 text-accent',
  mute: 'border-line bg-raised text-mute',
};
export function Badge({ tone = 'mute', children, title, className }: { tone?: string; children: ReactNode; title?: string; className?: string }) {
  return (
    <span title={title} className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded border px-1.5 py-0.5 text-[11px] font-medium leading-none', TONES[tone] || TONES.mute, className)}>
      {children}
    </span>
  );
}
export const DemoTag = ({ label = 'DEMO' }: { label?: string }) => (
  <Badge tone="warn" title="Sample data shipped with the app, not your real data">
    <FlaskConical size={10} /> {label}
  </Badge>
);
export const SupportBadge = ({ level, short }: { level?: SupportLevel; short?: boolean }) => {
  if (!level) return null;
  const s = SUPPORT[level];
  return <Badge tone={s.tone} title={s.hint}>{short ? s.short : s.label}</Badge>;
};
const STATUS_TONE: Record<string, string> = { success: 'good', active: 'good', connected: 'good', failed: 'bad', error: 'bad', running: 'info', draft: 'mute', inactive: 'mute', archived: 'mute', untested: 'mute', live: 'accent', simulated: 'mute', 'needs-device': 'info', skipped: 'warn' };
export const StatusBadge = ({ status }: { status: string }) => <Badge tone={STATUS_TONE[status] || 'mute'}>{status}</Badge>;

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cx('animate-spin', className)} size={16} />;
}
export function Loading({ label = 'Loading…' }: { label?: string }) {
  return <div className="flex items-center justify-center gap-2 py-16 text-sm text-mute"><Spinner /> {label}</div>;
}
export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-lg border border-bad/30 bg-bad/10 p-4 text-sm text-bad">
      {message}
      {onRetry && <button className="btn btn-sm ml-3" onClick={onRetry}>Retry</button>}
    </div>
  );
}
export function Empty({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
      {icon && <div className="text-mute">{icon}</div>}
      <div className="font-medium">{title}</div>
      {children && <div className="max-w-md text-sm text-mute">{children}</div>}
    </div>
  );
}

export function PageHeader({ title, crumbs, actions, subtitle }: { title: string; crumbs: { label: string; to?: string }[]; actions?: ReactNode; subtitle?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <nav className="mb-1.5 flex items-center gap-1 text-xs text-mute" aria-label="Breadcrumb">
          {crumbs.map((c, i) => (
            <span key={i} className="flex items-center gap-1">
              {i > 0 && <ChevronRight size={12} />}
              {c.to ? <Link className="hover:text-ink" to={c.to}>{c.label}</Link> : <span className={i === crumbs.length - 1 ? 'text-ink/80' : ''}>{c.label}</span>}
            </span>
          ))}
        </nav>
        <h1 className="truncate text-xl font-semibold tracking-tight md:text-2xl">{title}</h1>
        {subtitle && <div className="mt-1 text-sm text-mute">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Panel({ title, action, children, className, flush }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cx('glass rounded-xl', className)}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-3 border-b border-line/70 px-4 py-3">
          <h2 className="text-sm font-semibold">{title}</h2>
          {action}
        </header>
      )}
      <div className={flush ? '' : 'p-4'}>{children}</div>
    </section>
  );
}

export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-4 animate-fade-in" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" className={cx('glass flex max-h-[92dvh] w-full animate-pop flex-col rounded-t-2xl bg-panel sm:rounded-xl', wide ? 'sm:max-w-2xl' : 'sm:max-w-md')}>
        <header className="flex items-center justify-between border-b border-line px-4 py-3">
          <h3 className="font-semibold">{title}</h3>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </header>
        <div className="overflow-y-auto p-4">{children}</div>
        {footer && <footer className="flex justify-end gap-2 border-t border-line px-4 py-3 safe-bottom">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

export function Confirm({ open, title, message, confirmLabel = 'Delete', danger = true, onCancel, onConfirm }: { open: boolean; title: string; message: ReactNode; confirmLabel?: string; danger?: boolean; onCancel: () => void; onConfirm: () => void | Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={open} onClose={onCancel} title={title}
      footer={<>
        <button className="btn" onClick={onCancel}>Cancel</button>
        <button className={cx('btn', danger ? 'btn-danger' : 'btn-primary')} disabled={busy} onClick={async () => { setBusy(true); try { await onConfirm(); } finally { setBusy(false); } }}>{busy && <Spinner />}{confirmLabel}</button>
      </>}>
      <div className="text-sm text-mute">{message}</div>
    </Modal>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { id: T; label: ReactNode }[] }) {
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-line">
      {items.map((i) => (
        <button key={i.id} role="tab" aria-selected={value === i.id} onClick={() => onChange(i.id)}
          className={cx('relative whitespace-nowrap px-3 py-2.5 text-sm transition', value === i.id ? 'text-ink' : 'text-mute hover:text-ink')}>
          {i.label}
          {value === i.id && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded bg-accent" />}
        </button>
      ))}
    </div>
  );
}

export function Segmented<T extends string | number>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { id: T; label: string }[] }) {
  return (
    <div className="inline-flex rounded-md border border-line bg-raised/60 p-0.5">
      {items.map((i) => (
        <button key={String(i.id)} onClick={() => onChange(i.id)} className={cx('rounded px-2.5 py-1 text-xs font-medium transition', value === i.id ? 'bg-accent text-accent-ink' : 'text-mute hover:text-ink')}>{i.label}</button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
      className={cx('relative h-6 w-10 shrink-0 rounded-full border transition', checked ? 'border-accent bg-accent' : 'border-line bg-raised')}>
      <span className={cx('absolute top-0.5 h-4.5 w-4.5 rounded-full bg-white shadow transition-all', checked ? 'left-[18px]' : 'left-0.5')} style={{ width: 18, height: 18 }} />
    </button>
  );
}

export interface MenuItem { label: string; icon?: ReactNode; onClick: () => void; danger?: boolean; hidden?: boolean }
export function Menu({ items, trigger }: { items: MenuItem[]; trigger?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const fn = (e: MouseEvent | TouchEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', fn); document.addEventListener('touchstart', fn); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', fn); document.removeEventListener('touchstart', fn); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div className="relative inline-block" ref={ref}>
      <button className="btn btn-ghost btn-sm" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} aria-label="More actions">{trigger ?? <MoreHorizontal size={16} />}</button>
      {open && (
        <div role="menu" className="absolute right-0 z-40 mt-1 min-w-44 animate-pop overflow-hidden rounded-lg border border-line bg-panel py-1 shadow-2xl">
          {items.filter((i) => !i.hidden).map((i) => (
            <button key={i.label} role="menuitem" onClick={() => { setOpen(false); i.onClick(); }}
              className={cx('flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-line/50', i.danger && 'text-bad')}>
              {i.icon}{i.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-mute">{hint}</span>}
    </label>
  );
}

/** Table wrapper: scrolls horizontally inside its own box on small screens (never overflows the page). */
export function TableWrap({ children }: { children: ReactNode }) {
  return <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-sm">{children}</table></div>;
}

export function Sparkline({ data, color = 'rgb(var(--accent))', height = 28 }: { data: number[]; color?: string; height?: number }) {
  if (!data.length) return null;
  const w = 100, max = Math.max(...data, 1);
  const pts = data.map((v, i) => `${(i / Math.max(data.length - 1, 1)) * w},${height - 3 - (v / max) * (height - 6)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className="h-7 w-full" aria-hidden>
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
