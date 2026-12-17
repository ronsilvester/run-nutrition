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

/**
 * Pot nutrition: sum of all ingredients, per 100 g of the cooked food (net weight of the whole pot) –
 * cooking changes weight, so raw weights can't be used. Logged in grams only.
 * A nutrient unknown in every ingredient stays unknown.
 */
export function recipeNutrition(ingredients: { per100: Nutrients; grams: number }[], netGrams: number): Pick<Product, 'per100' | 'units' | 'perUnit'> & { total: Nutrients } {
  const total = {} as Nutrients
  const per100 = {} as Nutrients
  for (const k of NUTRIENT_KEYS) {
    const known = ingredients.filter((i) => i.per100[k] != null)
    const t = known.length || k === 'kcal' || k === 'protein' || k === 'carbs' || k === 'fat'
      ? known.reduce((s, i) => s + (i.per100[k]! * i.grams) / 100, 0)
      : null
    ;(total as unknown as Record<string, number | null>)[k] = t
    ;(per100 as unknown as Record<string, number | null>)[k] = t == null ? null : round((t * 100) / netGrams)
  }
  return { per100, units: [], perUnit: undefined, total }
}

/** Net cooked weight of the whole pot: weighed minus the empty pot, plus what was eaten before weighing. */
export function netWeight(weighed?: number, potGrams?: number, eatenBefore = 0): number | undefined {
  if (!weighed) return undefined
  const net = weighed - (potGrams ?? 0)
  return net > 0 ? net + Math.max(0, eatenBefore) : undefined
}
