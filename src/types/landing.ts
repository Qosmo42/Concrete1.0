import type { LucideIcon } from 'lucide-react'

export interface NavItem {
  label: string
  href: string
}

export interface BusinessModel {
  title: string
  description: string
  image: string
  icon: LucideIcon
}

export interface Feature {
  title: string
  description: string
  icon: LucideIcon
}

export interface ProcessStep {
  title: string
  icon: LucideIcon
}

export interface PosProduct {
  name: string
  price: string
  image: string
}

export interface NavGroup {
  label: string
  /** Highlight this menu when the current path starts with this prefix. */
  activePrefix?: string
  children: (NavItem & { description?: string })[]
}

export type NavEntry = NavItem | NavGroup
