import type { Nutrients, Product, Unit } from '../types'
import { NUTRIENT_KEYS } from './nutrition'

/** A unit with no known weight counts as this many virtual grams (so per100 = per-unit values). */
export const VIRTUAL_UNIT_G = 100

const round = (v: number) => Math.round(v * 1000) / 1000

/** True when the product is counted only in units and grams make no sense. */
export const unitOnly = (p: Pick<Product, 'perUnit'>) => !!p.perUnit && !p.perUnit.grams

/** Per-unit values shown in the editor → stored per100 and units. Extra units are kept only when grams are known. */
export function fromPerUnit(vals: Nutrients, name: string, grams: number | undefined, extra: Unit[] = []): Pick<Product, 'per100' | 'units' | 'perUnit'> {
  const g = grams && grams > 0 ? grams : VIRTUAL_UNIT_G
  const per100 = {} as Nutrients
  for (const k of NUTRIENT_KEYS) {
    const v = vals[k]
    ;(per100 as unknown as Record<string, number | null>)[k] = v == null ? null : round((v * 100) / g)
  }
  const unit = { name, grams: g }
  const units = grams ? [unit, ...extra.filter((u) => u.name !== name)] : [unit]
  return { per100, units, perUnit: { name, grams: grams || undefined } }
}

/** Stored product → the per-unit values to show in the editor. */
export function toPerUnit(p: Pick<Product, 'per100' | 'perUnit'>): Nutrients {
  const g = p.perUnit?.grams || VIRTUAL_UNIT_G
  const out = {} as Nutrients
  for (const k of NUTRIENT_KEYS) {
    const v = p.per100[k]
    ;(out as unknown as Record<string, number | null>)[k] = v == null ? null : round((v * g) / 100)
  }
  return out
}

export const PORTION = 'מנה'

/**
 * Pot nutrition: sum of all ingredients. With the cooked net weight, values are per 100 g of cooked food
 * (cooking changes weight, so raw weights can't be used) and a portion is net / portions.
 * Without it, logging is by portion only. A nutrient unknown in every ingredient stays unknown.
 */
export function recipeNutrition(ingredients: { per100: Nutrients; grams: number }[], portions: number, netGrams?: number): Pick<Product, 'per100' | 'units' | 'perUnit'> & { total: Nutrients } {
  const total = {} as Nutrients
  for (const k of NUTRIENT_KEYS) {
    const known = ingredients.filter((i) => i.per100[k] != null)
    ;(total as unknown as Record<string, number | null>)[k] = known.length || k === 'kcal' || k === 'protein' || k === 'carbs' || k === 'fat'
      ? known.reduce((s, i) => s + (i.per100[k]! * i.grams) / 100, 0)
      : null
  }
  const n = Math.max(1, portions)
  const perPortion = {} as Nutrients
  for (const k of NUTRIENT_KEYS) {
    const v = total[k]
    ;(perPortion as unknown as Record<string, number | null>)[k] = v == null ? null : v / n
  }
  const net = netGrams && netGrams > 0 ? netGrams : undefined
  return { ...fromPerUnit(perPortion, PORTION, net ? round(net / n) : undefined), total }
}

/** Net cooked weight of the whole pot: weighed minus the empty pot, plus what was eaten before weighing. */
export function netWeight(weighed?: number, potGrams?: number, eatenBefore = 0): number | undefined {
  if (!weighed) return undefined
  const net = weighed - (potGrams ?? 0)
  return net > 0 ? net + Math.max(0, eatenBefore) : undefined
}

/**
 * Dry grains absorb water: cooked ≈ dry × factor (USDA FoodData Central dry vs cooked servings;
 * pasta ≈ 2.2–2.5, white rice ≈ 2.5–3, lentils ≈ 2.4). Cooking time changes it, so the result is an estimate.
 */
const YIELD: [RegExp, number][] = [
  [/פסטה|ספגטי|אטריות|פנה|פוזילי|מקרוני|לזניה|נודלס/, 2.3],
  [/אורז|קינואה|בורגול|כוסמת|פתיתים|קוסקוס/, 2.6],
  [/עדשים|חומוס יבש|שעועית יבשה|גרגרי חומוס/, 2.4],
]
/** Estimated cooked weight from the raw ingredients: dry grains × their yield, everything else as is. */
export function estimateCookedGrams(items: { name: string; grams: number }[]): { grams: number; grains: boolean } {
  let grams = 0, grains = false
  for (const it of items) {
    const f = /מבושל|מוכן|קפוא/.test(it.name) ? undefined : YIELD.find(([re]) => re.test(it.name))?.[1]
    if (f) grains = true
    grams += it.grams * (f ?? 1)
  }
  return { grams: Math.round(grams / 10) * 10, grains }
}
