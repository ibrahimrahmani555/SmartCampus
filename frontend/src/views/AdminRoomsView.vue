<template>
  <main class="admin-page">
    <AppSidebar />
    <section class="content">
      <p class="eyebrow">Administration</p>
      <h1>Gestion des salles</h1>
      <p class="intro">Ajoutez des salles, modifiez leurs informations et organisez leurs périodes de fermeture.</p>

      <div class="toolbar">
        <button class="primary" type="button" @click="openCreate">Ajouter une salle</button>
        <a class="button-link" href="/api/admin/rooms/csv/template" download="modele-salles.csv">Télécharger le modèle CSV</a>
        <label class="button-link file-label">Importer un CSV<input type="file" accept=".csv,text/csv" @change="importCsv" /></label>
      </div>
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

      <p v-if="loading" class="state">Chargement des salles…</p>
      <p v-else-if="rooms.length === 0" class="state">Aucune salle enregistrée.</p>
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
.admin-page{display:flex;min-height:100vh;background:var(--cream,#f4f3ee);color:var(--green,#173b32)}.content{flex:1;min-width:0;width:min(1160px,calc(100% - 40px));margin:0 auto;padding:42px 24px 64px}.eyebrow{color:var(--gold,#ad8b3a);font-size:.75rem;font-weight:700;letter-spacing:.14em;text-transform:uppercase}h1{margin:0;font-size:clamp(2rem,5vw,3.7rem)}.intro{color:var(--text-muted,#686b61)}.toolbar,.actions,.form-actions{display:flex;flex-wrap:wrap;gap:10px;margin:24px 0}.toolbar button,.toolbar a,.actions button,.form-actions button,.closure-form button{display:inline-flex;align-items:center;justify-content:center;min-height:42px;padding:9px 14px;border:1px solid var(--green,#173b32);border-radius:9px;background:transparent;color:inherit;font:inherit;text-decoration:none;cursor:pointer}.primary{background:var(--green,#173b32)!important;color:var(--cream,#f8f6ed)!important}.danger{border-color:#a2362d!important;color:#a2362d!important}.file-label{position:relative;overflow:hidden}.file-label input{position:absolute;inset:0;opacity:0;cursor:pointer}.notice,.report,.editor,.room-card{padding:18px;border:1px solid var(--border,#dedecf);border-radius:16px;background:var(--surface,#fffdf7)}.error{color:#a2362d;border-color:#a2362d}.report{margin:16px 0}.report li{margin:5px 0}.editor{margin:24px 0}.form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.form-grid label,.photo-picker,.closure-form label{display:grid;gap:6px;font-size:.88rem;font-weight:650}.form-grid input,.day-hours input[type=time],.photo-picker input,.closure-form input{width:100%;min-height:40px;padding:8px 10px;border:1px solid var(--border,#dedecf);border-radius:8px;background:var(--cream,#f8f6ed);color:inherit;font:inherit}.form-grid .check{display:flex;align-items:center;gap:8px}.hours{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:18px 0;padding:14px;border:1px solid var(--border,#dedecf);border-radius:12px}.hours legend{font-weight:700}.day-hours{display:grid;grid-template-columns:18px minmax(70px,1fr) 20px minmax(80px,1fr) minmax(80px,1fr);align-items:center;gap:7px;font-size:.85rem}.muted{color:var(--text-muted,#686b61)}.photo-picker{margin-top:14px}.photo-list{display:flex;gap:8px;margin-top:12px;overflow:auto}.photo-list img{width:90px;height:70px;object-fit:cover;border-radius:8px}.room-list{display:grid;gap:14px}.room-card{display:flex;gap:18px}.room-card.inactive{border-color:#d0aa48}.room-photo{width:140px;min-height:110px;max-height:150px;object-fit:cover;border-radius:10px}.room-info{min-width:0;flex:1}.title-line{display:flex;align-items:center;flex-wrap:wrap;gap:10px}.title-line h2{margin:0}.room-info p{margin:8px 0;color:var(--text-muted,#686b61)}.badge{display:inline-flex;padding:5px 10px;border-radius:999px;background:#fae8e6;color:#9b3028;font-size:.8rem;font-weight:700}.badge.active{background:#e5f4e7;color:#216b2c}.warning{color:#8a5a00!important;font-weight:700}.closure-form{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-items:end;gap:10px;margin-top:18px;padding-top:15px;border-top:1px solid var(--border,#dedecf)}.closure-form h3{grid-column:1/-1;margin:0}.state{padding:24px;text-align:center;color:var(--text-muted,#686b61)}@media(prefers-color-scheme:dark){.admin-page{background:#111b18;color:#edf2e9;--surface:#1c2924;--border:#39453d;--cream:#111b18;--text-muted:#bac4b8}}@media(max-width:1024px){.admin-page{display:block}}@media(max-width:650px){.content{width:calc(100% - 28px);padding:26px 0 44px}.form-grid,.hours,.closure-form{grid-template-columns:1fr}.room-card{display:block}.room-photo{width:100%;height:170px}.day-hours{grid-template-columns:18px minmax(65px,1fr) 12px minmax(70px,1fr) minmax(70px,1fr);font-size:.78rem}.toolbar{display:grid;grid-template-columns:1fr}.toolbar>*{width:100%;box-sizing:border-box}.actions>*{flex:1 1 130px}}
</style>
