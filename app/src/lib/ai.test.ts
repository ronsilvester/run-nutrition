import { describe, expect, it } from 'vitest'
import { fitUnit, toSuggestions } from './ai'
import type { Product } from '../types'

const n = { kcal: 1, protein: 0, carbs: 0, fat: 0, fiber: null, iron: null, calcium: null }
const roll = (id: number, uses: number): Product => ({ id, name: `לחמנייה ${id}`, categoryId: 1, source: 'manual', per100: n, units: [{ name: 'לחמנייה', grams: 80 }], uses })
const egg: Product = { id: 9, name: 'ביצה', categoryId: 1, source: 'manual', per100: n, units: [{ name: 'ביצה', grams: 100 }], perUnit: { name: 'ביצה' } }

describe('free-text suggestions', () => {
  it('picks the most used product and keeps the others as alternatives', () => {
    const [s] = toSuggestions([{ phrase: 'לחמנייה', product_ids: [1, 2, 3], qty: 1, unit: 'לחמנייה' }], [roll(1, 2), roll(2, 9), roll(3, 0)])
    expect(s.chosen?.id).toBe(2)
    expect(s.alternatives.map((p) => p.id)).toEqual([2, 1, 3])
  })
  it('leaves unmatched phrases without a product', () => {
    const [s] = toSuggestions([{ phrase: 'פיצה', product_ids: [], qty: 1, unit: 'גרם' }], [roll(1, 0)])
    expect(s.chosen).toBeUndefined()
  })
  it('fits the unit to the product', () => {
    expect(fitUnit(egg, 'גרם', 120)).toEqual({ unitLabel: 'ביצה', qty: 1 })
    expect(fitUnit(roll(1, 0), 'גרם', 120)).toEqual({ unitLabel: 'גרם', qty: 120 })
    expect(fitUnit(roll(1, 0), 'פרוסה', 2)).toEqual({ unitLabel: 'לחמנייה', qty: 2 })
  })
})
