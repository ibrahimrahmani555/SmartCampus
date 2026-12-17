import * as bookingRepository from '../booking/bookingRepository.js'

export interface ApprovedReservation {
  roomId: string
  from: Date
  to: Date
}

export interface OccupancyReader {
  findApprovedOverlapping(roomIds: string[], from: Date, to: Date): Promise<ApprovedReservation[]>
}

export interface RoomClosure {
  roomId: string
  from: Date
  to: Date
}

export interface ClosureReader {
  findClosuresOverlapping(roomIds: string[], from: Date, to: Date): Promise<RoomClosure[]>
}

export const bookingOccupancyReader: OccupancyReader = {
  async findApprovedOverlapping(roomIds, from, to) {
    return bookingRepository.findApprovedOverlapping(roomIds, from, to)
  },
}

export const emptyClosureReader: ClosureReader = {
  // TODO(SC-45): replace with the room closure reader when closures exist.
  async findClosuresOverlapping() {
    return []
  },
}
