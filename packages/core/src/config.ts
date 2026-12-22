import type { FeatureDecision, FeatureId, FeatureMap, FeatureRule } from './types.js'

const DEFAULT_RULE: FeatureRule = { enabled: true }

// 已实现的功能默认全开——SDK 不内置收费判断（用户决策 1）。
// 未实现的阶段功能默认关闭，仅影响 UI 入口；业务层可用 overrides 加 entitlement 自主决定收费。
const BUILT_IN_DEFAULTS: FeatureMap = {
  'lyric.smart': { enabled: false },
}

export class FeatureConfig {
  private readonly rules: Map<FeatureId, FeatureRule>

  constructor(overrides: FeatureMap = {}) {
    this.rules = new Map()
    for (const [id, rule] of Object.entries({ ...BUILT_IN_DEFAULTS, ...overrides })) {
      this.rules.set(id as FeatureId, { ...DEFAULT_RULE, ...rule })
    }
  }

  decide(id: FeatureId, entitlements: string[] = []): FeatureDecision {
    const rule = this.rules.get(id) || DEFAULT_RULE
    if (!rule.enabled) {
      return { allowed: false, reason: 'disabled', hint: rule.lockedHint || '该功能尚未开放' }
    }
    if (rule.entitlement && !entitlements.includes(rule.entitlement)) {
      return { allowed: false, reason: 'entitlement-required', hint: rule.lockedHint || '当前账号无权使用该功能' }
    }
    return { allowed: true }
  }

  isEnabled(id: FeatureId, entitlements: string[] = []): boolean {
    return this.decide(id, entitlements).allowed
  }

  listDisabled(entitlements: string[] = []): FeatureId[] {
    return [...this.rules.keys()].filter(id => !this.isEnabled(id, entitlements))
  }
}
