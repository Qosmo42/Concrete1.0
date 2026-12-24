<script setup lang="ts">
import { Link, usePage } from '@inertiajs/vue3';
import {
    BookOpen,
    CalendarDays,
    ClipboardList,
    FolderGit2,
    LayoutGrid,
    Megaphone,
    Settings,
    Trophy,
    UserRound,
} from '@lucide/vue';
import { computed } from 'vue';
import AppLogo from '@/components/AppLogo.vue';
import NavFooter from '@/components/NavFooter.vue';
import NavMain from '@/components/NavMain.vue';
import NavUser from '@/components/NavUser.vue';
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarHeader,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
} from '@/components/ui/sidebar';
import type { NavItem } from '@/types';

const page = usePage();
const dashboardHref = computed(() => page.props.auth.dashboardUrl ?? '/');
const mainNavItems = computed<NavItem[]>(() =>
    page.props.auth.user?.role === 'participant'
        ? [
              {
                  title: 'Dashboard',
                  href: dashboardHref.value,
                  icon: LayoutGrid,
              },
              {
                  title: 'Pendaftaran Saya',
                  href: '/registrations',
                  icon: ClipboardList,
              },
              {
                  title: 'Perlombaan',
                  href: '/participant/competitions',
                  icon: Trophy,
              },
              {
                  title: 'Jadwal Kegiatan',
                  href: '/participant/schedule',
                  icon: CalendarDays,
              },
              {
                  title: 'Pengumuman',
                  href: '/participant/announcements',
                  icon: Megaphone,
              },
              {
                  title: 'Profil',
                  href: '/participant/profile',
                  icon: UserRound,
              },
              {
                  title: 'Pengaturan',
                  href: '/settings/profile',
                  icon: Settings,
              },
          ]
        : [
              {
                  title: 'Dashboard',
                  href: dashboardHref.value,
                  icon: LayoutGrid,
              },
          ],
);

const footerNavItems = computed<NavItem[]>(() =>
    page.props.auth.user?.role === 'participant'
        ? []
        : [
              {
                  title: 'Repository',
                  href: 'https://github.com/laravel/vue-starter-kit',
                  icon: FolderGit2,
              },
              {
                  title: 'Documentation',
                  href: 'https://laravel.com/docs/starter-kits#vue',
                  icon: BookOpen,
              },
          ],
);
</script>

<template>
    <Sidebar collapsible="icon" variant="inset">
        <SidebarHeader>
            <SidebarMenu>
                <SidebarMenuItem>
                    <SidebarMenuButton size="lg" as-child>
                        <a :href="dashboardHref">
                            <AppLogo />
                        </a>
                    </SidebarMenuButton>
                </SidebarMenuItem>
            </SidebarMenu>
        </SidebarHeader>

        <SidebarContent>
            <NavMain :items="mainNavItems" />
        </SidebarContent>

        <SidebarFooter>
            <NavFooter :items="footerNavItems" />
            <NavUser />
        </SidebarFooter>
    </Sidebar>
    <slot />
</template>
