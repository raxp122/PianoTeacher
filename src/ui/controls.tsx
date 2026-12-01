import type { ReactNode } from 'react';

export function Seg<T extends string | number>({ value, options, onChange }: {
  value: T;
  options: [T, ReactNode][];
  onChange: (v: T) => void;
}) {
  return (
    <div className="seg" role="group">
      {options.map(([v, label]) => (
        <button key={String(v)} aria-pressed={value === v} onClick={() => onChange(v)}>{label}</button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <label className="switch" aria-label={label}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span />
    </label>
  );
}

export function Row({ label, help, children }: { label: ReactNode; help?: ReactNode; children: ReactNode }) {
  return (
    <div className="row">
      <div className="label">{label}{help && <small>{help}</small>}</div>
      {children}
    </div>
  );
}
