<template>
  <component
    :is="embedded ? 'div' : 'main'"
    class="booking-page"
    :class="{ 'booking-page--embedded': embedded }"
    lang="fr"
    dir="ltr"
  >
    <header v-if="!embedded" class="booking-header">
      <RouterLink class="back-link" to="/rooms">{{ text.back }}</RouterLink>
    </header>

    <section class="booking-card" aria-labelledby="booking-title">
      <p class="eyebrow">{{ text.eyebrow }}</p>
      <h1 id="booking-title">{{ editing ? text.editTitle : text.title }}</h1>
      <p class="intro">{{ editing ? text.editIntro : text.intro }}</p>

      <p v-if="roomsLoading" class="notice" role="status">{{ text.loadingRooms }}</p>
      <p v-else-if="roomsError" class="notice notice--error" role="alert">{{ text.roomLoadError }}</p>
      <p v-else-if="rooms.length === 0" class="notice" role="status">{{ text.noRooms }}</p>

      <form v-else class="booking-form" novalidate @submit.prevent="submit">
        <label class="field" for="booking-room">
          <span>{{ text.room }}</span>
          <select
            id="booking-room"
            v-model="form.roomId"
            :aria-invalid="Boolean(fieldErrors.roomId)"
            :aria-describedby="fieldErrors.roomId ? 'booking-room-error' : undefined"
            @change="clearFieldError('roomId')"
          >
            <option value="" disabled>{{ text.chooseRoom }}</option>
            <option v-for="room in rooms" :key="room.id" :value="room.id">
              {{ room.name }} · {{ room.building }}
            </option>
          </select>
          <span v-if="fieldErrors.roomId" id="booking-room-error" class="field-error" role="alert">
            {{ fieldErrorText('roomId') }}
          </span>
        </label>

        <label class="field" for="booking-date">
          <span>{{ text.date }}</span>
          <input
            id="booking-date"
            v-model="form.date"
            type="date"
            :aria-invalid="Boolean(fieldErrors.date)"
            :aria-describedby="fieldErrors.date ? 'booking-date-error' : undefined"
            @input="clearFieldError('date')"
          />
          <span v-if="fieldErrors.date" id="booking-date-error" class="field-error" role="alert">
            {{ fieldErrorText('date') }}
          </span>
        </label>

        <div class="time-fields">
          <label class="field" for="booking-start">
            <span>{{ text.start }}</span>
            <input
              id="booking-start"
              v-model="form.start"
              type="time"
              :aria-invalid="Boolean(fieldErrors.start)"
              :aria-describedby="fieldErrors.start ? 'booking-start-error' : undefined"
              @input="clearFieldError('start')"
            />
            <span v-if="fieldErrors.start" id="booking-start-error" class="field-error" role="alert">
              {{ fieldErrorText('start') }}
            </span>
          </label>

          <label class="field" for="booking-end">
            <span>{{ text.end }}</span>
            <input
              id="booking-end"
              v-model="form.end"
              type="time"
              :aria-invalid="Boolean(fieldErrors.end)"
              :aria-describedby="fieldErrors.end ? 'booking-end-error' : undefined"
              @input="clearFieldError('end')"
            />
            <span v-if="fieldErrors.end" id="booking-end-error" class="field-error" role="alert">
              {{ fieldErrorText('end') }}
            </span>
          </label>
        </div>

        <label class="field" for="booking-motif">
          <span>{{ text.reason }}</span>
          <textarea
            id="booking-motif"
            v-model="form.motif"
            rows="4"
            :aria-invalid="Boolean(fieldErrors.motif)"
            :aria-describedby="fieldErrors.motif ? 'booking-motif-error' : undefined"
            @input="clearFieldError('motif')"
          ></textarea>
          <span v-if="fieldErrors.motif" id="booking-motif-error" class="field-error" role="alert">
            {{ fieldErrorText('motif') }}
          </span>
        </label>

        <p v-if="submitError" class="notice notice--error" role="alert">{{ text[submitError] }}</p>
        <p v-if="success" class="notice notice--success" role="status">{{ successMessage }}</p>

        <button class="submit-button" type="submit" :disabled="submitting || !form.roomId">
          {{ submitting ? (editing ? text.editSubmitting : text.submitting) : (editing ? text.editSubmit : text.submit) }}
        </button>
      </form>
    </section>
  </component>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import {
  BookingRequestError,
  createBooking,
  updateBooking,
  type MyBooking,
} from '../services/bookings'
import { listRooms, type Room } from '../services/rooms'

const props = withDefaults(defineProps<{ embedded?: boolean; booking?: MyBooking }>(), { embedded: false })
const emit = defineEmits<{ submitted: [] }>()

type BookingField = 'roomId' | 'date' | 'start' | 'end' | 'motif'

