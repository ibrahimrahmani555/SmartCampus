<template>
  <main class="journal-page">
    <AppSidebar />
    <div class="journal-main">
      <section class="journal-content" aria-labelledby="journal-title">
        <header class="journal-header">
          <div>
            <p class="eyebrow">Administration</p>
            <h1 id="journal-title">Journal de sécurité</h1>
            <p class="subtitle">Consultez les alertes liées aux échecs répétés de connexion.</p>
          </div>
          <p v-if="!loading && !error" class="journal-total" aria-live="polite">
            {{ pagination.total }} événement{{ pagination.total > 1 ? 's' : '' }}
          </p>
        </header>

        <form class="journal-filters" aria-label="Filtrer le journal de sécurité" @submit.prevent="applyFilters">
          <label>Date de début<input v-model="dateDebut" type="date" /></label>
          <label>Date de fin<input v-model="dateFin" type="date" /></label>
          <div class="filter-actions">
            <button class="filter-submit" type="submit">Filtrer</button>
            <button class="filter-reset" type="button" @click="resetFilters">Réinitialiser</button>
          </div>
        </form>

        <p v-if="error" class="state-message state-message--error" role="alert">{{ error }}</p>
        <p v-else-if="loading" class="state-message" role="status">Chargement du journal…</p>
        <p v-else-if="events.length === 0" class="state-message">Aucun événement</p>
        <template v-else>
          <div class="journal-table-wrap">
            <table class="journal-table">
              <thead><tr><th scope="col">Date et heure</th><th scope="col">E-mail concerné</th><th scope="col">Échecs consécutifs</th></tr></thead>
              <tbody>
                <tr v-for="event in events" :key="event.id">
                  <td>{{ formatDateTime(event.dateHeure) }}</td>
                  <td>{{ event.email }}</td>
                  <td><span class="failure-badge">{{ event.echecsConsecutifs }}</span></td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="journal-cards">
            <article v-for="event in events" :key="event.id">
              <h2>{{ event.email }}</h2>
              <dl>
                <div><dt>Date et heure</dt><dd>{{ formatDateTime(event.dateHeure) }}</dd></div>
                <div><dt>Échecs consécutifs</dt><dd><span class="failure-badge">{{ event.echecsConsecutifs }}</span></dd></div>
              </dl>
            </article>
          </div>
          <nav v-if="pagination.totalPages > 1" class="journal-pagination" aria-label="Pagination du journal">
            <button type="button" :disabled="pagination.page <= 1" @click="loadPage(pagination.page - 1)">Précédent</button>
            <span>Page {{ pagination.page }} sur {{ pagination.totalPages }}</span>
            <button type="button" :disabled="pagination.page >= pagination.totalPages" @click="loadPage(pagination.page + 1)">Suivant</button>
          </nav>
        </template>
      </section>
    </div>
  </main>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import AppSidebar from '../components/AppSidebar.vue'
import { formatCampusDateTime } from '../utils/campusTime'
import { getSecurityJournal, type SecurityEvent } from '../services/securityJournal'

const dateDebut = ref('')
const dateFin = ref('')
const events = ref<SecurityEvent[]>([])
const pagination = ref({ page: 1, pageSize: 10, total: 0, totalPages: 0 })
const loading = ref(true)
const error = ref('')

