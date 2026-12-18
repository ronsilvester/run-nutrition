import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { GRAM_UNIT, fmt, gramsFor, scale, sum } from '../lib/nutrition'
import { MEAL_CATEGORIES } from '../lib/labels'
import type { ProductDraft } from '../lib/off'
import type { FoodEntry, MealTemplate, Product, TemplateItem } from '../types'
import { ProductEditor } from './ProductEditor'
import { ProductFinder } from './ProductFinder'
import { RecipeEditor } from './Recipe'
import { NumField, Segmented, Sheet } from './ui'
import { unitOnly } from '../lib/recipe'
import { aiAvailable, fitUnit, parseFoodText, type Suggestion } from '../lib/ai'

function MacroLine({ t }: { t: ReturnType<typeof scale> }) {
  return (
    <p className="macro-line">
      <b>{fmt(t.kcal)}</b> קק"ל · חלבון <b>{fmt(t.protein, 1)}</b> · פחמ' <b>{fmt(t.carbs, 1)}</b> · שומן <b>{fmt(t.fat, 1)}</b>
    </p>
  )
}

/** Amount in units or grams. */
export function QuantityPicker({ product, initial, onClose, onConfirm, onDelete, confirmLabel = 'הוספה' }: {
  product: Product
  initial?: { qty: number; unitLabel: string }
  onClose: () => void
  onConfirm: (v: { qty: number; unitLabel: string; grams: number }) => void
  onDelete?: () => void
  confirmLabel?: string
}) {
  // A pot can get its weight from here, so the picker follows the stored product after editing.
  const [current, setCurrent] = useState(product)
  const [editPot, setEditPot] = useState(false)
  if (editPot) {
    return <RecipeEditor initial={current} onClose={async () => {
      const fresh = current.id != null ? await db.products.get(current.id) : undefined
      if (fresh) setCurrent(fresh)
      setEditPot(false)
    }} />
  }
  return <QuantityPickerInner key={current.units.map((u) => u.name + u.grams).join()} product={current} initial={initial} onClose={onClose}
    onConfirm={onConfirm} onDelete={onDelete} confirmLabel={confirmLabel} onAddWeight={current.recipe && unitOnly(current) ? () => setEditPot(true) : undefined} />
}

