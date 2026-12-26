export const CAMPUS_TIMEZONE = import.meta.env.VITE_CAMPUS_TIMEZONE?.trim() || 'Africa/Casablanca'

export function formatCampusDateTime(
  value: string | Date,
  options: Intl.DateTimeFormatOptions,
  timeZone = CAMPUS_TIMEZONE,
) {
  return new Intl.DateTimeFormat('fr-FR', { ...options, timeZone }).format(new Date(value))
}

export function campusDateInputValue(value = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: CAMPUS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(value)
  const values = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]))
  return `${values.year}-${values.month}-${values.day}`
}
