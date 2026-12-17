import { describe, expect, it } from 'vitest'
import { estimateCookedGrams, fromPerUnit, netWeight, recipeNutrition, toPerUnit, unitOnly } from './recipe'
import { scale } from './nutrition'

const egg = { kcal: 70, protein: 6, carbs: 0.5, fat: 5, fiber: 0, iron: 0.9, calcium: null }

describe('per-unit products', () => {
  it('without weight: per100 holds per-unit values, one virtual 100 g unit', () => {
    const p = fromPerUnit(egg, 'ביצה', undefined, [{ name: 'x', grams: 5 }])
    expect(p.per100.kcal).toBe(70)
    expect(p.units).toEqual([{ name: 'ביצה', grams: 100 }])
    expect(unitOnly(p)).toBe(true)
    expect(scale(p.per100, 2 * 100).protein).toBe(12)
  })
  it('with weight: converts to per 100 g and keeps extra units', () => {
    const p = fromPerUnit(egg, 'ביצה', 50, [{ name: 'חצי', grams: 25 }])
    expect(p.per100.kcal).toBe(140)
    expect(p.per100.calcium).toBeNull()
    expect(p.units.map((u) => u.name)).toEqual(['ביצה', 'חצי'])
    expect(unitOnly(p)).toBe(false)
    expect(toPerUnit(p).protein).toBe(6)
  })
})

describe('pot recipes', () => {
  const rice = { per100: { kcal: 360, protein: 7, carbs: 80, fat: 1, fiber: 1, iron: null, calcium: null }, grams: 500 }
  const chicken = { per100: { kcal: 120, protein: 23, carbs: 0, fat: 3, fiber: null, iron: 1, calcium: null }, grams: 1000 }
  it('by portion when not weighed', () => {
    const r = recipeNutrition([rice, chicken], 6)
    expect(r.total.kcal).toBe(3000)
    expect(r.per100.kcal).toBe(500) // per portion (virtual 100 g)
    expect(r.units).toEqual([{ name: 'מנה', grams: 100 }])
    expect(r.per100.fiber).toBeCloseTo(5 / 6, 2)
    expect(r.per100.calcium).toBeNull()
  })
  it('per cooked 100 g when weighed', () => {
    const r = recipeNutrition([rice, chicken], 6, 2400)
    expect(r.per100.kcal).toBe(125)
    expect(r.units[0]).toEqual({ name: 'מנה', grams: 400 })
    expect(scale(r.per100, 400).kcal).toBe(500)
  })
  it('subtracts the pot', () => {
    expect(netWeight(4240, 1840)).toBe(2400)
    expect(netWeight(1000, 1840)).toBeUndefined()
    expect(netWeight(undefined, 1840)).toBeUndefined()
  })
})

describe('cooked weight helpers', () => {
  it('adds back what was eaten before weighing', () => {
    expect(netWeight(1400, 500, 300)).toBe(1200)
    expect(netWeight(400, 500, 300)).toBeUndefined()
  })
  it('estimates dry pasta and rice by their yield', () => {
    expect(estimateCookedGrams([{ name: 'פסטה פנה', grams: 500 }, { name: 'רסק עגבניות', grams: 200 }])).toEqual({ grams: 1350, grains: true })
    expect(estimateCookedGrams([{ name: 'אורז מבושל', grams: 300 }])).toEqual({ grams: 300, grains: false })
  })
})