function QuantityPickerInner({ product, initial, onClose, onConfirm, onDelete, confirmLabel, onAddWeight }: {
  product: Product
  initial?: { qty: number; unitLabel: string }
  onClose: () => void
  onConfirm: (v: { qty: number; unitLabel: string; grams: number }) => void
  onDelete?: () => void
  confirmLabel: string
  onAddWeight?: () => void
}) {
  const defUnit = product.units[0]?.name ?? GRAM_UNIT
  const [unitLabel, setUnit] = useState(initial?.unitLabel ?? defUnit)
  const [qty, setQty] = useState<number | undefined>(initial?.qty ?? (defUnit === GRAM_UNIT ? 100 : 1))
  const grams = gramsFor(product, qty ?? 0, unitLabel)
  const step = unitLabel === GRAM_UNIT ? 10 : 0.5
  const noGrams = unitOnly(product)

  return (
    <Sheet title={product.name} onClose={onClose}
      footer={<>
        {onDelete && <button className="btn danger" onClick={onDelete}>מחיקה</button>}
        <button className="btn primary grow" disabled={!qty} onClick={() => onConfirm({ qty: qty!, unitLabel, grams })}>{confirmLabel}</button>
      </>}>
      <div className="chips">
        {[...product.units.map((u) => u.name), ...(noGrams ? [] : [GRAM_UNIT])].map((u) => (
          <button key={u} className={u === unitLabel ? 'chip on' : 'chip'}
            onClick={() => { setUnit(u); if (u === GRAM_UNIT) setQty(Math.round(grams) || 100); else if (unitLabel === GRAM_UNIT) setQty(1) }}>
            {u}{u !== GRAM_UNIT && !noGrams && ` (${fmt(product.units.find((x) => x.name === u)?.grams ?? 0)} ג')`}
          </button>
        ))}
      </div>
      <div className="stepper">
        <button className="btn round" onClick={() => setQty(Math.max(0, (qty ?? 0) - step))}>−</button>
        <input type="number" inputMode="decimal" value={qty ?? ''} onChange={(e) => setQty(e.target.value ? Number(e.target.value) : undefined)} />
        <button className="btn round" onClick={() => setQty((qty ?? 0) + step)}>+</button>
      </div>
      {unitLabel !== GRAM_UNIT && !noGrams && <p className="muted center">{fmt(grams)} ג'</p>}
      <MacroLine t={scale(product.per100, grams)} />
      {onAddWeight && (
        <p className="muted small center">
          הסיר נשמר בלי משקל.{' '}
          <button type="button" className="link" onClick={onAddWeight}>להוסיף את משקל הסיר ולרשום בגרמים</button>
        </p>
      )}
    </Sheet>
  )
}

export interface MealTag { mealId: string; mealName: string }
export const newMeal = (name: string): MealTag => ({ mealId: crypto.randomUUID(), mealName: name.trim() || 'ארוחה' })

export async function logProduct(date: string, product: Product, qty: number, unitLabel: string, grams: number, meal?: MealTag) {
  await db.food.add({
    ...meal,
    date, productId: product.id, name: product.name, qty, unitLabel, grams, per100: product.per100, createdAt: Date.now(),
    ...(unitOnly(product) ? { unitOnly: true } : {}),
  })
  if (product.id != null) {
    const cur = await db.products.get(product.id)
    await db.products.update(product.id, { lastUsed: Date.now(), uses: (cur?.uses ?? 0) + 1 })
  }
}

/**
 * A one-off estimate: a title and kcal / carbs / protein, nothing saved as a product.
 * Fat is not asked; it gets the energy left after carbs and protein (Atwater 4/4/9) so the totals stay consistent.
 */
export function QuickEstimate({ date, entry, onClose }: { date: string; entry?: FoodEntry; onClose: () => void }) {
  const [name, setName] = useState(entry?.name ?? '')
  const [kcal, setKcal] = useState<number | undefined>(entry ? Math.round(entry.per100.kcal) : undefined)
  const [carbs, setCarbs] = useState<number | undefined>(entry ? Math.round(entry.per100.carbs) : undefined)
  const [protein, setProtein] = useState<number | undefined>(entry ? Math.round(entry.per100.protein) : undefined)
  const [saving, setSaving] = useState(false)
  const [copied, setCopied] = useState(false)
  const ok = !!name.trim() && kcal != null && kcal > 0 && carbs != null && carbs >= 0 && protein != null && protein >= 0 && !saving
  const tooMuch = ok && 4 * (carbs! + protein!) > kcal! * 1.1

  async function save() {
    if (!ok) return
    setSaving(true)
    const per100 = { kcal: kcal!, carbs: carbs!, protein: protein!, fat: Math.max(0, Math.round((kcal! - 4 * carbs! - 4 * protein!) / 9)), fiber: null, iron: null, calcium: null }
    if (entry?.id != null) await db.food.update(entry.id, { name: name.trim(), per100 })
    else await db.food.add({ date, name: name.trim(), qty: 1, unitLabel: 'ארוחה', grams: 100, per100, unitOnly: true, estimate: true, createdAt: Date.now() })
    onClose()
  }
  async function copyPrompt() {
    const text = `תעריכי בבקשה קלוריות, פחמימות (גרם) וחלבון (גרם) לארוחה הזו: ${name.trim() || '…'}. תני מספר אחד לכל ערך, בלי טווחים.`
    try { await navigator.clipboard.writeText(text); setCopied(true) } catch { /* clipboard blocked: nothing to do */ }
  }

  return (
    <Sheet title={entry ? 'עריכת הערכה' : 'רישום משוער'} onClose={onClose}
      footer={<>
        {entry?.id != null && <button className="btn danger" onClick={async () => { await db.food.delete(entry.id!); onClose() }}>מחיקה</button>}
        <button className="btn primary grow" disabled={!ok} onClick={save}>{entry ? 'עדכון' : 'הוספה'}</button>
      </>}>
      <p className="muted small">לארוחה חד-פעמית שאי אפשר לשקול. שום דבר לא נשמר כמוצר.</p>
      <label className="field"><span>מה אכלתי</span><input value={name} placeholder="למשל: ארוחת שישי אצל ההורים" onChange={(e) => setName(e.target.value)} /></label>
      <button type="button" className="link" onClick={copyPrompt}>{copied ? 'הועתק ✓ – להדביק בצ׳אט עם הבינה המלאכותית' : 'העתקת שאלה לבינה המלאכותית'}</button>
      <NumField label="קלוריות" suffix='קק"ל' value={kcal} onChange={setKcal} />
      <NumField label="פחמימות" suffix="ג'" value={carbs} onChange={setCarbs} />
      <NumField label="חלבון" suffix="ג'" value={protein} onChange={setProtein} />
      {tooMuch && <p className="note warn-note">⚠ הפחמימות והחלבון לבד כבר נותנים יותר קלוריות ממה שכתוב. כדאי לבדוק את המספרים.</p>}
    </Sheet>
  )
}

/** Full add-food flow: find → (create) → amount → log. */
export function AddFood({ date, onClose }: { date: string; onClose: () => void }) {
  const [draft, setDraft] = useState<ProductDraft | null>(null)
  const [picked, setPicked] = useState<Product | null>(null)
  const [mode, setMode] = useState<'single' | 'meal'>('single')
  const [parsed, setParsed] = useState<Suggestion[]>([])
  const [quick, setQuick] = useState(false)

  if (quick) return <QuickEstimate date={date} onClose={onClose} />

  if (mode === 'meal') return <MealBuilder date={date} onClose={onClose} onSingle={() => setMode('single')} initial={parsed} />

  if (picked) {
    return (
      <QuantityPicker product={picked} onClose={() => setPicked(null)}
        onConfirm={async ({ qty, unitLabel, grams }) => { await logProduct(date, picked, qty, unitLabel, grams); onClose() }} />
    )
  }
  if (draft) return <ProductEditor initial={draft} onClose={() => setDraft(null)} onSaved={setPicked} />
  return (
    <Sheet title="הוספת אוכל" onClose={onClose}>
      <FreeText onParsed={(sg) => { setParsed(sg); setMode('meal') }} />
      <Segmented value={mode} onChange={setMode} options={[['single', 'פריט בודד'], ['meal', 'ארוחה (כמה פריטים)']]} />
      <button className="btn wide" onClick={() => setQuick(true)}>רישום משוער – כותרת וערכים בערך</button>
      <ProductFinder onPickSaved={setPicked} onNewDraft={setDraft} />
    </Sheet>
  )
}

/** Edit an already logged entry. */
export function EditEntry({ entry, onClose }: { entry: FoodEntry; onClose: () => void }) {
  if (entry.estimate) return <QuickEstimate date={entry.date} entry={entry} onClose={onClose} />
  return <EditProductEntry entry={entry} onClose={onClose} />
}

function EditProductEntry({ entry, onClose }: { entry: FoodEntry; onClose: () => void }) {
  const product = useLiveQuery(async () => (entry.productId != null ? (await db.products.get(entry.productId)) ?? null : null), [entry.productId])
  if (product === undefined) return null
  // Product deleted since: allow grams-only edit using the snapshot.
  const p: Product = product ?? {
    name: entry.name, categoryId: 0, source: 'manual', per100: entry.per100,
    units: entry.unitLabel !== GRAM_UNIT && entry.qty ? [{ name: entry.unitLabel, grams: entry.grams / entry.qty }] : [],
    ...(entry.unitOnly ? { perUnit: { name: entry.unitLabel } } : {}),
  }
  return (
    <QuantityPicker product={{ ...p, per100: entry.per100 }} initial={{ qty: entry.qty, unitLabel: entry.unitLabel }}
      confirmLabel="עדכון" onClose={onClose}
      onDelete={async () => { await db.food.delete(entry.id!); onClose() }}
      onConfirm={async ({ qty, unitLabel, grams }) => { await db.food.update(entry.id!, { qty, unitLabel, grams }); onClose() }} />
  )
}

/** Tap a recurring meal → quickly adjust amounts → log all items. */
export function TemplateQuickEdit({ template, date, onClose }: { template: MealTemplate; date: string; onClose: () => void }) {
  const products = useLiveQuery(() => db.products.bulkGet(template.items.map((i) => i.productId)), [template]) ?? []
  const [items, setItems] = useState<TemplateItem[]>(template.items)

  const rows = items.map((it, i) => ({ it, i, p: products.find((p) => p?.id === it.productId) })).filter((r) => r.p)
  const total = sum(rows.map(({ it, p }) => ({ per100: p!.per100, grams: gramsFor(p!, it.qty, it.unitLabel) })))

  const bump = (i: number, dir: 1 | -1) => setItems(items.map((it, j) => {
    if (j !== i) return it
    const step = it.unitLabel === GRAM_UNIT ? 10 : 0.5
    return { ...it, qty: Math.max(0, Math.round((it.qty + dir * step) * 10) / 10) }
  }))

  async function confirm() {
    const meal = newMeal(template.name)
    for (const { it, p } of rows) {
      if (it.qty > 0) await logProduct(date, p!, it.qty, it.unitLabel, gramsFor(p!, it.qty, it.unitLabel), meal)
    }
    if (template.id != null) await db.templates.update(template.id, { uses: (template.uses ?? 0) + 1 })
    onClose()
  }

  return (
    <Sheet title={template.name} onClose={onClose} footer={<button className="btn primary grow" onClick={confirm}>הוספה ליומן</button>}>
      <ul className="list">
        {rows.map(({ it, i, p }) => (
          <li key={i} className="list-item static">
            <span className={it.qty === 0 ? 'muted strike' : ''}>{p!.name}</span>
            <span className="mini-stepper">
              <button className="btn round sm" onClick={() => bump(i, -1)}>−</button>
              <span className="qty">{it.qty} {it.unitLabel}</span>
              <button className="btn round sm" onClick={() => bump(i, 1)}>+</button>
            </span>
          </li>
        ))}
      </ul>
      {rows.length < items.length && <p className="note">חלק מהמוצרים בארוחה נמחקו ולא יתווספו.</p>}
      <MacroLine t={total} />
    </Sheet>
  )
}

/** Build or edit a recurring meal from saved products. */
export function TemplateEditor({ initial, onClose }: { initial: MealTemplate; onClose: () => void }) {
  const [t, setT] = useState<MealTemplate>(initial)
  const [adding, setAdding] = useState(false)
  const [picked, setPicked] = useState<Product | null>(null)
  const [draft, setDraft] = useState<ProductDraft | null>(null)
  const products = useLiveQuery(() => db.products.bulkGet(t.items.map((i) => i.productId)), [t.items]) ?? []

  if (picked) {
    return <QuantityPicker product={picked} onClose={() => setPicked(null)}
      onConfirm={({ qty, unitLabel, grams }) => { setT({ ...t, items: [...t.items, { productId: picked.id!, qty, unitLabel, grams }] }); setPicked(null); setAdding(false) }} />
  }
  if (draft) return <ProductEditor initial={draft} onClose={() => setDraft(null)} onSaved={setPicked} />
  if (adding) {
    return <Sheet title="הוספת מוצר לארוחה" onClose={() => setAdding(false)}><ProductFinder onPickSaved={setPicked} onNewDraft={setDraft} /></Sheet>
  }

  async function save() {
    if (!t.name.trim() || !t.items.length) return
    await db.templates.put({ ...t, name: t.name.trim(), category: (t.category ?? '').trim() || 'אחר' })
    onClose()
  }
  async function remove() {
    if (t.id != null && confirm(`למחוק את הארוחה "${t.name}"?`)) { await db.templates.delete(t.id); onClose() }
  }

  return (
    <Sheet title={t.id ? 'עריכת ארוחה קבועה' : 'ארוחה קבועה חדשה'} onClose={onClose}
      footer={<>
        {t.id != null && <button className="btn danger" onClick={remove}>מחיקה</button>}
        <button className="btn primary grow" disabled={!t.name.trim() || !t.items.length} onClick={save}>שמירה</button>
      </>}>
      <label className="field"><span>שם</span><input value={t.name} placeholder="למשל: בוקר רגיל" onChange={(e) => setT({ ...t, name: e.target.value })} /></label>
      <CategoryField value={t.category} onChange={(category) => setT({ ...t, category })} />
      <h3>פריטים</h3>
      <ul className="list">
        {t.items.map((it, i) => (
          <li key={i} className="list-item static">
            <span>{products[i]?.name ?? 'מוצר שנמחק'} · {it.qty} {it.unitLabel}</span>
            <button className="icon-btn" onClick={() => setT({ ...t, items: t.items.filter((_, j) => j !== i) })} aria-label="הסרה">✕</button>
          </li>
        ))}
      </ul>
      <button className="btn" onClick={() => setAdding(true)}>+ הוספת מוצר</button>
    </Sheet>
  )
}

/** Pick a starting category or type a new one. */
export function CategoryField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const used = useLiveQuery(async () => (await db.templates.toArray()).map((t) => t.category), []) ?? []
  const all = [...new Set([...MEAL_CATEGORIES, ...used.filter(Boolean)])]
  return (
    <div className="field">
      <span>קטגוריה</span>
      <div className="chips">
        {all.map((c) => <button key={c} type="button" className={c === value ? 'chip on' : 'chip'} onClick={() => onChange(c)}>{c}</button>)}
      </div>
      <input placeholder="או קטגוריה חדשה" value={all.includes(value) ? '' : value} onChange={(e) => onChange(e.target.value)} />
    </div>
  )
}

