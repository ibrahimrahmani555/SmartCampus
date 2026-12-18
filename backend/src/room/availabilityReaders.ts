import * as bookingRepository from '../booking/bookingRepository.js'
import * as roomClosureRepository from './roomClosureRepository.js'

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

export const roomClosureReader: ClosureReader = {
  async findClosuresOverlapping(roomIds, from, to) {
    return roomClosureRepository.findClosuresOverlapping(roomIds, from, to)
  },
}