function formatDateTime(value: string) {
  return formatCampusDateTime(value, { dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23' })
}

async function loadPage(page = 1) {
  loading.value = true
  error.value = ''
  try {
    const result = await getSecurityJournal({ dateDebut: dateDebut.value || undefined, dateFin: dateFin.value || undefined }, page)
    events.value = result.items
    pagination.value = result.pagination
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Le journal de sécurité ne peut pas être chargé.'
  } finally {
    loading.value = false
  }
}

function applyFilters() { void loadPage(1) }
function resetFilters() { dateDebut.value = ''; dateFin.value = ''; void loadPage(1) }

onMounted(() => { void loadPage() })
</script>

<style scoped>
.journal-page{--page-bg:var(--cream,#f4f6ec);--surface:#fbf9f4;--text:var(--green,#173b32);--muted:#686b61;--border:#e6e2d8;display:flex;min-height:100vh;background:var(--page-bg);color:var(--text)}.journal-main{flex:1;min-width:0;background:var(--page-bg)}.journal-content{width:min(1240px,calc(100% - 40px));min-width:0;margin:0 auto;padding:48px 0 72px}.journal-header{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;margin-bottom:30px}.eyebrow{margin-bottom:8px;color:var(--gold,#ad8b3a);font-size:.68rem;font-weight:700;letter-spacing:.16em;text-transform:uppercase}h1{margin:0;font-size:clamp(2.2rem,5vw,3.8rem)}.subtitle{margin:14px 0 0;color:var(--muted)}.journal-total{flex:0 0 auto;margin:0;color:var(--muted);font-weight:600}.journal-filters{display:grid;grid-template-columns:repeat(2,minmax(0,1fr)) auto;align-items:end;gap:12px;margin-bottom:26px;padding:18px;border:1px solid var(--border);border-radius:18px;background:var(--surface)}.journal-filters label{display:grid;min-width:0;gap:6px;font-size:.83rem;font-weight:600}.journal-filters input{width:100%;min-width:0;min-height:44px;padding:8px 10px;border:1px solid var(--border);border-radius:10px;background:var(--page-bg);color:var(--text);font:inherit}.filter-actions{display:flex;flex-wrap:wrap;gap:8px}.filter-actions button,.journal-pagination button{min-height:44px;padding:9px 14px;border:1px solid var(--text);border-radius:10px;background:transparent;color:var(--text);font:inherit;font-weight:600;cursor:pointer}.filter-actions .filter-submit{background:var(--text);color:var(--page-bg)}.state-message{display:grid;min-height:120px;place-items:center;margin:0;padding:28px;border:1px solid var(--border);border-radius:18px;background:var(--surface);color:var(--muted);text-align:center}.state-message--error{color:#a2362d}.journal-table-wrap{overflow-x:auto;border:1px solid var(--border);border-radius:18px;background:var(--surface);box-shadow:0 12px 30px rgb(0 0 0 / 7%)}.journal-table{width:100%;border-collapse:collapse;text-align:start}.journal-table th,.journal-table td{padding:15px 18px;border-bottom:1px solid var(--border);text-align:start}.journal-table th{background:rgb(23 59 50 / 4%);font-size:.84rem}.journal-table tbody tr:last-child td{border-bottom:0}.failure-badge{display:inline-flex;min-width:28px;justify-content:center;padding:4px 9px;border-radius:999px;background:#fff0e8;color:#9a3e18;font-size:.8rem;font-weight:700}.journal-cards{display:none}.journal-pagination{display:flex;justify-content:center;align-items:center;gap:14px;margin-top:22px}.journal-pagination button:disabled{opacity:.5;cursor:default}@media(max-width:1024px){.journal-page{display:block}}@media(max-width:900px){.journal-table-wrap{display:none}.journal-cards{display:grid;gap:12px}.journal-cards article{padding:17px;border:1px solid var(--border);border-radius:16px;background:var(--surface)}.journal-cards h2{margin:0 0 14px;font-size:1.25rem;overflow-wrap:anywhere}.journal-cards dl{display:grid;gap:10px;margin:0}.journal-cards dl div{display:grid;grid-template-columns:150px minmax(0,1fr);gap:10px}.journal-cards dt{color:var(--muted);font-size:.82rem}.journal-cards dd{min-width:0;margin:0;overflow-wrap:anywhere}}@media(max-width:600px){.journal-content{width:calc(100% - 28px);padding:28px 0 48px}.journal-header{display:block}.journal-total{margin-top:14px}.journal-filters{grid-template-columns:minmax(0,1fr);padding:14px}.filter-actions{display:grid;grid-template-columns:1fr 1fr}.journal-cards dl div{grid-template-columns:1fr;gap:2px}.journal-pagination{gap:8px;font-size:.85rem}}
</style>
