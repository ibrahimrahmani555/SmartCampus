import { CAMPUS_TIMEZONE } from '../room/roomAvailabilityService.js'

export interface BookingEmailDetails {
  roomName: string
  roomBuilding: string
  debut: Date
  fin: Date
  motif: string
}

export interface EmailContent {
  subject: string
  text: string
  html: string
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]!)
}

function formatDate(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'long',
    timeZone,
  }).format(date)
}

function formatTime(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).format(date)
}

function roomLabel(details: BookingEmailDetails): string {
  return `${details.roomName} · ${details.roomBuilding}`
}

export function createBookingConfirmationEmail(
  details: BookingEmailDetails,
  timeZone = CAMPUS_TIMEZONE,
): EmailContent {
  const room = roomLabel(details)
  const date = formatDate(details.debut, timeZone)
  const start = formatTime(details.debut, timeZone)
  const end = formatTime(details.fin, timeZone)
  const slot = `${start}–${end}`
  const subject = `Votre réservation est confirmée · ${details.roomName}`
  const text = [
    'Votre demande de réservation a été approuvée.',
    '',
    `Salle : ${room}`,
    `Date : ${date}`,
    `Créneau : ${slot}`,
    `Motif : ${details.motif}`,
    '',
    'Vous pouvez consulter l’état de votre réservation dans SmartCampus.',
  ].join('\n')
  const html = [
    '<!doctype html><html lang="fr"><body>',
    '<p>Votre demande de réservation a été approuvée.</p>',
    '<ul>',
    `<li><strong>Salle :</strong> ${escapeHtml(room)}</li>`,
    `<li><strong>Date :</strong> ${escapeHtml(date)}</li>`,
    `<li><strong>Créneau :</strong> ${escapeHtml(slot)}</li>`,
    `<li><strong>Motif :</strong> ${escapeHtml(details.motif)}</li>`,
    '</ul>',
    '<p>Vous pouvez consulter l’état de votre réservation dans SmartCampus.</p>',
    '</body></html>',
  ].join('')
  return { subject, text, html }
}

export function createBookingReminderEmail(
  details: Pick<BookingEmailDetails, 'roomName' | 'roomBuilding' | 'debut'>,
  timeZone = CAMPUS_TIMEZONE,
): EmailContent {
  const room = roomLabel({ ...details, fin: details.debut, motif: '' })
  const date = formatDate(details.debut, timeZone)
  const start = formatTime(details.debut, timeZone)
  const subject = `Rappel : réservation à ${start} · ${details.roomName}`
  const text = [
    'Petit rappel : votre réservation approche.',
    '',
    `Salle : ${room}`,
    `Date : ${date}`,
    `Heure de début : ${start}`,
  ].join('\n')
  const html = [
    '<!doctype html><html lang="fr"><body>',
    '<p>Petit rappel : votre réservation approche.</p>',
    '<ul>',
    `<li><strong>Salle :</strong> ${escapeHtml(room)}</li>`,
    `<li><strong>Date :</strong> ${escapeHtml(date)}</li>`,
    `<li><strong>Heure de début :</strong> ${escapeHtml(start)}</li>`,
    '</ul>',
    '</body></html>',
  ].join('')
  return { subject, text, html }
}
