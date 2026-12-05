import { describe, expect, it } from 'vitest'
import { inferType, learnConfig, matchActivities, measuredEnergy, zoneLoad } from './garmin'
import { CONFIG } from './config'
import { workoutLoad } from './engine'
import type { GarminActivity, GarminDay, Workout } from '../types'

const act = (p: Partial<GarminActivity>): GarminActivity => ({
  id: 1, date: '2026-12-07', time: '18:00', name: null, typeKey: 'running', kind: 'run', durationMin: 60, distanceKm: 10,
  avgHr: 145, kcal: 600, activeKcal: 545, aerobicTE: 2.8, anaerobicTE: 0.5, trainingLoad: 70, sweatMl: 700,
  zoneMin: [5, 50, 5, 0, 0], ...p,
})
const day = (date: string, p: Partial<GarminDay> = {}): GarminDay => ({
  date, bmrKcal: 1300, activeKcal: 400, totalKcal: null, steps: 8000, restingHr: 50, bodyBattery: 60, hrv: 55, sleepMin: 420, ...p,
})

describe('zoneLoad', () => {
  it('weights time in zones so an easy minute ≈ 1', () => {
    expect(zoneLoad(act({}))).toBe(Math.round(5 * 0.5 + 50 + 5 * 1.5))
    expect(zoneLoad(act({ zoneMin: null }))).toBeUndefined()
  })
})

describe('inferType', () => {
  it('reads intervals, long and tempo from the watch', () => {
    expect(inferType(act({ anaerobicTE: 3 }))).toBe('intervals')
    expect(inferType(act({ durationMin: 100 }))).toBe('long')
    expect(inferType(act({ zoneMin: [0, 10, 30, 15, 0] }))).toBe('tempo')
    expect(inferType(act({ aerobicTE: 5, zoneMin: [2, 51, 8, 0, 0] }))).toBe('easy') // saturated TE ignored
    expect(inferType(act({}))).toBe('easy')
    expect(inferType(act({ kind: 'walk' }))).toBeNull()
  })
})

describe('matchActivities', () => {
  const planned: Workout = { id: 5, date: '2026-12-07', type: 'tempo', durationMin: 50, status: 'planned' }

  it('fills the planned run with the actual one, even if the type differs', () => {
    const [w] = matchActivities([planned], [act({})], ['2026-12-07'], '2026-12-08')
    expect(w.id).toBe(5)
    expect(w.status).toBe('done')
    expect(w.type).toBe('tempo') // keeps the coach's label
    expect(w.actual?.durationMin).toBe(60)
    expect(w.garminActivityId).toBe(1)
  })

  it('creates a workout for an unplanned activity and ignores walks', () => {
    const out = matchActivities([], [act({ id: 2, kind: 'strength', typeKey: 'strength_training' }), act({ id: 3, kind: 'walk' })], [], '2026-12-08')
    expect(out).toHaveLength(1)
    expect(out[0].type).toBe('strength')
  })

  it('marks a missed planned workout as skipped once the day is over and synced', () => {
    const [w] = matchActivities([planned], [], ['2026-12-07'], '2026-12-08')
    expect(w.status).toBe('skipped')
    expect(matchActivities([planned], [], ['2026-12-07'], '2026-12-07')).toHaveLength(0) // still today
  })

  it('is idempotent', () => {
    const linked = { ...planned, status: 'done' as const, garminActivityId: 1 }
    expect(matchActivities([linked], [act({})], ['2026-12-07'], '2026-12-08')).toHaveLength(0)
  })

  it('uses the watch load once done', () => {
    const [w] = matchActivities([planned], [act({ zoneMin: [0, 0, 10, 30, 10] })], ['2026-12-07'], '2026-12-08')
    expect(workoutLoad(w)).toBe(10 * 1.5 + 30 * 2 + 10 * 2.5)
  })
})

describe('measuredEnergy', () => {
  it('averages full days before the date and removes workout energy from daily activity', () => {
    const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'].map((d) => day(d))
    days[1].activeKcal = 950
    const m = measuredEnergy(days, [act({ date: '2026-12-02', activeKcal: 550 })], '2026-12-05')!
    expect(m.bmr).toBe(1300)
    expect(m.neat).toBe(400)
  })
  it('needs a few days of data', () => {
    expect(measuredEnergy([day('2026-12-04')], [], '2026-12-05')).toBeUndefined()
  })
})

describe('learnConfig', () => {
  it('learns intensity per type and running cost', () => {
    const done = (load: number, kcal: number): Workout => ({ date: '2026-12-01', type: 'tempo', status: 'done', actual: { durationMin: 50, distanceKm: 9, load, kcal } })
    const c = learnConfig([done(90, 540), done(100, 560)], 60)
    expect(c.intensity.tempo).toBeCloseTo(1.9, 1)
    expect(c.runKcalPerKgKm).toBeCloseTo(1.02, 1)
    expect(c.intensity.easy).toBe(CONFIG.intensity.easy)
  })
})
