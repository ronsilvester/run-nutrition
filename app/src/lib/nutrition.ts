import type { FoodEntry, Nutrients, Product } from '../types'

export const NUTRIENT_KEYS = ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'iron', 'calcium'] as const
export type NutrientKey = (typeof NUTRIENT_KEYS)[number]

export const NUTRIENT_LABEL: Record<NutrientKey, string> = {
  kcal: 'קלוריות', protein: 'חלבון', carbs: 'פחמימות', fat: 'שומן', fiber: 'סיבים', iron: 'ברזל', calcium: 'סידן',
}
export const NUTRIENT_UNIT: Record<NutrientKey, string> = {
  kcal: 'קק"ל', protein: "ג'", carbs: "ג'", fat: "ג'", fiber: "ג'", iron: 'מ"ג', calcium: 'מ"ג',
}

export type Totals = Record<NutrientKey, number> & { partial: Partial<Record<NutrientKey, boolean>> }

export const emptyNutrients = (): Nutrients => ({ kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: null, iron: null, calcium: null })

export function scale(per100: Nutrients, grams: number): Totals {
  const t = { partial: {} } as Totals
  for (const k of NUTRIENT_KEYS) {
    const v = per100[k]
    if (v == null) t.partial[k] = true
    t[k] = ((v ?? 0) * grams) / 100
  }
  return t
}

export function sum(entries: Pick<FoodEntry, 'per100' | 'grams'>[]): Totals {
  const t = { partial: {} } as Totals
  for (const k of NUTRIENT_KEYS) t[k] = 0
  for (const e of entries) {
    const s = scale(e.per100, e.grams)
    for (const k of NUTRIENT_KEYS) {
      t[k] += s[k]
      if (s.partial[k]) t.partial[k] = true
    }
  }
  return t
}

export const GRAM_UNIT = 'גרם'

export function gramsFor(product: Product, qty: number, unitLabel: string): number {
  if (unitLabel === GRAM_UNIT) return qty
  const u = product.units.find((x) => x.name === unitLabel)
  return u ? u.grams * qty : qty
}

export function fmt(n: number, digits = 0): string {
  const f = 10 ** digits
  return String(Math.round(n * f) / f)
}
