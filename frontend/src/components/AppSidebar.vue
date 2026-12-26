<template>
  <aside class="sidebar" :class="{ 'sidebar--open': menuOpen }" aria-label="Navigation principale">
    <RouterLink class="sidebar__brand" to="/" aria-label="SmartCampus, accueil">
      <img src="../assets/images/logo.png" alt="" />
      <span>SmartCampus</span>
    </RouterLink>

    <button
      class="sidebar__menu-toggle"
      type="button"
      :aria-expanded="menuOpen"
      aria-controls="sidebar-menu"
      aria-label="Ouvrir le menu"
      @click="menuOpen = !menuOpen"
    >
      <span></span>
      <span></span>
      <span></span>
    </button>

    <div id="sidebar-menu" class="sidebar__menu">
    <nav class="sidebar__nav">
      <RouterLink class="sidebar__link" to="/dashboard">
        <span aria-hidden="true">⌂</span>
        Tableau de bord
      </RouterLink>
      <RouterLink class="sidebar__link" to="/rooms">
        <span aria-hidden="true">□</span>
        Salles
      </RouterLink>
      <RouterLink class="sidebar__link" to="/bookings/me">
        <span aria-hidden="true">▤</span>
        Mes demandes et mes réservations
      </RouterLink>
      <RouterLink v-if="auth.can('bookings:series')" class="sidebar__link" to="/bookings/series/new">
        <span aria-hidden="true">↻</span>
        Réservation hebdomadaire
      </RouterLink>
      <RouterLink v-if="auth.can('requests:read')" class="sidebar__link" to="/admin/requests">
        <span aria-hidden="true">▣</span>
        Demandes en attente
        <span v-if="pendingRequestCount !== null" class="sidebar__badge" :aria-label="`${pendingRequestCount} demandes en attente`">
          {{ pendingRequestCount > 99 ? '99+' : pendingRequestCount }}
        </span>
        <span v-else-if="countUnavailable" class="sidebar__badge sidebar__badge--error" aria-label="Nombre indisponible">
          !
        </span>
      </RouterLink>
      <RouterLink v-if="auth.can('requests:read')" class="sidebar__link" to="/admin/requests/traitees">
        <span aria-hidden="true">✓</span>
        Demandes traitées
      </RouterLink>
      <RouterLink v-if="auth.can('rooms:manage')" class="sidebar__link" to="/admin/rooms">
        <span aria-hidden="true">▦</span>
        Gestion des salles
      </RouterLink>
      <RouterLink v-if="auth.can('requests:read')" class="sidebar__link" to="/admin/journal-securite">
        <span aria-hidden="true">⌕</span>
        Journal de sécurité
      </RouterLink>
      <RouterLink v-if="auth.can('users:manage')" class="sidebar__link" to="/admin/users">
        <span aria-hidden="true">♙</span>
        Gestion des comptes
      </RouterLink>
    </nav>
    <p v-if="countUnavailable && auth.can('requests:read')" class="sidebar__count-error" role="status">
      Le nombre de demandes en attente est indisponible.
    </p>

    <button class="sidebar__logout" type="button" @click="signOut">
      Déconnexion
    </button>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuth } from '../composables/useAuth'
import {
  getPendingRequestCount,
  PENDING_REQUESTS_UPDATED_EVENT,
} from '../services/adminRequests'
import { logout } from '../services/auth'

const router = useRouter()
const auth = useAuth()
const menuOpen = ref(false)
const pendingRequestCount = ref<number | null>(null)
const countUnavailable = ref(false)

async function refreshPendingRequestCount() {
  try {
    pendingRequestCount.value = await getPendingRequestCount()
    countUnavailable.value = false
  } catch {
    pendingRequestCount.value = null
    countUnavailable.value = true
  }
}

async function signOut() {
  try {
    await logout()
  } finally {
    await router.push('/login')
  }
}

onMounted(() => {
  if (!auth.can('requests:read')) return
  window.addEventListener(PENDING_REQUESTS_UPDATED_EVENT, refreshPendingRequestCount)
  void refreshPendingRequestCount()
})

onBeforeUnmount(() => {
  window.removeEventListener(PENDING_REQUESTS_UPDATED_EVENT, refreshPendingRequestCount)
})
</script>