const translations = {
  fr: {
    back: 'Retour aux salles',
    language: 'Langue',
    eyebrow: 'Réservation',
    title: 'Demander une salle',
    intro: 'Choisissez un créneau et indiquez le motif de votre demande.',
    editTitle: 'Modifier la réservation',
    editIntro: 'Modifiez les informations de votre demande ou proposez un nouveau créneau.',
    loadingRooms: 'Chargement des salles…',
    noRooms: 'Aucune salle active n’est disponible.',
    roomLoadError: 'Les salles ne peuvent pas être chargées pour le moment.',
    room: 'Salle',
    chooseRoom: 'Choisir une salle',
    date: 'Date',
    start: 'Heure de début',
    end: 'Heure de fin',
    reason: 'Motif de la réservation',
    submit: 'Envoyer la demande',
    submitting: 'Envoi en cours…',
    success: 'Demande envoyée, en attente de validation',
    editSubmit: 'Enregistrer les modifications',
    editSubmitting: 'Enregistrement…',
    pendingEditSuccess: 'Demande modifiée, toujours en attente de validation.',
    proposalSuccess: 'Modification envoyée pour validation. Votre réservation actuelle reste confirmée.',
    required: 'Ce champ est obligatoire.',
    invalidDate: 'Veuillez choisir une date valide.',
    invalidTime: 'Veuillez choisir une heure valide.',
    futureSlot: 'Le créneau doit commencer dans le futur.',
    endAfterStart: 'L’heure de fin doit être postérieure à l’heure de début.',
    maxDuration: 'La durée maximale configurée pour cette salle est dépassée.',
    roomClosed: 'Cette salle est fermée sur ce créneau.',
    roomNotFound: 'Salle introuvable ou inactive.',
    conflict: 'La salle est déjà réservée sur ce créneau.',
    genericError: 'La demande de réservation a échoué. Réessayez.',
  },
} as const

const route = useRoute()
const text = computed(() => translations.fr)
const editing = computed(() => props.booking !== undefined)
const rooms = ref<Room[]>([])
const roomsLoading = ref(true)
const roomsError = ref(false)
const submitting = ref(false)
const submitError = ref<keyof typeof translations.fr | null>(null)
const success = ref(false)
const successMessage = ref('')
const fieldErrors = reactive<Record<BookingField, string>>({
  roomId: '',
  date: '',
  start: '',
  end: '',
  motif: '',
})
const form = reactive({
  roomId: '',
  date: defaultBookingDate(),
  start: '08:00',
  end: '09:00',
  motif: '',
})

function campusToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca' }).format(new Date())
}

function campusDate(value: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Casablanca',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(value))
  const values = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]))
  return `${values.year}-${values.month}-${values.day}`
}

function campusTime(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Casablanca',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(value))
}

