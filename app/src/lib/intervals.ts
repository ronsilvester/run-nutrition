import type { IntervalPlan } from '../types'

export const DEFAULT_INTERVALS: IntervalPlan = { warmupKm: 2, reps: 6, fastM: 800, easyM: 400, cooldownKm: 1.5 }

/** Total planned distance of an interval session, km. */
export function intervalKm(p: IntervalPlan): number {
  const reps = p.reps ?? 0
  const blocks = reps * (p.fastM ?? 0) + Math.max(0, reps - 1) * (p.easyM ?? 0)
  return Math.round(((p.warmupKm ?? 0) + blocks / 1000 + (p.cooldownKm ?? 0)) * 100) / 100
}

/** "6×800 / 400" */
export function intervalShort(p: IntervalPlan): string {
  if (!p.reps || !p.fastM) return ''
  return `${p.reps}×${p.fastM}${p.easyM ? ` / ${p.easyM}` : ''}`
}