<style scoped>
.sidebar {
  position: sticky;
  top: 0;
  display: flex;
  flex-direction: column;
  width: 230px;
  height: 100vh;
  max-height: 100vh;
  flex-shrink: 0;
  padding: 26px 14px;
  background: var(--green, #173b32);
  color: var(--cream, #f8f6ed);
  overflow-y: auto;
}

.sidebar__brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 0 8px 28px;
  color: inherit;
  font-family: var(--font-display, inherit);
  font-size: 1.05rem;
  font-weight: 700;
}

.sidebar__brand img {
  flex-shrink: 0;
  width: 38px;
  height: 38px;
  object-fit: contain;
}

.sidebar__menu-toggle {
  display: none;
  justify-self: end;
  width: 44px;
  height: 40px;
  padding: 8px;
  border: 1px solid var(--yellow, #d9b84f);
  border-radius: 10px;
  background: transparent;
  cursor: pointer;
}

.sidebar__menu-toggle span {
  display: block;
  height: 2px;
  margin: 4px 0;
  background: var(--yellow, #d9b84f);
}

.sidebar__menu {
  display: contents;
}

.sidebar__nav {
  display: grid;
  gap: 5px;
}

.sidebar__link {
  display: flex;
  align-items: center;
  gap: 9px;
  min-height: 40px;
  padding: 9px 10px;
  border-radius: 10px;
  color: var(--cream, #f8f6ed);
  font-size: 0.8rem;
  line-height: 1.35;
}

.sidebar__link span {
  width: 16px;
  flex: 0 0 16px;
  color: var(--yellow, #d9b84f);
  font-size: 0.98rem;
  text-align: center;
}

.sidebar__badge {
  display: inline-flex;
  min-width: 22px;
  height: 19px;
  align-items: center;
  justify-content: center;
  margin-inline-start: auto;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--yellow, #d9b84f);
  color: var(--green, #173b32);
  font-size: 0.66rem;
  font-weight: 700;
}

.sidebar__link .sidebar__badge {
  width: auto;
  color: var(--green, #173b32);
}

.sidebar__link.router-link-active .sidebar__badge {
  background: var(--green, #173b32);
  color: var(--yellow, #d9b84f);
}

.sidebar__badge--error {
  background: #b42318;
  color: #fff;
}

.sidebar__count-error {
  margin: 8px 4px;
  color: #ffd1cc;
  font-size: 0.78rem;
}

.sidebar__link.router-link-active {
  background: var(--yellow, #d9b84f);
  color: var(--green, #173b32);
}

.sidebar__link.router-link-active span {
  color: inherit;
}

.sidebar__logout {
  margin-top: auto;
  padding: 12px 14px;
  border: 1px solid var(--yellow, #d9b84f);
  border-radius: 12px;
  background: transparent;
  color: var(--cream, #f8f6ed);
  cursor: pointer;
  font: inherit;
  text-align: left;
}

.sidebar__logout:hover,
.sidebar__logout:focus-visible {
  background: var(--yellow, #d9b84f);
  color: var(--green, #173b32);
}

@media (max-width: 1024px) and (min-width: 761px) {
  .sidebar {
    width: 190px;
    padding: 20px 10px;
  }

  .sidebar__brand {
    padding: 0 6px 24px;
    font-size: 0.95rem;
  }

  .sidebar__link,
  .sidebar__logout {
    padding: 9px 8px;
    font-size: 0.74rem;
  }
}

@media (max-width: 1024px) {
  .sidebar {
    position: static;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    width: 100%;
    height: auto;
    max-height: none;
    padding: 14px;
  }

  .sidebar__menu-toggle {
    display: block;
    grid-column: 2;
    grid-row: 1;
    align-self: center;
  }

  .sidebar__menu {
    display: none;
    grid-column: 1 / -1;
    flex-basis: 100%;
    padding-top: 14px;
  }

  .sidebar--open .sidebar__menu {
    display: block;
  }

  .sidebar__brand {
    padding: 0 6px;
    margin-right: auto;
    justify-content: flex-start;
  }

  .sidebar__nav {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 5px;
  }

  .sidebar__link {
    justify-content: flex-start;
    padding: 8px 9px;
    font-size: 0.74rem;
  }

  .sidebar__logout {
    width: 100%;
    margin-top: 10px;
    white-space: nowrap;
    text-align: center;
  }
}

@media (max-width: 600px) {
  .sidebar {
    padding: 12px 10px;
  }

  .sidebar__brand {
    padding-inline: 2px;
    font-size: 0.95rem;
  }

  .sidebar__brand img {
    width: 32px;
    height: 32px;
  }

  .sidebar__link {
    gap: 7px;
    font-size: 0.72rem;
  }
}

@media (max-width: 400px) {
  .sidebar__nav {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
