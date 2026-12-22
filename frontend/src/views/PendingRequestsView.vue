<template>
  <main class="pending-requests-page">
    <AppSidebar />
    <div class="pending-requests-main">
      <section class="pending-requests-content" aria-labelledby="pending-requests-title">
        <header class="pending-requests-header">
          <div>
            <p class="eyebrow">Administration</p>
            <h1 id="pending-requests-title">Demandes en attente</h1>
            <p class="subtitle">Consultez les demandes et les modifications à traiter.</p>
          </div>
          <p v-if="pagination.total > 0" class="request-total" aria-live="polite">
            {{ pagination.total }} demande{{ pagination.total > 1 ? 's' : '' }}
          </p>
        </header>

        <p v-if="successMessage" class="approval-success" role="status" aria-live="polite">
          {{ successMessage }}
        </p>

        <form class="request-filters" aria-label="Filtres des demandes" @submit.prevent="applyFilters">
          <label>
            Salle
            <select v-model="roomFilter">
              <option value="">Toutes les salles</option>
              <option v-for="room in rooms" :key="room.id" :value="room.id">
                {{ room.name }} · {{ room.building }}
              </option>
            </select>
          </label>
          <label>
            Date du créneau
            <input v-model="dateFilter" type="date" />
          </label>
          <label>
            Rôle du demandeur
            <select v-model="roleFilter">
              <option value="">Tous les rôles</option>
              <option value="student">Étudiant</option>
              <option value="staff">Personnel</option>
              <option value="admin">Administrateur</option>
            </select>
          </label>
          <div class="request-filter-actions">
            <button class="filter-submit" type="submit">Filtrer</button>
            <button class="filter-reset" type="button" @click="resetFilters">Réinitialiser</button>
          </div>
        </form>

        <p v-if="loading" class="state-message" role="status">Chargement des demandes…</p>

        <div v-else-if="errorMessage" class="state-message state-message--error" role="alert">
          <p>{{ errorMessage }}</p>
          <button class="retry-button" type="button" @click="loadPage(page)">Réessayer</button>
        </div>

        <p v-else-if="requests.length === 0" class="state-message empty-state">
          Aucune demande en attente
        </p>

        <template v-else>
          <div class="requests-table-wrap">
            <table class="requests-table">
              <thead>
                <tr>
                  <th scope="col">Demandeur</th>
                  <th scope="col">Salle</th>
                  <th scope="col">Date et créneau</th>
                  <th scope="col">Motif</th>
                  <th scope="col">Date d’envoi</th>
                  <th scope="col">Occurrences</th>
                  <th scope="col">Décision</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="request in requests"
                  :id="`request-${request.requestKey}`"
                  :key="request.id"
                >
                  <td>
                    <strong>{{ request.requesterName }}</strong>
                    <span class="requester-role">{{ roleLabels[request.requesterRole] }}</span>
                    <div v-if="request.conflicts.length" class="request-conflicts">
                      <span class="conflict-badge">En conflit</span>
                      <a
                        v-for="conflict in request.conflicts"
                        :key="conflict.requestKey"
                        :href="`#request-${conflict.requestKey}`"
                      >
                        Demande concurrente · {{ conflict.requesterName }}
                      </a>
                    </div>
                  </td>
                  <td>
                    <strong>{{ request.roomName }}</strong>
                    <span class="requester-role">{{ request.building }}</span>
                  </td>
                  <td>
                    <strong>{{ formatDate(request.debut) }}</strong>
                    <span class="requester-role">
                      {{ formatTime(request.debut) }} – {{ formatTime(request.fin) }}
                    </span>
                  </td>
                  <td>
                    <span v-if="request.isModification" class="request-type">Modification</span>
                    {{ request.motif }}
                  </td>
                  <td>{{ formatDateTime(request.submittedAt) }}</td>
                  <td>{{ request.occurrenceCount }}</td>
                  <td class="request-actions">
                    <button
                      class="accept-button"
                      type="button"
                      :disabled="processingRequestId !== null"
                      @click="openApprovalConfirmation(request)"
                    >
                      Accepter
                    </button>
                    <button
                      class="refuse-button"
                      type="button"
                      :disabled="processingRequestId !== null"
                      @click="openRejectionDialog(request)"
                    >
                      Refuser
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="request-cards">
            <article
              v-for="request in requests"
              :id="`request-${request.requestKey}`"
              :key="request.id"
              class="request-card"
            >
              <header class="request-card__header">
                <div>
                  <h2>{{ request.requesterName }}</h2>
                  <p class="requester-role">{{ roleLabels[request.requesterRole] }}</p>
                  <div v-if="request.conflicts.length" class="request-conflicts">
                    <span class="conflict-badge">En conflit</span>
                    <a
                      v-for="conflict in request.conflicts"
                      :key="conflict.requestKey"
                      :href="`#request-${conflict.requestKey}`"
                    >
                      Demande concurrente · {{ conflict.requesterName }}
                    </a>
                  </div>
                </div>
                <span v-if="request.occurrenceCount > 1" class="occurrence-badge">
                  {{ request.occurrenceCount }} occurrences
                </span>
              </header>
              <dl class="request-details">
                <div>
                  <dt>Salle</dt>
                  <dd>{{ request.roomName }} · {{ request.building }}</dd>
                </div>
                <div>
                  <dt>Date et créneau</dt>
                  <dd>{{ formatDate(request.debut) }}, {{ formatTime(request.debut) }} – {{ formatTime(request.fin) }}</dd>
                </div>
                <div>
                  <dt>Motif</dt>
                  <dd>
                    <span v-if="request.isModification" class="request-type">Modification</span>
                    {{ request.motif }}
                  </dd>
                </div>
                <div>
                  <dt>Date d’envoi</dt>
                  <dd>{{ formatDateTime(request.submittedAt) }}</dd>
                </div>
                <div>
                  <dt>Occurrences</dt>
                  <dd>{{ request.occurrenceCount }}</dd>
                </div>
              </dl>
              <div class="request-actions">
                <button
                  class="accept-button"
                  type="button"
                  :disabled="processingRequestId !== null"
                  @click="openApprovalConfirmation(request)"
                >
                  Accepter
                </button>
                <button
                  class="refuse-button"
                  type="button"
                  :disabled="processingRequestId !== null"
                  @click="openRejectionDialog(request)"
                >
                  Refuser
                </button>
              </div>
            </article>
          </div>

          <nav v-if="pagination.totalPages > 1" class="request-pagination" aria-label="Pagination des demandes">
            <button
              class="pagination-button"
              type="button"
              :disabled="loading || page <= 1"
              @click="loadPage(page - 1)"
            >
              Précédent
            </button>
            <span>Page {{ page }} sur {{ pagination.totalPages }}</span>
            <button
              class="pagination-button"
              type="button"
              :disabled="loading || page >= pagination.totalPages"
              @click="loadPage(page + 1)"
            >
              Suivant
            </button>
          </nav>
        </template>
      </section>
    </div>

    <div v-if="rejectionTarget" class="approval-backdrop" @click.self="closeRejectionDialog">
      <section
        class="approval-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rejection-dialog-title"
      >
        <h2 id="rejection-dialog-title">Refuser la demande</h2>
        <p>
          Indiquez la raison du refus pour {{ rejectionTarget.requesterName }}.
        </p>
        <label class="rejection-reason-field">
          Motif du refus
          <textarea
            v-model="rejectionReason"
            rows="4"
            aria-describedby="rejection-reason-count rejection-reason-error"
            :aria-invalid="Boolean(rejectionError || rejectionReason.trim().length > 0 && !isRejectionReasonValid)"
          />
        </label>
        <p id="rejection-reason-count" class="rejection-reason-count" aria-live="polite">
          {{ rejectionReason.trim().length }} / 5 caractères minimum
        </p>
        <p
          v-if="rejectionError || rejectionReason.trim().length > 0 && !isRejectionReasonValid"
          id="rejection-reason-error"
          class="approval-error"
          role="alert"
        >
          {{ rejectionError || 'Le motif doit contenir au moins 5 caractères.' }}
        </p>
        <div class="approval-dialog__actions">
          <button
            class="filter-reset"
            type="button"
            :disabled="processingRequestId !== null"
            @click="closeRejectionDialog"
          >
            Annuler
          </button>
          <button
            class="refuse-button"
            type="button"
            :disabled="!isRejectionReasonValid || processingRequestId !== null"
            @click="rejectSelectedRequest"
          >
            {{ processingRequestId ? 'Refus…' : 'Confirmer le refus' }}
          </button>
        </div>
      </section>
    </div>

    <div v-if="approvalTarget" class="approval-backdrop" @click.self="closeApprovalConfirmation">
      <section
        class="approval-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="approval-dialog-title"
      >
        <h2 id="approval-dialog-title">Confirmer l’acceptation</h2>
        <p>Confirmez-vous l’acceptation de cette demande ?</p>
        <dl class="approval-details">
          <div><dt>Demandeur</dt><dd>{{ approvalTarget.requesterName }}</dd></div>
          <div><dt>Salle</dt><dd>{{ approvalTarget.roomName }} · {{ approvalTarget.building }}</dd></div>
          <div><dt>Date</dt><dd>{{ formatDate(approvalTarget.debut) }}</dd></div>
          <div>
            <dt>Créneau</dt>
            <dd>{{ formatTime(approvalTarget.debut) }} – {{ formatTime(approvalTarget.fin) }}</dd>
          </div>
        </dl>
        <p v-if="approvalError" class="approval-error" role="alert">{{ approvalError }}</p>
        <div class="approval-dialog__actions">
          <button
            class="filter-reset"
            type="button"
            :disabled="processingRequestId !== null"
            @click="closeApprovalConfirmation"
          >
            Annuler
          </button>
          <button
            class="accept-button"
            type="button"
            :disabled="processingRequestId !== null"
            @click="approveSelectedRequest"
          >
            {{ processingRequestId ? 'Acceptation…' : 'Confirmer' }}
          </button>
        </div>
      </section>
    </div>
  </main>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import AppSidebar from '../components/AppSidebar.vue'
