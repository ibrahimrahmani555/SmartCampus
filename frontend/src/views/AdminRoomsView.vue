<template>
  <main class="admin-page">
    <AppSidebar />
    <section class="admin-content" aria-labelledby="rooms-title">
      <header class="admin-header">
        <div>
          <p class="eyebrow">Administration</p>
          <h1 id="rooms-title">Gestion des salles</h1>
          <p class="subtitle">Ajoutez des salles, modifiez leurs informations et organisez leurs périodes de fermeture.</p>
        </div>
        <button class="primary add-room" type="button" @click="openCreate">Ajouter une salle</button>
      </header>

      <section class="import-panel" aria-label="Import des salles">
        <div><h2>Importer des salles</h2><p>Utilisez le modèle CSV pour ajouter plusieurs salles en une fois.</p></div>
        <div class="toolbar">
          <a class="button-link" href="/api/admin/rooms/csv/template" download="modele-salles.csv">Télécharger le modèle</a>
          <label class="button-link file-label">Importer un CSV<input type="file" accept=".csv,text/csv" @change="importCsv" /></label>
        </div>
      </section>
      <p v-if="notice" class="notice" role="status">{{ notice }}</p>
      <p v-if="error" class="notice error" role="alert">{{ error }}</p>
      <section v-if="report" class="report" aria-live="polite">
        <h2>Rapport d’import</h2><p>{{ report.nombreCree }} salle(s) créée(s) · {{ report.lignesRejetees.length }} ligne(s) rejetée(s)</p>
        <ul><li v-for="row in report.lignesRejetees" :key="row.ligne">Ligne {{ row.ligne }} : {{ row.raison }}</li></ul>
      </section>

      <form v-if="formOpen" class="editor" @submit.prevent="submitRoom">
        <h2>{{ editingId ? 'Modifier la salle' : 'Nouvelle salle' }}</h2>
        <div class="form-grid">
          <label>Nom<input v-model.trim="form.name" required maxlength="120" /></label>
          <label>Bâtiment<input v-model.trim="form.building" required maxlength="120" /></label>
          <label>Étage<input v-model="floorInput" type="number" step="1" /></label>
          <label>Capacité<input v-model.number="form.capacity" type="number" min="1" required /></label>
          <label>Durée maximale (minutes)<input v-model.number="form.maxDurationMinutes" type="number" min="1" max="1440" required /></label>
          <label>Équipements (séparés par des virgules)<input v-model="equipmentInput" placeholder="Wifi, projecteur" /></label>
          <label class="check"><input v-model="form.accessiblePmr" type="checkbox" /> Accessible aux personnes à mobilité réduite</label>
        </div>
        <fieldset class="hours"><legend>Horaires d’ouverture</legend>
          <label v-for="(day, index) in weekdayNames" :key="index" class="day-hours">
            <input v-model="closedDays[index]" type="checkbox" />{{ day }}
            <template v-if="!closedDays[index]"><input v-model="openHours[index]" type="time" aria-label="Ouverture" /><span>à</span><input v-model="closeHours[index]" type="time" aria-label="Fermeture" /></template>
            <span v-else class="muted">Fermée</span>
          </label>
        </fieldset>
        <label class="photo-picker">Photos (JPG, PNG ou WebP, 5 Mo maximum)<input type="file" accept="image/jpeg,image/png,image/webp" multiple @change="selectPhotos" /></label>
        <div v-if="form.photoUrls.length" class="photo-list"><img v-for="photo in form.photoUrls" :key="photo" :src="photo" alt="Aperçu de la photo de salle" /></div>
        <div class="form-actions"><button class="primary" type="submit" :disabled="saving">{{ saving ? 'Enregistrement…' : 'Enregistrer' }}</button><button type="button" @click="formOpen = false">Annuler</button></div>
      </form>

      <p v-if="loading" class="state-message" role="status">Chargement des salles…</p>
      <p v-else-if="rooms.length === 0" class="state-message">Aucune salle enregistrée.</p>
      <div v-else class="room-list">
        <article v-for="room in rooms" :key="room.id" class="room-card" :class="{ inactive: !room.isActive }">
          <img v-if="room.image_url" class="room-photo" :src="room.image_url" alt="" />
          <div class="room-info"><div class="title-line"><h2>{{ room.name }}</h2><span v-if="!room.isActive" class="badge">Désactivée</span><span v-else class="badge active">Active</span></div>
            <p>{{ room.building }} · {{ room.floor === null ? 'Étage non précisé' : `Étage ${room.floor}` }} · {{ room.capacity }} places</p>
            <p>{{ room.accessiblePmr ? 'Accessible PMR' : 'Non accessible PMR' }} · Durée maximale : {{ room.maxDurationMinutes }} min</p>
            <p v-if="room.reservationsFutures" class="warning">{{ room.reservationsFutures }} réservation(s) future(s) à vérifier</p>
            <div class="actions"><button type="button" @click="editRoom(room)">Modifier</button><button type="button" @click="toggleClosure(room)">Gérer les fermetures</button><button v-if="room.isActive" type="button" class="danger" @click="setActive(room, false)">Désactiver</button><button v-else type="button" class="primary" @click="setActive(room, true)">Réactiver</button></div>
            <section v-if="closureRoomId === room.id" class="closure-panel"><h3>Fermetures temporaires</h3><p v-if="closureLoading" class="muted">Chargement des fermetures…</p><p v-else-if="closures.length === 0" class="muted">Aucune fermeture enregistrée.</p><ul v-else class="closure-list"><li v-for="closure in closures" :key="closure.id">{{ formatDate(closure.debut) }} – {{ formatDate(closure.fin) }}<span v-if="closure.motif"> · {{ closure.motif }}</span><button type="button" @click="removeClosure(room, closure.id)">Supprimer</button></li></ul><form class="closure-form" @submit.prevent="submitClosure(room)"><h4>Ajouter une fermeture</h4><label>Du<input v-model="closureStart" type="date" required /></label><label>Au<input v-model="closureEnd" type="date" required /></label><label>Motif<input v-model.trim="closureReason" maxlength="500" /></label><button class="primary" type="submit">Enregistrer la fermeture</button></form></section>
          </div>
        </article>
      </div>
    </section>
  </main>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import AppSidebar from '../components/AppSidebar.vue'
