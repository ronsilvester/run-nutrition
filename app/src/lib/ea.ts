import { db } from '../db'
import { CONFIG } from '../engine/config'
import { workoutGrossKcal } from '../engine/engine'
import { lowEnergyAvailability } from '../engine/advice'
import { trendWeight } from '../engine/trend'
import { sum } from './nutrition'
import { addDays } from './dates'

/** Energy availability over the last 3 days with logged food (within the past week), before `date`. */
export async function energyAvailability(date: string) {
  const profile = await db.profile.get('me')
  const weights = await db.weights.toArray()
  const kg = trendWeight(weights, date)
  if (!profile || !kg) return { warn: false }
  const from = addDays(date, -7)
  const food = await db.food.where('date').between(from, date, true, false).toArray()
  const workouts = await db.workouts.where('date').between(from, date, true, false).toArray()
  const days = [...new Set(food.map((f) => f.date))].sort()
  const series = days.map((d) => ({
    intake: sum(food.filter((f) => f.date === d)).kcal,
    exercise: workouts.filter((w) => w.date === d).reduce((s, w) => s + workoutGrossKcal(w, kg), 0),
  }))
  const ffm = kg * (1 - (profile.bodyFatPct ?? CONFIG.defaultBodyFatPct[profile.sex]) / 100)
  return lowEnergyAvailability(series, ffm)
}
