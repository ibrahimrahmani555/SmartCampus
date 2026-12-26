<template>
  <main class="users-page">
    <AppSidebar />
    <section class="users-content" aria-labelledby="users-title">
      <header class="users-header">
        <div>
          <p class="eyebrow">Administration</p>
          <h1 id="users-title">Gestion des comptes</h1>
          <p class="subtitle">Créez les accès et gérez les rôles et statuts des membres du campus.</p>
        </div>
        <p v-if="!loading" class="users-total">{{ pagination.total }} compte{{ pagination.total === 1 ? '' : 's' }}</p>
      </header>

      <form class="create-panel" @submit.prevent="submitCreate">
        <div class="panel-heading"><div><h2>Créer un compte</h2><p>La personne recevra un lien pour définir son mot de passe.</p></div></div>
        <div class="create-fields">
          <label>Nom<input v-model.trim="createForm.nom" required maxlength="120" autocomplete="name" /></label>
          <label>E-mail institutionnel<input v-model.trim="createForm.email" required type="email" autocomplete="email" /></label>
          <label>Rôle<select v-model="createForm.role"><option value="student">Étudiant</option><option value="staff">Personnel</option><option value="admin">Administrateur</option></select></label>
          <button class="button-primary" type="submit" :disabled="saving">{{ saving ? 'Création…' : 'Créer le compte' }}</button>
        </div>
      </form>

      <section class="import-panel" aria-label="Import des comptes">
        <div><h2>Importer des comptes</h2><p>Colonnes attendues : nom, email, role.</p></div>
        <div class="import-actions"><a class="button-secondary" href="/api/admin/users/csv/template" download="modele-comptes.csv">Télécharger le modèle</a><label class="button-secondary file-label">Importer un CSV<input type="file" accept=".csv,text/csv" @change="importCsv" /></label></div>
      </section>

      <p v-if="notice" class="notice" role="status">{{ notice }}</p>
      <p v-if="error" class="notice notice--error" role="alert">{{ error }}</p>
      <section v-if="report" class="report" aria-live="polite">
        <h2>Rapport d’import</h2><p>{{ report.nombreCree }} compte(s) créé(s) · {{ report.lignesRejetees.length }} ligne(s) rejetée(s)</p>
        <ul><li v-for="item in report.lignesRejetees" :key="item.ligne">Ligne {{ item.ligne }} : {{ item.raison }}</li></ul>
        <p v-if="report.lignesSansLien.length">Lien non envoyé pour les lignes : {{ report.lignesSansLien.join(', ') }}. L’envoi peut être relancé avec la réinitialisation de mot de passe.</p>
      </section>

      <form class="user-filters" aria-label="Filtres des comptes" @submit.prevent="applyFilters">
        <label>Recherche<input v-model="searchInput" type="search" placeholder="Nom ou e-mail" /></label>
        <label>Rôle<select v-model="roleFilter"><option value="">Tous les rôles</option><option value="student">Étudiant</option><option value="staff">Personnel</option><option value="admin">Administrateur</option></select></label>
        <label>Statut<select v-model="statusFilter"><option value="">Tous les statuts</option><option value="active">Actif</option><option value="disabled">Désactivé</option></select></label>
        <div class="filter-actions"><button class="button-primary" type="submit">Filtrer</button><button class="button-secondary" type="button" @click="resetFilters">Réinitialiser</button></div>
      </form>

      <p v-if="loading" class="state-message" role="status">Chargement des comptes…</p>
      <div v-else-if="error && users.length === 0" class="state-message" role="alert">{{ error }}</div>
      <p v-else-if="users.length === 0" class="state-message">Aucun compte trouvé.</p>
      <template v-else>
        <div class="users-table-wrap"><table class="users-table"><thead><tr><th>Nom</th><th>E-mail</th><th>Rôle</th><th>Statut</th><th>Actions</th></tr></thead><tbody>
          <tr v-for="user in users" :key="user.id"><td>{{ user.nom || '—' }}</td><td>{{ user.email }}</td><td><span class="badge role-badge"><span aria-hidden="true">{{ roleIcon[user.role] }}</span>{{ roleLabel[user.role] }}</span></td><td><span class="badge" :class="user.statut === 'active' ? 'status-active' : 'status-disabled'"><span aria-hidden="true">{{ user.statut === 'active' ? '●' : '■' }}</span>{{ user.statut === 'active' ? 'Actif' : 'Désactivé' }}</span></td><td class="row-actions"><select :aria-label="`Rôle de ${user.email}`" :value="roleDraft[user.id] ?? user.role" @change="setRoleDraft(user.id, ($event.target as HTMLSelectElement).value as ManagedRole)"><option value="student">Étudiant</option><option value="staff">Personnel</option><option value="admin">Administrateur</option></select><button class="button-secondary" type="button" :disabled="(roleDraft[user.id] ?? user.role) === user.role" @click="openRoleConfirmation(user)">Modifier le rôle</button><button class="button-danger" type="button" @click="openStatusConfirmation(user)">{{ user.statut === 'active' ? 'Désactiver' : 'Activer' }}</button></td></tr>
        </tbody></table></div>
        <div class="user-cards"><article v-for="user in users" :key="user.id" class="user-card"><h2>{{ user.nom || 'Nom non renseigné' }}</h2><p class="user-email">{{ user.email }}</p><div class="card-badges"><span class="badge role-badge"><span aria-hidden="true">{{ roleIcon[user.role] }}</span>{{ roleLabel[user.role] }}</span><span class="badge" :class="user.statut === 'active' ? 'status-active' : 'status-disabled'"><span aria-hidden="true">{{ user.statut === 'active' ? '●' : '■' }}</span>{{ user.statut === 'active' ? 'Actif' : 'Désactivé' }}</span></div><label>Rôle<select :aria-label="`Rôle de ${user.email}`" :value="roleDraft[user.id] ?? user.role" @change="setRoleDraft(user.id, ($event.target as HTMLSelectElement).value as ManagedRole)"><option value="student">Étudiant</option><option value="staff">Personnel</option><option value="admin">Administrateur</option></select></label><div class="card-actions"><button class="button-secondary" type="button" :disabled="(roleDraft[user.id] ?? user.role) === user.role" @click="openRoleConfirmation(user)">Modifier le rôle</button><button class="button-danger" type="button" @click="openStatusConfirmation(user)">{{ user.statut === 'active' ? 'Désactiver' : 'Activer' }}</button></div></article></div>
        <nav v-if="pagination.totalPages > 1" class="pagination" aria-label="Pagination des comptes"><button class="button-secondary" type="button" :disabled="pagination.page <= 1" @click="load(pagination.page - 1)">Précédent</button><span>Page {{ pagination.page }} sur {{ pagination.totalPages }}</span><button class="button-secondary" type="button" :disabled="pagination.page >= pagination.totalPages" @click="load(pagination.page + 1)">Suivant</button></nav>
      </template>
    </section>

    <div v-if="confirmation" class="dialog-backdrop" @click.self="confirmation = null"><section class="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="confirm-title"><h2 id="confirm-title">{{ confirmation.title }}</h2><p>{{ confirmation.message }}</p><p v-if="actionError" class="dialog-error" role="alert">{{ actionError }}</p><div class="dialog-actions"><button class="button-secondary" type="button" :disabled="processing" @click="confirmation = null">Annuler</button><button class="button-primary" type="button" :disabled="processing" @click="confirmAction">{{ processing ? 'En cours…' : 'Confirmer' }}</button></div></section></div>
  </main>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import AppSidebar from '../components/AppSidebar.vue'
