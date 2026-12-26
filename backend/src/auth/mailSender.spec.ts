import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const sendMail = vi.fn()
  return { sendMail, createTransport: vi.fn(() => ({ sendMail })) }
})

vi.mock('nodemailer', () => ({ default: { createTransport: mocks.createTransport } }))

import { createEmailService } from './mailSender.js'

describe('EmailService SMTP', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.sendMail.mockResolvedValue({ messageId: 'local-test-message' })
  })

  it('uses the configured SMTP transport and sends text and HTML', async () => {
    const service = createEmailService({
      NODE_ENV: 'development',
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: '1025',
      SMTP_SECURE: 'false',
      SMTP_USER: 'local-user',
      SMTP_PASSWORD: 'local-password',
      EMAIL_FROM: 'SmartCampus <notifications@smartcampus.local>',
    })

    await service.send('personne@campus.test', 'Réservation confirmée', 'Version texte', '<p>Version HTML</p>')

    expect(mocks.createTransport).toHaveBeenCalledWith({
      host: '127.0.0.1',
      port: 1025,
      secure: false,
      auth: { user: 'local-user', pass: 'local-password' },
    })
    expect(mocks.sendMail).toHaveBeenCalledWith({
      from: 'SmartCampus <notifications@smartcampus.local>',
      to: 'personne@campus.test',
      subject: 'Réservation confirmée',
      text: 'Version texte',
      html: '<p>Version HTML</p>',
    })
  })

  it('requires SMTP configuration in production and paired credentials', () => {
    expect(() => createEmailService({ NODE_ENV: 'production' })).toThrow(/configuration.*incomplète/i)
    expect(() => createEmailService({
      NODE_ENV: 'development', SMTP_HOST: '127.0.0.1', SMTP_PORT: '1025', EMAIL_FROM: 'SmartCampus', SMTP_USER: 'user',
    })).toThrow(/identifiants SMTP/i)
  })
})
