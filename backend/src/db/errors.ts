export function isUniqueConstraintViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  if ('code' in error && error.code === '23505') return true
  if ('cause' in error) {
    const cause = error.cause
    return Boolean(cause && typeof cause === 'object' && 'code' in cause && cause.code === '23505')
  }
  return false
}