import { createManagedUser, importManagedUsers, listManagedUsers, updateManagedUserRole, updateManagedUserStatus, type ManagedRole, type ManagedStatus, type ManagedUser, type UsersPage } from '../services/adminUsers'

const roleLabel: Record<ManagedRole, string> = { student: 'Étudiant', staff: 'Personnel', admin: 'Administrateur' }
const roleIcon: Record<ManagedRole, string> = { student: '♙', staff: '▣', admin: '★' }
const users = ref<ManagedUser[]>([])
const pagination = ref<UsersPage['pagination']>({ page: 1, pageSize: 10, total: 0, totalPages: 0 })
const roleFilter = ref<'' | ManagedRole>('')
const statusFilter = ref<'' | ManagedStatus>('')
const searchInput = ref('')
const appliedSearch = ref('')
const roleDraft = reactive<Record<string, ManagedRole>>({})
const loading = ref(true), saving = ref(false), processing = ref(false)
const error = ref(''), notice = ref(''), actionError = ref('')
const report = ref<{ nombreCree: number; lignesRejetees: Array<{ ligne: number; raison: string }>; lignesSansLien: number[] } | null>(null)
const createForm = reactive<{ nom: string; email: string; role: ManagedRole }>({ nom: '', email: '', role: 'student' })
const confirmation = ref<{ kind: 'status'; user: ManagedUser; status: ManagedStatus; title: string; message: string } | { kind: 'role'; user: ManagedUser; role: ManagedRole; title: string; message: string } | null>(null)

