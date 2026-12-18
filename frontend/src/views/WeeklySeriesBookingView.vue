<template>
  <main class="series-page">
    <AppSidebar />
    <div class="series-main">
      <section class="series-content" aria-labelledby="series-title">
        <p class="eyebrow">Réservation du personnel</p>
        <h1 id="series-title">Réserver une salle chaque semaine</h1>
        <p class="intro">Créez une demande hebdomadaire en trois étapes. Les horaires locaux restent identiques chaque semaine.</p>

        <ol class="steps" aria-label="Étapes de la réservation">
          <li v-for="(label, index) in stepLabels" :key="label" :aria-current="step === index + 1 ? 'step' : undefined">
            <span>{{ index + 1 }}</span>{{ label }}
          </li>
        </ol>

        <p v-if="roomsLoading" class="notice" role="status">Chargement des salles…</p>
        <p v-else-if="roomsError" class="notice notice--error" role="alert">{{ roomsError }}</p>
        <p v-else-if="rooms.length === 0" class="notice" role="status">Aucune salle active n’est disponible.</p>

        <form v-else-if="step === 1" class="series-card series-form" @submit.prevent="loadPreview">
          <label>
            Salle
            <select v-model="form.roomId" required>
              <option value="" disabled>Choisir une salle</option>
              <option v-for="room in rooms" :key="room.id" :value="room.id">
                {{ room.name }} · {{ room.building }}
              </option>
            </select>
          </label>
          <label>
            Jour de la semaine
            <select v-model.number="form.dayOfWeek" required>
              <option v-for="day in weekdays" :key="day.value" :value="day.value">{{ day.label }}</option>
            </select>
          </label>
          <div class="time-fields">
            <label>
              Heure de début
              <input v-model="form.start" type="time" required />
            </label>
            <label>
              Heure de fin
              <input v-model="form.end" type="time" required />
            </label>
          </div>
          <div class="time-fields">
            <label>
              Date de début
              <input v-model="form.dateDebut" type="date" required />
            </label>
            <label>
              Date de fin
              <input v-model="form.dateFin" type="date" required />
            </label>
          </div>
          <label>
            Motif
            <textarea v-model="form.motif" rows="3" required maxlength="2000"></textarea>
          </label>
          <p v-if="errorMessage" class="notice notice--error" role="alert">{{ errorMessage }}</p>
          <button class="primary-button" type="submit" :disabled="busy || !form.roomId">
            {{ busy ? 'Prévisualisation…' : 'Prévisualiser les occurrences' }}
          </button>
        </form>

        <section v-else-if="step === 2" class="series-card" aria-labelledby="occurrences-title">
          <h2 id="occurrences-title">Occurrences générées</h2>
          <p class="muted">Les dates libres sont sélectionnées. Décochez celles que vous souhaitez exclure. Les conflits et fermetures ne peuvent pas être envoyés.</p>
          <ul class="occurrence-list">
            <li v-for="occurrence in occurrences" :key="occurrence.debut" :class="{ 'occurrence--conflict': occurrence.enConflit }">
              <label>
                <input
                  type="checkbox"
                  :checked="selectedDebuts.has(occurrence.debut)"
                  :disabled="occurrence.enConflit"
                  @change="toggleOccurrence(occurrence.debut, $event)"
                />
                <span>
                  <strong>{{ formatDate(occurrence.debut) }}</strong>
                  · {{ formatTime(occurrence.debut) }} – {{ formatTime(occurrence.fin) }}
                </span>
              </label>
              <span v-if="occurrence.enConflit" class="conflict-label">
                {{ reasonLabel(occurrence.raison) }}
              </span>
              <span v-else class="available-label">Disponible</span>
            </li>
          </ul>
          <p v-if="errorMessage" class="notice notice--error" role="alert">{{ errorMessage }}</p>
          <p v-if="selectedCount === 0" class="notice notice--error" role="status">
            Sélectionnez au moins une occurrence sans conflit pour continuer.
          </p>
          <div class="actions">
            <button class="secondary-button" type="button" :disabled="busy" @click="step = 1">Modifier les critères</button>
            <button class="primary-button" type="button" :disabled="busy || selectedCount === 0" @click="step = 3">
              Vérifier le récapitulatif
            </button>
          </div>
        </section>

        <section v-else-if="step === 3" class="series-card" aria-labelledby="summary-title">
          <h2 id="summary-title">Récapitulatif de la demande</h2>
          <dl class="summary-details">
            <div><dt>Salle</dt><dd>{{ selectedRoom?.name }} · {{ selectedRoom?.building }}</dd></div>
            <div><dt>Récurrence</dt><dd>{{ weekdayLabel }} · {{ form.start }} – {{ form.end }}</dd></div>
            <div><dt>Motif</dt><dd>{{ form.motif }}</dd></div>
            <div><dt>Occurrences incluses</dt><dd>{{ selectedCount }}</dd></div>
          </dl>
          <ul class="summary-list">
            <li v-for="occurrence in selectedOccurrences" :key="occurrence.debut">
              {{ formatDate(occurrence.debut) }} · {{ formatTime(occurrence.debut) }} – {{ formatTime(occurrence.fin) }}
            </li>
          </ul>
          <p class="notice">La série sera envoyée comme une seule demande ({{ selectedCount }} occurrence(s)) avec un identifiant de série commun.</p>
          <p v-if="errorMessage" class="notice notice--error" role="alert">{{ errorMessage }}</p>
          <p v-if="createdSeries" class="notice notice--success" role="status">
            Demande hebdomadaire envoyée. Elle est en attente d’une seule décision de l’administration.
          </p>
          <div class="actions">
            <button class="secondary-button" type="button" :disabled="busy || Boolean(createdSeries)" @click="step = 2">Retour aux occurrences</button>
            <button
              v-if="!createdSeries"
              class="primary-button"
              type="button"
              :disabled="busy || selectedCount === 0"
              @click="submitSeries"
            >
              {{ busy ? 'Envoi…' : 'Envoyer la demande' }}
            </button>
            <RouterLink v-else class="secondary-button" to="/bookings/me">Voir mes réservations</RouterLink>
          </div>
        </section>
      </section>
    </div>
  </main>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { RouterLink } from 'vue-router'
