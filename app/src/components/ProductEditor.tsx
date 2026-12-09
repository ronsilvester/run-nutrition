import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import type { ProductDraft } from '../lib/off'
import { NUTRIENT_KEYS, NUTRIENT_LABEL, NUTRIENT_UNIT } from '../lib/nutrition'
import type { Nutrients, Product } from '../types'
import { NumField, Sheet } from './ui'
import { kcalMismatch } from '../lib/tags'

const OPTIONAL = new Set(['fiber', 'iron', 'calcium'])

/** Create or edit a saved product. Calls onSaved with the stored product. */
export function ProductEditor({ initial, onClose, onSaved }: {
  initial: ProductDraft | Product
  onClose: () => void
  onSaved?: (p: Product) => void
}) {
  const categories = useLiveQuery(() => db.categories.orderBy('order').toArray(), []) ?? []
  const [p, setP] = useState<ProductDraft & { id?: number }>({ ...initial, units: [...initial.units] })
  const [newUnit, setNewUnit] = useState({ name: '', grams: undefined as number | undefined })
  const categoryId = p.categoryId ?? categories[0]?.id
  const mismatch = kcalMismatch(p.per100)

  const setN = (k: keyof Nutrients, v: number | undefined) =>
    setP({ ...p, per100: { ...p.per100, [k]: v ?? (OPTIONAL.has(k) ? null : 0) } })

  function addUnit() {
    if (!newUnit.name.trim() || !newUnit.grams) return
    setP({ ...p, units: [...p.units, { name: newUnit.name.trim(), grams: newUnit.grams }] })
    setNewUnit({ name: '', grams: undefined })
  }

  async function save() {
    if (!p.name.trim() || categoryId == null) return
    const units = newUnit.name.trim() && newUnit.grams ? [...p.units, { name: newUnit.name.trim(), grams: newUnit.grams }] : p.units
    const product: Product = { ...p, name: p.name.trim(), categoryId, units }
    const id = await db.products.put(product)
    onSaved?.({ ...product, id })
    onClose()
  }

  async function remove() {
    if (p.id == null || !confirm(`למחוק את "${p.name}"? ארוחות שכבר הוזנו לא ישתנו.`)) return
    await db.products.delete(p.id)
    onClose()
  }

  return (
    <Sheet title={p.id ? 'עריכת מוצר' : 'מוצר חדש'} onClose={onClose}
      footer={<>
        {p.id != null && <button className="btn danger" onClick={remove}>מחיקה</button>}
        <button className="btn primary grow" onClick={save} disabled={!p.name.trim()}>שמירה</button>
      </>}>
      {p.source === 'off' && <p className="note">הנתונים מ-Open Food Facts. כדאי לבדוק מול התווית ולהשלים ערכים חסרים.</p>}
      {mismatch && p.per100.kcal + p.per100.protein + p.per100.carbs + p.per100.fat > 0 && (
        <p className="note warn-note">⚠ הקלוריות לא מתאימות לרכיבים: לפי חלבון, פחמימות ושומן יוצא כ-{mismatch.estimated} קק"ל ל-100 ג', ורשום {Math.round(p.per100.kcal)}. כדאי לבדוק מול התווית.</p>
      )}
      <label className="field"><span>שם</span><input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} /></label>
      <div className="grid2">
        <label className="field"><span>מותג</span><input value={p.brand ?? ''} onChange={(e) => setP({ ...p, brand: e.target.value || undefined })} /></label>
        <label className="field"><span>קטגוריה</span>
          <select value={categoryId ?? ''} onChange={(e) => setP({ ...p, categoryId: Number(e.target.value) })}>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      </div>
      <label className="field"><span>ברקוד</span><input inputMode="numeric" value={p.barcode ?? ''} onChange={(e) => setP({ ...p, barcode: e.target.value || undefined })} /></label>

      <h3>ערכים ל-100 ג'</h3>
      <div className="grid2">
        {NUTRIENT_KEYS.map((k) => (
          <NumField key={k} label={NUTRIENT_LABEL[k] + (OPTIONAL.has(k) ? ' (לא חובה)' : '')} suffix={NUTRIENT_UNIT[k]}
            value={p.per100[k]} onChange={(v) => setN(k, v)} />
        ))}
      </div>

      <h3>יחידות</h3>
      <p className="muted small">למשל: גביע = 200 ג', פרוסה = 30 ג', סקופ = 32 ג'. תמיד אפשר להזין גם בגרמים.</p>
      <ul className="list">
        {p.units.map((u, i) => (
          <li key={i} className="list-item static">
            <span>{u.name} = {u.grams} ג'</span>
            <button className="icon-btn" onClick={() => setP({ ...p, units: p.units.filter((_, j) => j !== i) })} aria-label="הסרה">✕</button>
          </li>
        ))}
      </ul>
      <div className="row">
        <input placeholder="שם יחידה" value={newUnit.name} onChange={(e) => setNewUnit({ ...newUnit, name: e.target.value })} />
        <input type="number" inputMode="decimal" placeholder="גרם" className="narrow" value={newUnit.grams ?? ''}
          onChange={(e) => setNewUnit({ ...newUnit, grams: e.target.value ? Number(e.target.value) : undefined })} />
        <button className="btn" onClick={addUnit}>הוספה</button>
      </div>
    </Sheet>
  )
}
