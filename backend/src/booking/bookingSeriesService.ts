import { campusDateTimeToUtc } from '../room/roomAvailabilityService.js'
import * as roomClosureRepository from '../room/roomClosureRepository.js'
import * as bookingRepository from './bookingRepository.js'

export interface WeeklySeriesInput {
  roomId: string
  dayOfWeek: number
  start: string
  end: string
  dateDebut: string
  dateFin: string
  motif: string
  maxDurationMinutes?: number
  openingHours?: Record<string, { open: string; close: string } | null>
}

export interface WeeklyOccurrence {
  debut: Date
  fin: Date
}

export type WeeklyOccurrenceReason =
  | 'BOOKING_CONFLICT'
  | 'ROOM_CLOSED'
  | 'BOOKING_CONFLICT_AND_ROOM_CLOSED'

export interface WeeklyOccurrencePreview extends WeeklyOccurrence {
  enConflit: boolean
  raison: WeeklyOccurrenceReason | null
}

export class WeeklySeriesInputError extends Error {
  constructor(readonly field: string, readonly code: string, message: string) {
    super(message)
    this.name = 'WeeklySeriesInputError'
  }
}

function isValidDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function addCalendarMonths(date: string, months: number) {
  const [year, month, day] = date.split('-').map(Number)
  const targetMonthIndex = month - 1 + months
  const targetYear = year + Math.floor(targetMonthIndex / 12)
  const targetMonth = targetMonthIndex % 12
  const targetDay = Math.min(day, new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate())
  return `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`
}

export function generateWeeklyOccurrences(input: WeeklySeriesInput): WeeklyOccurrence[] {
  if (!isValidDate(input.dateDebut)) {
    throw new WeeklySeriesInputError('dateDebut', 'INVALID_DATE', 'La date de début est invalide.')
  }
  if (!isValidDate(input.dateFin)) {
    throw new WeeklySeriesInputError('dateFin', 'INVALID_DATE', 'La date de fin est invalide.')
  }
  if (input.dateFin < input.dateDebut) {
    throw new WeeklySeriesInputError('dateFin', 'INVALID_DATE_RANGE', 'La fin doit être postérieure au début.')
  }
  if (input.dateFin > addCalendarMonths(input.dateDebut, 6)) {
    throw new WeeklySeriesInputError('dateFin', 'SERIES_TOO_LONG', 'La série ne peut pas dépasser six mois.')
  }
  if (!Number.isInteger(input.dayOfWeek) || input.dayOfWeek < 1 || input.dayOfWeek > 7) {
    throw new WeeklySeriesInputError('dayOfWeek', 'INVALID_WEEKDAY', 'Le jour doit être compris entre 1 et 7.')
  }
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(input.start)) {
    throw new WeeklySeriesInputError('start', 'INVALID_TIME', 'L’heure de début est invalide.')
  }
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(input.end)) {
    throw new WeeklySeriesInputError('end', 'INVALID_TIME', 'L’heure de fin est invalide.')
  }
  if (!input.motif.trim()) {
    throw new WeeklySeriesInputError('motif', 'REQUIRED', 'Le motif est obligatoire.')
  }

  const startDay = new Date(`${input.dateDebut}T00:00:00.000Z`).getUTCDay() || 7
  const offset = (input.dayOfWeek - startDay + 7) % 7
  const firstDate = new Date(`${input.dateDebut}T00:00:00.000Z`)
  firstDate.setUTCDate(firstDate.getUTCDate() + offset)

  const occurrences: WeeklyOccurrence[] = []
  for (const date = firstDate; date.toISOString().slice(0, 10) <= input.dateFin; date.setUTCDate(date.getUTCDate() + 7)) {
    const dateString = date.toISOString().slice(0, 10)
    const debut = campusDateTimeToUtc(dateString, input.start)
    const fin = campusDateTimeToUtc(dateString, input.end)
    if (fin <= debut) {
      throw new WeeklySeriesInputError('end', 'END_AFTER_START', 'L’heure de fin doit être postérieure au début.')
    }
    const maxDurationMinutes = input.maxDurationMinutes ?? 240
    if (fin.getTime() - debut.getTime() > maxDurationMinutes * 60_000) {
      throw new WeeklySeriesInputError('end', 'MAX_DURATION', `La durée maximale de réservation pour cette salle est de ${maxDurationMinutes} minutes.`)
    }
    const weekday = String(new Date(`${dateString}T00:00:00Z`).getUTCDay() || 7)
    const dayHours = input.openingHours?.[weekday]
    if (input.openingHours && weekday in input.openingHours && (!dayHours || input.start < dayHours.open || input.end > dayHours.close)) {
      throw new WeeklySeriesInputError('end', 'OUTSIDE_OPENING_HOURS', 'Un créneau est en dehors des horaires d’ouverture de la salle.')
    }
    occurrences.push({ debut, fin })
  }

  if (occurrences.length === 0) {
    throw new WeeklySeriesInputError('dateFin', 'NO_OCCURRENCES', 'La période ne contient aucune occurrence du jour choisi.')
  }

  return occurrences
}

export async function previewWeeklySeries(input: WeeklySeriesInput, now = new Date()) {
  const occurrences = generateWeeklyOccurrences(input)
  if (occurrences.some(({ debut }) => debut <= now)) {
    throw new WeeklySeriesInputError('dateDebut', 'FUTURE_SLOT', 'Toutes les occurrences doivent être dans le futur.')
  }

  return Promise.all(occurrences.map(async ({ debut, fin }): Promise<WeeklyOccurrencePreview> => {
    const [hasConflict, closures] = await Promise.all([
      bookingRepository.hasConflict(input.roomId, debut, fin),
      roomClosureRepository.findClosuresOverlapping([input.roomId], debut, fin),
    ])
    const isClosed = closures.length > 0
    const raison: WeeklyOccurrenceReason | null = hasConflict && isClosed
      ? 'BOOKING_CONFLICT_AND_ROOM_CLOSED'
      : hasConflict
        ? 'BOOKING_CONFLICT'
        : isClosed
          ? 'ROOM_CLOSED'
          : null
    return { debut, fin, enConflit: raison !== null, raison }
  }))
}

export function prepareWeeklySeries(input: WeeklySeriesInput, now = new Date()) {
  const occurrences = generateWeeklyOccurrences(input)
  if (occurrences.some(({ debut }) => debut <= now)) {
    throw new WeeklySeriesInputError('dateDebut', 'FUTURE_SLOT', 'Toutes les occurrences doivent être dans le futur.')
  }
  return occurrences
}

export function selectWeeklyOccurrences(
  input: WeeklySeriesInput,
  selectedDebuts: string[],
  now = new Date(),
) {
  if (selectedDebuts.length === 0) {
    throw new WeeklySeriesInputError('selectedDebuts', 'NO_VALID_OCCURRENCES', 'Sélectionnez au moins une occurrence valide.')
  }
  if (new Set(selectedDebuts).size !== selectedDebuts.length) {
    throw new WeeklySeriesInputError('selectedDebuts', 'INVALID_SELECTION', 'La sélection contient des occurrences en double.')
  }

  const occurrences = prepareWeeklySeries(input, now)
  const occurrenceByDebut = new Map(occurrences.map((occurrence) => [occurrence.debut.toISOString(), occurrence]))
  const selected = selectedDebuts.map((debut) => occurrenceByDebut.get(debut))
  if (selected.some((occurrence) => occurrence === undefined)) {
    throw new WeeklySeriesInputError('selectedDebuts', 'INVALID_SELECTION', 'La sélection contient une occurrence invalide.')
  }

  return selected.filter((occurrence) => occurrence !== undefined)
}
