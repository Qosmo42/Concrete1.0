import { SECTION_IDS } from '@/constants/landing'
import { PROJECTS } from '@/constants/projects'
import { projectPath, ROUTES } from '@/constants/routes'
import type { NavEntry, NavGroup } from '@/types/landing'

const homeSection = (id: string) => `${ROUTES.HOME}#${id}`

export const NAV_ENTRIES: NavEntry[] = [
  {
    label: 'Giải pháp',
    children: [
      { label: 'Nhà hàng', href: homeSection(SECTION_IDS.MODELS) },
      { label: 'Quán nhậu', href: homeSection(SECTION_IDS.MODELS) },
      { label: 'Quán cà phê', href: homeSection(SECTION_IDS.MODELS) },
      { label: 'Cửa hàng bán lẻ', href: homeSection(SECTION_IDS.MODELS) },
    ],
  },
  { label: 'Tính năng', href: homeSection(SECTION_IDS.FEATURES) },
  { label: 'Quy trình', href: homeSection(SECTION_IDS.PROCESS) },
  {
    label: 'Dự án',
    activePrefix: '/du-an/',
    children: PROJECTS.map((p) => ({ label: p.name, href: projectPath(p.slug), description: p.tagline })),
  },
  { label: 'Liên hệ', href: homeSection(SECTION_IDS.CONTACT) },
]

export const isNavGroup = (entry: NavEntry): entry is NavGroup => 'children' in entry

