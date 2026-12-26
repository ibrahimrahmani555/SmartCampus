import { afterEach, describe, expect, it, vi } from 'vitest'

const recordEvent = vi.hoisted(() => vi.fn())
vi.mock('./securityEventRepository.js', () => ({ recordRepeatedLoginFailures: recordEvent }))

import { logRepeatedLoginFailures } from './securityLogger.js'

describe('security logger', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    recordEvent.mockReset()
  })

  it('persists the alert but never writes the email or password to process logs', async () => {
    recordEvent.mockResolvedValue(undefined)
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    await logRepeatedLoginFailures('student@campus.test', 3)

    expect(recordEvent).toHaveBeenCalledWith('student@campus.test', 3)
    expect(warning).toHaveBeenCalledTimes(1)
    expect(warning.mock.calls.join(' ')).not.toContain('student@campus.test')
    expect(warning.mock.calls.join(' ')).not.toContain('password')
    expect(warning.mock.calls.join(' ')).toContain('repeated_login_failures')
  })
})
