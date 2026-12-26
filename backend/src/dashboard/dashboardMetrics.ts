export type OpeningHours = Record<string, { open: string; close: string } | null>

export function weeklyOpeningHours(roomHours: OpeningHours[]) {
  return roomHours.reduce((campusTotal, days) => campusTotal + Object.values(days).reduce((roomTotal, interval) => {
    if (!interval) return roomTotal
    const [openHour, openMinute] = interval.open.split(':').map(Number)
    const [closeHour, closeMinute] = interval.close.split(':').map(Number)
    return roomTotal + Math.max(0, closeHour * 60 + closeMinute - openHour * 60 - openMinute) / 60
  }, 0), 0)
}

export function occupancyPercent(approvedHours: number, openingHours: number) {
  return openingHours > 0 ? Math.min(100, Math.round(approvedHours / openingHours * 100)) : 0
}
