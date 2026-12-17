<script setup lang="ts">
import { computed } from 'vue';
import { RouterView, useRoute, useRouter } from 'vue-router';

import AppFooter from '@/components/layout/AppFooter.vue';
import AppHeader from '@/components/layout/AppHeader.vue';
import { session } from '@/stores/session';
import { initialsOf } from '@/utils/groups';

const route = useRoute();
const router = useRouter();

const initials = computed(() => (session.state.me ? initialsOf(session.state.me.displayName) : ''));

async function signOut() {
  try {
    await session.signOut();
  } finally {
    await router.push({ name: 'login' });
  }
}
</script>

<template>
  <div class="app">
    <AppHeader
      v-if="!route.meta.hideAppChrome"
      :initials="initials"
      :photo-url="session.state.me?.photoUrl ?? null"
      :notification-recipient-id="session.state.me?.id"
      :show-moderation="session.state.me?.isPlatformAdmin ?? false"
      @sign-out="signOut"
    />
    <RouterView class="app-main" />
    <AppFooter v-if="!route.meta.hideAppChrome" />
  </div>
</template>

<style scoped>
.app {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
}

.app-main {
  flex: 1;
}
</style>
