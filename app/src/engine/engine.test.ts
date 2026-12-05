import { describe, expect, it } from 'vitest'
import { computeDay, deficitShares, interp, resolve, workoutLoad } from './engine'
import { recommendations } from './recommendations'
import { trendWeight } from './trend'
import type { Profile, Workout } from '../types'

const profile: Profile = { id: 'me', sex: 'female', birthDate: '1996-01-01', heightCm: 165, activityLevel: 1, goalRatePct: 0.5 }
const w = (type: Workout['type'], extra: Partial<Workout> = {}): Workout => ({ date: '2026-12-06', type, status: 'planned', ...extra })
const rest: Workout[] = []

const week = (days: Workout[][]) => [...days, ...Array(7 - days.length).fill(rest)]
const base = { profile, age: 30, trendKg: 60, weeklyGap: 0, tomorrow: rest }

describe('helpers', () => {
  it('interpolates and clamps', () => {
    const a: [number, number][] = [[0, 3], [100, 8]]
    expect(interp(a, -5)).toBe(3)
    expect(interp(a, 50)).toBe(5.5)
    expect(interp(a, 500)).toBe(8)
  })
  it('derives duration from distance', () => {
    expect(resolve(w('easy', { distanceKm: 10 })).durationMin).toBe(65)
    expect(resolve(w('easy', { status: 'skipped', durationMin: 60 })).durationMin).toBe(0)
  })
  it('uses actual values once done', () => {
    const done = w('easy', { durationMin: 60, status: 'done', actual: { durationMin: 30 } })
    expect(workoutLoad(done)).toBe(30)
  })
})

describe('computeDay', () => {
  it('gives more carbs on a hard day than on a rest day', () => {
    const restDay = computeDay({ ...base, week: week([rest]), dayIndex: 0 })
    const hard = computeDay({ ...base, week: week([[w('intervals', { durationMin: 75 })]]), dayIndex: 0 })
    expect(hard.carbs).toBeGreaterThan(restDay.carbs)
    expect(hard.kcal).toBeGreaterThan(restDay.kcal)
    expect(restDay.carbs / 60).toBeGreaterThanOrEqual(2.5) // curve 3 g/kg, may flex 0.5 down on tight rest days
    expect(hard.carbs / 60).toBeLessThanOrEqual(10)
  })

  it('puts more of the deficit on easy days than on key days', () => {
    const wk = week([rest, [w('long', { durationMin: 110 })], rest])
    const s = deficitShares(wk, rest)
    expect(s[1]).toBeLessThan(s[2])
    expect(s[0]).toBeLessThan(s[2]) // day before a key session
  })

  it('keeps the weekly deficit near the chosen rate', () => {
    const wk = week([[w('easy', { durationMin: 45 })], rest, [w('intervals', { durationMin: 60 })], rest, [w('long', { durationMin: 100 })], rest, rest])
    const days = wk.map((_, i) => computeDay({ ...base, week: wk, dayIndex: i, tomorrow: wk[i + 1] ?? rest }))
    const total = days.reduce((s, d) => s + d.deficit, 0)
    expect(total).toBeCloseTo(0.005 * 60 * 7700, -1)
  })

  it('caps the weekly adjustment at 10% a day', () => {
    const d = computeDay({ ...base, week: week([rest]), dayIndex: 6, weeklyGap: 5000 })
    const noGap = computeDay({ ...base, week: week([rest]), dayIndex: 6 })
    expect(d.weeklyAdjustment).toBeLessThanOrEqual(Math.round(noGap.kcal * 0.1) + 1)
    expect(d.kcal).toBeGreaterThan(noGap.kcal)
  })

  it('never goes below the energy availability floor', () => {
    const d = computeDay({ ...base, profile: { ...profile, goalRatePct: 0.7, activityLevel: 0 }, trendKg: 50, week: week([rest]), dayIndex: 0 })
    expect(d.kcal).toBeGreaterThanOrEqual(Math.round(30 * 50 * 0.75))
  })

  it('macros add up to the calories', () => {
    const d = computeDay({ ...base, week: week([[w('tempo', { durationMin: 50 })]]), dayIndex: 0 })
    expect(Math.abs(d.protein * 4 + d.carbs * 4 + d.fat * 9 - d.kcal)).toBeLessThan(15)
    expect(d.protein / 60).toBeGreaterThanOrEqual(1.8)
    expect(d.protein / 60).toBeLessThanOrEqual(2.2)
  })

  it('raises carbs and lowers fiber the day before a key session', () => {
    const plain = computeDay({ ...base, week: week([rest]), dayIndex: 0 })
    const before = computeDay({ ...base, week: week([rest, [w('long', { durationMin: 120 })]]), dayIndex: 0, tomorrow: [w('long', { durationMin: 120 })] })
    expect(before.carbs).toBeGreaterThan(plain.carbs)
    expect(before.fiber).toBeLessThan(plain.fiber)
  })
})

describe('recommendations', () => {
  it('adds during-run fuelling for long runs only', () => {
    const long = recommendations([w('long', { durationMin: 120 })], rest, 60)
    const easy = recommendations([w('easy', { durationMin: 40 })], rest, 60)
    expect(long.some((x) => x.when === 'during')).toBe(true)
    expect(easy.some((x) => x.when === 'during')).toBe(false)
  })
  it('prepares for tomorrow', () => {
    expect(recommendations(rest, [w('long', { durationMin: 100 })], 60).some((x) => x.when === 'tomorrow')).toBe(true)
  })
})

describe('trendWeight', () => {
  it('smooths a single outlier', () => {
    const t = trendWeight([{ date: '2026-12-01', kg: 60 }, { date: '2026-12-02', kg: 62 }], '2026-12-02')!
    expect(t).toBeGreaterThan(60)
    expect(t).toBeLessThan(60.5)
  })
})
