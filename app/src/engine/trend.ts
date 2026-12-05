import { diffDays } from '../lib/dates'
import type { WeightEntry } from '../types'

const ALPHA = 0.1 // per day

/**
 * Exponentially smoothed weight trend as of `date`, so a single salty/fluid-heavy morning barely moves targets.
 * Gaps between weigh-ins are treated as days with no new information.
 */
export function trendWeight(entries: WeightEntry[], date: string): number | null {
  const sorted = entries.filter((e) => e.date <= date).sort((a, b) => a.date.localeCompare(b.date))
  if (!sorted.length) return null
  let trend = sorted[0].kg
  for (let i = 1; i < sorted.length; i++) {
    const gap = Math.max(1, diffDays(sorted[i].date, sorted[i - 1].date))
    // A longer gap means the new reading deserves more weight, up to a full replacement.
    const a = 1 - Math.pow(1 - ALPHA, Math.min(gap, 30))
    trend += a * (sorted[i].kg - trend)
  }
  return Math.round(trend * 10) / 10
}

/** Trend series for a chart: one point per weigh-in. */
export function trendSeries(entries: WeightEntry[]): { date: string; kg: number; trend: number }[] {
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date))
  return sorted.map((e) => ({ date: e.date, kg: e.kg, trend: trendWeight(sorted, e.date)! }))
}
