import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import type { ProductDraft } from '../lib/off'
import type { Category, MealTemplate, Product } from '../types'
import { ProductEditor } from '../components/ProductEditor'
import { ProductFinder, SavedList } from '../components/ProductFinder'
import { TemplateEditor } from '../components/food'
import { Segmented, Sheet } from '../components/ui'

export function Products() {
  const [tab, setTab] = useState<'products' | 'templates' | 'categories'>('products')
  return (
    <div className="screen">
      <header className="screen-head"><h1>מוצרים וארוחות</h1></header>
      <Segmented value={tab} onChange={setTab} options={[['products', 'מוצרים'], ['templates', 'ארוחות קבועות'], ['categories', 'קטגוריות']]} />
      {tab === 'products' && <ProductsTab />}
      {tab === 'templates' && <TemplatesTab />}
      {tab === 'categories' && <CategoriesTab />}
    </div>
  )
}

function ProductsTab() {
  const [editing, setEditing] = useState<Product | ProductDraft | null>(null)
  const [adding, setAdding] = useState(false)
  return (
    <>
      <SavedList onPick={setEditing} action={<button className="btn primary wide" onClick={() => setAdding(true)}>+ מוצר חדש (ברקוד, חיפוש או ידני)</button>} />
      {adding && (
        <Sheet title="מוצר חדש" onClose={() => setAdding(false)}>
          <ProductFinder initialMode="scan" onPickSaved={(p) => { setAdding(false); setEditing(p) }} onNewDraft={(d) => { setAdding(false); setEditing(d) }} />
        </Sheet>
      )}
      {editing && <ProductEditor initial={editing} onClose={() => setEditing(null)} />}
    </>
  )
}

function TemplatesTab() {
  const templates = useLiveQuery(() => db.templates.toArray(), []) ?? []
  const [edit, setEdit] = useState<MealTemplate | null>(null)
  const groups = groupTemplates(templates)
  return (
    <>
      <button className="btn primary wide" onClick={() => setEdit({ name: '', category: 'בוקר', items: [] })}>+ ארוחה קבועה</button>
      {templates.length === 0 && <p className="muted small">ארוחה קבועה היא שילוב של כמה מוצרים שנוסף ליומן בלחיצה אחת.</p>}
      {groups.map(([cat, ts]) => (
        <section key={cat}>
          <h3 className="group-title">{cat}</h3>
          <ul className="list">
            {ts.map((t) => (
              <li key={t.id}>
                <button className="list-item" onClick={() => setEdit(t)}>
                  <strong>{t.name}</strong>
                  <span className="muted small">{t.items.length} פריטים{t.uses ? ` · ${t.uses} פעמים` : ''}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {edit && <TemplateEditor initial={edit} onClose={() => setEdit(null)} />}
    </>
  )
}

/** Categories ordered by total use, meals inside by use. */
export function groupTemplates(templates: MealTemplate[]): [string, MealTemplate[]][] {
  const m = new Map<string, MealTemplate[]>()
  for (const t of templates) m.set(t.category || 'אחר', [...(m.get(t.category || 'אחר') ?? []), t])
  const total = (ts: MealTemplate[]) => ts.reduce((s, t) => s + (t.uses ?? 0), 0)
  return [...m.entries()]
    .map(([c, ts]) => [c, [...ts].sort((a, b) => (b.uses ?? 0) - (a.uses ?? 0) || a.name.localeCompare(b.name, 'he'))] as [string, MealTemplate[]])
    .sort((a, b) => total(b[1]) - total(a[1]) || a[0].localeCompare(b[0], 'he'))
}

function CategoriesTab() {
  const categories = useLiveQuery(() => db.categories.orderBy('order').toArray(), []) ?? []
  const counts = useLiveQuery(async () => {
    const m = new Map<number, number>()
    for (const p of await db.products.toArray()) m.set(p.categoryId, (m.get(p.categoryId) ?? 0) + 1)
    return m
  }, []) ?? new Map()
  const [name, setName] = useState('')

  async function move(c: Category, dir: -1 | 1) {
    const i = categories.indexOf(c), j = i + dir
    if (j < 0 || j >= categories.length) return
    await db.categories.update(c.id!, { order: categories[j].order })
    await db.categories.update(categories[j].id!, { order: c.order })
  }
  async function rename(c: Category) {
    const n = prompt('שם חדש', c.name)
    if (n?.trim()) await db.categories.update(c.id!, { name: n.trim() })
  }
  async function remove(c: Category) {
    if (counts.get(c.id!)) return alert('יש מוצרים בקטגוריה הזו. העבירי אותם קודם לקטגוריה אחרת.')
    if (confirm(`למחוק את "${c.name}"?`)) await db.categories.delete(c.id!)
  }
  async function add() {
    if (!name.trim()) return
    await db.categories.add({ name: name.trim(), order: Math.max(0, ...categories.map((c) => c.order)) + 1 })
    setName('')
  }

  return (
    <>
      <ul className="list">
        {categories.map((c) => (
          <li key={c.id} className="list-item static">
            <button className="link" onClick={() => rename(c)}>{c.name} <span className="muted small">({counts.get(c.id!) ?? 0})</span></button>
            <span className="row">
              <button className="icon-btn" onClick={() => move(c, -1)} aria-label="למעלה">▲</button>
              <button className="icon-btn" onClick={() => move(c, 1)} aria-label="למטה">▼</button>
              <button className="icon-btn" onClick={() => remove(c)} aria-label="מחיקה">✕</button>
            </span>
          </li>
        ))}
      </ul>
      <div className="row">
        <input placeholder="קטגוריה חדשה" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn" onClick={add}>הוספה</button>
      </div>
    </>
  )
}