import { addRoomClosure, deleteRoomClosure, importRoomsCsv, listManagedRooms, listRoomClosures, saveRoom, setRoomActive, uploadRoomPhotos, type ManagedRoom, type RoomClosure, type RoomFormData } from '../services/adminRooms'

const weekdayNames = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']
const defaults = () => ({ name: '', building: '', floor: null as number | null, capacity: 1, equipment: [] as string[], accessiblePmr: false, openingHours: {} as RoomFormData['openingHours'], maxDurationMinutes: 240, photoUrls: [] as string[] })
const form = reactive<RoomFormData>(defaults())
const rooms = ref<ManagedRoom[]>([])
const loading = ref(true); const saving = ref(false); const formOpen = ref(false); const editingId = ref('')
const error = ref(''); const notice = ref(''); const report = ref<Awaited<ReturnType<typeof importRoomsCsv>> | null>(null)
const floorInput = ref(''); const equipmentInput = ref('')
const openHours = ref(Array(7).fill('08:00')); const closeHours = ref(Array(7).fill('20:00')); const closedDays = ref(Array(7).fill(false))
const closureRoomId = ref(''); const closureStart = ref(''); const closureEnd = ref(''); const closureReason = ref('')
const closures = ref<RoomClosure[]>([]); const closureLoading = ref(false)

