import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, recipeCategoryId } from '../db'
import type { ProductDraft } from '../lib/off'
import { fmt, gramsFor } from '../lib/nutrition'
import { estimateCookedGrams, netWeight, recipeNutrition } from '../lib/recipe'
import type { Pot, Product, Recipe } from '../types'
import { QuantityPicker } from './food'
import { ProductEditor } from './ProductEditor'
import { ProductFinder } from './ProductFinder'
import { NumField, Segmented, Sheet, Stepper } from './ui'

/** Saved pots/containers: weigh each empty once, the app subtracts it from the cooked weight. */
export function PotList({ onAdded }: { onAdded?: (id: number) => void }) {
  const pots = useLiveQuery(() => db.pots.toArray(), []) ?? []
  const [name, setName] = useState('')
  const [grams, setGrams] = useState<number | undefined>()
  async function add() {
    if (!name.trim() || !grams) return
    const id = await db.pots.add({ name: name.trim(), grams })
    setName(''); setGrams(undefined)
    onAdded?.(id as number)
  }
  return (
    <>
      <ul className="list">
        {pots.map((p) => (
          <li key={p.id} className="list-item static">
            <span>{p.name} = {fmt(p.grams)} ג'</span>
            <button className="icon-btn" aria-label={`מחיקת ${p.name}`}
              onClick={async () => { if (confirm(`למחוק את "${p.name}"?`)) await db.pots.delete(p.id!) }}>✕</button>
          </li>
        ))}
      </ul>
      <div className="row">
        <input placeholder="שם הכלי (סיר גדול, קופסה…)" value={name} onChange={(e) => setName(e.target.value)} />
        <input type="number" inputMode="decimal" placeholder="גרם" className="narrow" aria-label="משקל הכלי הריק בגרם"
          value={grams ?? ''} onChange={(e) => setGrams(e.target.value ? Number(e.target.value) : undefined)} />
        <button className="btn" onClick={add}>הוספה</button>
      </div>
    </>
  )
}

const EMPTY: Recipe = { items: [], portions: 4 }
type WeightMode = 'weighed' | 'estimate' | 'none'

