import { EventEmitter } from 'node:events'

export const requestEvents = new EventEmitter()
export const REQUEST_APPROVED_EVENT = 'request.approved'

export interface RequestApprovedEvent {
  bookingId: string
  requesterId: string
  adminId: string
  decidedAt: Date
}
