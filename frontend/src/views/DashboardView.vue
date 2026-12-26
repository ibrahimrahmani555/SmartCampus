<template>
  <div class="dashboard-page">
    <AppSidebar />
    <main class="dashboard-content">
      <header class="dashboard-heading"><div><p class="eyebrow">Votre espace SmartCampus</p><h1>Bonjour {{ model?.name || 'et bienvenue' }}</h1></div><button class="refresh-button" type="button" :disabled="loading" @click="load">Actualiser</button></header>
      <section v-if="loading" class="skeleton-grid" aria-label="Chargement du tableau de bord" role="status"><div v-for="n in 4" :key="n" class="skeleton-card"></div></section>
      <section v-else-if="error" class="error-card" role="alert"><p>{{ error }}</p><button class="refresh-button" type="button" @click="load">Réessayer</button></section>
      <template v-else-if="model">
        <StudentDashboard v-if="model.role === 'student'" :model="model" />
        <StaffDashboard v-else-if="model.role === 'staff'" :model="model" />
        <AdminDashboard v-else-if="model.data" :data="model.data" />
      </template>
    </main>
  </div>
</template>
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import AppSidebar from '../components/AppSidebar.vue'
import AdminDashboard from '../components/dashboard/AdminDashboard.vue'
import StaffDashboard from '../components/dashboard/StaffDashboard.vue'
import StudentDashboard from '../components/dashboard/StudentDashboard.vue'
import { getDashboard, type DashboardData } from '../services/dashboard'
const model = ref<(DashboardData & { role: 'student' | 'staff' | 'admin' }) | null>(null)
const loading = ref(true)
const error = ref('')
async function load() {
  loading.value = true; error.value = ''
  try { model.value = await getDashboard() } catch (cause) {
    if ((cause as { status?: number }).status === 401) { window.location.assign('/login'); return }
    error.value = 'Votre tableau de bord ne peut pas être chargé pour le moment.'
  } finally { loading.value = false }
}
onMounted(() => { void load() })
</script>
<style scoped>
.dashboard-page{display:flex;min-height:100vh;background:var(--cream)}.dashboard-content{width:min(1100px,100%);min-width:0;margin:0 auto;padding:48px 28px 60px;color:var(--green)}.dashboard-heading{display:flex;align-items:center;justify-content:space-between;gap:18px;margin-bottom:26px}.dashboard-heading h1{margin:12px 0 0;font-size:clamp(34px,5vw,54px);overflow-wrap:anywhere}.refresh-button{min-height:44px;padding:0 18px;border:1px solid var(--gold);border-radius:999px;background:var(--green);color:var(--cream);cursor:pointer}.refresh-button:disabled{opacity:.6}.skeleton-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}.skeleton-card{height:180px;border-radius:18px;background:linear-gradient(100deg,#e8eadf 20%,#f6f7f0 40%,#e8eadf 60%);background-size:200% 100%;animation:shimmer 1.4s infinite}.error-card{padding:24px;border:1px solid var(--busy);border-radius:16px}.error-card p{margin-bottom:14px}@keyframes shimmer{to{background-position:-200% 0}}@media(max-width:760px){.dashboard-page{display:block}.dashboard-content{padding:28px 20px 45px}}@media(max-width:420px){.dashboard-heading{align-items:flex-start;flex-direction:column}.skeleton-grid{grid-template-columns:1fr}.skeleton-card{height:145px}}
@media(prefers-color-scheme:dark){.dashboard-page{--cream:#121b17;--green:#edf2e8;--gold:#66745f;--yellow:#c9b458;--text:#edf2e8;--busy:#ff9a91;background:#121b17;color:#edf2e8}.refresh-button{background:#c9b458;color:#17231d}.skeleton-card{background:linear-gradient(100deg,#1c2923 20%,#2a3930 40%,#1c2923 60%);background-size:200% 100%}}
</style>
