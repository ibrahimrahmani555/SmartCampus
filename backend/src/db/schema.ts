import { relations, sql } from 'drizzle-orm'
import {
  check,
  boolean,
  pgEnum,
  pgTable,
  index,
  text,
  timestamp,
  unique,
  uuid,
  integer,
  jsonb,
  primaryKey,
} from 'drizzle-orm/pg-core'

export const userRoleEnum = pgEnum('user_role', ['student', 'staff', 'admin'])
export const userStatusEnum = pgEnum('user_status', ['active', 'disabled'])
export const bookingStatusEnum = pgEnum('booking_status', [
  'EN_ATTENTE',
  'APPROUVEE',
  'REFUSEE',
  'ANNULEE',
])
export const emailJobTypeEnum = pgEnum('email_job_type', ['confirmation', 'reminder'])
export const emailJobStatusEnum = pgEnum('email_job_status', ['pending', 'processing', 'sent', 'failed'])

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    displayName: text('display_name'),
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    role: userRoleEnum('role').notNull().default('student'),
    status: userStatusEnum('status').notNull().default('active'),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('users_email_unique').on(table.email),
    check('users_email_lowercase_check', sql`${table.email} = lower(${table.email})`),
  ],
)

export const sessions = pgTable('sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  roleAtLogin: userRoleEnum('role_at_login').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
})

export const loginAttempts = pgTable(
  'login_attempts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: text('email').notNull(),
    succeeded: boolean('succeeded').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('login_attempts_email_created_at_idx').on(table.email, table.createdAt)],
)

export const securityEvents = pgTable(
  'security_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: text('email').notNull(),
    consecutiveFailures: integer('consecutive_failures').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('security_events_consecutive_failures_check', sql`${table.consecutiveFailures} >= 3`),
    index('security_events_created_at_idx').on(table.createdAt),
  ],
)

export const passwordResetTokens = pgTable(
  'password_reset_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
  },
  (table) => [index('password_reset_tokens_user_id_idx').on(table.userId)],
)

export const rooms = pgTable(
  'rooms',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    building: text('building').notNull(),
    floor: integer('floor'),
    accessiblePmr: boolean('accessible_pmr').notNull().default(false),
    openingHours: jsonb('opening_hours').$type<Record<string, { open: string; close: string } | null>>().notNull().default(sql`'{}'::jsonb`),
    maxDurationMinutes: integer('max_duration_minutes').notNull().default(240),
    capacity: integer('capacity').notNull(),
    equipment: text('equipment').array().notNull().default(sql`ARRAY[]::text[]`),
    imageUrl: text('image_url'),
    photoUrls: text('photo_urls').array().notNull().default(sql`ARRAY[]::text[]`),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('rooms_building_name_unique').on(table.building, table.name),
    check('rooms_capacity_positive_check', sql`${table.capacity} > 0`),
    index('rooms_is_active_building_idx').on(table.isActive, table.building),
    index('rooms_capacity_idx').on(table.capacity),
  ],
)

export const roomClosures = pgTable(
  'room_closures',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roomId: uuid('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    debut: timestamp('debut', { withTimezone: true }).notNull(),
    fin: timestamp('fin', { withTimezone: true }).notNull(),
    motif: text('motif'),
  },
  (table) => [
    check('room_closures_fin_after_debut_check', sql`${table.fin} > ${table.debut}`),
    index('room_closures_room_period_idx').on(table.roomId, table.debut, table.fin),
  ],
)

export const bookings = pgTable(
  'bookings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    roomId: uuid('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    proposedRoomId: uuid('proposed_room_id').references(() => rooms.id),
    debut: timestamp('debut', { withTimezone: true }).notNull(),
    fin: timestamp('fin', { withTimezone: true }).notNull(),
    proposedDebut: timestamp('proposed_debut', { withTimezone: true }),
    proposedFin: timestamp('proposed_fin', { withTimezone: true }),
    motif: text('motif').notNull(),
    proposedMotif: text('proposed_motif'),
    statut: bookingStatusEnum('statut').notNull().default('EN_ATTENTE'),
    motifRefus: text('motif_refus'),
    decidedBy: uuid('decided_by').references(() => users.id, { onDelete: 'set null' }),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    confirmationEnvoyeeAt: timestamp('confirmation_envoyee_at', { withTimezone: true }),
    rappelEnvoyeAt: timestamp('rappel_envoye_at', { withTimezone: true }),
    serieId: uuid('serie_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('bookings_fin_after_debut_check', sql`${table.fin} > ${table.debut}`),
    check(
      'bookings_proposal_fields_consistent_check',
      sql`(
        (${table.proposedRoomId} IS NULL AND ${table.proposedDebut} IS NULL AND ${table.proposedFin} IS NULL AND ${table.proposedMotif} IS NULL)
        OR
        (${table.proposedRoomId} IS NOT NULL AND ${table.proposedDebut} IS NOT NULL AND ${table.proposedFin} IS NOT NULL AND ${table.proposedMotif} IS NOT NULL)
      )`,
    ),
    check(
      'bookings_proposed_fin_after_debut_check',
      sql`${table.proposedFin} IS NULL OR ${table.proposedFin} > ${table.proposedDebut}`,
    ),
    index('bookings_room_period_idx').on(table.roomId, table.debut, table.fin),
    index('bookings_user_id_idx').on(table.userId),
  ],
)

export const emailJobs = pgTable(
  'email_jobs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    bookingId: uuid('booking_id')
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    type: emailJobTypeEnum('type').notNull(),
    status: emailJobStatusEnum('status').notNull().default('pending'),
    availableAt: timestamp('available_at', { withTimezone: true }).notNull(),
    attempts: integer('attempts').notNull().default(0),
    lockedAt: timestamp('locked_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('email_jobs_booking_type_unique').on(table.bookingId, table.type),
    index('email_jobs_status_available_idx').on(table.status, table.availableAt),
  ],
)

export const userFavorites = pgTable(
  'user_favorites',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    roomId: uuid('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.roomId] })],
)

export const bookingDecisionViews = pgTable(
  'booking_decision_views',
  {
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    bookingId: uuid('booking_id').notNull().references(() => bookings.id, { onDelete: 'cascade' }),
    viewedAt: timestamp('viewed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.bookingId] })],
)

export const usersRelations = relations(users, ({ many }) => ({
  bookings: many(bookings),
}))

export const roomsRelations = relations(rooms, ({ many }) => ({
  bookings: many(bookings, { relationName: 'bookingRoom' }),
  proposedBookings: many(bookings, { relationName: 'proposedBookingRoom' }),
  closures: many(roomClosures),
}))

export const roomClosuresRelations = relations(roomClosures, ({ one }) => ({
  room: one(rooms, { fields: [roomClosures.roomId], references: [rooms.id] }),
}))

export const bookingsRelations = relations(bookings, ({ one }) => ({
  user: one(users, { fields: [bookings.userId], references: [users.id] }),
  room: one(rooms, { fields: [bookings.roomId], references: [rooms.id], relationName: 'bookingRoom' }),
  proposedRoom: one(rooms, {
    fields: [bookings.proposedRoomId],
    references: [rooms.id],
    relationName: 'proposedBookingRoom',
  }),
}))
