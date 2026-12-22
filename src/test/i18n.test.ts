import { describe, it, expect } from 'vitest'
import { DICTIONARIES, getDirection, loadSavedLang, saveLang, t, type TranslationKey } from '../lib/i18n'

describe('i18n (English & Urdu)', () => {
  it('has exact key parity between en and ur with no empty strings', () => {
    const enKeys = Object.keys(DICTIONARIES.en).sort() as TranslationKey[]
    const urKeys = Object.keys(DICTIONARIES.ur).sort() as TranslationKey[]
    expect(urKeys).toEqual(enKeys)
    for (const k of enKeys) {
      expect(DICTIONARIES.en[k].trim().length).toBeGreaterThan(0)
      expect(DICTIONARIES.ur[k].trim().length).toBeGreaterThan(0)
    }
  })

  it('returns correct text direction for en and ur', () => {
    expect(getDirection('en')).toBe('ltr')
    expect(getDirection('ur')).toBe('rtl')
  })

  it('translates labels for both languages', () => {
    expect(t('en', 'tabGenerate')).toBe('3D Gen')
    expect(t('ur', 'tabGenerate')).toBe('3D جنریٹ')
    expect(t('en', 'tabRig')).toBe('Rig')
    expect(t('ur', 'tabRig')).toBe('ہڈیاں')
    expect(t('en', 'appName')).toBe('Model Studio')
    expect(t('ur', 'appName')).toBe('ماڈل اسٹوڈیو')
  })

  it('handles missing localStorage safely in Node', () => {
    expect(loadSavedLang()).toBe('en')
    expect(() => saveLang('ur')).not.toThrow()
  })
})
