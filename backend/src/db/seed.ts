import { randomBytes } from 'node:crypto'
import { and, eq, like, sql } from 'drizzle-orm'
import { db, pool } from './index.js'
import { bookings, rooms, users } from './schema.js'
import { hashPassword } from '../auth/passwordService.js'

const testAccounts = [
  {
    displayName: 'Étudiant de test',
    email: 'student@smartcampus.test',
    passwordEnv: 'SMARTCAMPUS_STUDENT_TEST_PASSWORD',
    role: 'student',
  },
  {
    displayName: 'Enseignant de test',
    email: 'staff@smartcampus.test',
    passwordEnv: 'SMARTCAMPUS_STAFF_TEST_PASSWORD',
    role: 'staff',
  },
  {
    displayName: 'Administrateur de test',
    email: 'admin@smartcampus.test',
    passwordEnv: 'SMARTCAMPUS_ADMIN_TEST_PASSWORD',
    role: 'admin',
    status: 'disabled',
  },
] as const

const seedRooms: (typeof rooms.$inferInsert)[] = [
  { name: 'Amphi Lumière', building: 'Bâtiment A', floor: 0, capacity: 200, equipment: ['projecteur', 'wifi', 'tableau', 'prises', 'visioconférence'], imageUrl: 'https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=900&q=85', isActive: true },
  { name: 'Salle Atlas', building: 'Bâtiment A', floor: 1, capacity: 48, equipment: ['projecteur', 'wifi', 'tableau', 'prises'], imageUrl: 'https://images.unsplash.com/photo-1524758631624-e2822e304c36?auto=format&fit=crop&w=900&q=85', isActive: true },
  { name: 'Salle Cèdre', building: 'Bâtiment A', floor: 1, capacity: 24, equipment: ['wifi', 'tableau', 'prises'], imageUrl: 'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=900&q=85', isActive: true },
  { name: 'Salle Delta', building: 'Bâtiment A', floor: 2, capacity: 72, equipment: ['projecteur', 'wifi', 'tableau', 'visioconférence'], imageUrl: 'https://images.unsplash.com/photo-1497366811353-6870744d04b2?auto=format&fit=crop&w=900&q=85', isActive: true },
  { name: 'Salle Érable', building: 'Bâtiment A', floor: 2, capacity: 12, equipment: ['wifi', 'tableau'], imageUrl: 'https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=900&q=85', isActive: true },
  { name: 'Salle Iris', building: 'Bâtiment A', floor: 3, capacity: 36, equipment: ['projecteur', 'wifi', 'prises'], imageUrl: 'https://images.unsplash.com/photo-1524758631624-e2822e304c36?auto=format&fit=crop&w=900&q=85', isActive: false },
  { name: 'Salle Jade', building: 'Bâtiment A', floor: 3, capacity: 60, equipment: ['projecteur', 'wifi', 'tableau', 'prises'], imageUrl: 'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=900&q=85', isActive: true },
  { name: 'Forum Newton', building: 'Bâtiment B', floor: 0, capacity: 180, equipment: ['projecteur', 'wifi', 'tableau', 'prises', 'visioconférence'], imageUrl: 'https://images.unsplash.com/photo-1497366811353-6870744d04b2?auto=format&fit=crop&w=900&q=85', isActive: true },
  { name: 'Salle Orion', building: 'Bâtiment B', floor: 1, capacity: 30, equipment: ['wifi', 'tableau', 'prises'], imageUrl: 'https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=900&q=85', isActive: true },
  { name: 'Salle Pixel', building: 'Bâtiment B', floor: 1, capacity: 54, equipment: ['projecteur', 'wifi', 'tableau'], imageUrl: 'https://images.unsplash.com/photo-1524758631624-e2822e304c36?auto=format&fit=crop&w=900&q=85', isActive: true },
  { name: 'Salle Quartz', building: 'Bâtiment B', floor: 2, capacity: 96, equipment: ['projecteur', 'wifi', 'prises', 'visioconférence'], imageUrl: 'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=900&q=85', isActive: true },
  { name: 'Salle Rive', building: 'Bâtiment B', floor: 2, capacity: 18, equipment: ['wifi', 'tableau'], imageUrl: 'https://images.unsplash.com/photo-1497366811353-6870744d04b2?auto=format&fit=crop&w=900&q=85', isActive: false },
  { name: 'Salle Solaris', building: 'Bâtiment B', floor: 3, capacity: 42, equipment: ['projecteur', 'wifi', 'tableau', 'prises'], imageUrl: 'https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=900&q=85', isActive: true },
]

function createPerfRooms(): (typeof rooms.$inferInsert)[] {
  return Array.from({ length: 200 }, (_, index) => ({
    name: `PERF-${String(index + 1).padStart(3, '0')}`,
    building: index % 2 === 0 ? 'Bâtiment A' : 'Bâtiment B',
    floor: index % 4,
    capacity: 12 + (index % 189),
    equipment: index % 3 === 0
      ? ['projecteur', 'wifi', 'tableau']
      : index % 3 === 1
        ? ['wifi', 'prises']
        : ['projecteur', 'wifi', 'visioconférence'],
    isActive: true,
  }))
}

