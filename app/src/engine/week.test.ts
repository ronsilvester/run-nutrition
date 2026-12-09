import { describe, expect, it } from 'vitest'
import { loadComparison, weekBalance, weekLoad } from './week'
import type { Workout } from '../types'

describe('weekBalance', () => {
  it('counts only past days with both food and watch data', () => {
    const r = weekBalance([
      { date: '2026-12-06', eaten: 1800, burned: 2200, target: 1700, partial: false },
      { date: '2026-12-07', eaten: null, burned: 2100, target: 1700, partial: false },
      { date: '2026-12-08', eaten: 2000, burned: 1900, target: 1700, partial: false },
      { date: '2026-12-09', eaten: 500, burned: 900, target: 1700, partial: true },
    ], '2026-12-09')
    expect(r).toMatchObject({ counted: 2, balance: -300, eaten: 3800, burned: 4100 })
    expect(r.kgEquivalent).toBe(-0.04)
  })
})

describe('load', () => {
  const run = (km: number, min: number): Workout => ({ date: '2026-12-06', type: 'easy', status: 'done', actual: { distanceKm: km, durationMin: min } })
  it('sums done workouts', () => {
    expect(weekLoad([run(8, 50), run(10, 60), { ...run(5, 30), status: 'planned' }])).toEqual({ load: 110, km: 18 })
  })
  it('compares with previous weeks and flags a sharp jump', () => {
    expect(loadComparison({ load: 200, km: 30 }, [{ load: 100, km: 15 }])).toBeNull()
    expect(loadComparison({ load: 200, km: 30 }, [{ load: 100, km: 15 }, { load: 140, km: 20 }])).toMatchObject({ avgLoad: 120, jump: true })
    expect(loadComparison({ load: 130, km: 20 }, [{ load: 100, km: 15 }, { load: 140, km: 20 }])?.jump).toBe(false)
  })
})