import {
  AdminRequestsError,
  announcePendingRequestsUpdated,
  approvePendingRequest,
  getPendingRequests,
  rejectPendingRequest,
  type PendingRequest,
  type RequesterRole,
} from '../services/adminRequests'
import { listRooms, type Room } from '../services/rooms'

const roleLabels: Record<RequesterRole, string> = {
  student: 'Étudiant',
  staff: 'Personnel',
  admin: 'Administrateur',
}

const requests = ref<PendingRequest[]>([])
const rooms = ref<Room[]>([])
const roomFilter = ref('')
const dateFilter = ref('')
const roleFilter = ref<RequesterRole | ''>('')
const loading = ref(true)
const errorMessage = ref('')
const successMessage = ref('')
const approvalTarget = ref<PendingRequest | null>(null)
const approvalError = ref('')
const rejectionTarget = ref<PendingRequest | null>(null)
const rejectionReason = ref('')
const rejectionError = ref('')
const processingRequestId = ref<string | null>(null)
const page = ref(1)
const pagination = ref({ page: 1, pageSize: 10, total: 0, totalPages: 0 })
const isRejectionReasonValid = computed(() => rejectionReason.value.trim().length >= 5)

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

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Africa/Casablanca',
  }).format(new Date(value))
}

async function loadPage(nextPage: number) {
  loading.value = true
  errorMessage.value = ''

  try {
    const [result, availableRooms] = await Promise.all([
      getPendingRequests({
        roomId: roomFilter.value || undefined,
        date: dateFilter.value || undefined,
        role: roleFilter.value || undefined,
      }, nextPage),
      rooms.value.length > 0 ? Promise.resolve(rooms.value) : listRooms(),
    ])
    requests.value = result.items
    pagination.value = result.pagination
    page.value = result.pagination.page
    rooms.value = availableRooms
  } catch {
    errorMessage.value = 'Les demandes en attente ne peuvent pas être chargées pour le moment.'
  } finally {
    loading.value = false
  }
}

