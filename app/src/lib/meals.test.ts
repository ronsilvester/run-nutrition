import { describe, expect, it } from 'vitest'
import { groupMeals } from './meals'
import type { FoodEntry } from '../types'

const e = (id: number, mealId?: string) => ({ id, mealId } as FoodEntry)

describe('groupMeals', () => {
  it('keeps singles alone and a meal together at its first item', () => {
    const g = groupMeals([e(1), e(2, 'a'), e(3), e(4, 'a'), e(5, 'b')])
    expect(g.map((x) => x.map((y) => y.id))).toEqual([[1], [2, 4], [3], [5]])
  })
})
