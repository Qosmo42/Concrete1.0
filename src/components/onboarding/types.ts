export type WorkflowPreset = 'all' | 'novelist' | 'planner' | 'worldbuilder'

export interface OnboardingState {
  completed: boolean
  skipped: boolean
  completedAt: string | null
  lastSeenVersion: string
  selectedWorkflow: WorkflowPreset
  tourPending: boolean
  dismissedTips: string[]
}

export interface TourStep {
  id: string
  target: string
  title: string
  description: string
  tip: string
  view?: 'editor' | 'bible' | 'plot' | 'export'
  drawerTab?: 'scene' | 'lore' | 'mentions' | 'snapshots'
}

export const ONBOARDING_STORAGE_KEY = 'cinnabar:onboarding:v1'
export const APP_VERSION = '3.2.2'
