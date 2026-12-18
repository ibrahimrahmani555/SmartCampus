<template>
  <main class="my-bookings-page">
    <AppSidebar />
    <div class="bookings-main">
      <section class="bookings-content" aria-labelledby="bookings-title">
        <header class="bookings-header">
          <div class="bookings-heading-copy">
            <p class="eyebrow">Espace personnel</p>
            <h1 id="bookings-title">Mes demandes et mes réservations</h1>
            <p class="subtitle">Retrouvez le statut et les détails de vos demandes.</p>
          </div>
          <button
            class="request-button"
            type="button"
            :aria-expanded="showBookingForm"
            @click="showBookingForm = !showBookingForm"
          >
            {{ showBookingForm ? 'Fermer le formulaire' : 'Faire une demande' }}
            <span aria-hidden="true">{{ showBookingForm ? '×' : '+' }}</span>
          </button>
        </header>

        <BookingRequestForm
          v-if="showBookingForm"
          embedded
          @submitted="loadPage(page)"
        />

        <p v-if="cancelNotice" class="notice notice--success" role="status">{{ cancelNotice }}</p>

        <p v-if="loading" class="state-message" role="status">Chargement de vos réservations…</p>

        <div v-else-if="errorMessage" class="state-message state-message--error" role="alert">
          <p>Vos réservations ne peuvent pas être chargées pour le moment.</p>
          <button class="secondary-button" type="button" @click="loadPage(page)">
            Réessayer
          </button>
        </div>

        <div v-else-if="bookings.length === 0" class="state-message empty-state">
          <p>Vous n’avez pas encore de demande ou de réservation.</p>
        </div>

        <template v-else>
          <div class="bookings-table-wrap">
            <table class="bookings-table">
              <thead>
                <tr>
                  <th scope="col">Salle</th>
                  <th scope="col">Date</th>
                  <th scope="col">Créneau</th>
                  <th scope="col">Statut</th>
                  <th scope="col">Motif de refus</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="booking in bookings" :key="booking.id">
                  <td>
                    <strong>{{ booking.roomName }}</strong>
                    <span class="building">{{ booking.building }}</span>
                  </td>
                  <td>{{ formatDate(booking.debut) }}</td>
                  <td>{{ formatTime(booking.debut) }} – {{ formatTime(booking.fin) }}</td>
                  <td>
                    <span class="status-badge" :class="`status-badge--${booking.statut.toLowerCase()}`">
                      {{ statusLabels[booking.statut] }}
                    </span>
                    <span v-if="hasPendingChange(booking)" class="status-badge status-badge--en_attente">
                      Modification en attente
                    </span>
                  </td>
                  <td>
                    <span v-if="booking.statut === 'REFUSEE' && booking.motifRefus" class="refusal-reason">
                      {{ booking.motifRefus }}
                    </span>
                    <span v-else-if="hasPendingChange(booking)" class="proposal-summary">
                      <strong>{{ booking.proposedRoomName }}</strong>
                      {{ formatDate(booking.proposedDebut!) }},
                      {{ formatTime(booking.proposedDebut!) }} – {{ formatTime(booking.proposedFin!) }}
                      <span>{{ booking.proposedMotif }}</span>
                    </span>
                    <span v-else class="muted">—</span>
                  </td>
                  <td>
                    <button
                      v-if="showSeriesCancel(booking)"
                      class="series-cancel-button"
                      type="button"
                      :aria-label="`Annuler toute la série ${booking.serieId}`"
                      @click="openSeriesCancelDialog(booking)"
                    >
                      Annuler la série
                    </button>
                    <button
                      v-if="canEdit(booking)"
                      class="edit-booking-button"
                      type="button"
                      :aria-label="`Modifier la réservation pour ${booking.roomName}`"
                      @click="startEditing(booking)"
                    >
                      {{ hasPendingChange(booking) ? 'Modifier la proposition' : 'Modifier' }}
                    </button>
                    <button
                      v-if="canCancel(booking)"
                      class="cancel-booking-button"
                      type="button"
                      :aria-label="`Annuler la réservation pour ${booking.roomName}`"
                      @click="openCancelDialog(booking)"
                    >
                      Annuler
                    </button>
                    <span v-else class="muted">—</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="booking-cards">
            <article v-for="booking in bookings" :key="booking.id" class="booking-card">
              <div class="booking-card__heading">
                <div>
                  <h2>{{ booking.roomName }}</h2>
                  <p class="building">{{ booking.building }}</p>
                </div>
                <span class="status-badge" :class="`status-badge--${booking.statut.toLowerCase()}`">
                  {{ statusLabels[booking.statut] }}
                </span>
              </div>
              <p v-if="hasPendingChange(booking)" class="pending-change">
                <span class="status-badge status-badge--en_attente">Modification en attente</span>
                <strong>{{ booking.proposedRoomName }}</strong>
                {{ formatDate(booking.proposedDebut!) }},
                {{ formatTime(booking.proposedDebut!) }} – {{ formatTime(booking.proposedFin!) }}
                <span>{{ booking.proposedMotif }}</span>
              </p>
              <dl class="booking-details">
                <div>
                  <dt>Date</dt>
                  <dd>{{ formatDate(booking.debut) }}</dd>
                </div>
                <div>
                  <dt>Créneau</dt>
                  <dd>{{ formatTime(booking.debut) }} – {{ formatTime(booking.fin) }}</dd>
                </div>
              </dl>
              <p v-if="booking.statut === 'REFUSEE' && booking.motifRefus" class="refusal-reason">
                <strong>Motif de l’administrateur :</strong> {{ booking.motifRefus }}
              </p>
              <button
                v-if="canEdit(booking)"
                class="edit-booking-button"
                type="button"
                :aria-label="`Modifier la réservation pour ${booking.roomName}`"
                @click="startEditing(booking)"
              >
                {{ hasPendingChange(booking) ? 'Modifier la proposition' : 'Modifier' }}
              </button>
              <button
                v-if="showSeriesCancel(booking)"
                class="series-cancel-button"
                type="button"
                :aria-label="`Annuler toute la série ${booking.serieId}`"
                @click="openSeriesCancelDialog(booking)"
              >
                Annuler la série
              </button>
              <button
                v-if="canCancel(booking)"
                class="cancel-booking-button"
                type="button"
                :aria-label="`Annuler la réservation pour ${booking.roomName}`"
                @click="openCancelDialog(booking)"
              >
                Annuler
              </button>
            </article>
          </div>

          <nav class="pagination" aria-label="Pagination des réservations">
            <button
              class="secondary-button"
              type="button"
              :disabled="loading || page <= 1"
              @click="loadPage(page - 1)"
            >
              Précédent
            </button>
            <span>Page {{ page }} sur {{ pagination.totalPages }}</span>
            <button
              class="secondary-button"
              type="button"
              :disabled="loading || page >= pagination.totalPages"
              @click="loadPage(page + 1)"
            >
              Suivant
            </button>
          </nav>
        </template>

        <BookingRequestForm
          v-if="editingBooking"
          :key="editingBooking.id"
          :booking="editingBooking"
          embedded
          @submitted="finishEditing"
        />

        <div
          v-if="bookingToCancel"
          class="cancel-dialog-backdrop"
          @click.self="closeCancelDialog"
          @keydown.esc.prevent="closeCancelDialog"
        >
          <section
            class="cancel-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-dialog-title"
            tabindex="-1"
          >
            <h2 id="cancel-dialog-title">
              {{ cancelWholeSeries ? 'Confirmer l’annulation de la série' : 'Confirmer l’annulation' }}
            </h2>
            <p>
              {{ cancelWholeSeries
                ? 'Les occurrences futures seront annulées. Les créneaux déjà commencés resteront inchangés.'
                : 'Voulez-vous vraiment annuler cette réservation ?' }}
            </p>
            <p v-if="hasPendingChange(bookingToCancel)" class="cancel-error">
              La réservation d’origine et la modification en attente seront annulées.
            </p>
            <dl class="cancel-booking-details">
              <div>
                <dt>Salle</dt>
                <dd>{{ bookingToCancel.roomName }}</dd>
              </div>
              <div>
                <dt>Date</dt>
                <dd>{{ formatDate(bookingToCancel.debut) }}</dd>
              </div>
              <div>
                <dt>Créneau</dt>
                <dd>{{ formatTime(bookingToCancel.debut) }} – {{ formatTime(bookingToCancel.fin) }}</dd>
              </div>
            </dl>
            <p v-if="cancelError" class="cancel-error" role="alert">{{ cancelError }}</p>
            <div class="cancel-dialog-actions">
              <button class="secondary-button" type="button" :disabled="cancelling" @click="closeCancelDialog">
                Garder la réservation
              </button>
              <button
                class="confirm-cancel-button"
                type="button"
                :disabled="cancelling"
                @click="confirmCancellation"
              >
                {{ cancelling ? 'Annulation…' : (cancelWholeSeries ? 'Confirmer l’annulation de la série' : 'Confirmer l’annulation') }}
              </button>
            </div>
          </section>
        </div>
      </section>
    </div>
  </main>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import AppSidebar from '../components/AppSidebar.vue'