async function load(page = 1) {
  loading.value = true; error.value = ''
  try {
    const result = await listManagedUsers({ role: roleFilter.value || undefined, statut: statusFilter.value || undefined, recherche: appliedSearch.value || undefined }, page)
    users.value = result.items; pagination.value = result.pagination
    for (const user of result.items) roleDraft[user.id] = roleDraft[user.id] ?? user.role
  } catch (reason) { error.value = reason instanceof Error ? reason.message : 'Les comptes ne peuvent pas être chargés.' }
  finally { loading.value = false }
}
function applyFilters() { appliedSearch.value = searchInput.value.trim(); void load(1) }
function resetFilters() { roleFilter.value = ''; statusFilter.value = ''; searchInput.value = ''; appliedSearch.value = ''; void load(1) }
function setRoleDraft(id: string, role: ManagedRole) { roleDraft[id] = role }
function openStatusConfirmation(user: ManagedUser) {
  const status: ManagedStatus = user.statut === 'active' ? 'disabled' : 'active'
  confirmation.value = { kind: 'status', user, status, title: status === 'disabled' ? 'Désactiver ce compte ?' : 'Activer ce compte ?', message: status === 'disabled' ? `Les sessions de ${user.email} seront fermées et cette personne ne pourra plus se connecter.` : `Le compte de ${user.email} pourra de nouveau se connecter.` }
  actionError.value = ''
}
function openRoleConfirmation(user: ManagedUser) {
  const role = roleDraft[user.id] ?? user.role
  confirmation.value = { kind: 'role', user, role, title: 'Modifier le rôle ?', message: `Le rôle de ${user.email} passera à « ${roleLabel[role]} » à sa prochaine connexion.` }
  actionError.value = ''
}
async function confirmAction() {
  const action = confirmation.value
  if (!action) return
  processing.value = true; actionError.value = ''
  try {
    if (action.kind === 'status') await updateManagedUserStatus(action.user.id, action.status)
    else await updateManagedUserRole(action.user.id, action.role)
    confirmation.value = null
    notice.value = action.kind === 'status' ? (action.status === 'active' ? 'Le compte a été activé.' : 'Le compte a été désactivé.') : 'Le rôle sera appliqué à la prochaine connexion.'
    await load(pagination.value.page)
  } catch (reason) { actionError.value = reason instanceof Error ? reason.message : 'Cette action ne peut pas être effectuée.' }
  finally { processing.value = false }
}
async function submitCreate() {
  saving.value = true; error.value = ''; notice.value = ''
  try {
    const result = await createManagedUser({ nom: createForm.nom, email: createForm.email, role: createForm.role })
    notice.value = result.message
    createForm.nom = ''; createForm.email = ''; createForm.role = 'student'
    await load(1)
  } catch (reason) { error.value = reason instanceof Error ? reason.message : 'Le compte ne peut pas être créé.' }
  finally { saving.value = false }
}
async function importCsv(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  error.value = ''; report.value = null
  try { report.value = await importManagedUsers(file); notice.value = 'L’import est terminé.'; await load(1) }
  catch (reason) { error.value = reason instanceof Error ? reason.message : 'Le fichier ne peut pas être importé.' }
  finally { input.value = '' }
}
onMounted(() => { void load() })
</script>

