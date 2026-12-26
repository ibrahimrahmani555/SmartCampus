<template><DashboardCommon :model="model" /></template>
<script setup lang="ts">import DashboardCommon from './DashboardCommon.vue'; import type { DashboardData } from '../../services/dashboard'; defineProps<{ model: DashboardData }>()</script>