async function loadRooms() { loading.value = true; error.value = ''; try { rooms.value = await listManagedRooms() } catch (reason) { error.value = reason instanceof Error ? reason.message : 'Les salles ne peuvent pas être chargées.' } finally { loading.value = false } }
function resetForm() { Object.assign(form, defaults()); floorInput.value = ''; equipmentInput.value = ''; openHours.value = Array(7).fill('08:00'); closeHours.value = Array(7).fill('20:00'); closedDays.value = Array(7).fill(false) }
function openCreate() { resetForm(); editingId.value = ''; formOpen.value = true; error.value = '' }
function editRoom(room: ManagedRoom) { resetForm(); editingId.value = room.id; formOpen.value = true; Object.assign(form, { name: room.name, building: room.building, floor: room.floor, capacity: room.capacity, equipment: [...room.equipment], accessiblePmr: room.accessiblePmr, openingHours: { ...room.openingHours }, maxDurationMinutes: room.maxDurationMinutes, photoUrls: [...room.photoUrls] }); floorInput.value = room.floor === null ? '' : String(room.floor); equipmentInput.value = room.equipment.join(', '); for (let i = 0; i < 7; i += 1) { const day = room.openingHours[String(i + 1)]; closedDays.value[i] = !day; if (day) { openHours.value[i] = day.open; closeHours.value[i] = day.close } } }
async function selectPhotos(event: Event) { const files = Array.from((event.target as HTMLInputElement).files ?? []); if (!files.length) return; error.value = ''; try { form.photoUrls.push(...await uploadRoomPhotos(files)) } catch (reason) { error.value = reason instanceof Error ? reason.message : 'Les photos ne peuvent pas être ajoutées.' } }
async function submitRoom() { saving.value = true; error.value = ''; form.floor = floorInput.value === '' ? null : Number(floorInput.value); form.equipment = equipmentInput.value.split(',').map((part) => part.trim()).filter(Boolean); form.openingHours = Object.fromEntries(weekdayNames.map((_, index) => [String(index + 1), closedDays.value[index] ? null : { open: openHours.value[index], close: closeHours.value[index] }])); try { await saveRoom({ ...form, equipment: [...form.equipment], photoUrls: [...form.photoUrls] }, editingId.value || undefined); notice.value = editingId.value ? 'La salle a été modifiée.' : 'La salle a été ajoutée.'; formOpen.value = false; await loadRooms() } catch (reason) { error.value = reason instanceof Error ? reason.message : 'La salle ne peut pas être enregistrée.' } finally { saving.value = false } }
async function setActive(room: ManagedRoom, active: boolean) { error.value = ''; try { await setRoomActive(room.id, active); notice.value = active ? 'La salle a été réactivée.' : 'La salle a été désactivée.'; await loadRooms() } catch (reason) { error.value = reason instanceof Error ? reason.message : 'L’état de la salle ne peut pas être modifié.' } }
async function toggleClosure(room: ManagedRoom) { closureRoomId.value = closureRoomId.value === room.id ? '' : room.id; closureStart.value = ''; closureEnd.value = ''; closureReason.value = ''; if (closureRoomId.value) { closureLoading.value = true; try { closures.value = await listRoomClosures(room.id) } catch (reason) { error.value = reason instanceof Error ? reason.message : 'Les fermetures ne peuvent pas être chargées.' } finally { closureLoading.value = false } } }
async function submitClosure(room: ManagedRoom) { error.value = ''; try { await addRoomClosure(room.id, closureStart.value, closureEnd.value, closureReason.value); notice.value = 'La fermeture a été enregistrée.'; closures.value = await listRoomClosures(room.id); await loadRooms() } catch (reason) { error.value = reason instanceof Error ? reason.message : 'La fermeture ne peut pas être enregistrée.' } }
async function removeClosure(room: ManagedRoom, closureId: string) { error.value = ''; try { await deleteRoomClosure(room.id, closureId); closures.value = closures.value.filter((closure) => closure.id !== closureId); notice.value = 'La fermeture a été supprimée.'; await loadRooms() } catch (reason) { error.value = reason instanceof Error ? reason.message : 'La fermeture ne peut pas être supprimée.' } }
function formatDate(value: string) { return new Intl.DateTimeFormat('fr-FR').format(new Date(value)) }
async function importCsv(event: Event) { const input = event.target as HTMLInputElement; const file = input.files?.[0]; if (!file) return; error.value = ''; report.value = null; try { report.value = await importRoomsCsv(file); notice.value = 'L’import est terminé.'; await loadRooms() } catch (reason) { error.value = reason instanceof Error ? reason.message : 'Le fichier ne peut pas être importé.' } finally { input.value = '' } }
onMounted(() => { void loadRooms() })
</script>

