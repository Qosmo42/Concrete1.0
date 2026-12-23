import { describe, expect, it, beforeEach } from 'vitest'
import { TOUR_STEPS } from '../tourSteps'
import { APP_VERSION, ONBOARDING_STORAGE_KEY } from '../types'
import { useOnboarding } from '../useOnboarding'

describe('onboarding store & tour integrity', () => {
  beforeEach(() => {
    const store = new Map<string, string>()
    Object.defineProperty(globalThis, 'window', {
      value: {
        localStorage: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => store.set(k, v),
          removeItem: (k: string) => store.delete(k),
        },
      },
      configurable: true,
    })
    useOnboarding.getState().resetOnboardingForTest()
  })

  it('has 8 spotlight steps with unique targets', () => {
    expect(TOUR_STEPS.length).toBe(8)
    const targets = new Set(TOUR_STEPS.map((s) => s.target))
    expect(targets.size).toBe(8)
  })

  it('starts in welcome wizard and persists skip/finish', () => {
    expect(useOnboarding.getState().wizardOpen).toBe(true)
    useOnboarding.getState().startTour()
    expect(useOnboarding.getState().tourOpen).toBe(true)
    expect(useOnboarding.getState().wizardOpen).toBe(false)

    useOnboarding.getState().finishTour()
    expect(useOnboarding.getState().completed).toBe(true)
    expect(useOnboarding.getState().tourOpen).toBe(false)
    expect(useOnboarding.getState().lastSeenVersion).toBe(APP_VERSION)

    const saved = JSON.parse(globalThis.window.localStorage.getItem(ONBOARDING_STORAGE_KEY) || '{}')
    expect(saved.completed).toBe(true)
  })

  it('persists workflow preset and dismissed coachmark tips', () => {
    useOnboarding.getState().setWorkflow('worldbuilder')
    expect(useOnboarding.getState().selectedWorkflow).toBe('worldbuilder')

    useOnboarding.getState().dismissTip('maps')
    useOnboarding.getState().dismissTip('maps')
    expect(useOnboarding.getState().dismissedTips).toEqual(['maps'])
  })

  it('reopens wizard and help modal without clearing completed flag', () => {
    useOnboarding.getState().finishTour()
    useOnboarding.getState().reopenWizard()
    expect(useOnboarding.getState().wizardOpen).toBe(true)
    expect(useOnboarding.getState().completed).toBe(true)
    useOnboarding.getState().setHelpOpen(true)
    expect(useOnboarding.getState().helpOpen).toBe(true)
  })
})