async function upsertRooms(roomValues: (typeof rooms.$inferInsert)[]) {
  await db
    .insert(rooms)
    .values(roomValues)
    .onConflictDoUpdate({
      target: [rooms.building, rooms.name],
      set: {
        floor: sql`excluded.floor`,
        capacity: sql`excluded.capacity`,
        equipment: sql`excluded.equipment`,
        imageUrl: sql`excluded.image_url`,
        isActive: sql`excluded.is_active`,
      },
    })
}

async function findSeedUserId(email: string) {
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1)
  if (!user) throw new Error(`Seed user not found: ${email}`)
  return user.id
}

async function findSeedRoomId(name: string) {
  const [room] = await db
    .select({ id: rooms.id })
    .from(rooms)
    .where(and(eq(rooms.name, name), eq(rooms.building, 'Bâtiment A')))
    .limit(1)
  if (!room) throw new Error(`Seed room not found: ${name}`)
  return room.id
}

async function seedBookings() {
  const [studentId, staffId, amphiId, atlasId, cedreId, deltaId] = await Promise.all([
    findSeedUserId('student@smartcampus.test'),
    findSeedUserId('staff@smartcampus.test'),
    findSeedRoomId('Amphi Lumière'),
    findSeedRoomId('Salle Atlas'),
    findSeedRoomId('Salle Cèdre'),
    findSeedRoomId('Salle Delta'),
  ])
  const baseTime = Date.now()
  const bookingValues: (typeof bookings.$inferInsert)[] = [
    {
      id: '00000000-0000-4000-8000-000000000034',
      userId: studentId,
      roomId: atlasId,
      debut: new Date(baseTime + 24 * 60 * 60 * 1000),
      fin: new Date(baseTime + 25 * 60 * 60 * 1000),
      motif: 'Séance de travail de groupe',
      statut: 'EN_ATTENTE',
    },
    {
      id: '00000000-0000-4000-8000-000000000035',
      userId: staffId,
      roomId: amphiId,
      debut: new Date(baseTime + 2 * 24 * 60 * 60 * 1000),
      fin: new Date(baseTime + 2 * 24 * 60 * 60 * 1000 + 60 * 60 * 1000),
      motif: 'Cours magistral',
      statut: 'APPROUVEE',
    },
    {
      id: '00000000-0000-4000-8000-000000000036',
      userId: studentId,
      roomId: cedreId,
      debut: new Date(baseTime + 3 * 24 * 60 * 60 * 1000),
      fin: new Date(baseTime + 3 * 24 * 60 * 60 * 1000 + 60 * 60 * 1000),
      motif: 'Réunion associative',
      statut: 'REFUSEE',
      motifRefus: 'La salle n’est pas disponible sur ce créneau.',
    },
    {
      id: '00000000-0000-4000-8000-000000000037',
      userId: staffId,
      roomId: deltaId,
      debut: new Date(baseTime + 4 * 24 * 60 * 60 * 1000),
      fin: new Date(baseTime + 4 * 24 * 60 * 60 * 1000 + 60 * 60 * 1000),
      motif: 'Atelier pédagogique',
      statut: 'ANNULEE',
    },
  ]

  await db
    .insert(bookings)
    .values(bookingValues)
    .onConflictDoUpdate({
      target: bookings.id,
      set: {
        userId: sql`excluded.user_id`,
        roomId: sql`excluded.room_id`,
        debut: sql`excluded.debut`,
        fin: sql`excluded.fin`,
        motif: sql`excluded.motif`,
        statut: sql`excluded.statut`,
        motifRefus: sql`excluded.motif_refus`,
      },
    })
  console.log(`Seeded ${bookingValues.length} bookings.`)
}

async function seedUsers() {
  const testUsers: (typeof users.$inferInsert)[] = await Promise.all(
    testAccounts.map(async ({ email, passwordEnv, ...account }) => {
      const password = process.env[passwordEnv] ?? randomBytes(32).toString('base64url')

      return {
        email,
        ...account,
        passwordHash: await hashPassword(password),
      }
    }),
  )

  for (const user of testUsers) {
    await db
      .insert(users)
      .values(user)
      .onConflictDoUpdate({
        target: users.email,
        set: {
          displayName: user.displayName,
          passwordHash: user.passwordHash,
          role: user.role,
          status: user.status ?? 'active',
        },
      })
  }
  console.log(`Seeded ${testUsers.length} test users with bcrypt hashes.`)
}

async function cleanPerfRooms() {
  const deleted = await db.delete(rooms).where(like(rooms.name, 'PERF-%')).returning({ id: rooms.id })
  console.log(`Removed ${deleted.length} performance rooms.`)
}

try {
  const mode = process.argv[2]
  if (mode === '--clean-perf') {
    await cleanPerfRooms()
  } else if (mode === '--perf') {
    const performanceRooms = createPerfRooms()
    await upsertRooms(performanceRooms)
    console.log(`Seeded ${performanceRooms.length} performance rooms.`)
  } else {
    await seedUsers()
    await upsertRooms(seedRooms)
    await seedBookings()
    console.log(`Seeded ${seedRooms.length} rooms.`)
  }
} catch (error) {
  const message = error instanceof Error ? error.message : String(error)
  console.error(`Database seed failed: ${message}`)
  process.exitCode = 1
} finally {
  await pool.end()
}
