import { describe, expect, it } from 'vitest'
import { wouldRemoveLastActiveAdministrator } from './adminUserRepository.js'

describe('protection du dernier administrateur actif', () => {
  it('blocks deactivation or demotion only when the active administrator count reaches zero', () => {
    expect(wouldRemoveLastActiveAdministrator(true, false, 1)).toBe(true)
    expect(wouldRemoveLastActiveAdministrator(true, false, 2)).toBe(false)
    expect(wouldRemoveLastActiveAdministrator(true, true, 1)).toBe(false)
    expect(wouldRemoveLastActiveAdministrator(false, false, 0)).toBe(false)
  })
})