function applyFilters() {
  void loadPage(1)
}

function resetFilters() {
  roomFilter.value = ''
  dateFilter.value = ''
  roleFilter.value = ''
  void loadPage(1)
}

function openApprovalConfirmation(request: PendingRequest) {
  approvalTarget.value = request
  approvalError.value = ''
}

function closeApprovalConfirmation() {
  if (processingRequestId.value !== null) return
  approvalTarget.value = null
  approvalError.value = ''
}

function openRejectionDialog(request: PendingRequest) {
  rejectionTarget.value = request
  rejectionReason.value = ''
  rejectionError.value = ''
}

function closeRejectionDialog() {
  if (processingRequestId.value !== null) return
  rejectionTarget.value = null
  rejectionReason.value = ''
  rejectionError.value = ''
}

async function approveSelectedRequest() {
  const request = approvalTarget.value
  if (!request || processingRequestId.value !== null) return

  processingRequestId.value = request.id
  approvalError.value = ''
  successMessage.value = ''
  try {
    await approvePendingRequest(request.id)
    approvalTarget.value = null
    successMessage.value = `La demande de ${request.requesterName} a été acceptée.`
    announcePendingRequestsUpdated()
    await loadPage(page.value)
    if (requests.value.length === 0 && page.value > 1) {
      await loadPage(page.value - 1)
    }
  } catch (error) {
    approvalError.value = error instanceof AdminRequestsError
      ? error.message
      : 'La demande ne peut pas être acceptée pour le moment.'
  } finally {
    processingRequestId.value = null
  }
}