<style scoped>
.users-page{--page-bg:var(--cream,#f4f6ec);--surface:#fbf9f4;--text:var(--green,#173b32);--muted:#686b61;--border:#e6e2d8;display:flex;min-height:100vh;background:var(--page-bg);color:var(--text)}.users-content{flex:1;width:min(1240px,calc(100% - 40px));min-width:0;margin:0 auto;padding:48px 24px 72px}.users-header{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;margin-bottom:28px}.eyebrow{margin:0 0 8px;color:var(--gold,#ad8b3a);font-size:.68rem;font-weight:700;letter-spacing:.16em;text-transform:uppercase}h1{margin:0;font-size:clamp(2.1rem,5vw,3.6rem)}.subtitle{margin:12px 0 0;color:var(--muted)}.users-total{flex:0 0 auto;color:var(--muted);font-weight:600}.create-panel,.import-panel,.report,.notice,.users-table-wrap,.user-card,.state-message{border:1px solid var(--border);border-radius:18px;background:var(--surface);box-shadow:0 12px 30px rgb(0 0 0 / 6%)}.create-panel,.import-panel,.report{margin-bottom:16px;padding:18px}.panel-heading h2,.import-panel h2,.report h2{margin:0;font-size:1.15rem}.panel-heading p,.import-panel p{margin:5px 0 0;color:var(--muted)}.create-fields{display:grid;grid-template-columns:1.2fr 1.4fr 1fr auto;align-items:end;gap:12px;margin-top:16px}.create-fields label,.user-filters label,.user-card>label{display:grid;min-width:0;gap:6px;font-size:.83rem;font-weight:600}.create-fields input,.create-fields select,.user-filters input,.user-filters select,.row-actions select,.user-card select{width:100%;min-width:0;min-height:42px;padding:8px 10px;border:1px solid var(--border);border-radius:9px;background:var(--page-bg);color:var(--text);font:inherit}.button-primary,.button-secondary,.button-danger{display:inline-flex;align-items:center;justify-content:center;min-height:42px;padding:9px 14px;border:1px solid var(--text);border-radius:10px;background:transparent;color:var(--text);font:inherit;font-weight:650;text-decoration:none;cursor:pointer}.button-primary{background:var(--text);color:var(--page-bg)}.button-danger{border-color:#a2362d;color:#a2362d}.button-primary:disabled,.button-secondary:disabled,.button-danger:disabled{opacity:.52;cursor:default}.import-panel{display:flex;align-items:center;justify-content:space-between;gap:16px}.import-actions{display:flex;flex-wrap:wrap;gap:9px}.file-label{position:relative;overflow:hidden}.file-label input{position:absolute;inset:0;width:100%;opacity:0;cursor:pointer}.notice,.report{margin-top:14px;padding:14px 17px}.notice{border-color:#a7d6ad;background:#edf8ee;color:#216b2c}.notice--error{border-color:#e7b1ab;background:#fff2f0;color:#a2362d}.report p{margin:7px 0}.report ul{margin-bottom:0;padding-left:22px}.user-filters{display:grid;grid-template-columns:1.4fr 1fr 1fr auto;align-items:end;gap:11px;margin:20px 0;padding:17px;border:1px solid var(--border);border-radius:17px;background:var(--surface)}.filter-actions{display:flex;gap:8px}.users-table-wrap{overflow:auto}.users-table{width:100%;border-collapse:collapse;text-align:left}.users-table th,.users-table td{padding:14px 13px;border-bottom:1px solid var(--border);vertical-align:middle}.users-table th{font-size:.84rem}.users-table tr:last-child td{border-bottom:0}.badge{display:inline-flex;align-items:center;gap:6px;padding:5px 9px;border-radius:999px;font-size:.78rem;font-weight:700;white-space:nowrap}.role-badge{background:#eee9d9;color:#594a22}.status-active{background:#e5f4e7;color:#216b2c}.status-disabled{background:#fae8e6;color:#9b3028}.row-actions{display:flex;flex-wrap:wrap;align-items:center;gap:7px}.row-actions select{width:auto;max-width:145px}.row-actions button{min-height:36px;padding:7px 9px;font-size:.78rem}.user-cards{display:none}.state-message{display:grid;min-height:120px;place-items:center;padding:24px;color:var(--muted);text-align:center}.pagination{display:flex;justify-content:center;align-items:center;gap:12px;margin-top:20px}.dialog-backdrop{position:fixed;z-index:30;inset:0;display:grid;place-items:center;padding:16px;background:rgb(10 24 17 / 55%)}.confirm-dialog{width:min(460px,100%);padding:24px;border:1px solid var(--border);border-radius:18px;background:var(--surface);box-shadow:0 20px 65px rgb(0 0 0 / 25%)}.confirm-dialog h2{margin:0 0 10px}.confirm-dialog p{color:var(--muted);line-height:1.5}.dialog-error{color:#a2362d!important}.dialog-actions{display:flex;justify-content:flex-end;gap:9px;margin-top:18px}@media(max-width:1100px){.users-page{display:block}.users-content{width:100%;padding:30px 18px 52px}.create-fields{grid-template-columns:repeat(2,minmax(0,1fr))}.user-filters{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:760px){.users-header{display:block}.users-total{margin:12px 0}.import-panel{display:block}.import-actions{margin-top:12px}.users-table-wrap{display:none}.user-cards{display:grid;gap:12px}.user-card{min-width:0;padding:16px}.user-card h2{margin:0 0 4px;font-size:1.12rem;overflow-wrap:anywhere}.user-email{margin:0 0 12px;color:var(--muted);overflow-wrap:anywhere}.card-badges,.card-actions{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.user-card>label{margin:12px 0}.card-actions>*{flex:1 1 145px}.pagination{gap:8px;font-size:.85rem}.pagination button{padding-inline:10px}}@media(max-width:430px){.users-content{padding-inline:12px}.create-fields,.user-filters{grid-template-columns:minmax(0,1fr)}.filter-actions{display:grid;grid-template-columns:1fr 1fr}.dialog-actions button{flex:1}}
</style>