function defaultBookingDate() {
  const date = new Date(`${campusToday()}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}

function addHour(time: string) {
  const hours = Number(time.slice(0, 2))
  const minutes = Number(time.slice(3, 5))
  return `${String(hours + 1).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}

function fieldMessageKey(code: string): keyof typeof translations.fr | undefined {
  const messages: Record<string, keyof typeof translations.fr> = {
    REQUIRED: 'required',
    INVALID_ROOM: 'roomNotFound',
    INVALID_DATE: 'invalidDate',
    INVALID_TIME: 'invalidTime',
    END_AFTER_START: 'endAfterStart',
    FUTURE_SLOT: 'futureSlot',
    MAX_DURATION: 'maxDuration',
    ROOM_CLOSED: 'roomClosed',
  }
  return messages[code]
}

function fieldErrorText(field: BookingField) {
  const messageKey = fieldMessageKey(fieldErrors[field])
  return messageKey ? text.value[messageKey] : text.value.genericError
}

function clearFieldError(field: BookingField) {
  fieldErrors[field] = ''
  submitError.value = null
  success.value = false
  successMessage.value = ''
}

function clearAllErrors() {
  for (const field of Object.keys(fieldErrors) as BookingField[]) fieldErrors[field] = ''
  submitError.value = null
  success.value = false
  successMessage.value = ''
}

onMounted(async () => {
  try {
    rooms.value = await listRooms()
    if (props.booking) {
      const booking = props.booking
      const proposedStart = booking.proposedDebut ?? booking.debut
      const proposedEnd = booking.proposedFin ?? booking.fin
      const selectedRoomId = booking.proposedRoomId ?? booking.roomId
      form.roomId = rooms.value.some((room) => room.id === selectedRoomId)
        ? selectedRoomId
        : rooms.value[0]?.id ?? ''
      form.date = campusDate(proposedStart)
      form.start = campusTime(proposedStart)
      form.end = campusTime(proposedEnd)
      form.motif = booking.proposedMotif ?? booking.motif
    } else {
      const queryRoomId = typeof route.query.roomId === 'string' ? route.query.roomId : ''
      form.roomId = rooms.value.some((room) => room.id === queryRoomId)
        ? queryRoomId
        : rooms.value[0]?.id ?? ''

      const queryDate = typeof route.query.date === 'string' ? route.query.date : ''
      const queryStart = typeof route.query.start === 'string' ? route.query.start : ''
      if (/^\d{4}-\d{2}-\d{2}$/.test(queryDate)) form.date = queryDate
      if (/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(queryStart)) {
        form.start = queryStart
        form.end = addHour(queryStart)
      }
    }
  } catch {
    roomsError.value = true
  } finally {
    roomsLoading.value = false
  }
})

async function submit() {
  clearAllErrors()
  submitting.value = true
  try {
    const request = {
      roomId: form.roomId,
      date: form.date,
      start: form.start,
      end: form.end,
      motif: form.motif,
    }
    if (props.booking) {
      const result = await updateBooking(props.booking.id, request)
      successMessage.value = result.modificationEnAttente
        ? text.value.proposalSuccess
        : text.value.pendingEditSuccess
    } else {
      await createBooking(request)
      successMessage.value = text.value.success
    }
    success.value = true
    emit('submitted')
  } catch (error) {
    if (error instanceof BookingRequestError) {
      for (const [field, code] of Object.entries(error.fieldErrors)) {
        if (field in fieldErrors) fieldErrors[field as BookingField] = code
      }

      if (error.code === 'BOOKING_CONFLICT') submitError.value = 'conflict'
      else if (error.code === 'ROOM_CLOSED') fieldErrors.roomId = 'ROOM_CLOSED'
      else if (error.code === 'ROOM_NOT_FOUND') fieldErrors.roomId = 'ROOM_NOT_FOUND'
      else if (Object.values(fieldErrors).every((message) => !message)) {
        submitError.value = 'genericError'
      }
    } else {
      submitError.value = 'genericError'
    }
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.booking-page {
  --booking-bg: #f4f6ec;
  --booking-surface: #fffdf7;
  --booking-text: #173b32;
  --booking-muted: #686b61;
  --booking-border: #dedecf;
  --booking-error: #a2362d;
  min-height: 100vh;
  padding: 24px;
  background: var(--booking-bg);
  color: var(--booking-text);
}

.booking-page--embedded {
  min-height: 0;
  padding: 0;
  background: transparent;
}

.booking-page--embedded .booking-card {
  width: 100%;
  margin: 0 0 32px;
}

.booking-header,
.booking-card {
  width: min(100%, 720px);
  margin-inline: auto;
}

.booking-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 36px;
}

.back-link {
  color: var(--booking-text);
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 3px;
}


.field input,
.field select,
.field textarea {
  width: 100%;
  min-width: 0;
  border: 1px solid var(--booking-border);
  border-radius: 10px;
  background: var(--booking-surface);
  color: var(--booking-text);
  font: inherit;
}


.booking-card {
  padding: clamp(20px, 5vw, 40px);
  border: 1px solid var(--booking-border);
  border-radius: 22px;
  background: var(--booking-surface);
  box-shadow: 0 16px 48px #12351a12;
}

.eyebrow {
  margin-bottom: 8px;
  color: #ad8b3a;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

h1 {
  margin-bottom: 12px;
  font-size: clamp(2rem, 7vw, 3.5rem);
}

.intro {
  margin-bottom: 28px;
  color: var(--booking-muted);
}

.booking-form {
  display: grid;
  gap: 18px;
}

.field {
  display: grid;
  gap: 7px;
  min-width: 0;
  color: var(--booking-muted);
  font-size: 0.9rem;
  font-weight: 600;
}

.field input,
.field select,
.field textarea {
  min-height: 46px;
  padding: 10px 12px;
  color: var(--booking-text);
}

.field textarea {
  min-height: 110px;
  resize: vertical;
}

.field [aria-invalid='true'] {
  border-color: var(--booking-error);
}

.time-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.field-error {
  color: var(--booking-error);
  font-size: 0.82rem;
  font-weight: 500;
}

.notice {
  margin: 0;
  padding: 12px 14px;
  border: 1px solid var(--booking-border);
  border-radius: 10px;
  color: var(--booking-muted);
}

.notice--error {
  border-color: var(--booking-error);
  color: var(--booking-error);
}

.notice--success {
  border-color: #2e8b57;
  color: #216b2c;
}

.submit-button {
  min-height: 48px;
  padding: 12px 18px;
  border: 0;
  border-radius: 10px;
  background: #173b32;
  color: #fffdf7;
  cursor: pointer;
  font: inherit;
  font-weight: 700;
}

.submit-button:disabled {
  cursor: wait;
  opacity: 0.65;
}



@media (prefers-color-scheme: dark) {
  .booking-page:not(.booking-page--embedded) {
    --booking-bg: #121b17;
    --booking-surface: #1c2923;
    --booking-text: #edf2e8;
    --booking-muted: #c0c9bd;
    --booking-border: #405248;
    --booking-error: #ff9a91;
  }

  .booking-page:not(.booking-page--embedded) .submit-button {
    background: #c9b458;
    color: #17231d;
  }

  .booking-page:not(.booking-page--embedded) .notice--success {
    border-color: #78c98f;
    color: #a6e2b4;
  }
}

@media (max-width: 480px) {
  .booking-page {
    padding: 16px 12px;
  }

  .booking-header {
    margin-bottom: 22px;
  }
}

  </style>