import BookingRequestForm from '../components/BookingRequestForm.vue'
import { cancelWeeklySeries } from '../services/bookingSeries'
import {
  BookingRequestError,
  cancelBooking,
  getMyBookings,
  type BookingStatus,
  type MyBooking,
} from '../services/bookings'

const statusLabels: Record<BookingStatus, string> = {
  EN_ATTENTE: 'En attente',
  APPROUVEE: 'Approuvée',
  REFUSEE: 'Refusée',
  ANNULEE: 'Annulée',
}
const bookings = ref<MyBooking[]>([])
const showBookingForm = ref(false)
const editingBooking = ref<MyBooking | null>(null)
const bookingToCancel = ref<MyBooking | null>(null)
const cancelError = ref('')
const cancelNotice = ref('')
const cancelWholeSeries = ref(false)
const cancelling = ref(false)
const loading = ref(true)
const errorMessage = ref(false)
const page = ref(1)
const pagination = ref({ page: 1, pageSize: 10, total: 0, totalPages: 0 })

function formatDate(value: string) {
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'medium',
    timeZone: 'Africa/Casablanca',
  }).format(new Date(value))
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Africa/Casablanca',
  }).format(new Date(value))
}

function canCancel(booking: MyBooking) {
  return (
    (booking.statut === 'EN_ATTENTE' || booking.statut === 'APPROUVEE')
    && new Date(booking.debut).getTime() > Date.now()
  )
}

