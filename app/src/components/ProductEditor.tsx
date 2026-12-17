import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import type { ProductDraft } from '../lib/off'
import { NUTRIENT_KEYS, NUTRIENT_LABEL, NUTRIENT_UNIT } from '../lib/nutrition'
import type { Nutrients, Product } from '../types'
import { NumField, Segmented, Sheet } from './ui'
import { kcalMismatch } from '../lib/tags'
import { fromPerUnit, toPerUnit, unitOnly } from '../lib/recipe'
import { ALCOHOL_CATEGORY } from './ProductFinder'

const OPTIONAL = new Set(['fiber', 'iron', 'calcium'])

/** Create or edit a saved product. Calls onSaved with the stored product. */
export function ProductEditor({ initial, onClose, onSaved }: {
  initial: ProductDraft | Product
  onClose: () => void
  onSaved?: (p: Product) => void
}) {
  const categories = useLiveQuery(() => db.categories.orderBy('order').toArray(), []) ?? []
  // A virtual 100 g unit (per-unit product without weight) is rebuilt on save, never shown.
  const [p, setP] = useState<ProductDraft & { id?: number }>({
    ...initial, units: initial.units.filter((u) => !(unitOnly(initial) && u.name === initial.perUnit!.name)),
  })
  const [basis, setBasis] = useState<'100' | 'unit'>(initial.perUnit ? 'unit' : '100')
  // Values as typed: per 100 g, or per unit.
  const [vals, setVals] = useState<Nutrients>(initial.perUnit ? toPerUnit(initial) : { ...initial.per100 })
  const [unitName, setUnitName] = useState(initial.perUnit?.name ?? '')
  const [unitGrams, setUnitGrams] = useState<number | undefined>(initial.perUnit?.grams)
  const [newUnit, setNewUnit] = useState({ name: '', grams: undefined as number | undefined })
  const [newCat, setNewCat] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const categoryId = p.categoryId ?? categories[0]?.id
  const isAlcohol = categories.find((c) => c.id === categoryId)?.name === ALCOHOL_CATEGORY
  const mismatch = isAlcohol ? null : kcalMismatch(vals)
  const perLabel = basis === 'unit' ? `ל${unitName.trim() || 'יחידה'}` : "ל-100 ג'"
  const gramsKnown = basis === '100' || !!unitGrams

  const setN = (k: keyof Nutrients, v: number | undefined) => setVals({ ...vals, [k]: v ?? (OPTIONAL.has(k) ? null : 0) })

  function addUnit() {
    if (!newUnit.name.trim() || !newUnit.grams) return
    setP({ ...p, units: [...p.units, { name: newUnit.name.trim(), grams: newUnit.grams }] })
    setNewUnit({ name: '', grams: undefined })
  }

  async function addCategory() {
    const name = newCat?.trim()
    if (!name) return setNewCat(null)
    const existing = categories.find((c) => c.name === name)
    const id = existing?.id ?? await db.categories.add({ name, order: Math.max(0, ...categories.map((c) => c.order)) + 1 })
    setP({ ...p, categoryId: id })
    setNewCat(null)
  }

  const canSave = !!p.name.trim() && (basis === '100' || !!unitName.trim()) && !saving

  async function save() {
    if (!canSave || categoryId == null) return
    setSaving(true) // a double tap must not save twice
    const units = newUnit.name.trim() && newUnit.grams ? [...p.units, { name: newUnit.name.trim(), grams: newUnit.grams }] : p.units
    const values = basis === 'unit'
      ? fromPerUnit(vals, unitName.trim(), unitGrams, units.filter((u) => u.name !== initial.perUnit?.name))
      : { per100: vals, units, perUnit: undefined }
    const product: Product = { ...p, name: p.name.trim(), categoryId, ...values }
    const id = await db.products.put(product)
    onSaved?.({ ...product, id })
    onClose()
  }

  async function remove() {
    if (p.id == null || !confirm(`למחוק את "${p.name}"? ארוחות שכבר הוזנו לא ישתנו.`)) return
    await db.products.delete(p.id)
    onClose()
  }

  const extraUnits = p.units.filter((u) => basis === '100' || (u.name !== unitName.trim() && u.name !== initial.perUnit?.name))

  return (
    <Sheet title={p.id ? 'עריכת מוצר' : 'מוצר חדש'} onClose={onClose}
      footer={<>
        {p.id != null && <button className="btn danger" onClick={remove}>מחיקה</button>}
        <button className="btn primary grow" onClick={save} disabled={!canSave}>שמירה</button>
      </>}>
      {p.source === 'off' && <p className="note">הנתונים מ-Open Food Facts. כדאי לבדוק מול התווית ולהשלים ערכים חסרים.</p>}
      <label className="field"><span>שם</span><input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} /></label>
      <div className="grid2">
        <label className="field"><span>מותג</span><input value={p.brand ?? ''} onChange={(e) => setP({ ...p, brand: e.target.value || undefined })} /></label>
        <label className="field"><span>קטגוריה</span>
          <select value={newCat != null ? 'new' : categoryId ?? ''} onChange={(e) => e.target.value === 'new' ? setNewCat('') : setP({ ...p, categoryId: Number(e.target.value) })}>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            <option value="new">+ קטגוריה חדשה…</option>
          </select>
        </label>
      </div>
      {newCat != null && (
        <div className="row">
          <input autoFocus placeholder="שם הקטגוריה החדשה" value={newCat} onChange={(e) => setNewCat(e.target.value)} />
          <button className="btn" onClick={addCategory}>הוספה</button>
        </div>
      )}
      <label className="field"><span>ברקוד</span><input inputMode="numeric" value={p.barcode ?? ''} onChange={(e) => setP({ ...p, barcode: e.target.value || undefined })} /></label>

      <h3>הערכים התזונתיים רשומים…</h3>
      <Segmented value={basis} onChange={setBasis} options={[['100', "ל-100 ג'"], ['unit', 'ליחידה']]} />
      {basis === 'unit' && (
        <div className="grid2">
          <label className="field"><span>שם היחידה</span><input value={unitName} placeholder="ביצה, פיתה, חטיף…" onChange={(e) => setUnitName(e.target.value)} /></label>
          <NumField label="משקל יחידה (לא חובה)" suffix="ג'" value={unitGrams} onChange={setUnitGrams} />
        </div>
      )}
      {basis === 'unit' && !unitGrams && <p className="muted small">בלי משקל, הרישום יהיה רק ביחידות. עם משקל אפשר לרשום גם בגרמים (למשל חצי פיתה).</p>}

      {mismatch && vals.kcal + vals.protein + vals.carbs + vals.fat > 0 && (
        <p className="note warn-note">⚠ הקלוריות לא מתאימות לרכיבים: לפי חלבון, פחמימות ושומן יוצא כ-{mismatch.estimated} קק"ל {perLabel}, ורשום {Math.round(vals.kcal)}. כדאי לבדוק מול התווית.</p>
      )}
      <h3>ערכים {perLabel}</h3>
      <div className="grid2">
        {NUTRIENT_KEYS.map((k) => (
          <NumField key={k} label={NUTRIENT_LABEL[k] + (OPTIONAL.has(k) ? ' (לא חובה)' : '')} suffix={NUTRIENT_UNIT[k]}
            value={vals[k]} onChange={(v) => setN(k, v)} />
        ))}
      </div>
      {!gramsKnown && <p className="muted small">* בלי משקל היחידה, התג "עשיר בחלבון" נבדק רק לפי אחוז האנרגיה מחלבון.</p>}

      {gramsKnown && (<>
        <h3>יחידות נוספות</h3>
        <p className="muted small">למשל: גביע = 200 ג', פרוסה = 30 ג', סקופ = 32 ג'. תמיד אפשר להזין גם בגרמים.</p>
        <ul className="list">
          {extraUnits.map((u) => (
            <li key={u.name} className="list-item static">
              <span>{u.name} = {u.grams} ג'</span>
              <button className="icon-btn" onClick={() => setP({ ...p, units: p.units.filter((x) => x !== u) })} aria-label="הסרה">✕</button>
            </li>
          ))}
        </ul>
        <div className="row">
          <input placeholder="שם יחידה" value={newUnit.name} onChange={(e) => setNewUnit({ ...newUnit, name: e.target.value })} />
          <input type="number" inputMode="decimal" placeholder="גרם" className="narrow" value={newUnit.grams ?? ''}
            onChange={(e) => setNewUnit({ ...newUnit, grams: e.target.value ? Number(e.target.value) : undefined })} />
          <button className="btn" onClick={addUnit}>הוספה</button>
        </div>
      </>)}
    </Sheet>
  )
}
