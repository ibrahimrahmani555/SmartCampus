<template>
  <main class="my-bookings-page" :lang="locale" :dir="locale === 'ar' ? 'rtl' : 'ltr'">
    <AppSidebar :locale="locale" />
    <section class="bookings-content" aria-labelledby="bookings-title">
      <header class="bookings-header">
        <div>
          <p class="eyebrow">{{ text.eyebrow }}</p>
          <h1 id="bookings-title">{{ text.title }}</h1>
          <p class="subtitle">{{ text.subtitle }}</p>
        </div>
        <label class="language-picker">
          <span>{{ text.language }}</span>
          <select v-model="locale" :aria-label="text.language">
            <option value="fr">Français</option>
            <option value="ar">العربية</option>
            <option value="en">English</option>
          </select>
        </label>
      </header>

      <p v-if="loading" class="state-message" role="status">{{ text.loading }}</p>

      <div v-else-if="errorMessage" class="state-message state-message--error" role="alert">
        <p>{{ text.error }}</p>
        <button class="secondary-button" type="button" @click="loadPage(page)">
          {{ text.retry }}
        </button>
      </div>

      <div v-else-if="bookings.length === 0" class="state-message empty-state">
        <p>{{ text.empty }}</p>
        <RouterLink class="primary-button" to="/bookings/new">{{ text.makeRequest }}</RouterLink>
      </div>

      <template v-else>
        <div class="bookings-table-wrap">
          <table class="bookings-table">
            <thead>
              <tr>
                <th scope="col">{{ text.room }}</th>
                <th scope="col">{{ text.date }}</th>
                <th scope="col">{{ text.slot }}</th>
                <th scope="col">{{ text.status }}</th>
                <th scope="col">{{ text.reason }}</th>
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
                    {{ statusLabel(booking.statut) }}
                  </span>
                </td>
                <td>
                  <span v-if="booking.statut === 'REFUSEE' && booking.motifRefus" class="refusal-reason">
                    {{ booking.motifRefus }}
                  </span>
                  <span v-else class="muted">{{ text.noReason }}</span>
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
                {{ statusLabel(booking.statut) }}
              </span>
            </div>
            <dl class="booking-details">
              <div>
                <dt>{{ text.date }}</dt>
                <dd>{{ formatDate(booking.debut) }}</dd>
              </div>
              <div>
                <dt>{{ text.slot }}</dt>
                <dd>{{ formatTime(booking.debut) }} – {{ formatTime(booking.fin) }}</dd>
              </div>
            </dl>
            <p v-if="booking.statut === 'REFUSEE' && booking.motifRefus" class="refusal-reason">
              <strong>{{ text.refusalReason }}:</strong> {{ booking.motifRefus }}
            </p>
          </article>
        </div>

        <nav class="pagination" :aria-label="text.pagination">
          <button
            class="secondary-button"
            type="button"
            :disabled="loading || page <= 1"
            @click="loadPage(page - 1)"
          >
            {{ text.previous }}
          </button>
          <span>{{ text.page }} {{ page }} {{ text.of }} {{ pagination.totalPages }}</span>
          <button
            class="secondary-button"
            type="button"
            :disabled="loading || page >= pagination.totalPages"
            @click="loadPage(page + 1)"
          >
            {{ text.next }}
          </button>
        </nav>
      </template>
    </section>
  </main>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import AppSidebar from '../components/AppSidebar.vue'
import { getMyBookings, type BookingStatus, type MyBooking } from '../services/bookings'

type Locale = 'fr' | 'ar' | 'en'

