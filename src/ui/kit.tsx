import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X, MoreVertical } from 'lucide-react';

export function cx(...a: (string | false | null | undefined)[]) {
  return a.filter(Boolean).join(' ');
}

export function Modal({ open, onClose, title, children, footer, wide, z = 50 }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean | 'xl'; z?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', k, true);
    window.setTimeout(() => ref.current?.querySelector<HTMLElement>('[data-autofocus], input, textarea, select, button')?.focus(), 30);
    return () => { window.removeEventListener('keydown', k, true); prev?.focus?.(); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 flex items-end sm:items-center justify-center p-0 sm:p-4" style={{ zIndex: z }} role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={onClose} />
      <div ref={ref} className={cx('relative card w-full max-h-[92vh] flex flex-col rounded-b-none sm:rounded-2xl', wide === 'xl' ? 'sm:max-w-4xl' : wide ? 'sm:max-w-2xl' : 'sm:max-w-md')}>
        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-line dark:border-line-dark">
          <h2 className="text-sm font-bold tracking-wide text-ink-soft dark:text-gray-300 uppercase">{title}</h2>
          <button className="btn-icon" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
        {footer && <div className="px-5 py-3 bg-gray-50 dark:bg-white/5 border-t border-line dark:border-line-dark rounded-b-2xl flex justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, children, hint, error, className }: { label: ReactNode; children: ReactNode; hint?: ReactNode; error?: string | null; className?: string }) {
  return (
    <label className={cx('block', className)}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="block text-xs faint mt-1">{hint}</span>}
      {error && <span className="block text-xs text-red-600 mt-1">{error}</span>}
    </label>
  );
}

export function Toggle({ checked, onChange, label, id }: { checked: boolean; onChange: (v: boolean) => void; label?: string; id?: string }) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx('relative inline-flex h-7 w-12 shrink-0 rounded-full transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--mode)]', checked ? 'bg-[#84c255]' : 'bg-gray-300 dark:bg-white/20')}
    >
      <span className={cx('absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition', checked ? 'left-[22px]' : 'left-0.5')} />
    </button>
  );
}

export function Segmented<T extends string>({ value, onChange, options, size = 'md' }: { value: T; onChange: (v: T) => void; options: { id: T; label: ReactNode }[]; size?: 'sm' | 'md' }) {
  return (
    <div className="inline-flex rounded-xl bg-gray-100 dark:bg-white/5 p-1 gap-1 flex-wrap">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          className={cx('rounded-lg font-semibold transition', size === 'sm' ? 'px-2.5 h-7 text-xs' : 'px-3.5 h-8 text-sm', value === o.id ? 'bg-white dark:bg-white/15 shadow-sm text-ink dark:text-white' : 'text-ink-soft dark:text-gray-400 hover:text-ink')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Menu({ items, label = 'More actions', icon, align = 'right' }: { items: ({ label: string; onClick: () => void; danger?: boolean; icon?: ReactNode } | null)[]; label?: string; icon?: ReactNode; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', k);
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('keydown', k); };
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <button type="button" className="btn-icon border border-line dark:border-line-dark bg-white dark:bg-transparent" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={(e) => { e.stopPropagation(); setOpen((v) => !v); }}>
        {icon ?? <MoreVertical size={16} />}
      </button>
      {open && (
        <div role="menu" className={cx('absolute z-40 mt-1 min-w-[200px] card py-1 text-sm', align === 'right' ? 'right-0' : 'left-0')}>
          {items.filter(Boolean).map((it, i) => (
            <button key={i} role="menuitem" type="button" className={cx('w-full text-left px-3 py-2 flex items-center gap-2 hover:bg-black/5 dark:hover:bg-white/10', it!.danger && 'text-red-600')} onClick={(e) => { e.stopPropagation(); setOpen(false); it!.onClick(); }}>
              {it!.icon}{it!.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Stat({ label, value, sub, icon, accent }: { label: string; value: ReactNode; sub?: ReactNode; icon?: ReactNode; accent?: string }) {
  return (
    <div className="card p-4 flex flex-col gap-1">
      <div className="flex items-center justify-between text-xs font-semibold muted">
        <span>{label}</span>
        {icon && <span style={{ color: accent }}>{icon}</span>}
      </div>
      <div className="font-display text-3xl font-extrabold leading-none mt-1" style={{ color: accent }}>{value}</div>
      {sub && <div className="text-xs faint">{sub}</div>}
    </div>
  );
}

export function Progress({ value, color, className }: { value: number; color?: string; className?: string }) {
  const v = Math.max(0, Math.min(1, value || 0));
  return (
    <div className={cx('h-2 rounded-full bg-gray-100 dark:bg-white/10 overflow-hidden', className)} role="progressbar" aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full transition-all" style={{ width: `${v * 100}%`, background: color || 'var(--mode)' }} />
    </div>
  );
}

export function Empty({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center py-10 px-4 gap-2">
      {icon && <div className="faint mb-1">{icon}</div>}
      <div className="font-semibold">{title}</div>
      {body && <div className="text-sm muted max-w-sm">{body}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
      <div>
        <h1 className="h-page">{title}</h1>
        {sub && <div className="muted text-sm mt-1.5">{sub}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Dot({ color, size = 8 }: { color: string; size?: number }) {
  return <span className="inline-block rounded-full shrink-0" style={{ background: color, width: size, height: size }} />;
}

export function SampleBadge() {
  return <span className="chip bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300" title="Demo record — remove all sample data in Settings › Data">Sample</span>;
}

export function Pager({ page, pages, onChange }: { page: number; pages: number; onChange: (p: number) => void }) {
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-center gap-3 mt-4">
      <button className="btn-outline w-10 px-0" disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label="Previous page">‹</button>
      <span className="text-sm font-semibold">{page} / {pages}</span>
      <button className="btn-outline w-10 px-0" disabled={page >= pages} onClick={() => onChange(page + 1)} aria-label="Next page">›</button>
    </div>
  );
}

export function PeriodNav({ label, onPrev, onNext, disableNext }: { label: string; onPrev: () => void; onNext: () => void; disableNext?: boolean }) {
  return (
    <div className="inline-flex items-center rounded-xl border border-line dark:border-line-dark bg-white dark:bg-transparent">
      <button className="btn-icon" onClick={onPrev} aria-label="Previous period">‹</button>
      <span className="px-2 text-sm font-semibold min-w-[120px] text-center">{label}</span>
      <button className="btn-icon" onClick={onNext} aria-label="Next period" disabled={disableNext}>›</button>
    </div>
  );
}

export const COLOR_SWATCHES = ['#ba4949', '#e07a5f', '#ed8b00', '#f2a541', '#81b29a', '#38858a', '#2a9d8f', '#3d7ea6', '#397097', '#457b9d', '#6d597a', '#b5838d', '#8d99ae', '#16181d'];

export function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5 items-center">
      {COLOR_SWATCHES.map((c) => (
        <button key={c} type="button" aria-label={`Color ${c}`} onClick={() => onChange(c)} className={cx('w-7 h-7 rounded-lg transition', value === c && 'ring-2 ring-offset-2 ring-ink dark:ring-white dark:ring-offset-surface-dark')} style={{ background: c }} />
      ))}
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="w-8 h-8 rounded-lg cursor-pointer bg-transparent" aria-label="Custom color" />
    </div>
  );
}
