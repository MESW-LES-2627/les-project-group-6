import { createRouter, createWebHistory, type Router } from 'vue-router';
import { hasSeenWelcome } from '@/services/onboarding';
import { session as defaultSession, type Session } from '@/stores/session';
import HomeView from '../views/HomeView.vue';
import LoginView from '../views/LoginView.vue';
import NotFoundView from '../views/NotFoundView.vue';

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      redirect: '/home',
    },
    // F-ONB-01: the welcome story, shown once to a first-time visitor who opens the site.
    {
      path: '/welcome',
      name: 'welcome',
      component: () => import('../views/WelcomeView.vue'),
      meta: { hideAppChrome: true, public: true },
    },
    {
      path: '/login',
      name: 'login',
      component: LoginView,
      meta: { hideAppChrome: true, public: true },
    },
    ...['forgot-password', 'reset-password'].map((name) => ({
      path: `/${name}`,
      name,
      component: () => import('../views/PasswordRecoveryView.vue'),
      meta: { hideAppChrome: true, public: true, recovery: true },
    })),
    {
      path: '/complete-profile',
      name: 'complete-profile',
      component: () => import('../views/CompleteProfileView.vue'),
      meta: { hideAppChrome: true },
    },
    {
      path: '/home',
      name: 'home',
      component: HomeView,
    },
    {
      path: '/library',
      name: 'library',
      component: () => import('../views/LibraryView.vue'),
    },
    {
      path: '/library/:bookId',
      name: 'book-detail',
      component: () => import('../views/BookDetailView.vue'),
      props: true,
    },
    {
      path: '/session/:bookId',
      name: 'active-session',
      component: () => import('../views/ActiveSessionView.vue'),
      props: true,
    },
    {
      path: '/groups',
      name: 'groups',
      component: () => import('../views/GroupsView.vue'),
    },
    // Declared before `:groupId` so "new" is not read as a group id
    {
      path: '/groups/new',
      name: 'group-create',
      component: () => import('../views/CreateGroupView.vue'),
    },
    {
      path: '/groups/:groupId',
      name: 'group-detail',
      component: () => import('../views/GroupDetailView.vue'),
      props: true,
    },
    {
      path: '/explore',
      name: 'explore',
      component: () => import('../views/ExploreView.vue'),
    },
    {
      path: '/profile',
      name: 'profile',
      component: () => import('../views/ProfileView.vue'),
    },
    // F-RET-01: the months that are over, and each month told as a story (no app chrome).
    {
      path: '/profile/recaps',
      name: 'recaps',
      component: () => import('../views/RecapsView.vue'),
    },
    {
      path: '/profile/recaps/:period',
      name: 'recap',
      component: () => import('../views/RecapView.vue'),
      props: true,
      meta: { hideAppChrome: true },
    },
    {
      // #285: display name, time zone, profile visibility and password.
      path: '/settings',
      name: 'settings',
      component: () => import('../views/SettingsView.vue'),
    },
    {
      // #287: who can see each part of the profile.
      path: '/privacy',
      name: 'privacy',
      component: () => import('../views/PrivacyView.vue'),
    },
    {
      path: '/users/:username',
      name: 'user-profile',
      component: () => import('../views/UserView.vue'),
      props: true,
    },
    {
      path: '/admin/moderation',
      name: 'moderation',
      component: () => import('../views/ModerationView.vue'),
      // #180: only platform admins; the API refuses everyone else as well.
      meta: { platformAdmin: true },
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: NotFoundView,
    },
  ],
});

/**
 * F-AUTH-01/02: login and recovery are public; private pages require a profile.
 * Active recovery is resolved before ordinary authentication/profile redirects.
 * F-ONB-01: a visitor who opens the site at `/` for the first time sees the welcome story
 * first; deep links (login, private pages, email links) are never held up by it.
 */
export function installAuthGuard(
  target: Router,
  session: Session = defaultSession,
  seenWelcome: () => boolean = hasSeenWelcome,
): void {
  target.beforeEach(async (to) => {
    if (to.meta.recovery) return true;
    if (await session.isRecovering()) return { name: 'reset-password' };
    const status = await session.ensure();
    if (status === 'ready') {
      if (to.name === 'login' || to.name === 'complete-profile' || to.name === 'welcome') {
        return { name: 'home' };
      }
      if (to.meta.platformAdmin && !session.state.me?.isPlatformAdmin) return { name: 'home' };
      return true;
    }
    if (status === 'profile-required') {
      return to.name === 'complete-profile' ? true : { name: 'complete-profile' };
    }
    // `/` redirects to `/home` before the guard runs, so the root shows up as redirectedFrom.
    // A guard redirect keeps that redirectedFrom, hence the check against `welcome` itself.
    const openedRoot = to.fullPath === '/' || to.redirectedFrom?.fullPath === '/';
    if (openedRoot && to.name !== 'welcome' && !seenWelcome()) return { name: 'welcome' };
    if (to.meta.public) return true;
    const redirect =
      to.fullPath === '/' || to.name === 'complete-profile' ? undefined : to.fullPath;
    return { name: 'login', query: redirect ? { redirect } : {} };
  });
}

installAuthGuard(router);

export default router;
