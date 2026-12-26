import { describe, expect, it } from 'vitest'
import { occupancyPercent, weeklyOpeningHours } from './dashboardMetrics.js'

describe('dashboard occupation rate', () => {
  it('computes two approved hours out of ten opening hours as twenty percent', () => {
    expect(occupancyPercent(2, 10)).toBe(20)
  })
  it('sums room opening hours across the week', () => {
    expect(weeklyOpeningHours([{ monday: { open: '08:00', close: '18:00' } }])).toBe(10)
  })
})