async function rejectSelectedRequest() {
  const request = rejectionTarget.value
  if (!request || !isRejectionReasonValid.value || processingRequestId.value !== null) return

  processingRequestId.value = request.id
  rejectionError.value = ''
  successMessage.value = ''
  try {
    await rejectPendingRequest(request.id, rejectionReason.value)
    rejectionTarget.value = null
    rejectionReason.value = ''
    successMessage.value = `La demande de ${request.requesterName} a été refusée.`
    announcePendingRequestsUpdated()
    await loadPage(page.value)
    if (requests.value.length === 0 && page.value > 1) {
      await loadPage(page.value - 1)
    }
  } catch (error) {
    rejectionError.value = error instanceof AdminRequestsError
      ? error.message
      : 'La demande ne peut pas être refusée pour le moment.'
  } finally {
    processingRequestId.value = null
  }
}

onMounted(() => {
  void loadPage(1)
})
</script>

<style scoped>
.pending-requests-page {
  --page-bg: var(--cream, #f4f6ec);
  --request-surface: #fbf9f4;
  --request-text: var(--green, #173b32);
  --request-muted: #686b61;
  --request-border: #e6e2d8;
  display: flex;
  min-height: 100vh;
  background: var(--page-bg);
  color: var(--request-text);
}

.pending-requests-main {
  flex: 1;
  min-width: 0;
  background: var(--page-bg);
}

.pending-requests-content {
  width: min(1240px, calc(100% - 40px));
  min-width: 0;
  margin: 0 auto;
  padding: 48px 0 72px;
}

.pending-requests-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  margin-bottom: 30px;
}

.eyebrow {
  margin-bottom: 8px;
  color: var(--gold, #ad8b3a);
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

h1 {
  margin: 0;
  font-size: clamp(2.2rem, 5vw, 3.8rem);
}

.subtitle {
  margin: 14px 0 0;
  color: var(--request-muted);
}

.request-total {
  flex: 0 0 auto;
  margin: 0;
  color: var(--request-muted);
  font-weight: 600;
}

.approval-success {
  margin: 0 0 18px;
  padding: 12px 16px;
  border: 1px solid #a7d6ad;
  border-radius: 12px;
  background: #edf8ee;
  color: #216b2c;
  font-weight: 600;
}

.request-conflicts {
  display: grid;
  justify-items: start;
  gap: 5px;
  margin-top: 8px;
  font-size: 0.78rem;
}

.request-conflicts a {
  color: #9a3e18;
  text-decoration: underline;
}

.conflict-badge {
  display: inline-flex;
  padding: 3px 8px;
  border-radius: 999px;
  background: #fff0e8;
  color: #9a3e18;
  font-size: 0.72rem;
  font-weight: 700;
}

.request-filters {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr)) auto;
  align-items: end;
  gap: 12px;
  margin-bottom: 26px;
  padding: 18px;
  border: 1px solid var(--request-border);
  border-radius: 18px;
  background: var(--request-surface);
}

.request-filters label {
  display: grid;
  min-width: 0;
  gap: 6px;
  color: var(--request-text);
  font-size: 0.83rem;
  font-weight: 600;
}

.request-filters select,
.request-filters input {
  width: 100%;
  min-width: 0;
  min-height: 44px;
  padding: 8px 10px;
  border: 1px solid var(--request-border);
  border-radius: 10px;
  background: var(--page-bg);
  color: var(--request-text);
}

.request-filter-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.filter-submit,
.filter-reset,
.retry-button,
.pagination-button {
  min-height: 44px;
  padding: 9px 14px;
  border: 1px solid var(--request-text);
  border-radius: 10px;
  cursor: pointer;
  font: inherit;
  font-weight: 600;
}

.filter-submit {
  background: var(--request-text);
  color: var(--page-bg);
}

.filter-reset,
.retry-button,
.pagination-button {
  background: transparent;
  color: var(--request-text);
}

.state-message {
  padding: 28px;
  border: 1px solid var(--request-border);
  border-radius: 18px;
  background: var(--request-surface);
  color: var(--request-muted);
  text-align: center;
}

.state-message p {
  margin: 0 0 14px;
}

.state-message--error {
  color: #a2362d;
}

.requests-table-wrap {
  overflow-x: auto;
  border: 1px solid var(--request-border);
  border-radius: 18px;
  background: var(--request-surface);
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.07);
}

.requests-table {
  width: 100%;
  border-collapse: collapse;
  text-align: start;
}

.requests-table th,
.requests-table td {
  padding: 13px 14px;
  border-bottom: 1px solid var(--request-border);
  vertical-align: top;
}

