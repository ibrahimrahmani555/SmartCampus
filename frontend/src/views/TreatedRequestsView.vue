<template>
  <main class="treated-page">
    <AppSidebar />
    <section class="content">
      <header><div><p class="eyebrow">Administration</p><h1>Demandes traitées</h1><p class="muted">Consultez les demandes approuvées et refusées.</p></div></header>
      <form class="filters" @submit.prevent="load(1)">
        <label>Statut<select v-model="status"><option value="">Tous les statuts</option><option value="APPROUVEE">Approuvée</option><option value="REFUSEE">Refusée</option></select></label>
        <label>Salle<select v-model="room"><option value="">Toutes les salles</option><option v-for="item in rooms" :key="item.id" :value="item.id">{{ item.name }} · {{ item.building }}</option></select></label>
        <label>Date du créneau<input v-model="date" type="date" /></label>
        <label>Rôle du demandeur<select v-model="role"><option value="">Tous les rôles</option><option value="student">Étudiant</option><option value="staff">Personnel</option><option value="admin">Administrateur</option></select></label>
        <label>Administrateur<input v-model="administrator" type="search" placeholder="Nom de l’administrateur" /></label>
        <div class="actions"><button class="primary" type="submit">Filtrer</button><button type="button" @click="reset">Réinitialiser</button></div>
      </form>
      <p v-if="loading" class="state" role="status">Chargement des demandes…</p>
      <div v-else-if="error" class="state error" role="alert"><p>{{ error }}</p><button @click="load(page)">Réessayer</button></div>
      <p v-else-if="items.length === 0" class="state">Aucune demande traitée</p>
      <template v-else>
        <div class="table-wrap"><table><thead><tr><th>Demandeur</th><th>Salle</th><th>Date et créneau</th><th>Motif</th><th>Décision</th><th>Décidée par</th></tr></thead><tbody>
          <tr v-for="item in items" :key="item.requestKey"><td><strong>{{ item.requesterName }}</strong><small>{{ labels[item.requesterRole] }}<template v-if="item.occurrenceCount > 1"> · {{ item.occurrenceCount }} occurrences</template></small></td><td>{{ item.roomName }} · {{ item.building }}</td><td>{{ fmt(item.debut) }} · {{ time(item.debut) }}–{{ time(item.fin) }}</td><td>{{ item.motif }}<small v-if="item.statut === 'REFUSEE'">Motif du refus : {{ item.motifRefus }}</small></td><td><span class="badge" :class="item.statut === 'APPROUVEE' ? 'approved' : 'rejected'"><span aria-hidden="true">{{ item.statut === 'APPROUVEE' ? '✓' : '✕' }}</span> {{ item.statut === 'APPROUVEE' ? 'Approuvée' : 'Refusée' }}</span><small>{{ fmtDecision(item.decidedAt) }}</small></td><td>{{ item.administratorName ?? 'Administrateur supprimé' }}</td></tr>
        </tbody></table></div>
        <div class="cards"><article v-for="item in items" :key="item.requestKey"><header><div><h2>{{ item.requesterName }}</h2><small>{{ labels[item.requesterRole] }}</small></div><span class="badge" :class="item.statut === 'APPROUVEE' ? 'approved' : 'rejected'"><span aria-hidden="true">{{ item.statut === 'APPROUVEE' ? '✓' : '✕' }}</span> {{ item.statut === 'APPROUVEE' ? 'Approuvée' : 'Refusée' }}</span></header><dl><div><dt>Salle</dt><dd>{{ item.roomName }} · {{ item.building }}</dd></div><div><dt>Date et créneau</dt><dd>{{ fmt(item.debut) }}, {{ time(item.debut) }}–{{ time(item.fin) }}</dd></div><div><dt>Motif</dt><dd>{{ item.motif }}</dd></div><div v-if="item.statut === 'REFUSEE'"><dt>Motif du refus</dt><dd>{{ item.motifRefus }}</dd></div><div><dt>Date de décision</dt><dd>{{ fmtDecision(item.decidedAt) }}</dd></div><div><dt>Administrateur</dt><dd>{{ item.administratorName ?? 'Administrateur supprimé' }}</dd></div><div><dt>Occurrences</dt><dd>{{ item.occurrenceCount }}</dd></div></dl></article></div>
        <nav v-if="pagination.totalPages > 1" class="pagination" aria-label="Pagination des demandes"><button :disabled="page <= 1" @click="load(page - 1)">Précédent</button><span>Page {{ page }} sur {{ pagination.totalPages }}</span><button :disabled="page >= pagination.totalPages" @click="load(page + 1)">Suivant</button></nav>
      </template>
    </section>
  </main>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import AppSidebar from '../components/AppSidebar.vue'
