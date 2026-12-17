import type { FoodEntry } from '../types'

/** Entries in logging order; items logged as one meal stay together under the first one's place. */
export function groupMeals(entries: FoodEntry[]): FoodEntry[][] {
  const out: FoodEntry[][] = []
  const byMeal = new Map<string, FoodEntry[]>()
  for (const e of entries) {
    if (!e.mealId) { out.push([e]); continue }
    const g = byMeal.get(e.mealId)
    if (g) g.push(e)
    else { const n = [e]; byMeal.set(e.mealId, n); out.push(n) }
  }
  return out
}
