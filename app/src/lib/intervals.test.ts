import { describe, expect, it } from 'vitest'
import { intervalKm, intervalShort } from './intervals'

describe('intervals', () => {
  it('sums warm-up, reps with recoveries between them, and cool-down', () => {
    // 2 + (6×800 + 5×400)/1000 + 1.5 = 2 + 6.8 + 1.5
    expect(intervalKm({ warmupKm: 2, reps: 6, fastM: 800, easyM: 400, cooldownKm: 1.5 })).toBe(10.3)
  })
  it('handles missing parts', () => {
    expect(intervalKm({ reps: 10, fastM: 400 })).toBe(4)
    expect(intervalKm({})).toBe(0)
  })
  it('formats a short label', () => {
    expect(intervalShort({ reps: 6, fastM: 800, easyM: 400 })).toBe('6×800 / 400')
    expect(intervalShort({ reps: 6 })).toBe('')
  })
})
