import { recordRepeatedLoginFailures } from './securityEventRepository.js'

export async function logRepeatedLoginFailures(email: string, failureCount: number) {
  await recordRepeatedLoginFailures(email, failureCount)
  console.warn(JSON.stringify({
    event: 'repeated_login_failures',
    failureCount,
  }))
}
