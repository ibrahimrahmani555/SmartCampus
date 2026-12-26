import { describe, expect, it } from 'vitest'
import { createBookingConfirmationEmail, createBookingReminderEmail } from './bookingEmailTemplates.js'

describe('booking email templates', () => {
  const details = {
    roomName: 'Salle <Atlas & Cie>',
    roomBuilding: 'Bâtiment A',
    debut: new Date('2026-07-15T08:30:00.000Z'),
    fin: new Date('2026-07-15T10:00:00.000Z'),
    motif: 'Atelier <b>robotique</b> & réunion',
  }

  it('includes room, French date, time slot, and motif in confirmation text and HTML', () => {
    const email = createBookingConfirmationEmail(details, 'Africa/Casablanca')

    expect(email.subject).toContain('Salle <Atlas & Cie>')
    expect(email.text).toContain('Salle <Atlas & Cie> · Bâtiment A')
    expect(email.text).toContain('15 juillet 2026')
    expect(email.text).toContain('09:30–11:00')
    expect(email.text).toContain(details.motif)
    expect(email.html).toContain('Salle &lt;Atlas &amp; Cie&gt;')
    expect(email.html).toContain('Atelier &lt;b&gt;robotique&lt;/b&gt; &amp; réunion')
    expect(email.html).not.toContain('<b>robotique</b>')
    expect(email.html).not.toMatch(/\{\{?\s*\w+\s*\}?\}/)
  })

  it('includes room, French date, and local start time in reminder', () => {
    const email = createBookingReminderEmail(details, 'Africa/Casablanca')

    expect(email.subject).toContain('09:30')
    expect(email.text).toContain('Salle <Atlas & Cie> · Bâtiment A')
    expect(email.text).toContain('15 juillet 2026')
    expect(email.text).toContain('Heure de début : 09:30')
    expect(email.html).toContain('Salle &lt;Atlas &amp; Cie&gt;')
    expect(email.html).not.toMatch(/\{\{?\s*\w+\s*\}?\}/)
  })
})