import AppSidebar from '../components/AppSidebar.vue'
import { BookingRequestError } from '../services/bookings'
import { createWeeklySeries, previewWeeklySeries, type WeeklySeriesOccurrence } from '../services/bookingSeries'
import { listRooms, type Room } from '../services/rooms'

const weekdays = [
  { value: 1, label: 'Lundi' },
  { value: 2, label: 'Mardi' },
  { value: 3, label: 'Mercredi' },
  { value: 4, label: 'Jeudi' },
  { value: 5, label: 'Vendredi' },
  { value: 6, label: 'Samedi' },
  { value: 7, label: 'Dimanche' },
]
const stepLabels = ['Critères', 'Occurrences', 'Récapitulatif']
const rooms = ref<Room[]>([])
const roomsLoading = ref(true)
const roomsError = ref('')
const errorMessage = ref('')
const busy = ref(false)
const step = ref(1)
const occurrences = ref<WeeklySeriesOccurrence[]>([])
const selectedDebuts = ref(new Set<string>())
const createdSeries = ref('')

function localDateOffset(offset: number) {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() + offset)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca' }).format(date)
}

function weekdayForDate(date: string) {
  return new Date(`${date}T00:00:00.000Z`).getUTCDay() || 7
}

function addDays(date: string, days: number) {
  const next = new Date(`${date}T00:00:00.000Z`)
  next.setUTCDate(next.getUTCDate() + days)
  return next.toISOString().slice(0, 10)
}

const form = reactive({
  roomId: '',
  dayOfWeek: weekdayForDate(localDateOffset(1)),
  start: '09:00',
  end: '10:00',
  dateDebut: localDateOffset(1),
  dateFin: addDays(localDateOffset(1), 28),
  motif: '',
})

const selectedRoom = computed(() => rooms.value.find((room) => room.id === form.roomId))
const weekdayLabel = computed(() => weekdays.find((day) => day.value === form.dayOfWeek)?.label ?? '')
const selectedOccurrences = computed(() => occurrences.value.filter(({ debut }) => selectedDebuts.value.has(debut)))
const selectedCount = computed(() => selectedOccurrences.value.length)

function formatDate(value: string) {
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeZone: 'Africa/Casablanca' })
    .format(new Date(value))
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Africa/Casablanca',
  }).format(new Date(value))
}

function reasonLabel(reason: WeeklySeriesOccurrence['raison']) {
  if (reason === 'ROOM_CLOSED') return 'Salle fermée'
  if (reason === 'BOOKING_CONFLICT_AND_ROOM_CLOSED') return 'Réservation en conflit et salle fermée'
  return 'Créneau déjà réservé'
}

function requestBody() {
  return {
    roomId: form.roomId,
    dayOfWeek: form.dayOfWeek,
    start: form.start,
    end: form.end,
    dateDebut: form.dateDebut,
    dateFin: form.dateFin,
    motif: form.motif.trim(),
  }
}

async function loadPreview() {
  busy.value = true
  errorMessage.value = ''
  createdSeries.value = ''
  try {
    occurrences.value = await previewWeeklySeries(requestBody())
    selectedDebuts.value = new Set(
      occurrences.value.filter((occurrence) => !occurrence.enConflit).map(({ debut }) => debut),
    )
    step.value = 2
  } catch (error) {
    errorMessage.value = error instanceof BookingRequestError
      ? error.message
      : 'La prévisualisation a échoué. Réessayez.'
  } finally {
    busy.value = false
  }
}

function toggleOccurrence(debut: string, event: Event) {
  const checkbox = event.target as HTMLInputElement
  const selected = new Set(selectedDebuts.value)
  if (checkbox.checked) selected.add(debut)
  else selected.delete(debut)
  selectedDebuts.value = selected
}