function canEdit(booking: MyBooking) {
  return canCancel(booking)
}

function hasPendingChange(booking: MyBooking) {
  return booking.proposedDebut !== null
}

function startEditing(booking: MyBooking) {
  if (!canEdit(booking)) return
  showBookingForm.value = false
  editingBooking.value = booking
}

function finishEditing() {
  editingBooking.value = null
  void loadPage(page.value)
}

function openCancelDialog(booking: MyBooking) {
  if (!canCancel(booking)) return
  bookingToCancel.value = booking
  cancelWholeSeries.value = false
  cancelError.value = ''
}

function showSeriesCancel(booking: MyBooking) {
  const active = Boolean(
    booking.serieId
    && (booking.statut === 'EN_ATTENTE' || booking.statut === 'APPROUVEE'),
  )
  return active && bookings.value.findIndex((candidate) => (
    candidate.serieId === booking.serieId
    && (candidate.statut === 'EN_ATTENTE' || candidate.statut === 'APPROUVEE')
  )) === bookings.value.indexOf(booking)
}

function openSeriesCancelDialog(booking: MyBooking) {
  if (!showSeriesCancel(booking)) return
  bookingToCancel.value = booking
  cancelWholeSeries.value = true
  cancelError.value = ''
}

function closeCancelDialog() {
  if (cancelling.value) return
  bookingToCancel.value = null
  cancelError.value = ''
}

async function confirmCancellation() {
  const booking = bookingToCancel.value
  if (!booking || cancelling.value) return

  cancelling.value = true
  cancelError.value = ''
  try {
    if (cancelWholeSeries.value && booking.serieId) {
      const result = await cancelWeeklySeries(booking.serieId)
      cancelNotice.value = `${result.cancelledCount} occurrence(s) annulée(s); ${result.startedCount} déjà commencée(s) préservée(s).`
    } else {
      await cancelBooking(booking.id)
      cancelNotice.value = 'La réservation a été annulée.'
    }
    bookingToCancel.value = null
    await loadPage(page.value)
  } catch (error) {
    cancelError.value = error instanceof BookingRequestError
      ? error.message
      : 'L’annulation a échoué. Réessayez.'
  } finally {
    cancelling.value = false
  }
}

