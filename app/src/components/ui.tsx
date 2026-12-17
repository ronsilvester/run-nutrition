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

export function Ring({ value, max, label, unit, color, tag }: { value: number; max: number; label: string; unit: string; color: string; tag?: string }) {
  const remaining = Math.round(max - value)
  const frac = max > 0 ? Math.min(1, value / max) : 0
  const over = remaining < 0
  const R = 52, C = 2 * Math.PI * R
  return (
    <div className="ring">
      <div className="ring-dial">
        <svg viewBox="0 0 120 120" aria-hidden>
          <circle cx="60" cy="60" r={R} fill="none" stroke="var(--track)" strokeWidth="10" />
          <circle cx="60" cy="60" r={R} fill="none" stroke={over ? 'var(--warn)' : color} strokeWidth="10"
            strokeDasharray={`${C * frac} ${C}`} strokeLinecap="round" transform="rotate(-90 60 60)" />
        </svg>
        <div className="ring-center">
          <div className="ring-num">{Math.abs(remaining).toLocaleString('he-IL')}</div>
          <div className="ring-sub">{over ? `${unit} מעל` : `${unit} נשארו`}</div>
        </div>
      </div>
      <div className="ring-label">{label}<br /><bdi dir="ltr">{Math.round(value).toLocaleString('he-IL')}/{Math.round(max).toLocaleString('he-IL')}</bdi></div>
      {tag && <span className="ring-tag">{tag}</span>}
    </div>
  )
}

/** Line icons (Tabler, MIT) – drawn, so they look the same on every phone, unlike emoji. */
const ICON_PATHS = {
  today: ['M4 7a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2z', 'M16 3v4', 'M8 3v4', 'M4 11h16', 'M8 15h2v2h-2z'],
  run: ['M12 4a1 1 0 1 0 2 0a1 1 0 1 0 -2 0', 'M4 17l5 1l.75 -1.5', 'M15 21v-4l-4 -3l1 -6', 'M7 12v-3l5 -1l3 3l3 1'],
  basket: ['M10 14a2 2 0 1 0 4 0a2 2 0 0 0 -4 0', 'M5 8h14a2 2 0 0 1 1.98 2.3l-1.26 7.16a3 3 0 0 1 -2.96 2.54h-9.52a3 3 0 0 1 -2.96 -2.54l-1.26 -7.16a2 2 0 0 1 1.98 -2.3z', 'M17 10l-2 -6', 'M7 10l2 -6'],
} as const
export type IconName = keyof typeof ICON_PATHS

export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {ICON_PATHS[name].map((d) => <path key={d} d={d} />)}
    </svg>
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
