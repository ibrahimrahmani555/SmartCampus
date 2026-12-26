import { randomBytes } from 'node:crypto'
import { hashPassword } from '../auth/passwordService.js'
import { PasswordResetEmailDeliveryError, sendPasswordResetLink } from '../auth/passwordResetService.js'
import * as users from './adminUserRepository.js'

export async function createAccountAndSendSetupLink(input: { nom: string; email: string; role: users.UserRole }) {
  const unusableTemporarySecret = randomBytes(32).toString('hex')
  const passwordHash = await hashPassword(unusableTemporarySecret)
  const user = await users.createUser({ ...input, passwordHash })
  try {
    await sendPasswordResetLink({ id: user.id, email: user.email })
    return { user, lienEnvoye: true }
  } catch (error) {
    if (error instanceof PasswordResetEmailDeliveryError) return { user, lienEnvoye: false }
    throw error
  }
}
