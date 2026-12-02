<template>
  <article class="room-card">
    <div class="room-card__image">
      <img
        v-if="image && !imageFailed"
        :src="image"
        :alt="name || 'Salle Atlas'"
        loading="lazy"
        @error="imageFailed = true"
      />
      <span v-else class="room-card__image-fallback" aria-hidden="true"></span>
      <span v-if="floor !== null" class="room-card__floor">
        <Layers3 :size="15" aria-hidden="true" />
        Étage {{ floor }}
      </span>
    </div>

    <div class="room-card__content">
      <div class="room-card__building">
        <Building2 :size="15" aria-hidden="true" />
        {{ building }}
      </div>

      <div class="room-card__title-row">
        <h2>{{ name }}</h2>
        <span class="room-card__capacity">
          <Users :size="15" aria-hidden="true" />
          Capacité : {{ capacity }} places
        </span>
      </div>

      <div class="room-card__actions">
        <button
          class="room-card__favorite"
          type="button"
          :aria-pressed="isFavorite"
          :aria-label="isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris'"
          @click="onToggleFavorite"
        >
          <Star :size="15" :fill="isFavorite ? 'currentColor' : 'none'" aria-hidden="true" />
          {{ isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris' }}
        </button>
        <span
          class="room-card__status"
          :class="{
            'room-card__status--available': status === 'Libre',
            'room-card__status--occupied': status === 'Occupée',
            'room-card__status--closed': status === 'Maintenance',
          }"
        >
          <span class="room-card__status-dot" aria-hidden="true"></span>
          {{ status }}
        </span>
      </div>

      <section class="room-card__equipment" aria-label="Équipements">
        <h3>
          <Monitor :size="16" aria-hidden="true" />
          Équipements
        </h3>
        <ul v-if="equipments.length > 0">
          <li v-for="equipment in equipments" :key="equipment">
            <component :is="equipmentIcon(equipment)" :size="14" aria-hidden="true" />
            {{ equipmentLabel(equipment) }}
          </li>
        </ul>
        <p v-else class="room-card__empty">Aucun équipement renseigné</p>
      </section>

      <aside class="room-card__description">
        <Lightbulb :size="18" aria-hidden="true" />
        <p>{{ description }}</p>
        <svg class="room-card__illustration" viewBox="0 0 116 96" fill="none" aria-hidden="true">
          <g stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5">
            <path d="M17 79h84M27 79V47m0 0c-8-4-10-12-8-19 8 2 13 8 12 16m-4-7c1-8 7-14 15-15 1 8-4 15-12 18m-3 5c-1-8 3-15 10-18" />
            <path d="M21 79h13l-2 8H23l-2-8Zm51-26h25v7H72zM75 60h21l5 8v11H70V67l5-7Zm-4 19v5m25-5v5M77 68h5" />
            <path d="M72 53v-5c0-2 2-4 4-4h18c3 0 5 2 5 5v4M81 44v-4h9v4" />
          </g>
        </svg>
      </aside>
    </div>
  </article>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import {
  Building2,
  Laptop,
  Layers3,
  Lightbulb,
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

const props = defineProps<{
  image: string
  building: string
  floor: number | null
  name: string
  capacity: number
  status: 'Libre' | 'Occupée' | 'Maintenance'
  equipments: string[]
  description: string
  isFavorite: boolean
  onToggleFavorite: () => void
}>()

const imageFailed = ref(false)
watch(() => props.image, () => {
  imageFailed.value = false
})

const equipmentIcons: Record<string, LucideIcon> = {
  projecteur: Projector,
  wifi: Wifi,
  'wi-fi': Wifi,
  tableau: Presentation,
  prises: Plug,
  visioconférence: MonitorPlay,
  ordinateur: Laptop,
  climatisation: Wind,
  'tableau blanc': PanelsTopLeft,
}

const equipmentLabels: Record<string, string> = {
  projecteur: 'Projecteur',
  wifi: 'WiFi',
  'wi-fi': 'WiFi',
  tableau: 'Tableau',
  prises: 'Prises',
  visioconférence: 'Visioconférence',
  ordinateur: 'Ordinateur',
  climatisation: 'Climatisation',
  'tableau blanc': 'Tableau blanc',
}

function equipmentIcon(equipment: string): LucideIcon {
  return equipmentIcons[equipment.trim().toLowerCase()] ?? Monitor
}

function equipmentLabel(equipment: string): string {
  return equipmentLabels[equipment.trim().toLowerCase()] ?? equipment
}
</script>

<style scoped>
.room-card {
  width: 100%;
  max-width: 100%;
  overflow: hidden;
  border-radius: 28px;
  background: #fbf9f4;
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.12);
  color: #0f3d2e;
  font-family: var(--font-body, 'Poppins', sans-serif);
}

.room-card__image {
  position: relative;
  height: 160px;
  overflow: hidden;
  background: linear-gradient(140deg, #eee9dc, #c5cabb 55%, #879484);
}

.room-card__image img,
.room-card__image-fallback {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.room-card__floor {
  position: absolute;
  top: 12px;
  right: 12px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 6px 9px;
  border: 1px solid rgba(255, 255, 255, 0.65);
  border-radius: 999px;
  backdrop-filter: blur(12px);
  background: rgba(255, 255, 255, 0.82);
  color: #0f3d2e;
  font-size: 0.68rem;
  font-weight: 600;
}

.room-card__floor svg {
  color: #c9a24b;
}

.room-card__content {
  padding: 16px;
}

.room-card__building {
  display: flex;
  align-items: center;
  gap: 6px;
  color: #c9a24b;
  font-size: 0.65rem;
  font-weight: 600;
  letter-spacing: 0.13em;
  text-transform: uppercase;
}

.room-card__title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 8px 0 12px;
}

.room-card__title-row h2 {
  min-width: 0;
  margin: 0;
  color: #0f3d2e;
  font-family: var(--font-display, 'Cormorant Garamond', Georgia, serif);
  font-size: clamp(1.5rem, 2.1vw, 2rem);
  font-weight: 500;
  line-height: 0.98;
  overflow-wrap: anywhere;
}

.room-card__capacity,
.room-card__status {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  gap: 5px;
  border-radius: 999px;
  white-space: nowrap;
}

.room-card__capacity {
  padding: 5px 7px;
  background: #f0f3ec;
  color: #0f3d2e;
  font-size: 0.62rem;
}

.room-card__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
}

.room-card__favorite {
  display: inline-flex;
  min-height: 30px;
  align-items: center;
  gap: 4px;
  padding: 5px 8px;
  border: 1px solid #c9a24b;
  border-radius: 999px;
  background: transparent;
  color: #0f3d2e;
  cursor: pointer;
  font: inherit;
  font-size: 0.65rem;
  font-weight: 500;
  transition: background-color 180ms ease;
}

.room-card__favorite svg {
  color: #c9a24b;
}

.room-card__favorite:hover {
  background: rgba(201, 162, 75, 0.1);
}

.room-card__status {
  min-height: 30px;
  padding: 5px 8px;
  font-size: 0.65rem;
  font-weight: 600;
}

.room-card__status--available {
  background: #e8f3ea;
  color: #2e9e5b;
}

.room-card__status--occupied {
  background: #f8e5e2;
  color: #b94a42;
}

.room-card__status--closed {
  background: #fff0d9;
  color: #b56b16;
}

.room-card__status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.room-card__equipment {
  margin-top: 13px;
  padding: 12px 0;
  border-block: 1px solid #e6e2d8;
}

.room-card__equipment h3 {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 0 8px;
  color: #0f3d2e;
  font-family: var(--font-body, 'Poppins', sans-serif);
  font-size: 0.82rem;
  font-weight: 600;
}

.room-card__equipment ul {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.room-card__equipment li {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 7px;
  border-radius: 999px;
  background: #0f3d2e;
  box-shadow: 0 4px 10px rgba(15, 61, 46, 0.12);
  color: #fff;
  font-size: 0.62rem;
  font-weight: 500;
}

.room-card__empty {
  margin: 0;
  color: #686b61;
  font-size: 0.73rem;
}

.room-card__description {
  position: relative;
  display: flex;
  min-height: 82px;
  align-items: center;
  gap: 7px;
  overflow: hidden;
  margin-top: 13px;
  padding: 10px;
  border-radius: 14px;
  background: #f1f3ec;
  color: #0f3d2e;
}

.room-card__description > svg:first-child {
  flex: 0 0 auto;
  color: #c9a24b;
}

.room-card__description p {
  z-index: 1;
  max-width: 165px;
  margin: 0;
  font-size: 0.65rem;
  line-height: 1.55;
}

.room-card__illustration {
  position: absolute;
  right: 6px;
  bottom: 3px;
  width: 72px;
  height: 60px;
  color: #78907c;
}

@media (max-width: 520px) {
  .room-card {
    border-radius: 24px;
  }

  .room-card__image {
    height: 150px;
  }

  .room-card__content {
    padding: 16px 12px 14px;
  }

  .room-card__title-row {
    align-items: flex-start;
    flex-direction: column;
    gap: 10px;
  }

  .room-card__capacity {
    white-space: normal;
  }

  .room-card__description {
    min-height: 102px;
    padding-right: 78px;
  }

  .room-card__illustration {
    right: -8px;
    width: 80px;
  }
}
</style>
