import { useCallback, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { offByBarcode, offSearch, type ProductDraft } from '../lib/off'
import { emptyNutrients } from '../lib/nutrition'
import type { Product } from '../types'
import { BarcodeScanner } from './BarcodeScanner'
import { Segmented } from './ui'
import { toPerUnit, unitOnly } from '../lib/recipe'
import { isHighProtein, isPreWorkout, kcalMismatch } from '../lib/tags'

type Mode = 'saved' | 'search' | 'scan' | 'manual'

/** Find a saved product, or start a new one from Open Food Facts (search / barcode) or by hand. */
export function ProductFinder({ onPickSaved, onNewDraft, initialMode = 'saved' }: {
  onPickSaved: (p: Product) => void
  onNewDraft: (d: ProductDraft) => void
  initialMode?: Mode
}) {
  const [mode, setMode] = useState<Mode>(initialMode)
  return (
    <div className="finder">
      <Segmented value={mode} onChange={setMode}
        options={[['saved', 'שמורים'], ['search', 'חיפוש'], ['scan', 'ברקוד'], ['manual', 'ידני']]} />
      {mode === 'saved' && <SavedList onPick={onPickSaved} />}
      {mode === 'search' && <OffSearch onPickSaved={onPickSaved} onDraft={onNewDraft} />}
      {mode === 'scan' && <Scan onPickSaved={onPickSaved} onDraft={onNewDraft} />}
      {mode === 'manual' && (
        <div className="empty">
          <button className="btn primary" onClick={() => onNewDraft({ name: '', source: 'manual', per100: emptyNutrients(), units: [] })}>
            הזנת מוצר חדש ידנית
          </button>
        </div>
      )}
    </div>
  )
}

export function SavedList({ onPick, action }: { onPick: (p: Product) => void; action?: React.ReactNode }) {
  const categories = useLiveQuery(() => db.categories.orderBy('order').toArray(), []) ?? []
  const products = useLiveQuery(() => db.products.toArray(), []) ?? []
  const [cat, setCat] = useState<number | 'top'>('top')
  const [q, setQ] = useState('')
  const alcoholId = categories.find((c) => c.name === ALCOHOL_CATEGORY)?.id

  const list = useMemo(() => {
    let l = products
    if (q.trim()) {
      const s = q.trim().toLowerCase()
      l = l.filter((p) => p.name.toLowerCase().includes(s) || p.brand?.toLowerCase().includes(s))
    } else if (cat !== 'top') l = l.filter((p) => p.categoryId === cat)
    // Most used first everywhere; name breaks ties.
    return [...l].sort((a, b) => (b.uses ?? 0) - (a.uses ?? 0) || (b.lastUsed ?? 0) - (a.lastUsed ?? 0) || a.name.localeCompare(b.name, 'he'))
  }, [products, cat, q])

  return (
    <>
      <input className="search" type="search" placeholder="🔍 חיפוש לפי שם או מותג" aria-label="חיפוש במוצרים השמורים" value={q} onChange={(e) => setQ(e.target.value)} />
      {action}
      {!q && (
        <div className="chips">
          <button className={cat === 'top' ? 'chip on' : 'chip'} onClick={() => setCat('top')}>הכי בשימוש</button>
          {categories.map((c) => (
            <button key={c.id} className={cat === c.id ? 'chip on' : 'chip'} onClick={() => setCat(c.id!)}>{c.name}</button>
          ))}
        </div>
      )}
      {list.length === 0 && <p className="muted empty">אין מוצרים כאן עדיין. הוסיפי דרך חיפוש, ברקוד או הזנה ידנית.</p>}
      <ul className="list">
        {list.map((p) => (
          <li key={p.id}>
            <button className="list-item" onClick={() => onPick(p)}>
              <span>
                <strong>{p.name}</strong>
                {p.brand && <span className="muted"> · {p.brand}</span>}
                <ProductTags p={p} alcohol={p.categoryId === alcoholId} />
              </span>
              <span className="muted small">
                {productHint(p)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

function OffSearch({ onPickSaved, onDraft }: { onPickSaved: (p: Product) => void; onDraft: (d: ProductDraft) => void }) {
  const [q, setQ] = useState('')
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle')
  const [results, setResults] = useState<ProductDraft[] | null>(null)

  async function run(e: React.FormEvent) {
    e.preventDefault()
    if (!q.trim()) return
    setState('loading')
    try {
      setResults(await offSearch(q.trim()))
      setState('idle')
    } catch {
      setState('error')
    }
  }

  async function pick(d: ProductDraft) {
    const existing = d.barcode ? await db.products.where('barcode').equals(d.barcode).first() : undefined
    existing ? onPickSaved(existing) : onDraft(d)
  }

  return (
    <>
      <form className="row" onSubmit={run}>
        <input className="search" placeholder="חיפוש ב-Open Food Facts" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn" type="submit">חיפוש</button>
      </form>
      {state === 'loading' && <p className="muted empty">מחפשת…</p>}
      {state === 'error' && <p className="muted empty">החיפוש נכשל. בדקי חיבור לאינטרנט.</p>}
      {results?.length === 0 && <p className="muted empty">לא נמצאו מוצרים. אפשר להזין ידנית.</p>}
      <ul className="list">
        {results?.map((d, i) => (
          <li key={(d.barcode ?? '') + i}>
            <button className="list-item" onClick={() => pick(d)}>
              <span><strong>{d.name}</strong>{d.brand && <span className="muted"> · {d.brand}</span>}</span>
              <span className="muted small">{d.per100.kcal} קק"ל · {d.per100.protein} ג' חלבון ל-100 ג'</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

function Scan({ onPickSaved, onDraft }: { onPickSaved: (p: Product) => void; onDraft: (d: ProductDraft) => void }) {
  const [status, setStatus] = useState<string | null>(null)
  const onCode = useCallback(async (code: string) => {
    const saved = await db.products.where('barcode').equals(code).first()
    if (saved) return onPickSaved(saved)
    setStatus('מחפשת את המוצר…')
    try {
      const d = await offByBarcode(code)
      onDraft(d ?? { name: '', barcode: code, source: 'manual', per100: emptyNutrients(), units: [] })
    } catch {
      onDraft({ name: '', barcode: code, source: 'manual', per100: emptyNutrients(), units: [] })
    }
  }, [onPickSaved, onDraft])
  return status ? <p className="muted empty">{status}</p> : <BarcodeScanner onCode={onCode} />
}

export const ALCOHOL_CATEGORY = 'אלכוהול'

export function ProductTags({ p, alcohol }: { p: Pick<Product, 'per100' | 'perUnit'>; alcohol?: boolean }) {
  const n = p.per100
  const tags: [string, string][] = []
  const partial = unitOnly(p)
  if (isHighProtein(n, !partial)) tags.push(['tag-protein', partial ? 'עשיר בחלבון*' : 'עשיר בחלבון'])
  if (isPreWorkout(n)) tags.push(['tag-pre', 'לפני אימון'])
  if (!alcohol && kcalMismatch(n)) tags.push(['tag-warn', '⚠ לבדוק ערכים'])
  if (!tags.length) return null
  return <span className="tags">{tags.map(([c, l]) => <span key={c} className={`tag ${c}`}>{l}</span>)}</span>
}

/** Short line under a saved product: pot portions, kcal per unit, or the first unit. */
function productHint(p: Product): string {
  if (p.recipe) return unitOnly(p) ? 'סיר · צריך להוסיף משקל' : `סיר · ${Math.round(p.per100.kcal)} קק"ל ל-100 ג'`
  if (p.perUnit) return `${Math.round(toPerUnit(p).kcal)} קק"ל ל${p.perUnit.name}`
  return p.units[0] ? `${p.units[0].name} ${p.units[0].grams} ג'` : `${Math.round(p.per100.kcal)} קק"ל ל-100 ג'`
}
