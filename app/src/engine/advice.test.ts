import { describe, expect, it } from 'vitest'
import { lowEnergyAvailability, recovery } from './advice'
import type { GarminDay } from '../types'

const day = (date: string, hrv: number | null, restingHr: number | null): GarminDay =>
  ({ date, bmrKcal: null, activeKcal: null, totalKcal: null, steps: null, restingHr, bodyBattery: null, hrv, sleepMin: null })
const week = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'].map((d) => day(d, 50, 55))

describe('recovery', () => {
  it('needs a few days of history', () => {
    expect(recovery(day('2026-12-08', 50, 55), week.slice(0, 2)).status).toBe('learning')
  })
  it('is ok near baseline', () => {
    expect(recovery(day('2026-12-08', 48, 56), week)).toMatchObject({ status: 'ok', hrvPct: -4, rhrDiff: 1 })
  })
  it('is low when HRV drops ≥10% or resting HR rises ≥5', () => {
    expect(recovery(day('2026-12-08', 44, 55), week).status).toBe('low')
    expect(recovery(day('2026-12-08', 50, 61), week).status).toBe('low')
  })
})

describe('energy availability', () => {
  it('warns only when every recent day is under the floor', () => {
    const ffm = 45 // floor 30 → 1350 kcal net
    expect(lowEnergyAvailability([{ intake: 1600, exercise: 400 }, { intake: 1500, exercise: 300 }, { intake: 1400, exercise: 200 }], ffm).warn).toBe(true)
    expect(lowEnergyAvailability([{ intake: 1600, exercise: 400 }, { intake: 2000, exercise: 300 }, { intake: 1400, exercise: 200 }], ffm).warn).toBe(false)
    expect(lowEnergyAvailability([{ intake: 1000, exercise: 0 }], ffm).warn).toBe(false)
  })
})
