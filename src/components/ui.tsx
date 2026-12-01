import type { ReactNode } from 'react';
import { IconBack } from './Icons';

/** Sticky page title with an optional back button and right-hand actions. */
export function PageHeader({ title, back, right }: { title: string; back?: string; right?: ReactNode }) {
  return (
    <header className="page-head">
      {back && <a className="icon-btn" href={back} aria-label="뒤로"><IconBack /></a>}
      <h1>{title}</h1>
      <div className="page-head-right">{right}</div>
    </header>
  );
}

export function Empty({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="empty-msg">
      <p>{title}</p>
      {hint && <p className="muted small">{hint}</p>}
      {action}
    </div>
  );
}

/** Placeholder rows shown while the server answers. The text stays for screen readers. */
export function Loading({ text = '불러오는 중…', rows = 3 }: { text?: string; rows?: number }) {
  return (
    <div className="sk-list" role="status" aria-busy="true">
      <span className="sr-only">{text}</span>
      <div className="sk-stack" aria-hidden>
        {Array.from({ length: rows }, (_, i) => <i key={i} className={`sk sk-line ${i % 2 ? 'w60' : 'w90'}`} />)}
      </div>
    </div>
  );
}

/** Member dashboard shape: season tiles plus a few cards. */
export function DashboardSkeleton() {
  return (
    <div className="dash" role="status" aria-busy="true">
      <span className="sr-only">불러오는 중…</span>
      <div className="dash-tiles-sk" aria-hidden>{Array.from({ length: 4 }, (_, i) => <div key={i} className="card"><i className="sk sk-line w40" /><i className="sk sk-line w70 tall gap" /></div>)}</div>
      <div className="dash-cols" aria-hidden>
        {[0, 1, 2].map(i => (
          <section className="card" key={i}><i className="sk sk-line w30 tall" /><div className="sk-stack gap-top"><i className="sk sk-line w90" /><i className="sk sk-line w60" /><i className="sk sk-line w45" /></div></section>
        ))}
      </div>
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="tablist" aria-label={label}>
      {options.map(o => (
        <button key={o.id} role="tab" aria-selected={value === o.id} className={value === o.id ? 'on' : ''} onClick={() => onChange(o.id)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Stepper({ value, onChange, min = 0, max = 99, label }: { value: number; onChange: (v: number) => void; min?: number; max?: number; label: string }) {
  return (
    <span className="stepper" role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label={`${label} 줄이기`}>−</button>
      <output aria-live="polite">{value}</output>
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={`${label} 늘리기`}>＋</button>
    </span>
  );
}
