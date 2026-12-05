/** Pure functions that turn Garmin data into engine inputs. No I/O here, so it can be tested. */
import { CONFIG, type Config } from './config'
import type { GarminActivity, GarminDay, Workout, WorkoutType } from '../types'
import { addDays } from '../lib/dates'

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN
}

/** Load from time in HR zones; falls back to Garmin TE-based guess when zones are missing. */
export function zoneLoad(a: GarminActivity, c: Config = CONFIG): number | undefined {
  if (!a.zoneMin) return undefined
  const load = a.zoneMin.reduce<number>((s, m, i) => s + (m ?? 0) * c.zoneWeights[i], 0)
  return load > 0 ? Math.round(load) : undefined
}

/**
 * Which planned type an activity fulfils (or is, when nothing was planned). Walks are daily activity, not workouts.
 * Intensity comes from time in HR zones: Garmin's Training Effect saturates when HR settings are off.
 */
export function inferType(a: GarminActivity, c: Config = CONFIG): WorkoutType | null {
  if (a.kind === 'walk') return null
  if (a.kind === 'strength') return 'strength'
  if (a.kind === 'cross') return 'cross'
  const dur = a.durationMin ?? 0
  const perMin = dur ? (zoneLoad(a, c) ?? 0) / dur : 0
  const z5 = a.zoneMin?.[4] ?? 0
  if ((a.anaerobicTE ?? 0) >= 2.5 || (dur < 90 && z5 >= 0.12 * dur)) return 'intervals'
  if (dur >= 90) return 'long'
  if (perMin >= 1.35) return 'tempo'
  return 'easy'
}

const family = (t: WorkoutType, c: Config) => (c.runTypes.includes(t) ? 'run' : t)

export function actualFrom(a: GarminActivity, c: Config = CONFIG): NonNullable<Workout['actual']> {
  return {
    durationMin: a.durationMin ?? undefined,
    distanceKm: a.kind === 'run' ? a.distanceKm ?? undefined : undefined,
    avgHr: a.avgHr ?? undefined,
    kcal: a.kcal ?? undefined,
    load: zoneLoad(a, c),
    sweatMl: a.sweatMl ?? undefined,
  }
}

/**
 * Link synced activities to the coach's plan.
 * - An activity fills the first open planned workout of the same family (run / strength / cross) that day.
 * - An activity with no plan becomes a new 'done' workout.
 * - A planned workout on a past synced day with no activity becomes 'skipped'.
 * Idempotent: activities already linked are ignored.
 */
export function matchActivities(
  workouts: Workout[], activities: GarminActivity[], syncedDays: string[], today: string, c: Config = CONFIG,
): Workout[] {
  const changed = new Map<Workout, Workout>()
  const linked = new Set(workouts.map((w) => w.garminActivityId).filter((x) => x != null))
  // Planned, entered by hand as done, or auto-skipped earlier (the watch may sync late) – all can take an activity.
  const open = workouts.filter((w) => w.garminActivityId == null && w.type !== 'rest' &&
    (w.status !== 'skipped' || w.autoSkipped))
  const created: Workout[] = []

  for (const a of [...activities].sort((x, y) => (x.date + (x.time ?? '')).localeCompare(y.date + (y.time ?? '')))) {
    if (linked.has(a.id)) continue
    const type = inferType(a, c)
    if (!type) continue
    const slot = open.find((w) => w.date === a.date && !changed.has(w) && family(w.type, c) === family(type, c))
    if (slot) {
      changed.set(slot, { ...slot, status: 'done', garminActivityId: a.id, actual: actualFrom(a, c), autoSkipped: undefined })
    } else {
      created.push({ date: a.date, type, time: a.time ?? undefined, status: 'done', garminActivityId: a.id, actual: actualFrom(a, c) })
    }
  }

  const synced = new Set(syncedDays)
  for (const w of open) {
    if (!changed.has(w) && w.status === 'planned' && w.date < today && synced.has(w.date)) {
      changed.set(w, { ...w, status: 'skipped', autoSkipped: true })
    }
  }
  return [...changed.values(), ...created]
}

/**
 * Resting and daily-activity energy from the watch: averages of the last N full days before `date`.
 * Daily activity excludes workouts (their energy is counted separately, per workout).
 */
export function measuredEnergy(
  days: GarminDay[], activities: GarminActivity[], date: string, c: Config = CONFIG,
): { bmr: number; neat: number } | undefined {
  const from = addDays(date, -c.measuredDays)
  const window = days.filter((d) => d.date >= from && d.date < date && d.bmrKcal != null && d.activeKcal != null)
  if (window.length < 3) return undefined
  const bmr = window.reduce((s, d) => s + d.bmrKcal!, 0) / window.length
  const neat = window.reduce((s, d) => {
    const workoutKcal = activities
      .filter((a) => a.date === d.date && a.kind !== 'walk')
      .reduce((t, a) => t + (a.activeKcal ?? 0), 0)
    return s + Math.max(0, d.activeKcal! - workoutKcal)
  }, 0) / window.length
  return { bmr: Math.round(bmr), neat: Math.round(neat) }
}

/** What a full day actually cost, per the watch. */
export function actualExpenditure(day: GarminDay | undefined): number | undefined {
  return day?.bmrKcal != null && day.activeKcal != null ? day.bmrKcal + day.activeKcal : undefined
}

/**
 * A personalised config: intensity per workout type and running cost, learned from recent done workouts.
 * Falls back to the defaults until there are enough samples.
 */
export function learnConfig(workouts: Workout[], kg: number, c: Config = CONFIG): Config {
  const done = workouts
    .filter((w) => w.status === 'done' && w.actual?.durationMin)
    .sort((a, b) => b.date.localeCompare(a.date))
  const intensity = { ...c.intensity }
  for (const type of Object.keys(intensity) as WorkoutType[]) {
    const ratios = done
      .filter((w) => w.type === type && w.actual?.load != null)
      .slice(0, c.learn.samples)
      .map((w) => w.actual!.load! / w.actual!.durationMin!)
    if (ratios.length >= c.learn.minSamples) intensity[type] = Math.round(median(ratios) * 100) / 100
  }
  const costs = done
    .filter((w) => c.runTypes.includes(w.type) && w.actual?.kcal && w.actual.distanceKm)
    .slice(0, 10)
    .map((w) => w.actual!.kcal! / (kg * w.actual!.distanceKm!))
  const runKcalPerKgKm = costs.length >= c.learn.minSamples
    ? Math.min(c.runKcalRange[1], Math.max(c.runKcalRange[0], median(costs)))
    : c.runKcalPerKgKm
  return { ...c, intensity, runKcalPerKgKm }
}
