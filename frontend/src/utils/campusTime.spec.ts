import { describe, expect, it } from 'vitest'
import { CAMPUS_TIMEZONE, formatCampusDateTime } from './campusTime'

describe('affichage de la date des événements', () => {
  it('affiche l’heure du campus pour une date UTC', () => {
    expect(formatCampusDateTime('2026-01-15T12:00:00.000Z', {
      dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23',
    })).toBe('15/01/2026 13:00')
  })

  it('utilise le fuseau configuré par défaut', () => {
    expect(CAMPUS_TIMEZONE).toBe(import.meta.env.VITE_CAMPUS_TIMEZONE || 'Africa/Casablanca')
  })

  it('respecte l’heure d’hiver et l’heure d’été avec les règles du fuseau', () => {
    const options = { dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23' } as const
    expect(formatCampusDateTime('2026-01-15T12:00:00.000Z', options, 'Europe/Paris')).toBe('15/01/2026 13:00')
    expect(formatCampusDateTime('2026-07-15T12:00:00.000Z', options, 'Europe/Paris')).toBe('15/07/2026 14:00')
  })

  it('affiche correctement le passage à minuit dans le fuseau choisi', () => {
    expect(formatCampusDateTime('2026-01-15T23:30:00.000Z', {
      dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23',
    }, 'Europe/Paris')).toBe('16/01/2026 00:30')
  })
})
