import nodemailer, { type Transporter } from 'nodemailer'

export interface EmailService {
  send(recipient: string, subject: string, text: string, html: string): Promise<void>
}

export interface SmtpEmailConfig {
  host: string
  port: number
  secure: boolean
  user?: string
  password?: string
  from: string
}

export class EmailDeliveryError extends Error {
  constructor(readonly outcome: 'rejected' | 'unknown') {
    super('L’envoi du courriel n’a pas pu être confirmé.')
    this.name = 'EmailDeliveryError'
  }
}

export class SmtpEmailService implements EmailService {
  private readonly transport: Transporter

  constructor(private readonly config: SmtpEmailConfig) {
    this.transport = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: config.user && config.password
        ? { user: config.user, pass: config.password }
        : undefined,
    })
  }

  async send(recipient: string, subject: string, text: string, html: string): Promise<void> {
    try {
      await this.transport.sendMail({
        from: this.config.from,
        to: recipient,
        subject,
        text,
        html,
      })
    } catch (error) {
      const smtpError = error as { responseCode?: unknown; command?: unknown }
      const command = typeof smtpError.command === 'string' ? smtpError.command.toUpperCase() : ''
      const rejected = typeof smtpError.responseCode === 'number'
        || ['CONN', 'EHLO', 'AUTH', 'MAIL FROM', 'RCPT TO'].some((stage) => command.startsWith(stage))
      throw new EmailDeliveryError(rejected ? 'rejected' : 'unknown')
    }
  }
}

export function createEmailService(
  env: NodeJS.ProcessEnv = process.env,
): EmailService {
  const production = env.NODE_ENV === 'production'
  const host = env.SMTP_HOST?.trim() || (production ? '' : '127.0.0.1')
  const port = Number(env.SMTP_PORT ?? (production ? '' : '1025'))
  const from = env.EMAIL_FROM?.trim() || (production ? '' : 'SmartCampus <notifications@smartcampus.local>')
  const user = env.SMTP_USER?.trim() || undefined
  const password = env.SMTP_PASSWORD || undefined

  if (!host || !Number.isInteger(port) || port < 1 || port > 65535 || !from) {
    throw new Error('La configuration du service de courriel est incomplète.')
  }
  if (Boolean(user) !== Boolean(password)) {
    throw new Error('Les identifiants SMTP doivent être renseignés ensemble.')
  }

  return new SmtpEmailService({
    host,
    port,
    secure: env.SMTP_SECURE === 'true',
    user,
    password,
    from,
  })
}

export const mailSender: EmailService = createEmailService()
