import type { Nutrients } from '../types'

/**
 * High in protein: ≥20% of energy from protein (EU Reg. 1924/2006 "high protein" claim) and ≥3 g per 100 g,
 * so watery vegetables don't qualify. Protein raises satiety and protects lean mass in a deficit (Leidy 2015; ISSN 2017).
 */
export function isHighProtein(n: Nutrients, gramsKnown = true): boolean {
  // Without a unit weight only the energy share can be checked (shown as a partial tag).
  return n.kcal > 0 && (!gramsKnown || n.protein >= 3) && (4 * n.protein) / n.kcal >= 0.2
}

/**
 * Good before a workout: mostly carbohydrate (≥60% of energy), little fat (≤15%) and little fibre (≤12% of the carbs),
 * which lowers the risk of gut trouble while running (ACSM 2016; de Oliveira et al. 2014). Needs a known fibre value.
 */
export function isPreWorkout(n: Nutrients): boolean {
  if (n.kcal < 40 || n.fiber == null) return false
  return (4 * n.carbs) / n.kcal >= 0.6 && (9 * n.fat) / n.kcal <= 0.15 && n.fiber <= 0.12 * n.carbs
}

/**
 * Atwater check: 4·protein + 4·carbs + 9·fat + 2·fibre should be close to the stated kcal.
 * A big gap usually means a data-entry error (common in crowd-sourced Open Food Facts data).
 * Not used for alcoholic drinks: alcohol adds ~7 kcal/g that the label's macros don't show.
 */
export function kcalMismatch(n: Nutrients): { estimated: number } | null {
  const est = 4 * n.protein + 4 * n.carbs + 9 * n.fat + 2 * (n.fiber ?? 0)
  const tol = Math.max(0.15 * n.kcal, 20)
  return Math.abs(est - n.kcal) > tol ? { estimated: Math.round(est) } : null
}