async function loadPage(nextPage: number) {
  loading.value = true
  errorMessage.value = false
  try {
    const result = await getMyBookings(nextPage)
    bookings.value = result.items
    pagination.value = result.pagination
    page.value = result.pagination.page
  } catch {
    errorMessage.value = true
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void loadPage(1)
})
</script>

<style scoped>
.my-bookings-page {
  --page-bg: var(--cream, #f4f6ec);
  --booking-surface: #fbf9f4;
  --booking-text: var(--green, #173b32);
  --booking-muted: var(--text-muted, #686b61);
  --booking-border: #e6e2d8;
  --pending: #9a5c00;
  --pending-bg: #fff0c2;
  --approved: #216b2c;
  --approved-bg: #d7edda;
  --refused: #a2362d;
  --refused-bg: #f7d8d5;
  --cancelled: #5d5d5d;
  --cancelled-bg: #e0e0e0;
  display: flex;
  min-height: 100vh;
  background: var(--page-bg);
  color: var(--booking-text);
}

.bookings-content {
  width: min(1120px, calc(100% - 40px));
  min-width: 0;
  margin: 0 auto;
  padding: 48px 0 72px;
}

.bookings-main {
  flex: 1;
  min-width: 0;
  background-color: var(--page-bg);
}

.bookings-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  margin-bottom: 34px;
}

.bookings-heading-copy {
  min-width: 0;
}

.request-button {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 46px;
  padding: 10px 18px;
  border: 1px solid var(--gold, #ad8b3a);
  border-radius: 999px;
  background: var(--green, #173b32);
  color: var(--cream, #f8f6ed);
  cursor: pointer;
  font: inherit;
  font-weight: 700;
  text-decoration: none;
  transition: transform 180ms ease, box-shadow 180ms ease;
}

.request-button:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 20px rgba(18, 53, 26, 0.18);
}

.request-button span {
  color: var(--yellow, #ffc700);
}

.eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
  color: var(--gold, #ad8b3a);
  font-size: 0.625rem;
  font-weight: 700;
  letter-spacing: 0.2em;
  text-transform: uppercase;
}

h1 {
  margin: 0;
  font-size: clamp(2.2rem, 6vw, 4.5rem);
  line-height: 0.98;
}

.subtitle {
  margin: 18px 0 0;
  color: var(--booking-muted);
}

.bookings-table-wrap {
  overflow-x: auto;
  border: 1px solid var(--booking-border);
  border-radius: 24px;
  background: var(--booking-surface);
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.08);
}

.bookings-table {
  width: 100%;
  border-collapse: collapse;
  text-align: start;
}

.bookings-table th,
.bookings-table td {
  padding: 16px 18px;
  border-bottom: 1px solid var(--booking-border);
  vertical-align: top;
}

.bookings-table th {
  background: #f1f3ec;
  color: var(--booking-text);
  font-size: 0.78rem;
  font-weight: 700;
}

.bookings-table tbody tr:last-child td {
  border-bottom: 0;
}

.building,
.muted {
  display: block;
  color: var(--booking-muted);
  font-size: 0.85rem;
}

.status-badge {
  display: inline-flex;
  align-items: center;
  min-height: 28px;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 0.8rem;
  font-weight: 700;
  white-space: nowrap;
}

.status-badge--en_attente {
  background: var(--pending-bg);
  color: var(--pending);
}

.status-badge--approuvee {
  background: var(--approved-bg);
  color: var(--approved);
}

.status-badge--refusee {
  background: var(--refused-bg);
  color: var(--refused);
}

.status-badge--annulee {
  background: var(--cancelled-bg);
  color: var(--cancelled);
}

.refusal-reason {
  color: var(--refused);
}

.booking-cards {
  display: none;
}

.booking-card,
.state-message {
  padding: 20px;
  border: 1px solid var(--booking-border);
  border-radius: 24px;
  background: var(--booking-surface);
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.08);
}

.booking-card__heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.booking-card h2 {
  margin-bottom: 4px;
  color: var(--booking-text);
  font-family: var(--font-display, 'Cormorant Garamond', Georgia, serif);
  font-size: clamp(1.5rem, 2.1vw, 2rem);
  font-weight: 500;
}

.booking-details {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin: 18px 0 0;
}

.booking-details dt {
  color: var(--booking-muted);
  font-size: 0.82rem;
}

.booking-details dd {
  margin: 4px 0 0;
  font-weight: 600;
}

.booking-card .refusal-reason {
  margin: 16px 0 0;
}

.state-message {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
}

.state-message p {
  margin: 0;
}

.state-message--error {
  border-color: var(--refused);
  color: var(--refused);
}

.empty-state {
  justify-content: space-between;
}

.secondary-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 42px;
  padding: 9px 14px;
  border: 1px solid var(--booking-text);
  border-radius: 9px;
  background: transparent;
  color: var(--booking-text);
  cursor: pointer;
  font: inherit;
  font-weight: 700;
  text-decoration: none;
}

.secondary-button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.cancel-booking-button,
.series-cancel-button,
.confirm-cancel-button,
.edit-booking-button {
  min-height: 40px;
  padding: 8px 13px;
  border: 1px solid var(--refused);
  border-radius: 9px;
  background: transparent;
  color: var(--refused);
  cursor: pointer;
  font: inherit;
  font-weight: 700;
}

.edit-booking-button {
  border-color: var(--booking-text);
  color: var(--booking-text);
  margin-inline-end: 6px;
}

.cancel-booking-button {
  white-space: nowrap;
}

.series-cancel-button {
  border-color: var(--gold, #ad8b3a);
  color: var(--booking-text);
  margin-inline-end: 6px;
}

.cancel-dialog-backdrop {
  position: fixed;
  z-index: 1000;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgba(15, 25, 20, 0.55);
}

.cancel-dialog {
  width: min(100%, 520px);
  padding: clamp(20px, 5vw, 32px);
  border: 1px solid var(--booking-border);
  border-radius: 20px;
  background: var(--booking-surface);
  color: var(--booking-text);
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.24);
}

.cancel-dialog h2 {
  margin: 0 0 12px;
}

.cancel-booking-details {
  display: grid;
  gap: 12px;
  margin: 20px 0;
}

.cancel-booking-details dt {
  color: var(--booking-muted);
  font-size: 0.85rem;
}

.cancel-booking-details dd {
  margin: 3px 0 0;
  font-weight: 700;
}

.cancel-dialog-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 20px;
}

.cancel-dialog-actions button:disabled {
  cursor: wait;
  opacity: 0.6;
}

.cancel-error {
  color: var(--refused);
}

.notice--success {
  border-color: #2e8b57;
  color: #216b2c;
}

.proposal-summary,
.pending-change {
  display: grid;
  gap: 4px;
  color: var(--booking-muted);
  font-size: 0.85rem;
}

.proposal-summary strong,
.pending-change strong {
  color: var(--booking-text);
}

.pending-change {
  margin: 14px 0 0;
}

.pagination {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  margin-top: 24px;
}

@media (max-width: 1024px) {
  .my-bookings-page {
    display: block;
  }

  .bookings-main {
    width: 100%;
  }

}

@media (max-width: 760px) {
  .bookings-content {
    width: calc(100% - 32px);
    padding: 28px 0 48px;
  }

  .bookings-table-wrap {
    display: none;
  }

  .booking-cards {
    display: grid;
    gap: 12px;
  }

  .bookings-header {
    align-items: stretch;
    flex-direction: column;
    margin-bottom: 24px;
  }

  .request-button {
    align-self: flex-start;
  }
}

@media (max-width: 380px) {
  .bookings-content {
    width: calc(100% - 24px);
  }

  .booking-card,
  .state-message {
    padding: 15px;
  }

  .booking-details {
    grid-template-columns: 1fr;
  }

  .pagination {
    gap: 7px;
    font-size: 0.85rem;
  }
}
</style>