/** Several items in one go: build a basket, log it as one meal, optionally keep it as a recurring meal. */
type BasketItem = { product: Product; qty: number; unitLabel: string; grams: number; alternatives?: Product[] }

function altLabel(i: BasketItem): string {
  const others = i.alternatives!.length - 1
  const more = others === 1 ? 'יש עוד אפשרות אחת' : `יש עוד ${others} אפשרויות`
  return i.alternatives![0].id === i.product.id ? `נבחר הכי בשימוש · ${more} – להחליף?` : 'הוחלף · לראות את כל האפשרויות'
}

const fromSuggestions = (sg: Suggestion[]): BasketItem[] => sg.flatMap((x) => (x.chosen
  ? [{ product: x.chosen, qty: x.qty, unitLabel: x.unitLabel, grams: gramsFor(x.chosen, x.qty, x.unitLabel), alternatives: x.alternatives }]
  : []))

function MealBuilder({ date, onClose, onSingle, initial = [] }: { date: string; onClose: () => void; onSingle: () => void; initial?: Suggestion[] }) {
  const [name, setName] = useState('')
  const [items, setItems] = useState<BasketItem[]>(() => fromSuggestions(initial))
  const [missing, setMissing] = useState<string[]>(() => initial.filter((x) => !x.chosen).map((x) => x.phrase))
  const [openAlt, setOpenAlt] = useState<number | null>(null)
  const [picked, setPicked] = useState<{ product: Product; index?: number } | null>(null)
  const [draft, setDraft] = useState<ProductDraft | null>(null)
  const [finding, setFinding] = useState(!initial.length)
  const [keep, setKeep] = useState(false)
  const [category, setCategory] = useState('בוקר')
  const [saving, setSaving] = useState(false)
  const total = sum(items.map((i) => ({ per100: i.product.per100, grams: i.grams })))

  if (picked) {
    const cur = picked.index != null ? items[picked.index] : undefined
    return <QuantityPicker product={picked.product} initial={cur && { qty: cur.qty, unitLabel: cur.unitLabel }}
      confirmLabel={cur ? 'עדכון' : 'לסל'} onClose={() => setPicked(null)}
      onDelete={cur ? () => { setItems(items.filter((_, j) => j !== picked.index)); setPicked(null) } : undefined}
      onConfirm={(v) => {
        const row = { product: picked.product, ...v, alternatives: cur?.product === picked.product ? cur.alternatives : undefined }
        setItems(picked.index != null ? items.map((x, j) => (j === picked.index ? row : x)) : [...items, row])
        setPicked(null); setFinding(false)
      }} />
  }
  if (draft) return <ProductEditor initial={draft} onClose={() => setDraft(null)} onSaved={(product) => setPicked({ product })} />

  async function log() {
    if (!items.length || saving) return
    setSaving(true)
    const meal = newMeal(name)
    for (const i of items) await logProduct(date, i.product, i.qty, i.unitLabel, i.grams, meal)
    if (keep) {
      await db.templates.add({
        name: meal.mealName, category: category.trim() || 'אחר', uses: 1,
        items: items.map((i) => ({ productId: i.product.id!, qty: i.qty, unitLabel: i.unitLabel, grams: i.grams })),
      })
    }
    onClose()
  }

  return (
    <Sheet title="ארוחה" onClose={onClose}
      footer={<button className="btn primary grow" disabled={!items.length || saving || (keep && !name.trim())} onClick={log}>
        {items.length ? `הוספה ליומן · ${items.length} פריטים · ${fmt(total.kcal)} קק"ל` : 'הוספה ליומן'}
      </button>}>
      <Segmented value={'meal' as 'single' | 'meal'} onChange={(m) => m === 'single' && onSingle()} options={[['single', 'פריט בודד'], ['meal', 'ארוחה (כמה פריטים)']]} />
      <FreeText onParsed={(sg) => {
        setItems([...items, ...fromSuggestions(sg)])
        setMissing([...missing, ...sg.filter((x) => !x.chosen).map((x) => x.phrase)])
        setFinding(false)
      }} />
      {missing.length > 0 && (
        <p className="note warn-note">לא מצאתי במוצרים השמורים: {missing.join(', ')}. אפשר להוסיף אותם ידנית למטה.
          {' '}<button className="link small" onClick={() => setMissing([])}>הסתרה</button></p>
      )}
      <label className="field"><span>שם הארוחה (לא חובה)</span>
        <input value={name} placeholder="למשל: ארוחת בוקר" onChange={(e) => setName(e.target.value)} />
      </label>
      {items.length > 0 && (
        <section className="basket" aria-label="הפריטים בארוחה">
          <ul className="list">
            {items.map((i, j) => (
              <li key={j}>
                <button className="list-item" onClick={() => setPicked({ product: i.product, index: j })}>
                  <span>{i.product.name}{i.product.brand && <span className="muted"> · {i.product.brand}</span>} <span className="muted small">· {i.qty} {i.unitLabel}</span></span>
                  <span className="muted small">{fmt(scale(i.product.per100, i.grams).kcal)} קק"ל</span>
                </button>
                {(i.alternatives?.length ?? 0) > 1 && (
                  <div className="alts">
                    <button className="link small" aria-expanded={openAlt === j} onClick={() => setOpenAlt(openAlt === j ? null : j)}>
                      {altLabel(i)} {openAlt === j ? '▴' : '▾'}
                    </button>
                    {openAlt === j && (
                      <div className="chips">
                        {i.alternatives!.map((p) => (
                          <button key={p.id} className={p.id === i.product.id ? 'chip on' : 'chip'} onClick={() => {
                            const u = fitUnit(p, i.unitLabel, i.qty)
                            setItems(items.map((x, k) => (k === j ? { ...x, product: p, ...u, grams: gramsFor(p, u.qty, u.unitLabel) } : x)))
                            setOpenAlt(null)
                          }}>{p.name}{p.brand ? ` · ${p.brand}` : ''}</button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
          <MacroLine t={total} />
        </section>
      )}
      {finding || !items.length
        ? <ProductFinder onPickSaved={(product) => setPicked({ product })} onNewDraft={setDraft} />
        : <button className="btn wide" onClick={() => setFinding(true)}>+ עוד פריט</button>}
      {items.length > 0 && (
        <div className="keep">
          <label className="check"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> לשמור גם כארוחה קבועה</label>
          {keep && !name.trim() && <p className="muted small">כדי לשמור, צריך לתת לארוחה שם.</p>}
          {keep && <CategoryField value={category} onChange={setCategory} />}
        </div>
      )}
    </Sheet>
  )
}

/** Free text → saved products, via the relay server's AI. Hidden until the server is set up. */
function FreeText({ onParsed }: { onParsed: (s: Suggestion[]) => void }) {
  const settings = useLiveQuery(() => db.settings.get('garmin'), [])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!aiAvailable(settings)) return null
  async function go() {
    if (!text.trim() || busy) return
    setBusy(true); setError(null)
    try {
      onParsed(await parseFoodText(text.trim()))
      setText('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="free-text">
      <label className="field"><span>✍️ כתיבה חופשית</span>
        <textarea rows={2} value={text} placeholder="למשל: 2 ביצים, לחמנייה וגבינה 5%" onChange={(e) => setText(e.target.value)} />
      </label>
      <button className="btn" disabled={!text.trim() || busy} onClick={go}>{busy ? 'מזהה…' : 'זיהוי'}</button>
      {error && <p className="note warn-note" role="alert">{error}</p>}
    </div>
  )
}
