import { db } from '../db'
import type { Product } from '../types'
import { GRAM_UNIT } from './nutrition'
import { unitOnly } from './recipe'
import { clean, timeoutSignal } from './garmin'

export interface ParsedItem { phrase: string; product_ids: number[]; qty: number; unit: string }

/** One line of the user's text, matched to saved products: the most used is chosen, the rest are offered. */
export interface Suggestion { phrase: string; chosen?: Product; alternatives: Product[]; qty: number; unitLabel: string }

export const aiAvailable = (s?: { serverUrl?: string; appSecret?: string }) => !!(s?.serverUrl && s.appSecret)

/** Unit for a product: the one asked for if it has it, else grams when allowed, else its first unit. */
export function fitUnit(p: Product, unit: string, qty: number): { unitLabel: string; qty: number } {
  if (p.units.some((u) => u.name === unit)) return { unitLabel: unit, qty }
  if (unit === GRAM_UNIT && !unitOnly(p)) return { unitLabel: GRAM_UNIT, qty }
  return p.units[0] ? { unitLabel: p.units[0].name, qty: unit === GRAM_UNIT ? 1 : qty } : { unitLabel: GRAM_UNIT, qty: unit === GRAM_UNIT ? qty : 100 * qty }
}

/** Most used first; then most recent; then name. */
export function byUse(a: Product, b: Product) {
  return (b.uses ?? 0) - (a.uses ?? 0) || (b.lastUsed ?? 0) - (a.lastUsed ?? 0) || a.name.localeCompare(b.name, 'he')
}

export function toSuggestions(items: ParsedItem[], products: Product[]): Suggestion[] {
  return items.map((i) => {
    const alternatives = i.product_ids.map((id) => products.find((p) => p.id === id)).filter((p): p is Product => !!p).sort(byUse)
    const chosen = alternatives[0]
    const u = chosen ? fitUnit(chosen, i.unit, i.qty) : { unitLabel: i.unit, qty: i.qty }
    return { phrase: i.phrase, chosen, alternatives, ...u }
  })
}

const ERRORS: Record<string, string> = {
  ai_not_configured: 'הבינה המלאכותית עוד לא הוגדרה בשרת (חסר מפתח).',
  ai_bad_key: 'המפתח של הבינה המלאכותית בשרת לא תקין.',
  ai_busy: 'יותר מדי בקשות כרגע – נסי שוב עוד דקה.',
  ai_no_answer: 'לא הצלחתי לזהות. נסי לנסח אחרת או להוסיף ידנית.',
}

export async function parseFoodText(text: string): Promise<Suggestion[]> {
  const s = await db.settings.get('garmin')
  if (!aiAvailable(s)) throw new Error('צריך קודם לחבר את השרת בהגדרות (⚙).')
  const products = await db.products.toArray()
  let res: Response
  try {
    res = await fetch(clean(s!.serverUrl).replace(/\/$/, '') + '/parse-food', {
      method: 'POST',
      headers: { Authorization: `Bearer ${clean(s!.appSecret)}`, 'Content-Type': 'application/json' },
      // Only names and unit names leave the phone, not nutrition or history.
      body: JSON.stringify({ text, products: products.map((p) => ({ id: p.id, name: p.name, brand: p.brand ?? null, units: p.units.map((u) => u.name) })) }),
      signal: timeoutSignal(60_000),
    })
  } catch {
    throw new Error('אין חיבור לשרת – בדקי אינטרנט ונסי שוב.')
  }
  const json = await res.json().catch(() => ({}))
  if (res.status === 401) throw new Error('הקוד הסודי של השרת לא תואם.')
  if (!res.ok) throw new Error(ERRORS[json.detail] ?? `שגיאת שרת (${res.status})`)
  return toSuggestions(json.items ?? [], products)
}