const translations = {
  fr: {
    eyebrow: 'Espace personnel',
    title: 'Mes demandes et mes réservations',
    subtitle: 'Retrouvez le statut et les détails de vos demandes.',
    language: 'Langue',
    loading: 'Chargement de vos réservations…',
    error: 'Vos réservations ne peuvent pas être chargées pour le moment.',
    retry: 'Réessayer',
    empty: 'Vous n’avez pas encore de demande ou de réservation.',
    makeRequest: 'Faire une demande',
    room: 'Salle',
    date: 'Date',
    slot: 'Créneau',
    status: 'Statut',
    reason: 'Motif de refus',
    refusalReason: 'Motif de l’administrateur',
    noReason: '—',
    pagination: 'Pagination des réservations',
    previous: 'Précédent',
    next: 'Suivant',
    page: 'Page',
    of: 'sur',
    statuses: {
      EN_ATTENTE: 'En attente',
      APPROUVEE: 'Approuvée',
      REFUSEE: 'Refusée',
      ANNULEE: 'Annulée',
    },
  },
  ar: {
    eyebrow: 'مساحتي الشخصية',
    title: 'طلباتي وحجوزاتي',
    subtitle: 'اطّلع على حالة طلباتك وتفاصيلها.',
    language: 'اللغة',
    loading: 'جارٍ تحميل الحجوزات…',
    error: 'تعذر تحميل حجوزاتك حالياً.',
    retry: 'إعادة المحاولة',
    empty: 'ليس لديك طلبات أو حجوزات بعد.',
    makeRequest: 'تقديم طلب',
    room: 'القاعة',
    date: 'التاريخ',
    slot: 'الموعد',
    status: 'الحالة',
    reason: 'سبب الرفض',
    refusalReason: 'سبب رفض المسؤول',
    noReason: '—',
    pagination: 'صفحات الحجوزات',
    previous: 'السابق',
    next: 'التالي',
    page: 'صفحة',
    of: 'من',
    statuses: {
      EN_ATTENTE: 'قيد الانتظار',
      APPROUVEE: 'تمت الموافقة',
      REFUSEE: 'مرفوض',
      ANNULEE: 'ملغى',
    },
  },
  en: {
    eyebrow: 'Personal space',
    title: 'My requests and bookings',
    subtitle: 'Review the status and details of your requests.',
    language: 'Language',
    loading: 'Loading your bookings…',
    error: 'Your bookings cannot be loaded right now.',
    retry: 'Try again',
    empty: 'You do not have any requests or bookings yet.',
    makeRequest: 'Make a request',
    room: 'Room',
    date: 'Date',
    slot: 'Time slot',
    status: 'Status',
    reason: 'Refusal reason',
    refusalReason: 'Administrator reason',
    noReason: '—',
    pagination: 'Bookings pagination',
    previous: 'Previous',
    next: 'Next',
    page: 'Page',
    of: 'of',
    statuses: {
      EN_ATTENTE: 'Pending',
      APPROUVEE: 'Approved',
      REFUSEE: 'Refused',
      ANNULEE: 'Cancelled',
    },
  },
} as const

const locale = ref<Locale>('fr')
const text = computed(() => translations[locale.value])
const bookings = ref<MyBooking[]>([])
const loading = ref(true)
const errorMessage = ref(false)
const page = ref(1)
const pagination = ref({ page: 1, pageSize: 10, total: 0, totalPages: 0 })

function formatDate(value: string) {
  return new Intl.DateTimeFormat(locale.value === 'ar' ? 'ar' : locale.value === 'en' ? 'en-GB' : 'fr-FR', {
    dateStyle: 'medium',
    timeZone: 'Africa/Casablanca',
  }).format(new Date(value))
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat(locale.value === 'ar' ? 'ar' : locale.value === 'en' ? 'en-GB' : 'fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Africa/Casablanca',
  }).format(new Date(value))
}

function statusLabel(status: BookingStatus) {
  return text.value.statuses[status]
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
  --page-bg: #f4f6ec;
  --surface: #fffdf7;
  --text: #173b32;
  --muted: #686b61;
  --border: #dedecf;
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
  color: var(--text);
}

.bookings-content {
  width: min(1200px, calc(100% - 48px));
  min-width: 0;
  margin: 0 auto;
  padding: 48px 0 64px;
}

.bookings-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
  margin-bottom: 30px;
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
  font-size: clamp(2rem, 5vw, 3.5rem);
}

.subtitle {
  color: var(--muted);
}

.language-picker {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--muted);
  white-space: nowrap;
}

.language-picker select {
  min-height: 42px;
  padding: 8px;
  border: 1px solid var(--border);
  border-radius: 9px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
}

.bookings-table-wrap {
  overflow-x: auto;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
}

.bookings-table {
  width: 100%;
  border-collapse: collapse;
  text-align: start;
}

.bookings-table th,
.bookings-table td {
  padding: 14px 16px;
  border-bottom: 1px solid var(--border);
  vertical-align: top;
}

.bookings-table th {
  color: var(--muted);
  font-size: 0.82rem;
  font-weight: 700;
}

.bookings-table tbody tr:last-child td {
  border-bottom: 0;
}

.building,
.muted {
  display: block;
  color: var(--muted);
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
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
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
  color: var(--muted);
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
  border: 1px solid var(--text);
  border-radius: 9px;
  background: var(--text);
  color: var(--surface);
  cursor: pointer;
  font: inherit;
  font-weight: 700;
  text-decoration: none;
}

.secondary-button {
  background: transparent;
  color: var(--text);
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

[dir='rtl'] .bookings-table {
  direction: rtl;
}

@media (prefers-color-scheme: dark) {
  .my-bookings-page {
    --page-bg: #121b17;
    --surface: #1c2923;
    --text: #edf2e8;
    --muted: #c0c9bd;
    --border: #405248;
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
    flex-direction: column-reverse;
    margin-bottom: 22px;
  }

  .language-picker {
    align-self: flex-end;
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