.requests-table th {
  background: color-mix(in srgb, var(--page-bg) 85%, var(--request-text));
  font-size: 0.76rem;
}

.requests-table td strong,
.requester-role {
  display: block;
}

.requester-role {
  color: var(--request-muted);
  font-size: 0.82rem;
}

.request-type,
.occurrence-badge {
  display: inline-flex;
  align-items: center;
  padding: 3px 8px;
  border-radius: 999px;
  background: #e6efff;
  color: #214e91;
  font-size: 0.76rem;
  font-weight: 700;
}

.request-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.request-actions button {
  min-height: 38px;
  padding: 6px 10px;
  border: 1px solid currentColor;
  border-radius: 9px;
  background: transparent;
  font: inherit;
  font-size: 0.8rem;
  font-weight: 600;
}

.accept-button {
  color: #216b2c;
}

.refuse-button {
  color: #a2362d;
}

.request-actions button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.approval-backdrop {
  position: fixed;
  z-index: 20;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgba(15, 30, 25, 0.55);
}

.approval-dialog {
  width: min(520px, 100%);
  padding: 24px;
  border: 1px solid var(--request-border);
  border-radius: 18px;
  background: var(--request-surface);
  color: var(--request-text);
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.2);
}

.approval-dialog h2 {
  margin: 0 0 10px;
}

.approval-details {
  display: grid;
  gap: 8px;
  margin: 18px 0;
}

.approval-details div {
  display: grid;
  grid-template-columns: 90px 1fr;
  gap: 10px;
}

.approval-details dt {
  color: var(--request-muted);
}

.approval-details dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.approval-error {
  color: #a2362d;
  font-weight: 600;
}

.approval-dialog__actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 20px;
}

.approval-dialog__actions .accept-button {
  min-height: 44px;
  padding: 9px 14px;
  border: 1px solid currentColor;
  border-radius: 10px;
  background: transparent;
  cursor: pointer;
  font: inherit;
  font-weight: 600;
}

.approval-dialog__actions .refuse-button {
  min-height: 44px;
  padding: 9px 14px;
  border: 1px solid currentColor;
  border-radius: 10px;
  background: transparent;
  cursor: pointer;
  font: inherit;
  font-weight: 600;
}

.rejection-reason-field {
  display: grid;
  gap: 7px;
  margin-top: 18px;
  font-weight: 600;
}

.rejection-reason-field textarea {
  width: 100%;
  min-height: 100px;
  padding: 10px 12px;
  border: 1px solid var(--request-border);
  border-radius: 10px;
  background: var(--page-bg);
  color: var(--request-text);
  font: inherit;
  resize: vertical;
}

.rejection-reason-field textarea[aria-invalid="true"] {
  border-color: #a2362d;
}

.rejection-reason-count {
  margin: 6px 0 0;
  color: var(--request-muted);
  font-size: 0.82rem;
  text-align: end;
}

.approval-dialog__actions button:disabled {
  cursor: wait;
  opacity: 0.6;
}

.request-cards {
  display: none;
}

.request-card {
  padding: 18px;
  border: 1px solid var(--request-border);
  border-radius: 18px;
  background: var(--request-surface);
}

.request-card__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.request-card__header h2 {
  margin: 0 0 4px;
  font-size: 1.5rem;
}

.request-details {
  display: grid;
  gap: 10px;
  margin: 0 0 16px;
}

.request-details div {
  display: grid;
  grid-template-columns: minmax(95px, 0.7fr) minmax(0, 1.3fr);
  gap: 8px;
}

.request-details dt {
  color: var(--request-muted);
  font-size: 0.82rem;
}

.request-details dd {
  min-width: 0;
  margin: 0;
  overflow-wrap: anywhere;
}

.request-pagination {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16px;
  margin-top: 22px;
}

.pagination-button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

@media (max-width: 1024px) {
  .pending-requests-page {
    display: block;
  }
}

@media (max-width: 900px) {
  .request-filters {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .requests-table-wrap {
    display: none;
  }

  .request-cards {
    display: grid;
    gap: 12px;
  }
}

@media (max-width: 600px) {
  .pending-requests-content {
    width: calc(100% - 28px);
    padding: 28px 0 48px;
  }

  .pending-requests-header {
    display: block;
  }

  .request-total {
    margin-top: 14px;
  }

  .request-filters {
    grid-template-columns: minmax(0, 1fr);
    padding: 14px;
  }

  .request-filter-actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
  }

  .request-details div {
    grid-template-columns: 1fr;
    gap: 2px;
  }

  .request-pagination {
    gap: 8px;
    font-size: 0.85rem;
  }
}

</style>
