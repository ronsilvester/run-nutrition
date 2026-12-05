import { CONFIG, type Config } from './config'
import type { DailyTargets, Profile, Workout } from '../types'

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
const r = (x: number) => Math.round(x)

/** Piecewise-linear interpolation over [x, y] anchors, flat beyond the ends. */
export function interp(anchors: [number, number][], x: number): number {
  if (x <= anchors[0][0]) return anchors[0][1]
  for (let i = 1; i < anchors.length; i++) {
    const [x1, y1] = anchors[i]
    if (x <= x1) {
      const [x0, y0] = anchors[i - 1]
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)
    }
  }
  return anchors[anchors.length - 1][1]
}

export function bmrMifflin(sex: Profile['sex'], kg: number, heightCm: number, age: number): number {
  return 10 * kg + 6.25 * heightCm - 5 * age + (sex === 'female' ? -161 : 5)
}

export const isRun = (w: Workout, c: Config = CONFIG) => c.runTypes.includes(w.type)

/** Duration and distance, using what was actually done when available. */
export function resolve(w: Workout, c: Config = CONFIG): { durationMin: number; distanceKm: number } {
  if (w.status === 'skipped' || w.type === 'rest') return { durationMin: 0, distanceKm: 0 }
  const a = w.status === 'done' ? w.actual ?? {} : {}
  let dur = a.durationMin ?? w.durationMin
  let dist = a.distanceKm ?? w.distanceKm
  const pace = c.defaultPace[w.type]
  if (dur == null && dist != null && pace) dur = dist * pace
  if (dist == null && dur != null && pace) dist = dur / pace
  return { durationMin: dur ?? 0, distanceKm: isRun(w, c) ? dist ?? 0 : 0 }
}

export function workoutLoad(w: Workout, c: Config = CONFIG): number {
  if (w.status === 'done' && w.actual?.load != null) return w.actual.load
  return resolve(w, c).durationMin * c.intensity[w.type]
}

export const dayLoad = (ws: Workout[], c: Config = CONFIG) => ws.reduce((s, w) => s + workoutLoad(w, c), 0)

export const isKeyWorkout = (w: Workout, c: Config = CONFIG) =>
  w.status !== 'skipped' && (c.keyTypes.includes(w.type) || workoutLoad(w, c) >= c.keyLoad)

export const isKeyDay = (ws: Workout[], c: Config = CONFIG) => ws.some((w) => isKeyWorkout(w, c))

/** Gross kcal of a workout (what a watch reports). */
export function workoutGrossKcal(w: Workout, kg: number, c: Config = CONFIG): number {
  if (w.status === 'skipped' || w.type === 'rest') return 0
  if (w.status === 'done' && w.actual?.kcal) return w.actual.kcal
  const { durationMin, distanceKm } = resolve(w, c)
  if (isRun(w, c)) return c.runKcalPerKgKm * kg * distanceKm
  return (w.type === 'cross' ? c.crossMet : c.strengthMet) * kg * (durationMin / 60)
}

/** Net exercise kcal = gross minus the resting energy already counted in BMR. */
export function exerciseNet(ws: Workout[], kg: number, bmr: number, c: Config = CONFIG): number {
  return ws.reduce((s, w) => {
    const gross = workoutGrossKcal(w, kg, c)
    return s + Math.max(0, gross - (bmr / 1440) * resolve(w, c).durationMin)
  }, 0)
}

export interface DayInput {
  profile: Profile
  age: number
  trendKg: number
  /** Workouts of every day of the week (Sun..Sat), index `dayIndex` is the day computed. */
  week: Workout[][]
  dayIndex: number
  tomorrow: Workout[]
  /** Sum over past days of this week of (actual expenditure − planned expenditure). */
  weeklyGap: number
  /** Workouts of the Sunday after this week (only matters for Saturday's deficit share). */
  nextWeekFirst?: Workout[]
  /** Optional measured values (phase 2: Garmin). When missing, estimates are used. */
  measured?: { bmr?: number; neat?: number }
}

/** Share of the weekly deficit each day carries: high on easy days, near zero on loaded days and before key sessions. */
export function deficitShares(week: Workout[][], nextWeekFirst: Workout[], c: Config = CONFIG): number[] {
  const s = c.deficitShare
  return week.map((ws, i) => {
    const next = i < 6 ? week[i + 1] : nextWeekFirst
    let share = isKeyDay(ws, c) ? s.keyDay : Math.max(s.min, 1 - dayLoad(ws, c) / s.loadForZero)
    if (isKeyDay(next, c)) share *= s.beforeKeyFactor
    return share
  })
}