/** Build or edit a pot: ingredients, portions and (optionally) the cooked weight. Saved as a product. */
export function RecipeEditor({ initial, onClose }: { initial?: Product; onClose: () => void }) {
  const [name, setName] = useState(initial?.name ?? '')
  const [r, setR] = useState<Recipe>(initial?.recipe ?? EMPTY)
  const [adding, setAdding] = useState(false)
  const [picked, setPicked] = useState<Product | null>(null)
  const [draft, setDraft] = useState<ProductDraft | null>(null)
  const [newPot, setNewPot] = useState(false)
  const [saving, setSaving] = useState(false)
  const products = useLiveQuery(() => db.products.bulkGet(r.items.map((i) => i.productId)), [r.items]) ?? []
  const pots = useLiveQuery(() => db.pots.toArray(), []) ?? []

  const pot: Pot | undefined = pots.find((p) => p.id === r.potId)
  const mode: WeightMode = r.estimated ? 'estimate' : r.weighedGrams ? 'weighed' : 'none'
  const net = r.estimated ? netWeight(r.weighedGrams) : netWeight(r.weighedGrams, pot?.grams, r.eatenBeforeGrams)
  const tooLight = mode === 'weighed' && !!r.weighedGrams && !net
  const ingredients = r.items.flatMap((it, i) => (products[i] ? [{ name: products[i]!.name, per100: products[i]!.per100, grams: gramsFor(products[i]!, it.qty, it.unitLabel) }] : []))
  const estimate = estimateCookedGrams(ingredients)
  function setMode(m: WeightMode) {
    if (m === 'none') setR({ ...r, weighedGrams: undefined, estimated: undefined, potId: undefined, eatenBeforeGrams: undefined })
    else if (m === 'estimate') setR({ ...r, weighedGrams: estimate.grams || undefined, estimated: true, potId: undefined, eatenBeforeGrams: undefined })
    else setR({ ...r, weighedGrams: undefined, estimated: undefined })
  }
  const result = recipeNutrition(ingredients, r.portions, net)
  const portion = { kcal: result.total.kcal / r.portions, protein: result.total.protein / r.portions }

  if (picked) {
    return <QuantityPicker product={picked} onClose={() => setPicked(null)}
      onConfirm={({ qty, unitLabel, grams }) => { setR({ ...r, items: [...r.items, { productId: picked.id!, qty, unitLabel, grams }] }); setPicked(null); setAdding(false) }} />
  }
  if (draft) return <ProductEditor initial={draft} onClose={() => setDraft(null)} onSaved={setPicked} />
  if (adding) {
    return <Sheet title="הוספת מרכיב" onClose={() => setAdding(false)}><ProductFinder onPickSaved={setPicked} onNewDraft={setDraft} /></Sheet>
  }

  const canSave = !!name.trim() && ingredients.length > 0 && !tooLight && !saving

  async function save() {
    if (!canSave) return
    setSaving(true) // a double tap must not save the pot twice
    const values = recipeNutrition(ingredients, r.portions, net)
    const product: Product = {
      ...(initial ?? { source: 'manual' as const }),
      name: name.trim(),
      categoryId: initial?.categoryId ?? await recipeCategoryId(),
      per100: values.per100, units: values.units, perUnit: values.perUnit,
      recipe: { ...r, items: r.items.filter((_, i) => products[i]) },
    }
    await db.products.put(product)
    onClose()
  }
  async function remove() {
    if (initial?.id != null && confirm(`למחוק את "${initial.name}"? מה שכבר נרשם ביומן לא ישתנה.`)) { await db.products.delete(initial.id); onClose() }
  }

  return (
    <Sheet title={initial?.id ? 'עריכת סיר' : 'סיר חדש'} onClose={onClose}
      footer={<>
        {initial?.id != null && <button className="btn danger" onClick={remove}>מחיקה</button>}
        <button className="btn primary grow" disabled={!canSave} onClick={save}>שמירה</button>
      </>}>
      <label className="field"><span>שם</span><input value={name} placeholder="למשל: אורז עם עוף" onChange={(e) => setName(e.target.value)} /></label>

      <h3>מרכיבים (לפני בישול)</h3>
      <ul className="list">
        {r.items.map((it, i) => (
          <li key={i} className="list-item static">
            <span>{products[i]?.name ?? 'מוצר שנמחק'} · {it.qty} {it.unitLabel}</span>
            <button className="icon-btn" onClick={() => setR({ ...r, items: r.items.filter((_, j) => j !== i) })} aria-label="הסרה">✕</button>
          </li>
        ))}
      </ul>
      <button className="btn" onClick={() => setAdding(true)}>+ הוספת מרכיב</button>

      <h3>חלוקה</h3>
      <Stepper label="מספר מנות" value={r.portions} min={1} max={30} step={1} onChange={(portions) => setR({ ...r, portions })} />

      <h3>משקל האוכל המוכן</h3>
      <p className="muted small">בבישול המשקל משתנה (פסטה ואורז סופגים מים, בשר מאבד נוזלים). עם משקל אפשר לרשום גם בגרמים, לא רק במנות.</p>
      <Segmented value={mode} onChange={setMode} options={[['weighed', 'שקלתי'], ['estimate', 'הערכה'], ['none', 'רק מנות']]} />
      {mode === 'weighed' && <>
        <NumField label="משקל על המשקל" suffix="ג'" value={r.weighedGrams} onChange={(weighedGrams) => setR({ ...r, weighedGrams })} />
        <div className="field">
          <span>נשקל בתוך</span>
          <div className="chips">
            <button type="button" className={r.potId == null ? 'chip on' : 'chip'} onClick={() => setR({ ...r, potId: undefined })}>בלי כלי (נטו)</button>
            {pots.map((p) => (
              <button key={p.id} type="button" className={r.potId === p.id ? 'chip on' : 'chip'} onClick={() => setR({ ...r, potId: p.id })}>
                {p.name} <span className="muted">({fmt(p.grams)})</span>
              </button>
            ))}
            <button type="button" className="chip" onClick={() => setNewPot(!newPot)}>+ כלי חדש</button>
          </div>
        </div>
        {newPot && <PotList onAdded={(potId) => { setR({ ...r, potId }); setNewPot(false) }} />}
        <NumField label="כבר נאכל לפני השקילה (הערכה)" suffix="ג'" value={r.eatenBeforeGrams} onChange={(eatenBeforeGrams) => setR({ ...r, eatenBeforeGrams })} />
        <p className="muted small">צלחת פסטה או אורז רגילה: בערך 250–350 ג'. כף גדושה: בערך 25 ג'.</p>
      </>}
      {mode === 'estimate' && <>
        <NumField label="משקל משוער של כל הסיר" suffix="ג'" value={r.weighedGrams} onChange={(weighedGrams) => setR({ ...r, weighedGrams })} />
        <p className="muted small">
          {estimate.grains
            ? <>לפי המרכיבים: בערך <bdi dir="ltr">{fmt(estimate.grams)}</bdi> ג'. פסטה יבשה ×2.3, אורז ודגנים ×2.6, קטניות יבשות ×2.4; שאר המרכיבים לפי המשקל שלהם. אפשר לתקן.</>
            : <>סכום המרכיבים: <bdi dir="ltr">{fmt(estimate.grams)}</bdi> ג'. אם הוספת מים שנספגו או שהרבה התאדה – כדאי לתקן.</>}
          {' '}
          <button type="button" className="link" onClick={() => setR({ ...r, weighedGrams: estimate.grams })}>להשתמש בהערכה</button>
        </p>
      </>}
      {tooLight && <p className="note warn-note">⚠ המשקל קטן ממשקל הכלי הריק. כדאי לבדוק את המספר או את הכלי.</p>}

      {ingredients.length > 0 && (
        <div className="recipe-sum">
          <p>כל הסיר: <b>{fmt(result.total.kcal)}</b> קק"ל · חלבון <b>{fmt(result.total.protein)}</b> ג'</p>
          <p>מנה (1 מתוך {r.portions}): <b>{fmt(portion.kcal)}</b> קק"ל · חלבון <b>{fmt(portion.protein, 1)}</b> ג'
            {net && <> · <bdi dir="ltr">{fmt(net / r.portions)}</bdi> ג'</>}</p>
          {net
            ? <p className="muted small">אוכל מוכן נטו: {fmt(net)} ג' · אפשר לרשום במנות או בגרמים.</p>
            : <p className="muted small">בלי משקל, הרישום יהיה במנות בלבד.</p>}
          {net && r.estimated && <p className="muted small">המשקל הוא הערכה – הערכים לגרם מקורבים.</p>}
        </div>
      )}
    </Sheet>
  )
}
