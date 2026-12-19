import { EventEmitter } from 'node:events'

export const requestEvents = new EventEmitter()
export const BOOKING_APPROVED_EVENT = 'BookingApproved'
export const REQUEST_APPROVED_EVENT = BOOKING_APPROVED_EVENT

export interface RequestApprovedEvent {
  bookingId: string
  requesterId: string
  adminId: string
  decidedAt: Date
}
