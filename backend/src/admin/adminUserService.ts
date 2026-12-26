import { randomBytes } from 'node:crypto'
import { hashPassword } from '../auth/passwordService.js'
import { requestReset } from '../auth/passwordResetService.js'
import * as users from './adminUserRepository.js'

export async function createAccountAndSendSetupLink(input: { nom: string; email: string; role: users.UserRole }) {
  const unusableTemporarySecret = randomBytes(32).toString('hex')
  const passwordHash = await hashPassword(unusableTemporarySecret)
  const user = await users.createUser({ ...input, passwordHash })
  try {
    await requestReset(user.email)
    return { user, lienEnvoye: true }
  } catch {
    return { user, lienEnvoye: false }
  }
}
