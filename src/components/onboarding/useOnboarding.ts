import { create } from 'zustand'
import { APP_VERSION, ONBOARDING_STORAGE_KEY, type OnboardingState, type WorkflowPreset } from './types'

export const DEFAULT_ONBOARDING_STATE: OnboardingState = {
  completed: false,
  skipped: false,
  completedAt: null,
  lastSeenVersion: APP_VERSION,
  selectedWorkflow: 'all',
  tourPending: false,
  dismissedTips: [],
}

function loadState(): OnboardingState {
  if (typeof window === 'undefined') return DEFAULT_ONBOARDING_STATE
  try {
    const raw = window.localStorage.getItem(ONBOARDING_STORAGE_KEY)
    if (!raw) return DEFAULT_ONBOARDING_STATE
    const parsed = JSON.parse(raw) as Partial<OnboardingState>
    return {
      ...DEFAULT_ONBOARDING_STATE,
      ...parsed,
      dismissedTips: Array.isArray(parsed.dismissedTips) ? parsed.dismissedTips : [],
    }
  } catch {
    return DEFAULT_ONBOARDING_STATE
  }
}

function persistState(state: OnboardingState): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify(state))
  } catch {
    // ignore storage quota errors
  }
}

interface OnboardingStore extends OnboardingState {
  wizardOpen: boolean
  tourOpen: boolean
  tourStepIndex: number
  helpOpen: boolean
  showWhatsNew: boolean

  startTour: () => void
  setTourStep: (idx: number) => void
  finishTour: () => void
  skipTour: () => void
  reopenWizard: () => void
  closeWizard: (markComplete?: boolean) => void
  setWorkflow: (workflow: WorkflowPreset) => void
  dismissTip: (tipId: string) => void
  setHelpOpen: (open: boolean) => void
  markVersionSeen: () => void
  resetOnboardingForTest: () => void
}

const initial = loadState()
const upgraded = (initial.completed || initial.skipped) && initial.lastSeenVersion !== APP_VERSION

export const useOnboarding = create<OnboardingStore>((set, get) => ({
  ...initial,
  wizardOpen: !initial.completed && !initial.skipped,
  tourOpen: false,
  tourStepIndex: 0,
  helpOpen: false,
  showWhatsNew: upgraded,

  startTour: () => {
    const next: OnboardingState = {
      completed: get().completed,
      skipped: false,
      completedAt: get().completedAt,
      lastSeenVersion: APP_VERSION,
      selectedWorkflow: get().selectedWorkflow,
      tourPending: false,
      dismissedTips: get().dismissedTips,
    }
    persistState(next)
    set({ ...next, wizardOpen: false, helpOpen: false, tourOpen: true, tourStepIndex: 0 })
  },

  setTourStep: (idx) => set({ tourStepIndex: Math.max(0, idx) }),

  finishTour: () => {
    const next: OnboardingState = {
      completed: true,
      skipped: false,
      completedAt: new Date().toISOString(),
      lastSeenVersion: APP_VERSION,
      selectedWorkflow: get().selectedWorkflow,
      tourPending: false,
      dismissedTips: get().dismissedTips,
    }
    persistState(next)
    set({ ...next, tourOpen: false, wizardOpen: false })
  },

  skipTour: () => {
    const next: OnboardingState = {
      completed: true,
      skipped: true,
      completedAt: new Date().toISOString(),
      lastSeenVersion: APP_VERSION,
      selectedWorkflow: get().selectedWorkflow,
      tourPending: false,
      dismissedTips: get().dismissedTips,
    }
    persistState(next)
    set({ ...next, tourOpen: false, wizardOpen: false })
  },

  reopenWizard: () => set({ wizardOpen: true, tourOpen: false, helpOpen: false }),

  closeWizard: (markComplete = true) => {
    if (!markComplete) {
      set({ wizardOpen: false })
      return
    }
    const next: OnboardingState = {
      completed: true,
      skipped: false,
      completedAt: new Date().toISOString(),
      lastSeenVersion: APP_VERSION,
      selectedWorkflow: get().selectedWorkflow,
      tourPending: false,
      dismissedTips: get().dismissedTips,
    }
    persistState(next)
    set({ ...next, wizardOpen: false })
  },

  setWorkflow: (workflow) => {
    const next: OnboardingState = {
      completed: get().completed,
      skipped: get().skipped,
      completedAt: get().completedAt,
      lastSeenVersion: get().lastSeenVersion,
      selectedWorkflow: workflow,
      tourPending: get().tourPending,
      dismissedTips: get().dismissedTips,
    }
    persistState(next)
    set({ selectedWorkflow: workflow })
  },

  dismissTip: (tipId) => {
    const curr = get().dismissedTips
    if (curr.includes(tipId)) return
    const nextTips = [...curr, tipId]
    const next: OnboardingState = {
      completed: get().completed,
      skipped: get().skipped,
      completedAt: get().completedAt,
      lastSeenVersion: get().lastSeenVersion,
      selectedWorkflow: get().selectedWorkflow,
      tourPending: get().tourPending,
      dismissedTips: nextTips,
    }
    persistState(next)
    set({ dismissedTips: nextTips })
  },

  setHelpOpen: (open) => set({ helpOpen: open }),

  markVersionSeen: () => {
    const next: OnboardingState = {
      completed: get().completed,
      skipped: get().skipped,
      completedAt: get().completedAt,
      lastSeenVersion: APP_VERSION,
      selectedWorkflow: get().selectedWorkflow,
      tourPending: get().tourPending,
      dismissedTips: get().dismissedTips,
    }
    persistState(next)
    set({ lastSeenVersion: APP_VERSION, showWhatsNew: false })
  },

  resetOnboardingForTest: () => {
    persistState(DEFAULT_ONBOARDING_STATE)
    set({ ...DEFAULT_ONBOARDING_STATE, wizardOpen: true, tourOpen: false, tourStepIndex: 0, helpOpen: false, showWhatsNew: false })
  },
}))