async function submitSeries() {
  if (selectedCount.value === 0 || busy.value || createdSeries.value) return
  busy.value = true
  errorMessage.value = ''
  try {
    const result = await createWeeklySeries(
      requestBody(),
      selectedOccurrences.value.map(({ debut }) => debut),
    )
    createdSeries.value = result.serieId
    step.value = 3
  } catch (error) {
    errorMessage.value = error instanceof BookingRequestError
      ? error.message
      : 'La création de la demande a échoué. Réessayez.'
  } finally {
    busy.value = false
  }
}

onMounted(async () => {
  try {
    rooms.value = await listRooms()
    form.roomId = rooms.value[0]?.id ?? ''
  } catch {
    roomsError.value = 'Les salles ne peuvent pas être chargées pour le moment.'
  } finally {
    roomsLoading.value = false
  }
})
</script>

<style scoped>
.series-page {
  display: flex;
  min-height: 100vh;
  background: var(--cream, #f4f6ec);
  color: var(--green, #173b32);
}

.series-main {
  flex: 1;
  min-width: 0;
}

.series-content {
  width: min(920px, calc(100% - 40px));
  margin: 0 auto;
  padding: 48px 0 72px;
}

.eyebrow {
  margin: 0 0 8px;
  color: var(--gold, #ad8b3a);
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.15em;
  text-transform: uppercase;
}

h1 {
  margin: 0;
  font-size: clamp(2rem, 5vw, 3.8rem);
  line-height: 1.05;
}

.intro,
.muted {
  color: var(--text-muted, #686b61);
}

.steps {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  padding: 0;
  margin: 28px 0;
  list-style: none;
}

.steps li {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--text-muted, #686b61);
}

.steps li[aria-current='step'] {
  color: var(--green, #173b32);
  font-weight: 700;
}

.steps li span {
  display: grid;
  width: 30px;
  height: 30px;
  place-items: center;
  border: 1px solid currentColor;
  border-radius: 50%;
}

.series-card,
.notice {
  padding: clamp(18px, 4vw, 30px);
  border: 1px solid #e6e2d8;
  border-radius: 22px;
  background: #fbf9f4;
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.07);
}

.series-form {
  display: grid;
  gap: 18px;
}

.series-form label {
  display: grid;
  gap: 7px;
  color: var(--text-muted, #686b61);
  font-weight: 600;
}

.series-form input,
.series-form select,
.series-form textarea {
  width: 100%;
  min-height: 44px;
  padding: 9px 11px;
  border: 1px solid #dedecf;
  border-radius: 9px;
  background: #fffdf7;
  color: var(--green, #173b32);
  font: inherit;
}

.series-form textarea {
  resize: vertical;
}

.time-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.occurrence-list,
.summary-list {
  display: grid;
  gap: 10px;
  padding: 0;
  list-style: none;
}

.occurrence-list li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px;
  border: 1px solid #dedecf;
  border-radius: 12px;
}

.occurrence-list li label {
  display: flex;
  align-items: center;
  gap: 10px;
}

.occurrence-list input {
  width: 18px;
  height: 18px;
}

.occurrence--conflict {
  border-color: #a2362d !important;
  background: #f7d8d5;
}

.conflict-label,
.notice--error {
  color: #a2362d;
}

.available-label,
.notice--success {
  color: #216b2c;
}

.notice {
  margin: 14px 0;
  padding: 12px 14px;
  box-shadow: none;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 12px;
  margin-top: 20px;
}

.primary-button,
.secondary-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 10px 16px;
  border: 1px solid var(--green, #173b32);
  border-radius: 10px;
  font: inherit;
  font-weight: 700;
  text-decoration: none;
  cursor: pointer;
}

.primary-button {
  background: var(--green, #173b32);
  color: var(--cream, #f8f6ed);
}

.secondary-button {
  background: transparent;
  color: var(--green, #173b32);
}

.primary-button:disabled,
.secondary-button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.summary-details {
  display: grid;
  gap: 14px;
}

.summary-details dt {
  color: var(--text-muted, #686b61);
}

.summary-details dd {
  margin: 4px 0 0;
  font-weight: 700;
}

@media (max-width: 1024px) {
  .series-page {
    display: block;
  }
}

@media (max-width: 600px) {
  .series-content {
    width: calc(100% - 28px);
    padding: 28px 0 48px;
  }

  .time-fields {
    grid-template-columns: 1fr;
  }

  .actions > * {
    width: 100%;
  }
}

@media (prefers-color-scheme: dark) {
  .series-page {
    --cream: #121b17;
    --green: #edf2e8;
    --text-muted: #c0c9bd;
  }

  .series-card,
  .notice {
    border-color: #405248;
    background: #1c2923;
  }

  .series-form input,
  .series-form select,
  .series-form textarea {
    border-color: #405248;
    background: #121b17;
    color: #edf2e8;
  }

  .occurrence-list li {
    border-color: #405248;
  }

  .occurrence--conflict {
    border-color: #a44f47 !important;
    background: #422b29;
  }

  .conflict-label,
  .notice--error {
    color: #ff9a91;
  }

  .available-label,
  .notice--success {
    color: #a6e2b4;
  }

  .primary-button {
    border-color: #c9b458;
    background: #c9b458;
    color: #17231d;
  }

  .secondary-button {
    border-color: #c9b458;
    color: #edf2e8;
  }
}
</style>