<style scoped>
.admin-page {
  --page-bg: var(--cream, #f4f6ec);
  --admin-surface: #fbf9f4;
  --admin-text: var(--green, #173b32);
  --admin-muted: #686b61;
  --admin-border: #e6e2d8;
  display: flex;
  min-height: 100vh;
  background: var(--page-bg);
  color: var(--admin-text);
}

.admin-content {
  flex: 1;
  width: min(1240px, calc(100% - 40px));
  min-width: 0;
  margin: 0 auto;
  padding: 48px 0 72px;
}

.admin-header {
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
  max-width: 650px;
  margin: 14px 0 0;
  color: var(--admin-muted);
}

.primary,
.toolbar a,
.toolbar label,
.actions button,
.form-actions button,
.closure-form button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 42px;
  padding: 9px 16px;
  border: 1px solid var(--green, #173b32);
  border-radius: 10px;
  background: transparent;
  color: var(--admin-text);
  font: inherit;
  font-weight: 600;
  text-align: center;
  text-decoration: none;
  cursor: pointer;
  transition: background 160ms ease, color 160ms ease, transform 160ms ease;
}

.primary,
.primary:hover {
  background: var(--green, #173b32);
  color: var(--cream, #f8f6ed);
}

.primary:hover,
.toolbar a:hover,
.actions button:hover,
.form-actions button:hover {
  transform: translateY(-1px);
}

.import-panel,
.editor,
.room-card,
.report,
.notice {
  border: 1px solid var(--admin-border);
  border-radius: 18px;
  background: var(--admin-surface);
  box-shadow: 0 12px 30px rgb(0 0 0 / 7%);
}

.import-panel {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  margin-bottom: 26px;
  padding: 18px;
}

.import-panel h2,
.editor h2 {
  margin: 0;
  font-size: 1.35rem;
}

.import-panel p {
  margin: 6px 0 0;
  color: var(--admin-muted);
}

.toolbar,
.actions,
.form-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 9px;
}

.file-label {
  position: relative;
  overflow: hidden;
}

.file-label input {
  position: absolute;
  inset: 0;
  width: 100%;
  opacity: 0;
  cursor: pointer;
}

.notice,
.report {
  margin: 14px 0;
  padding: 14px 17px;
}

.notice {
  border-color: #a7d6ad;
  background: #edf8ee;
  color: #216b2c;
  font-weight: 600;
}

.notice.error {
  border-color: #e7b1ab;
  background: #fff2f0;
  color: #a2362d;
}

.report h2 {
  margin-bottom: 7px;
  font-size: 1.2rem;
}

.report p {
  margin-bottom: 6px;
}

.report ul {
  margin-bottom: 0;
  padding-left: 20px;
}

.editor {
  margin: 20px 0;
  padding: 22px;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  margin-top: 18px;
}

.form-grid label,
.photo-picker,
.closure-form label {
  display: grid;
  gap: 6px;
  color: var(--admin-text);
  font-size: 0.88rem;
  font-weight: 600;
}

.form-grid input,
.day-hours input[type='time'],
.photo-picker input,
.closure-form input {
  width: 100%;
  min-height: 42px;
  padding: 8px 11px;
  border: 1px solid var(--admin-border);
  border-radius: 9px;
  background: var(--page-bg);
  color: var(--admin-text);
  font: inherit;
}

.form-grid .check {
  display: flex;
  align-items: center;
  gap: 9px;
}

.form-grid .check input,
.day-hours > input[type='checkbox'] {
  width: 18px;
  min-height: 18px;
  accent-color: var(--green, #173b32);
}

.hours {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 9px 16px;
  margin: 18px 0;
  padding: 14px;
  border: 1px solid var(--admin-border);
  border-radius: 12px;
}

.hours legend {
  padding: 0 6px;
  font-weight: 700;
}

.day-hours {
  display: grid;
  grid-template-columns: 18px minmax(65px, 1fr) minmax(82px, 1fr) 14px minmax(82px, 1fr);
  align-items: center;
  gap: 7px;
  font-size: 0.83rem;
}

.day-hours input[type='time'] {
  min-width: 0;
  padding-inline: 7px;
}

.muted {
  color: var(--admin-muted);
}

.photo-picker {
  margin-top: 14px;
}

.photo-list {
  display: flex;
  gap: 9px;
  margin-top: 12px;
  overflow-x: auto;
}

.photo-list img {
  width: 96px;
  height: 72px;
  flex: 0 0 auto;
  border: 1px solid var(--admin-border);
  border-radius: 9px;
  object-fit: cover;
}

.form-actions {
  margin-top: 18px;
}

.room-list {
  display: grid;
  gap: 14px;
}

.room-card {
  display: flex;
  gap: 18px;
  padding: 18px;
}

.room-card.inactive {
  border-color: #d5b65e;
}

.room-photo {
  width: 148px;
  min-height: 112px;
  max-height: 150px;
  flex: 0 0 auto;
  border-radius: 11px;
  object-fit: cover;
}

.room-info {
  flex: 1;
  min-width: 0;
}

.title-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 9px;
}

.title-line h2 {
  margin: 0;
  font-size: 1.45rem;
}

.room-info > p {
  margin: 8px 0;
  color: var(--admin-muted);
}

.badge {
  display: inline-flex;
  align-items: center;
  padding: 5px 10px;
  border-radius: 10px;
  background: #fae8e6;
  color: #9b3028;
  font-size: 0.78rem;
  font-weight: 700;
}

.badge.active {
  background: #e5f4e7;
  color: #216b2c;
}

.warning {
  color: #8a5a00 !important;
  font-weight: 700;
}

.actions {
  margin-top: 12px;
}

.actions .danger {
  border-color: #a2362d;
  color: #a2362d;
}

.closure-panel {
  margin-top: 16px;
  padding: 16px;
  border: 1px solid var(--admin-border);
  border-radius: 12px;
  background: var(--page-bg);
}

.closure-panel h3,
.closure-form h4 {
  margin-bottom: 10px;
}

.closure-list {
  display: grid;
  gap: 8px;
  padding-left: 20px;
}

.closure-list li {
  padding-left: 2px;
}

.closure-list button {
  margin-left: 8px;
  padding: 3px 8px;
  border: 0;
  background: transparent;
  color: #a2362d;
  font: inherit;
  font-weight: 600;
  text-decoration: underline;
  cursor: pointer;
}

.closure-form {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  align-items: end;
  gap: 10px;
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px solid var(--admin-border);
}

.closure-form h4 {
  grid-column: 1 / -1;
  margin: 0;
}

.state-message {
  display: grid;
  min-height: 120px;
  place-items: center;
  margin: 0;
  padding: 28px;
  border: 1px solid var(--admin-border);
  border-radius: 18px;
  background: var(--admin-surface);
  color: var(--admin-muted);
  text-align: center;
}

@media (prefers-color-scheme: dark) {
  .admin-page {
    --page-bg: #111b18;
    --admin-surface: #1c2924;
    --admin-text: #edf2e9;
    --admin-muted: #bac4b8;
    --admin-border: #39453d;
  }

  .notice {
    border-color: #386646;
    background: #17291d;
    color: #b2dfba;
  }

  .notice.error {
    border-color: #75443f;
    background: #2a1c1b;
    color: #ffc2ba;
  }

  .primary,
  .primary:hover {
    background: #d9b84f;
    color: #173b32;
  }
}

@media (max-width: 1024px) {
  .admin-page {
    display: block;
  }
}

@media (max-width: 760px) {
  .admin-content {
    width: calc(100% - 28px);
    padding: 28px 0 48px;
  }

  .admin-header {
    display: block;
  }

  .add-room {
    margin-top: 17px;
  }

  .import-panel {
    display: block;
    padding: 16px;
  }

  .toolbar {
    margin-top: 14px;
  }

  .hours,
  .form-grid,
  .closure-form {
    grid-template-columns: minmax(0, 1fr);
  }

  .room-card {
    display: block;
    padding: 15px;
  }

  .room-photo {
    width: 100%;
    height: 170px;
    margin-bottom: 13px;
  }

  .day-hours {
    grid-template-columns: 18px minmax(60px, 1fr) minmax(78px, 1fr) 12px minmax(78px, 1fr);
    font-size: 0.78rem;
  }

  .toolbar > * {
    flex: 1 1 100%;
  }
}
</style>
