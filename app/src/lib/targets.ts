import { db } from '../db'
import { computeDay, exerciseNet } from '../engine/engine'
import { actualExpenditure, learnConfig, measuredEnergy } from '../engine/garmin'
import { trendWeight } from '../engine/trend'
import type { DailyTargets, Workout } from '../types'
import { addDays, ageYears, today, weekDays } from './dates'

async function workoutsOn(dates: string[]): Promise<Workout[]> {
  return db.workouts.where('date').anyOf(dates).toArray()
}

async function compute(date: string): Promise<DailyTargets | null> {
  const profile = await db.profile.get('me')
  if (!profile) return null
  const kg = trendWeight(await db.weights.toArray(), date)
  if (kg == null) return null

  const days = weekDays(date)
  const dayIndex = days.indexOf(date)
  const nextSunday = addDays(days[6], 1)
  const all = await workoutsOn([...days, nextSunday])
  const week = days.map((d) => all.filter((w) => w.date === d))
  const nextWeekFirst = all.filter((w) => w.date === nextSunday)
  const tomorrow = dayIndex < 6 ? week[dayIndex + 1] : nextWeekFirst

  // Personalised from the watch: intensity per workout type, running cost, resting and daily-activity energy.
  const history = await db.workouts.where('date').between(addDays(date, -90), date).toArray()
  const config = learnConfig(history, kg)
  const garminDays = await db.garminDaily.where('date').between(addDays(date, -30), date).toArray()
  const garminActs = await db.garminActivities.where('date').between(addDays(date, -30), date).toArray()
  const measured = measuredEnergy(garminDays, garminActs, date, config)

  // Weekly gap: what was actually burned on earlier days of this week vs what their locked targets assumed.
  let weeklyGap = 0
  for (let j = 0; j < dayIndex; j++) {
    const t = await db.targets.get(days[j])
    if (!t) continue
    const watch = actualExpenditure(garminDays.find((d) => d.date === days[j]))
    const actual = watch ?? t.bmr + t.neat + exerciseNet(week[j], t.trendKg, t.bmr, config)
    weeklyGap += actual - t.plannedExpenditure
  }

  const result = computeDay({
    profile, age: ageYears(profile.birthDate, date), trendKg: kg, week, dayIndex, tomorrow, nextWeekFirst, weeklyGap, measured,
  }, config)
  return { ...result, date, computedAt: Date.now() }
}

/**
 * Today's target is computed once and then locked; it changes only when `force` is set
 * (the user edited today's workout). Future days are previews and are never stored.
 */
export async function ensureTargets(date: string, force = false): Promise<DailyTargets | null> {
  const existing = await db.targets.get(date)
  if (existing && !force) return existing
  const t = await compute(date)
  if (t && date <= today()) await db.targets.put(t)
  return t
}