import { getTreatedRequests, type TreatedRequest, type RequesterRole } from '../services/adminRequests'
import { listRooms, type Room } from '../services/rooms'
const labels: Record<RequesterRole, string> = { student: 'Étudiant', staff: 'Personnel', admin: 'Administrateur' }
const items = ref<TreatedRequest[]>([]), rooms = ref<Room[]>([]), status = ref<'' | 'APPROUVEE' | 'REFUSEE'>(''), room = ref(''), date = ref(''), role = ref<'' | RequesterRole>(''), administrator = ref(''), loading = ref(true), error = ref(''), page = ref(1), pagination = ref({ page: 1, pageSize: 10, total: 0, totalPages: 0 })
const fmt = (v: string) => new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeZone: 'Africa/Casablanca' }).format(new Date(v))
const time = (v: string) => new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Africa/Casablanca' }).format(new Date(v))
const fmtDecision = (v: string) => new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Africa/Casablanca' }).format(new Date(v))
async function load(next = 1) { loading.value = true; error.value = ''; try { const [result, available] = await Promise.all([getTreatedRequests({ status: status.value || undefined, roomId: room.value || undefined, date: date.value || undefined, role: role.value || undefined, administrator: administrator.value.trim() || undefined }, next), rooms.value.length ? Promise.resolve(rooms.value) : listRooms()]); items.value = result.items; pagination.value = result.pagination; page.value = result.pagination.page; rooms.value = available } catch { error.value = 'Les demandes traitées ne peuvent pas être chargées pour le moment.' } finally { loading.value = false } }
function reset() { status.value = ''; room.value = ''; date.value = ''; role.value = ''; administrator.value = ''; void load(1) }
onMounted(() => { void load(1) })
</script>

<style scoped>
.treated-page{--bg:var(--cream,#f4f6ec);--surface:#fbf9f4;--text:var(--green,#173b32);--muted:#686b61;--border:#e6e2d8;display:flex;min-height:100vh;background:var(--bg);color:var(--text)}.content{flex:1;min-width:0;width:min(1240px,calc(100% - 40px));margin:0 auto;padding:48px 20px 72px}.eyebrow{color:var(--gold,#ad8b3a);font-size:.68rem;font-weight:700;letter-spacing:.16em;text-transform:uppercase}h1{margin:0;font-size:clamp(2.2rem,5vw,3.8rem)}.muted,small{color:var(--muted)}.filters{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:28px 0;padding:18px;border:1px solid var(--border);border-radius:16px;background:var(--surface)}label{display:grid;gap:6px;font-size:.85rem;font-weight:600}select,input,.actions button,.state button,.pagination button{min-width:0;min-height:42px;padding:9px 11px;border:1px solid var(--border);border-radius:9px;background:var(--bg);color:var(--text);font:inherit}.actions{display:flex;align-items:end;gap:8px}.actions button,.state button,.pagination button{cursor:pointer}.actions .primary{background:var(--green,#173b32);color:var(--cream,#f8f6ed)}.state{padding:30px 0;text-align:center}.error{color:#a2362d}.table-wrap{overflow-x:auto}table{width:100%;border-collapse:collapse;background:var(--surface)}th,td{padding:13px 11px;border-bottom:1px solid var(--border);text-align:left;vertical-align:top}td small{display:block;margin-top:5px;max-width:260px;overflow-wrap:anywhere}.badge{display:inline-flex;align-items:center;gap:5px;padding:5px 9px;border-radius:999px;font-size:.82rem;font-weight:700}.approved{background:#e5f4e7;color:#216b2c}.rejected{background:#fae8e6;color:#a2362d}.cards{display:none}.pagination{display:flex;justify-content:center;align-items:center;gap:14px;margin-top:22px}.pagination button:disabled{opacity:.5}.cards article{padding:17px;border:1px solid var(--border);border-radius:16px;background:var(--surface)}.cards header{display:flex;justify-content:space-between;gap:8px}.cards h2{margin:0}.cards dl{display:grid;gap:10px}.cards dl div{display:grid;grid-template-columns:100px minmax(0,1fr);gap:8px}.cards dt{color:var(--muted);font-size:.82rem}.cards dd{margin:0;overflow-wrap:anywhere}@media(max-width:1024px){.treated-page{display:block}}@media(max-width:900px){.filters{grid-template-columns:repeat(2,minmax(0,1fr))}.table-wrap{display:none}.cards{display:grid;gap:12px}}@media(max-width:600px){.content{width:calc(100% - 28px);padding:28px 0 48px}.filters{grid-template-columns:1fr;padding:14px}.actions{display:grid;grid-template-columns:1fr 1fr}.cards dl div{grid-template-columns:1fr;gap:2px}.pagination{gap:8px;font-size:.85rem}}
</style>
