<template>
  <aside
    class="sidebar"
    :class="{ 'sidebar--open': menuOpen }"
    :lang="locale"
    :dir="locale === 'ar' ? 'rtl' : 'ltr'"
    :aria-label="text.navigation"
  >
    <RouterLink class="sidebar__brand" to="/" :aria-label="text.home">
      <img src="../assets/images/logo.png" alt="" />
      <span>SmartCampus</span>
    </RouterLink>

    <button
      class="sidebar__menu-toggle"
      type="button"
      :aria-expanded="menuOpen"
      aria-controls="sidebar-menu"
      :aria-label="text.openMenu"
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
        {{ text.dashboard }}
      </RouterLink>
      <RouterLink class="sidebar__link" to="/rooms">
        <span aria-hidden="true">□</span>
        {{ text.rooms }}
      </RouterLink>
      <RouterLink class="sidebar__link" to="/bookings/me">
        <span aria-hidden="true">▤</span>
        {{ text.bookings }}
      </RouterLink>
    </nav>

    <button class="sidebar__logout" type="button" @click="signOut">
      {{ text.logout }}
    </button>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { logout } from '../services/auth'

type SidebarLocale = 'fr' | 'ar' | 'en'
const props = withDefaults(defineProps<{ locale?: SidebarLocale }>(), { locale: 'fr' })
const labels = {
  fr: {
    navigation: 'Navigation principale',
    home: 'SmartCampus, accueil',
    openMenu: 'Ouvrir le menu',
    dashboard: 'Tableau de bord',
    rooms: 'Salles',
    bookings: 'Mes demandes et mes réservations',
    logout: 'Déconnexion',
  },
  ar: {
    navigation: 'التنقل الرئيسي',
    home: 'سمارت كامبس، الرئيسية',
    openMenu: 'فتح القائمة',
    dashboard: 'لوحة التحكم',
    rooms: 'القاعات',
    bookings: 'طلباتي وحجوزاتي',
    logout: 'تسجيل الخروج',
  },
  en: {
    navigation: 'Main navigation',
    home: 'SmartCampus, home',
    openMenu: 'Open menu',
    dashboard: 'Dashboard',
    rooms: 'Rooms',
    bookings: 'My requests and bookings',
    logout: 'Sign out',
  },
} satisfies Record<SidebarLocale, Record<string, string>>
const locale = computed(() => props.locale)
const text = computed(() => labels[locale.value])
const router = useRouter()
const menuOpen = ref(false)

async function signOut() {
  try {
    await logout()
  } finally {
    await router.push('/login')
  }
}
</script>

<style scoped>
.sidebar {
  position: sticky;
  top: 0;
  display: flex;
  flex-direction: column;
  width: 240px;
  height: 100vh;
  max-height: 100vh;
  flex-shrink: 0;
  padding: 28px 18px;
  background: var(--green, #173b32);
  color: var(--cream, #f8f6ed);
  overflow-y: auto;
}

.sidebar__brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 0 10px 32px;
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
  gap: 8px;
}

.sidebar__link {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 12px;
  color: var(--cream, #f8f6ed);
  font-size: 0.9rem;
}

.sidebar__link span {
  width: 18px;
  color: var(--yellow, #d9b84f);
  font-size: 1.1rem;
  text-align: center;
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
    width: 200px;
    padding: 22px 12px;
  }

  .sidebar__brand {
    padding: 0 6px 24px;
    font-size: 0.95rem;
  }

  .sidebar__link,
  .sidebar__logout {
    padding: 11px 10px;
    font-size: 0.82rem;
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
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
  }

  .sidebar__link {
    justify-content: center;
    padding: 10px 8px;
    font-size: 0.82rem;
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
    gap: 6px;
    font-size: 0.76rem;
  }
}
</style>
