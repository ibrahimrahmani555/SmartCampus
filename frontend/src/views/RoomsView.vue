<template>
  <main class="rooms-page">
    <AppSidebar />
    <div class="rooms-main">
      
      <section class="rooms-content" aria-labelledby="rooms-title">
        <div class="rooms-heading">
          <p class="eyebrow">{{ roomsText.title }}</p>
          <h1 id="rooms-title">{{ roomsText.title }}</h1>
          <p class="subtitle">{{ roomsText.subtitle }}</p>
          <button
            class="favorites-toggle"
            :class="{ 'favorites-toggle--active': favoritesOnly }"
            type="button"
            :aria-pressed="favoritesOnly"
            @click="toggleFavorites"
          >
            <span aria-hidden="true">{{ favoritesOnly ? '★' : '☆' }}</span>
            {{ favoritesOnly ? 'Toutes les salles' : 'Mes favoris' }}
          </button>
        </div>

        <form class="availability-form" @submit.prevent="loadAvailability">
          <label>
            {{ availabilityText.date }}
            <input v-model="availabilityDate" type="date" required />
          </label>
          <label>
            {{ availabilityText.start }}
            <input v-model="availabilityStart" type="time" required />
          </label>
          <label>
            {{ availabilityText.end }}
            <input v-model="availabilityEnd" type="time" required />
          </label>
          <button type="submit">{{ availabilityText.check }}</button>
        </form>

        <form class="room-filters" @submit.prevent="applyFilters">
          <label>
            {{ filtersText.building }}
            <select v-model="building">
              <option value="">{{ filtersText.allBuildings }}</option>
              <option v-for="option in buildingOptions" :key="option" :value="option">{{ option }}</option>
            </select>
          </label>
          <label>
            {{ filtersText.minCapacity }}
            <input v-model="minCapacity" type="number" min="1" step="1" :placeholder="filtersText.minCapacityPlaceholder" />
          </label>
          <fieldset>
            <legend>{{ filtersText.equipment }}</legend>
            <label v-for="option in equipmentOptions" :key="option" class="equipment-option">
              <input v-model="selectedEquipment" type="checkbox" :value="option" />
              {{ option }}
            </label>
          </fieldset>
          <div class="filter-actions">
            <button type="submit">{{ filtersText.apply }}</button>
            <button type="button" class="filter-reset" @click="resetFilters">{{ filtersText.reset }}</button>
          </div>
        </form>

        <p v-if="loading" class="state-message" role="status">{{ roomsText.loading }}</p>
        <p v-else-if="errorMessage" class="state-message state-message--error" role="alert">
          {{ errorMessage }}
        </p>
        <p v-else-if="rooms.length === 0" class="state-message">{{ filtersText.noResults }}</p>
        <div v-else class="rooms-grid">
          <article v-for="room in rooms" :key="room.id" class="room-card">
            <div class="room-card__image">
              <img v-if="room.image_url" :src="room.image_url" :alt="room.name" loading="lazy" />
              <span v-else aria-hidden="true"></span>
              <span v-if="room.floor !== null" class="room-card__floor">
                <Layers3 :size="18" aria-hidden="true" />
                {{ roomsText.floor }} {{ room.floor }}
              </span>
            </div>
            <div class="room-card__content">
              <div class="room-card__building">
                <Building2 :size="18" aria-hidden="true" />
                {{ room.building }}
              </div>
              <div class="room-card__title-row">
                <h2>{{ room.name }}</h2>
                <span class="room-card__capacity">
                  <Users :size="18" aria-hidden="true" />
                  {{ roomsText.capacity }} : {{ room.capacity }} {{ roomsText.seats }}
                </span>
              </div>
              <div class="room-card__actions">
                <button
                  class="room-favorite"
                  type="button"
                  :aria-label="room.isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris'"
                  @click="toggleFavorite(room)"
                >
                  <Star :size="20" :fill="room.isFavorite ? 'currentColor' : 'none'" aria-hidden="true" />
                  {{ room.isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris' }}
                </button>
                <span class="availability-badge" :class="`availability-badge--${room.status}`">
                  <CircleDot :size="17" aria-hidden="true" />
                  <span>{{ availabilityText.status[room.status] }}</span>
                </span>
              </div>
              <div class="room-card__equipment">
                <h3 class="room-card__label">
                  <Monitor :size="21" aria-hidden="true" />
                  {{ roomsText.equipment }}
                </h3>
                <ul v-if="room.equipment.length > 0">
                  <li v-for="equipment in room.equipment" :key="equipment">
                    <component :is="equipmentIcon(equipment)" :size="17" aria-hidden="true" />
                    {{ equipmentLabel(equipment) }}
                  </li>
                </ul>
                <p v-else class="room-card__empty">{{ roomsText.noEquipment }}</p>
              </div>
            </div>
          </article>
        </div>
      </section>
    </div>
  </main>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  Building2,
  CircleDot,
  Laptop,
  Layers3,
  Monitor,
  MonitorPlay,
  PanelsTopLeft,
  Plug,
  Presentation,
  Projector,
  Star,
  Users,
  Wifi,
  Wind,
  type LucideIcon,
} from '@lucide/vue'
import AppHeader from '../components/AppHeader.vue'
import AppSidebar from '../components/AppSidebar.vue'
import { roomsText } from '../constants/rooms'
import { getRoomAvailability, listRooms, RoomsRequestError, type Room, type RoomAvailabilityStatus } from '../services/rooms'

const filtersText = {
  building: 'Bâtiment',
  allBuildings: 'Tous les bâtiments',
  minCapacity: 'Capacité minimale',
  minCapacityPlaceholder: 'Ex. 30',
  equipment: 'Équipements',
  apply: 'Filtrer',
  reset: 'Réinitialiser',
  noResults: 'Aucune salle trouvée',
} as const
const availabilityText = {
  date: 'Date',
  start: 'Heure de début',
  end: 'Heure de fin',
  check: 'Vérifier la disponibilité',
  status: {
    free: 'Libre',
    occupied: 'Occupée',
    closed: 'Maintenance',
  },
} as const
const buildingOptions = ['Bâtiment A', 'Bâtiment B']
const equipmentOptions = ['wifi', 'projecteur', 'tableau', 'prises', 'visioconférence']
const equipmentIcons: Record<string, LucideIcon> = {
  projecteur: Projector,
  wifi: Wifi,
  tableau: Presentation,
  prises: Plug,
  visioconférence: MonitorPlay,
  ordinateur: Laptop,
  climatisation: Wind,
  'tableau blanc': PanelsTopLeft,
}
const equipmentLabels: Record<string, string> = {
  projecteur: 'Projecteur',
  wifi: 'Wi-Fi',
  tableau: 'Tableau',
  prises: 'Prises',
  visioconférence: 'Visioconférence',
  ordinateur: 'Ordinateur',
  climatisation: 'Climatisation',
  'tableau blanc': 'Tableau blanc',
}
const route = useRoute()
const router = useRouter()
type DisplayRoom = Room & { status: RoomAvailabilityStatus; isFavorite: boolean }
const rooms = ref<DisplayRoom[]>([])
const loading = ref(true)
const errorMessage = ref('')
const building = ref('')
const minCapacity = ref('')
const selectedEquipment = ref<string[]>([])
const favoritesOnly = ref(false)
const availabilityDate = ref(new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca' }).format(new Date()))
const availabilityStart = ref('08:00')
const availabilityEnd = ref('10:00')

function equipmentIcon(equipment: string) {
  return equipmentIcons[equipment.toLowerCase()] ?? Monitor
}

function equipmentLabel(equipment: string): string {
  return equipmentLabels[equipment.toLowerCase()] ?? equipment
}

function readFiltersFromUrl() {
  building.value = typeof route.query.building === 'string' ? route.query.building : ''
  minCapacity.value = typeof route.query.minCapacity === 'string' ? route.query.minCapacity : ''
  const equipmentQuery = route.query.equipment
  selectedEquipment.value = Array.isArray(equipmentQuery)
    ? equipmentQuery.filter((value): value is string => typeof value === 'string')
    : typeof equipmentQuery === 'string'
      ? [equipmentQuery]
      : []
  favoritesOnly.value = route.query.favorites === 'true'
}

async function loadRooms() {
  loading.value = true
  errorMessage.value = ''
  try {
    const [filteredRooms, availability] = await Promise.all([
      listRooms({
      building: building.value || undefined,
      minCapacity: minCapacity.value ? Number(minCapacity.value) : undefined,
      equipment: selectedEquipment.value,
      }),
      getRoomAvailability(availabilityDate.value, availabilityStart.value, availabilityEnd.value),
    ])
    const statusByRoomId = new Map(availability.map((room) => [room.id, room.status]))
    rooms.value = filteredRooms
      .filter((room) => !favoritesOnly.value || ('isFavorite' in room && room.isFavorite === true))
      .map((room) => ({
      ...room,
      isFavorite: 'isFavorite' in room && room.isFavorite === true,
      status: statusByRoomId.get(room.id) ?? 'free',
      }))
  } catch (error) {
    errorMessage.value = error instanceof RoomsRequestError ? error.message : roomsText.error
  } finally {
    loading.value = false
  }
}

async function loadAvailability() {
  await loadRooms()
}

async function applyFilters() {
  const query: Record<string, string | string[]> = {}
  if (building.value) query.building = building.value
  if (minCapacity.value) query.minCapacity = minCapacity.value
  if (selectedEquipment.value.length > 0) query.equipment = selectedEquipment.value
  if (favoritesOnly.value) query.favorites = 'true'
  await router.replace({ query })
  await loadRooms()
}

async function toggleFavorites() {
  favoritesOnly.value = !favoritesOnly.value
  const query: Record<string, string | string[]> = {}
  if (building.value) query.building = building.value
  if (minCapacity.value) query.minCapacity = minCapacity.value
  if (selectedEquipment.value.length > 0) query.equipment = selectedEquipment.value
  if (favoritesOnly.value) query.favorites = 'true'
  await router.replace({ query })
  await loadRooms()
}

async function resetFilters() {
  building.value = ''
  minCapacity.value = ''
  selectedEquipment.value = []
  favoritesOnly.value = false
  await router.replace({ query: {} })
  await loadRooms()
}

async function toggleFavorite(room: DisplayRoom) {
  const response = await fetch(`/api/rooms/${encodeURIComponent(room.id)}/favorite`, {
    method: room.isFavorite ? 'DELETE' : 'PUT',
    credentials: 'include',
  })
  if (!response.ok) {
    errorMessage.value = 'La mise à jour des favoris a échoué.'
    return
  }
  room.isFavorite = !room.isFavorite
  if (favoritesOnly.value && !room.isFavorite) {
    rooms.value = rooms.value.filter((candidate) => candidate.id !== room.id)
  }
}

onMounted(() => {
  readFiltersFromUrl()
  void loadRooms()
})
</script>

<style scoped>
.rooms-page {
  display: flex;
  min-height: 100vh;
  background: var(--cream, #f8f6ed);
  color: var(--green, #173b32);
}

.rooms-main {
  flex: 1;
  min-width: 0;
}

.rooms-content {
  width: min(1120px, calc(100% - 40px));
  margin: 0 auto;
  padding: 48px 0 72px;
}

.rooms-heading {
  position: relative;
  margin-bottom: 34px;
  padding-right: 260px;
}

.eyebrow {
  margin: 0 0 8px;
  color: var(--gold, #ad8b3a);
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

h1 {
  margin: 0;
  font-size: clamp(2.2rem, 6vw, 4.5rem);
  line-height: 0.98;
}

.subtitle {
  margin: 18px 0 0;
  color: var(--text-muted, #686b61);
  font-size: 1rem;
}

.favorites-toggle {
  position: absolute;
  top: 50%;
  right: 0;
  transform: translateY(-50%);
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  padding: 10px 16px;
  border: 1px solid var(--gold, #ad8b3a);
  border-radius: 999px;
  background: transparent;
  color: var(--green, #173b32);
  cursor: pointer;
  font: inherit;
  font-weight: 700;
}

.favorites-toggle span {
  color: var(--gold, #ad8b3a);
  font-size: 1.2rem;
}

.favorites-toggle--active {
  background: var(--green, #173b32);
  color: var(--cream, #f8f6ed);
}

.availability-form {
  display: grid;
  grid-template-columns: repeat(3, minmax(140px, 1fr)) auto;
  align-items: end;
  gap: 12px;
  margin-bottom: 18px;
  padding: 18px;
  border: 1px solid var(--border, #dedecf);
  border-radius: 18px;
  background: var(--surface, #fffdf7);
}

.availability-form label {
  color: var(--text-muted, #686b61);
  font-size: 0.78rem;
  font-weight: 700;
}

.availability-form input {
  display: block;
  width: 100%;
  min-height: 38px;
  margin-top: 7px;
  padding: 8px 10px;
  border: 1px solid var(--border, #dedecf);
  border-radius: 9px;
  background: var(--cream, #f8f6ed);
  color: var(--green, #173b32);
  font: inherit;
}

.availability-form button {
  min-height: 38px;
  padding: 8px 14px;
  border: 1px solid var(--green, #173b32);
  border-radius: 9px;
  background: var(--green, #173b32);
  color: var(--cream, #f8f6ed);
  cursor: pointer;
  font: inherit;
  white-space: nowrap;
}

.room-filters {
  display: grid;
  grid-template-columns: minmax(160px, 1fr) minmax(150px, 1fr) minmax(240px, 2fr) auto;
  align-items: end;
  gap: 16px;
  margin-bottom: 30px;
  padding: 18px;
  border: 1px solid var(--border, #dedecf);
  border-radius: 18px;
  background: var(--surface, #fffdf7);
}

.room-filters label,
.room-filters legend {
  color: var(--text-muted, #686b61);
  font-size: 0.78rem;
  font-weight: 700;
}

.room-filters select,
.room-filters input[type='number'] {
  display: block;
  width: 100%;
  min-height: 38px;
  margin-top: 7px;
  padding: 8px 10px;
  border: 1px solid var(--border, #dedecf);
  border-radius: 9px;
  background: var(--cream, #f8f6ed);
  color: var(--green, #173b32);
  font: inherit;
}

.room-filters fieldset {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.room-filters fieldset legend {
  width: 100%;
  margin-bottom: 3px;
}

.equipment-option {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 0.75rem !important;
  font-weight: 500 !important;
}

.room-favorite {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 8px;
  padding: 5px 9px;
  border: 1px solid var(--gold, #ad8b3a);
  border-radius: 999px;
  background: transparent;
  color: var(--green, #173b32);
  cursor: pointer;
  font: inherit;
  font-size: 0.75rem;
}

.filter-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.filter-actions button {
  flex: 1;
  min-height: 38px;
  padding: 8px 14px;
  border: 1px solid var(--green, #173b32);
  border-radius: 9px;
  background: var(--green, #173b32);
  color: var(--cream, #f8f6ed);
  cursor: pointer;
  font: inherit;
  white-space: nowrap;
}

.filter-actions .filter-reset {
  border-color: var(--gold, #ad8b3a);
  background: transparent;
  color: var(--green, #173b32);
}

.rooms-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 24px;
}

.room-card {
  overflow: hidden;
  min-width: 0;
  border: 1px solid #e8e5d9;
  border-radius: 24px;
  background: #fffefa;
  box-shadow: 0 8px 30px rgba(18, 61, 38, 0.08);
  transition: transform 180ms ease, box-shadow 180ms ease;
}

.room-card:hover {
  transform: translateY(-4px);
  box-shadow: 0 14px 34px rgba(18, 61, 38, 0.14);
}

.room-card__image {
  position: relative;
  height: 200px;
  overflow: hidden;
  background: linear-gradient(150deg, #d9d7c8, #86947e);
}

.room-card__image::after {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  height: 35%;
  background: linear-gradient(transparent, rgba(18, 61, 38, 0.16));
  content: '';
}

.room-card__image img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.room-card__floor {
  position: absolute;
  z-index: 1;
  top: 18px;
  right: 18px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  border-radius: 50px;
  background: rgba(255, 254, 250, 0.92);
  box-shadow: 0 5px 16px rgba(18, 61, 38, 0.12);
  color: #123d26;
  font-size: 0.88rem;
  font-weight: 700;
}

.room-card__content {
  padding: 20px;
}

.room-card__building {
  display: flex;
  align-items: center;
  gap: 8px;
  color: #d4af37;
  font-size: 0.84rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.room-card__title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin: 12px 0 20px;
}

h2 {
  min-width: 0;
  margin: 0;
  color: #123d26;
  font-family: Georgia, 'Times New Roman', serif;
  font-size: clamp(1.65rem, 2.5vw, 2rem);
  font-weight: 500;
  line-height: 1.05;
  overflow-wrap: anywhere;
}

.room-card__capacity,
.availability-badge,
.room-favorite {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  border-radius: 50px;
  white-space: nowrap;
}

.room-card__capacity {
  flex-shrink: 0;
  padding: 8px 12px;
  background: #f3f5ef;
  color: #123d26;
  font-size: 0.76rem;
}

.room-card__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}

.room-favorite {
  min-height: 40px;
  padding: 8px 13px;
  border: 1px solid #d4af37;
  background: transparent;
  color: #123d26;
  cursor: pointer;
  font: inherit;
  font-size: 0.8rem;
  font-weight: 700;
  transition: background-color 180ms ease;
}

.room-favorite svg {
  color: #d4af37;
}

.room-favorite:hover {
  background: rgba(212, 175, 55, 0.1);
}

.availability-badge {
  min-height: 40px;
  padding: 8px 12px;
  font-size: 0.8rem;
  font-weight: 700;
}

.availability-badge--free {
  background: #e5f3e8;
  color: #16834a;
}

.availability-badge--occupied {
  background: #f8e2df;
  color: #b94a42;
}

.availability-badge--closed {
  background: #fff0d9;
  color: #b56b16;
}

.room-card__empty {
  margin: 0;
  color: #77766f;
  font-size: 0.9rem;
}

.room-card__equipment {
  margin-top: 20px;
  padding-top: 18px;
  border-top: 1px solid #e8e5d9;
}

.room-card__label {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0 0 14px;
  color: #123d26;
  font-size: 1.1rem;
  font-weight: 700;
}

ul {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

li {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 11px;
  border-radius: 999px;
  background: #123d26;
  color: #fff;
  font-size: 0.76rem;
  transition: background-color 180ms ease;
}

li:hover {
  background: #1c5938;
}

.state-message {
  padding: 24px;
  border: 1px solid var(--border, #dedecf);
  border-radius: 18px;
  background: var(--surface, #fffdf7);
}

.state-message--error {
  border-color: var(--busy, #b85c52);
  color: var(--busy, #b85c52);
}

@media (max-width: 1050px) {
  .rooms-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 760px) {
  .rooms-page {
    display: block;
  }

  .room-filters {
    grid-template-columns: 1fr;
  }

  .availability-form {
    grid-template-columns: 1fr;
  }

  .rooms-heading {
    padding-right: 0;
  }

  .favorites-toggle {
    position: static;
    margin-top: 20px;
    transform: none;
  }

  .rooms-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 400px) {
  .rooms-content {
    width: calc(100% - 28px);
    padding-top: 28px;
  }

  .room-card {
    border-radius: 20px;
  }

  .room-card__image {
    height: 190px;
  }

  .room-card__content {
    padding: 20px;
  }

  .room-card__title-row {
    align-items: flex-start;
    flex-direction: column;
    gap: 12px;
  }

  .room-card__capacity {
    max-width: 100%;
    white-space: normal;
  }

  .room-card__actions {
    align-items: stretch;
    flex-direction: column;
  }

  .room-favorite,
  .availability-badge {
    justify-content: center;
    width: 100%;
  }
}
</style>
