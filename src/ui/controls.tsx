import { useEffect, useId, useRef, type ReactNode } from 'react';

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

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  return (
    <label className="switch" aria-label={label}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span />
    </label>
  );
}

export function Row({ label, help, children }: { label: ReactNode; help?: ReactNode; children: ReactNode }) {
  // The controls are named by the row's label (sliders and selects have no text of their own).
  const id = useId();
  const ctl = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ctl.current?.querySelectorAll('input:not([aria-label]):not([aria-labelledby]), select:not([aria-label]):not([aria-labelledby])')
      .forEach((el) => el.setAttribute('aria-labelledby', id));
  });
  return (
    <div className="row">
      <div className="label"><span id={id}>{label}</span>{help && <small>{help}</small>}</div>
      <div className="row-ctl" ref={ctl} role="group" aria-labelledby={id}>{children}</div>
    </div>
  );
}
