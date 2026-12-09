import { describe, expect, it } from 'vitest'
import { isHighProtein, isPreWorkout, kcalMismatch } from './tags'
import type { Nutrients } from '../types'

const n = (kcal: number, protein: number, carbs: number, fat: number, fiber: number | null = null): Nutrients =>
  ({ kcal, protein, carbs, fat, fiber, iron: null, calcium: null })

describe('tags', () => {
  it('high protein', () => {
    expect(isHighProtein(n(98, 11, 3.5, 4.5))).toBe(true) // cottage 5%
    expect(isHighProtein(n(15, 0.7, 3, 0.1))).toBe(false) // cucumber
    expect(isHighProtein(n(250, 9, 49, 3))).toBe(false) // bread
  })
  it('pre-workout', () => {
    expect(isPreWorkout(n(89, 1.1, 23, 0.3, 2.6))).toBe(true) // banana
    expect(isPreWorkout(n(380, 13, 60, 7, 10))).toBe(false) // oats: fibre and fat
    expect(isPreWorkout(n(89, 1.1, 23, 0.3))).toBe(false) // fibre unknown
  })
  it('atwater mismatch', () => {
    expect(kcalMismatch(n(89, 1.1, 23, 0.3, 2.6))).toBeNull()
    expect(kcalMismatch(n(400, 1.1, 23, 0.3, 2.6))).not.toBeNull()
  })
})
