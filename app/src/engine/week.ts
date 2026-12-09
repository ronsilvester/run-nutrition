import { CONFIG, type Config } from './config'
import { workoutLoad, resolve, isRun } from './engine'
import type { GarminDay, Workout } from '../types'

export interface DayBalance {
  date: string
  /** Logged intake, kcal (null = nothing logged). */
  eaten: number | null
  /** Total burn from the watch (resting + active), kcal. */
  burned: number | null
  /** Locked daily target, kcal. */
  target: number | null
  /** Today: the watch number is still growing. */
  partial: boolean
}

export function burnOf(d: GarminDay | undefined): number | null {
  if (!d) return null
  return d.totalKcal ?? (d.bmrKcal != null && d.activeKcal != null ? d.bmrKcal + d.activeKcal : null)
}

/**
 * The week's energy balance: only complete days (before today) that have both logged food and watch data count,
 * so a missing day never looks like a huge deficit. 7700 kcal ≈ 1 kg of body tissue (Wishnofsky 1958; Hall 2008 notes
 * this is only an approximation for short periods).
 */
export function weekBalance(days: DayBalance[], today: string) {
  const counted = days.filter((d) => d.date < today && d.eaten != null && d.burned != null)
  const balance = counted.reduce((s, d) => s + (d.eaten! - d.burned!), 0)
  return {
    counted: counted.length,
    eaten: counted.reduce((s, d) => s + d.eaten!, 0),
    burned: counted.reduce((s, d) => s + d.burned!, 0),
    balance: Math.round(balance),
    kgEquivalent: Math.round((balance / 7700) * 100) / 100,
  }
}

export interface WeekLoad { load: number; km: number }

/** Done workouts only: what was actually trained. */
export function weekLoad(ws: Workout[], c: Config = CONFIG): WeekLoad {
  const done = ws.filter((w) => w.status === 'done')
  return {
    load: Math.round(done.reduce((s, w) => s + workoutLoad(w, c), 0)),
    km: Math.round(done.filter((w) => isRun(w, c)).reduce((s, w) => s + resolve(w, c).distanceKm, 0) * 10) / 10,
  }
}

/**
 * This week against the average of the previous 4 (acute:chronic ratio, Gabbett 2016).
 * Shown as information only: the ratio's predictive value is disputed (Impellizzeri et al. 2020).
 * A "sharp jump" is a ratio above 1.3. Needs at least 2 previous weeks with training.
 */
export function loadComparison(thisWeek: WeekLoad, previous: WeekLoad[]) {
  const prev = previous.filter((w) => w.load > 0)
  if (prev.length < 2) return null
  const avg = prev.reduce((s, w) => s + w.load, 0) / prev.length
  const avgKm = prev.reduce((s, w) => s + w.km, 0) / prev.length
  const ratio = avg > 0 ? thisWeek.load / avg : 0
  return { avgLoad: Math.round(avg), avgKm: Math.round(avgKm * 10) / 10, ratio: Math.round(ratio * 100) / 100, jump: ratio > 1.3 }
}
