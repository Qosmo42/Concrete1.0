import type { LucideIcon } from 'lucide-react'

export interface ProjectProblem {
  text: string
  icon: LucideIcon
}

export interface ProjectSolution {
  title: string
  icon: LucideIcon
  items: string[]
}

export interface ProjectScreenshot {
  src: string
  title: string
  caption: string
}

export interface Project {
  slug: string
  name: string
  tagline: string
  field: string
  platform: string
  scopes: string[]
  overview: string
  problems: ProjectProblem[]
  solutions: ProjectSolution[]
  screenshots: ProjectScreenshot[]
  downloadUrl?: string
}
