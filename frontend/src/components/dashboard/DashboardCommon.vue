<template>
  <section class="dashboard-grid">
    <article class="dash-card dash-card--wide">
      <h2>Prochaine réservation</h2>
      <template v-if="model.nextBooking">
        <p><strong>{{ model.nextBooking.roomName }}</strong> · {{ model.nextBooking.building }}</p>
        <p>{{ date(model.nextBooking.debut) }} · {{ time(model.nextBooking.debut) }} – {{ time(model.nextBooking.fin) }}</p>
        <RouterLink :to="`/bookings/me`">Voir mes réservations</RouterLink>
      </template>
      <template v-else><p>Aucune réservation à venir.</p><RouterLink to="/bookings/new">Faire une demande</RouterLink></template>
    </article>
    <article class="dash-card"><h2>Mes demandes</h2><dl><div><dt>En attente</dt><dd>{{ model.counters.pending }}</dd></div><div><dt>Approuvées à venir</dt><dd>{{ model.counters.upcomingApproved }}</dd></div><div><dt>Refusées</dt><dd>{{ model.counters.refused }}</dd></div></dl><RouterLink to="/bookings/me">Voir mes demandes</RouterLink></article>
    <article class="dash-card"><h2>Mes salles favorites</h2><ul v-if="model.favorites.length"><li v-for="room in model.favorites" :key="room.id"><RouterLink :to="`/rooms/${room.id}/calendar`">{{ room.name }} · {{ room.building }}</RouterLink> <RouterLink :to="`/bookings/new?roomId=${room.id}`">Faire une demande</RouterLink></li></ul><p v-else>Aucune salle favorite pour le moment.</p><RouterLink to="/rooms">Voir les salles</RouterLink></article>
    <article class="dash-card dash-card--wide"><h2>Dernières décisions</h2><ul v-if="model.decisions.length" class="decision-list"><li v-for="decision in model.decisions" :key="decision.id"><span class="status-badge" :class="decision.statut === 'APPROUVEE' ? 'status-badge--approved' : 'status-badge--refused'">{{ decision.statut === 'APPROUVEE' ? 'Approuvée' : 'Refusée' }}</span><strong>{{ decision.roomName }}</strong><span v-if="decision.isNew" class="new-badge">Nouveau</span><span v-if="decision.motifRefus">{{ decision.motifRefus }}</span></li></ul><p v-else>Aucune décision récente.</p></article>
  </section>
  <nav class="dash-shortcuts" aria-label="Raccourcis"><RouterLink to="/rooms">Voir les salles</RouterLink><RouterLink to="/bookings/new">Nouvelle demande</RouterLink><RouterLink to="/bookings/me">Mes demandes et mes réservations</RouterLink></nav>
</template>
<script setup lang="ts">
import type { DashboardData } from '../../services/dashboard'
defineProps<{ model: DashboardData }>()
const date = (value: string) => new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: import.meta.env.VITE_CAMPUS_TIMEZONE || 'Africa/Casablanca' }).format(new Date(value))
const time = (value: string) => new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: import.meta.env.VITE_CAMPUS_TIMEZONE || 'Africa/Casablanca' }).format(new Date(value))
</script>
<style scoped>
.dashboard-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}.dash-card{min-width:0;padding:22px;border:1px solid var(--gold);border-radius:18px;background:var(--cream);color:var(--green)}.dash-card--wide{grid-column:span 2}.dash-card h2{margin:0 0 16px;font-size:25px}.dash-card p{overflow-wrap:anywhere}.dash-card a,.dash-shortcuts a{color:var(--green);text-decoration:underline;text-underline-offset:3px}.dash-card dl{display:grid;gap:8px}.dash-card dl div{display:flex;justify-content:space-between;gap:10px}.dash-card dd{margin:0;font-weight:700}.dash-card ul{padding-left:20px}.dash-card li{margin:9px 0}.decision-list li{display:flex;flex-wrap:wrap;align-items:center;gap:10px}.status-badge,.new-badge{padding:3px 9px;border-radius:99px;background:#e8eddf;font-size:12px}.status-badge--refused{background:#f7e6e2}.new-badge{background:var(--yellow);font-weight:600}.dash-shortcuts{display:flex;flex-wrap:wrap;gap:12px;margin-top:18px}.dash-shortcuts a{padding:12px 16px;border:1px solid var(--gold);border-radius:999px}@media(max-width:600px){.dashboard-grid{grid-template-columns:minmax(0,1fr)}.dash-card--wide{grid-column:auto}.dash-card{padding:18px}.dash-shortcuts{display:grid}.dash-shortcuts a{text-align:center}}
@media(prefers-color-scheme:dark){.dash-card{background:#1c2923}.status-badge{background:#314238}.status-badge--refused{background:#593a37}.dash-shortcuts a{color:#edf2e8}}
</style>
