import { useEffect, useRef, type ReactNode } from 'react'

export function Sheet({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <header className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="סגירה">✕</button>
        </header>
        <div className="sheet-body">{children}</div>
        {footer && <footer className="sheet-foot">{footer}</footer>}
      </div>
    </div>
  )
}

export function Ring({ value, max, label, unit, color }: { value: number; max: number; label: string; unit: string; color: string }) {
  const remaining = Math.round(max - value)
  const frac = max > 0 ? Math.min(1, value / max) : 0
  const over = remaining < 0
  const R = 52, C = 2 * Math.PI * R
  return (
    <div className="ring">
      <svg viewBox="0 0 120 120" width="132" height="132" aria-hidden>
        <circle cx="60" cy="60" r={R} fill="none" stroke="var(--track)" strokeWidth="11" />
        <circle cx="60" cy="60" r={R} fill="none" stroke={over ? 'var(--warn)' : color} strokeWidth="11"
          strokeDasharray={`${C * frac} ${C}`} strokeLinecap="round" transform="rotate(-90 60 60)" />
      </svg>
      <div className="ring-center">
        <div className="ring-num">{Math.abs(remaining)}</div>
        <div className="ring-sub">{over ? `${unit} מעל` : `${unit} נשארו`}</div>
      </div>
      <div className="ring-label">{label} · {Math.round(value)}/{Math.round(max)}</div>
    </div>
  )
}

export function Bar({ label, value, max, unit, partial }: { label: string; value: number; max: number; unit: string; partial?: boolean }) {
  const frac = max > 0 ? Math.min(1, value / max) : 0
  return (
    <div className="bar">
      <div className="bar-top">
        <span>{label}{partial && <span className="partial" title="לחלק מהמוצרים חסר הנתון"> · חלקי</span>}</span>
        <span className="muted">{Math.round(value)} / {Math.round(max)} {unit}</span>
      </div>
      <div className="bar-track"><div className="bar-fill" style={{ width: `${frac * 100}%` }} /></div>
    </div>
  )
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="segmented">
      {options.map(([v, l]) => (
        <button key={v} className={v === value ? 'on' : ''} onClick={() => onChange(v)} type="button">{l}</button>
      ))}
    </div>
  )
}

/** Numeric input that allows empty (→ undefined) and decimals. */
export function NumField({ label, value, onChange, step = 'any', suffix }: {
  label: string; value: number | undefined | null; onChange: (v: number | undefined) => void; step?: string; suffix?: string
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <div className="field-row">
        <input type="number" inputMode="decimal" step={step} value={value ?? ''}
          onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />
        {suffix && <span className="suffix">{suffix}</span>}
      </div>
    </label>
  )
}

export function useAutoFocus<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  useEffect(() => { ref.current?.focus() }, [])
  return ref
}

/** − value + control with large tap targets. */
export function Stepper({ label, value, onChange, step = 1, min = 0, max = 100000, suffix }: {
  label: string; value: number | undefined; onChange: (v: number) => void; step?: number; min?: number; max?: number; suffix?: string
}) {
  const v = value ?? 0
  const set = (n: number) => onChange(Math.min(max, Math.max(min, Math.round(n / step) * step)))
  return (
    <div className="field">
      <span>{label}</span>
      <div className="step-ctl">
        <button type="button" className="add-btn" onClick={() => set(v + step)} aria-label={`הוספת ${step} ל${label}`}>+</button>
        <output aria-live="polite"><b>{v}</b>{suffix && <span className="suffix"> {suffix}</span>}</output>
        <button type="button" className="add-btn" onClick={() => set(v - step)} aria-label={`הורדת ${step} מ${label}`}>−</button>
      </div>
    </div>
  )
}