export function computeDay(input: DayInput, c: Config = CONFIG): Omit<DailyTargets, 'date' | 'computedAt'> {
  const { profile, age, trendKg: kg, week, dayIndex, tomorrow, weeklyGap } = input
  const today = week[dayIndex]
  const notes: string[] = []

  const estimated = input.measured?.bmr == null
  const bmr = input.measured?.bmr ?? bmrMifflin(profile.sex, kg, profile.heightCm, age)
  const neat = input.measured?.neat ?? bmr * (c.activityFactors[profile.activityLevel] - 1)
  const exNet = exerciseNet(today, kg, bmr, c)
  const exGross = today.reduce((s, w) => s + workoutGrossKcal(w, kg, c), 0)
  const expenditure = bmr + neat + exNet

  // Deficit from a capped weekly rate of loss, spread by load.
  const rate = clamp(profile.goalRatePct, 0, c.maxWeeklyLossPct)
  const weeklyDeficit = (rate / 100) * kg * c.kcalPerKgTissue
  const shares = deficitShares(week, input.nextWeekFirst ?? (dayIndex === 6 ? tomorrow : []), c)
  const total = shares.reduce((a, b) => a + b, 0)
  const deficit = total ? (weeklyDeficit * shares[dayIndex]) / total : 0
  const base = expenditure - deficit

  // Weekly gap (actual vs planned burn so far) spread over the remaining days, capped per day.
  const remaining = 7 - dayIndex
  const cap = base * c.maxDailyAdjustPct
  const weeklyAdjustment = clamp(weeklyGap / remaining, -cap, cap)
  let kcal = base + weeklyAdjustment

  // Energy availability floor (IOC RED-S).
  const bf = (profile.bodyFatPct ?? c.defaultBodyFatPct[profile.sex]) / 100
  const ffm = kg * (1 - bf)
  const floor = c.eaFloor * ffm + exGross
  const eaFloorApplied = kcal < floor
  if (eaFloorApplied) {
    kcal = floor
    notes.push('היעד הועלה לרצפת זמינות האנרגיה המינימלית (30 קק"ל לק"ג מסה רזה)')
  }

  // Protein: higher end when the deficit is larger.
  const defFrac = expenditure > 0 ? Math.max(0, expenditure - kcal) / expenditure : 0
  const pGkg = c.protein.min + (c.protein.max - c.protein.min) * clamp(defFrac / c.protein.deficitForMax, 0, 1)
  let protein = pGkg * kg

  // Carbs: continuous in today's load, pulled up toward tomorrow's need.
  const load = dayLoad(today, c)
  const loadTomorrow = dayLoad(tomorrow, c)
  const cToday = interp(c.carbAnchors, load)
  const cTomorrow = interp(c.carbAnchors, loadTomorrow)
  const cGkg = cToday + c.tomorrowCarbWeight * Math.max(0, cTomorrow - cToday)
  let carbs = cGkg * kg

  // Fat gets the rest but never below its minimum. If short: protein toward its minimum, then carbs a little, then let kcal rise.
  const fatMin = Math.max((c.fat.minPctEnergy * kcal) / 9, c.fat.minGPerKg * kg)
  let fat = (kcal - 4 * protein - 4 * carbs) / 9
  if (fat < fatMin) {
    let missing = (fatMin - fat) * 9
    const pCut = Math.min(missing / 4, protein - c.protein.min * kg)
    protein -= pCut
    missing -= pCut * 4
    const cCut = Math.min(missing / 4, carbs - Math.max(0, cGkg - c.carbFlexGPerKg) * kg)
    carbs -= cCut
    missing -= cCut * 4
    fat = fatMin
    if (missing > 5) {
      kcal += missing
      notes.push('הקלוריות הועלו מעט כדי לשמור על פחמימות לאימון ועל שומן מינימלי')
    }
  }

  const beforeKey = isKeyDay(tomorrow, c) || today.some((w) => w.type === 'race' && w.status !== 'done')
  let fiber = clamp((c.fiber.per1000kcal * kcal) / 1000, c.fiber.min, c.fiber.max)
  if (beforeKey) {
    fiber *= c.fiber.beforeKeyFactor
    notes.push('סיבים מופחתים לקראת אימון מפתח')
  }

  const sweatMl = today.reduce((s, w) =>
    s + (w.status === 'done' && w.actual?.sweatMl ? w.actual.sweatMl : (c.water.sweatLPerHour * resolve(w, c).durationMin * 1000) / 60), 0)
  const waterMl = c.water.mlPerKg * kg + sweatMl

  if (estimated) notes.push('ההוצאה הקלורית היא אומדן עד לחיבור גרמין')

  return {
    kcal: r(kcal), protein: r(protein), carbs: r(carbs), fat: r(fat), fiber: r(fiber),
    iron: c.iron[profile.sex], calcium: c.calcium, waterMl: Math.round(waterMl / 50) * 50,
    trendKg: kg, load: r(load), bmr: r(bmr), neat: r(neat), exerciseNet: r(exNet),
    plannedExpenditure: r(expenditure), deficit: r(deficit), weeklyAdjustment: r(weeklyAdjustment),
    eaFloorApplied, estimated, notes,
  }
}
