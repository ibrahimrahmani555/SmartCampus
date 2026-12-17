<template>
  <main class="my-bookings-page">
    <AppSidebar />
    <section class="bookings-content" aria-labelledby="bookings-title">
      <header class="bookings-header">
        <p class="eyebrow">Espace personnel</p>
        <h1 id="bookings-title">Mes demandes et mes réservations</h1>
        <p class="subtitle">Retrouvez le statut et les détails de vos demandes.</p>
      </header>

      <p v-if="loading" class="state-message" role="status">Chargement de vos réservations…</p>

      <div v-else-if="errorMessage" class="state-message state-message--error" role="alert">
        <p>Vos réservations ne peuvent pas être chargées pour le moment.</p>
        <button class="secondary-button" type="button" @click="loadPage(page)">
          Réessayer
        </button>
      </div>

      <div v-else-if="bookings.length === 0" class="state-message empty-state">
        <p>Vous n’avez pas encore de demande ou de réservation.</p>
        <RouterLink class="primary-button" to="/bookings/new">Faire une demande</RouterLink>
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
                </td>
                <td>
                  <span v-if="booking.statut === 'REFUSEE' && booking.motifRefus" class="refusal-reason">
                    {{ booking.motifRefus }}
                  </span>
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
    </section>
  </main>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import AppSidebar from '../components/AppSidebar.vue'
import { getMyBookings, type BookingStatus, type MyBooking } from '../services/bookings'

const statusLabels: Record<BookingStatus, string> = {
  EN_ATTENTE: 'En attente',
  APPROUVEE: 'Approuvée',
  REFUSEE: 'Refusée',
  ANNULEE: 'Annulée',
}
const bookings = ref<MyBooking[]>([])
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
  --page-bg: var(--cream, #f4f3ee);
  --booking-surface: #fffdf7;
  --booking-text: var(--green, #173b32);
  --booking-muted: var(--text-muted, #686b61);
  --booking-border: #dedecf;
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

.bookings-header {
  margin-bottom: 34px;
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
  border-radius: 16px;
  background: var(--booking-surface);
}

.bookings-table {
  width: 100%;
  border-collapse: collapse;
  text-align: start;
}

.bookings-table th,
.bookings-table td {
  padding: 14px 16px;
  border-bottom: 1px solid var(--booking-border);
  vertical-align: top;
}

.bookings-table th {
  color: var(--booking-muted);
  font-size: 0.82rem;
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
  border-radius: 16px;
  background: var(--booking-surface);
}

.booking-card__heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.booking-card h2 {
  margin-bottom: 4px;
  font-size: 1.2rem;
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

.primary-button,
.secondary-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 42px;
  padding: 9px 14px;
  border: 1px solid var(--booking-text);
  border-radius: 9px;
  background: var(--booking-text);
  color: var(--booking-surface);
  cursor: pointer;
  font: inherit;
  font-weight: 700;
  text-decoration: none;
}

.secondary-button {
  background: transparent;
  color: var(--booking-text);
}

.secondary-button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.pagination {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  margin-top: 24px;
}

@media (prefers-color-scheme: dark) {
  .my-bookings-page {
    --page-bg: #121b17;
    --booking-surface: #1c2923;
    --booking-text: #edf2e8;
    --booking-muted: #c0c9bd;
    --booking-border: #405248;
    --pending: #ffd879;
    --pending-bg: #594319;
    --approved: #a6e2b4;
    --approved-bg: #21452d;
    --refused: #ff9a91;
    --refused-bg: #512a28;
    --cancelled: #dedede;
    --cancelled-bg: #444a46;
  }

  .primary-button {
    border-color: #c9b458;
    background: #c9b458;
    color: #17231d;
  }
}

@media (max-width: 760px) {
  .my-bookings-page {
    display: block;
  }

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
    margin-bottom: 24px;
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
