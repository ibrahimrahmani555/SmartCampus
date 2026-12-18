import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  generateWeeklyOccurrences,
  previewWeeklySeries,
  selectWeeklyOccurrences,
  WeeklySeriesInputError,
  type WeeklySeriesInput,
} from './bookingSeriesService.js'

const mocks = vi.hoisted(() => ({
  hasConflict: vi.fn(),
  findClosuresOverlapping: vi.fn(),
}))

vi.mock('./bookingRepository.js', () => ({ hasConflict: mocks.hasConflict }))
vi.mock('../room/roomClosureRepository.js', () => ({
  findClosuresOverlapping: mocks.findClosuresOverlapping,
}))

const input: WeeklySeriesInput = {
  roomId: '00000000-0000-4000-8000-000000000201',
  dayOfWeek: 1,
  start: '09:00',
  end: '10:00',
  dateDebut: '2027-01-04',
  dateFin: '2027-01-11',
  motif: 'Cours hebdomadaire',
}

describe('booking series service', () => {
  beforeEach(() => {
    mocks.hasConflict.mockReset().mockResolvedValue(false)
    mocks.findClosuresOverlapping.mockReset().mockResolvedValue([])
  })

  it('generates one occurrence each week and includes the end date', () => {
    const occurrences = generateWeeklyOccurrences(input)

    expect(occurrences).toHaveLength(2)
    expect(occurrences.map(({ debut }) => debut.toISOString())).toEqual([
      '2027-01-04T09:00:00.000Z',
      '2027-01-11T09:00:00.000Z',
    ])
  })

  it('accepts a calendar range of exactly six months', () => {
    const occurrences = generateWeeklyOccurrences({
      ...input,
      dateDebut: '2027-01-04',
      dateFin: '2027-07-04',
    })

    expect(occurrences).toHaveLength(26)
  })

  it('rejects a range of six months and one day', () => {
    expect(() => generateWeeklyOccurrences({
      ...input,
      dateDebut: '2027-01-04',
      dateFin: '2027-07-05',
    })).toThrowError(WeeklySeriesInputError)
  })

  it('keeps the requested Casablanca wall time across the daylight-saving transition', () => {
    const occurrences = generateWeeklyOccurrences({
      ...input,
      dayOfWeek: 7,
      start: '09:00',
      end: '10:00',
      dateDebut: '2026-03-15',
      dateFin: '2026-03-22',
    })

    expect(occurrences.map(({ debut }) => debut.toISOString())).toEqual([
      '2026-03-15T09:00:00.000Z',
      '2026-03-22T08:00:00.000Z',
    ])
  })

  it('flags a conflict and a closure in the middle of the preview without creating bookings', async () => {
    mocks.hasConflict.mockImplementation(async (_roomId: string, debut: Date) => (
      debut.toISOString() === '2027-01-11T09:00:00.000Z'
    ))
    mocks.findClosuresOverlapping.mockImplementation(async (_roomIds: string[], debut: Date) => (
      debut.toISOString() === '2027-01-18T09:00:00.000Z'
        ? [{ roomId: input.roomId, from: debut, to: new Date(debut.getTime() + 60 * 60 * 1000) }]
        : []
    ))

    const result = await previewWeeklySeries({
      ...input,
      dateFin: '2027-01-18',
    }, new Date('2027-01-01T00:00:00.000Z'))

    expect(result.map(({ enConflit, raison }) => ({ enConflit, raison }))).toEqual([
      { enConflit: false, raison: null },
      { enConflit: true, raison: 'BOOKING_CONFLICT' },
      { enConflit: true, raison: 'ROOM_CLOSED' },
    ])
    expect(mocks.hasConflict).toHaveBeenCalledTimes(3)
  })

  it('selects only generated occurrence starts and requires at least one selection', () => {
    const occurrences = generateWeeklyOccurrences(input)
    expect(selectWeeklyOccurrences(
      input,
      [occurrences[1].debut.toISOString()],
    )).toEqual([occurrences[1]])

    expect(() => selectWeeklyOccurrences(input, [])).toThrowError(WeeklySeriesInputError)
    expect(() => selectWeeklyOccurrences(input, ['2027-01-05T09:00:00.000Z']))
      .toThrowError(WeeklySeriesInputError)
  })
})
