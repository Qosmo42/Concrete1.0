import { describe, expect, it } from 'vitest'
import {
  authorizationMessages,
  blockedMessage,
  defaultRouteForMode,
  mayAccessDevLogin,
} from './runtime'

describe('runtime authorization display', () => {
  it('covers every USB authorization failure with a safe Chinese message', () => {
    expect(authorizationMessages.usb_missing).toBe('未检测到授权U盘。')
    expect(authorizationMessages.license_unauthorized).toBe('U盘未授权。')
    expect(authorizationMessages.license_damaged).toBe('授权文件损坏。')
    expect(authorizationMessages.hardware_mismatch).toBe('硬件指纹不匹配。')
    expect(authorizationMessages.program_outside_usb).toBe('程序不在原授权U盘目录运行。')
    expect(authorizationMessages.integrity_failed).toBe('程序文件被篡改、完整性失效。')
    expect(authorizationMessages.session_unavailable).toBe('服务端授权校验未通过。')
  })

  it('never exposes the lower-level status message in a blocked USB view', () => {
    expect(blockedMessage({
      mode: 'usb_license',
      authorization: 'license_unauthorized',
      business_allowed: false,
      message: 'internal URL and secret must not be displayed',
    })).toBe('U盘未授权。')
  })

  it('keeps local login exclusive to the dev_local mode', () => {
    expect(mayAccessDevLogin('dev_local')).toBe(true)
    expect(mayAccessDevLogin('usb_license')).toBe(false)
    expect(mayAccessDevLogin('invalid')).toBe(false)
    expect(defaultRouteForMode('dev_local')).toBe('/dev-login')
    expect(defaultRouteForMode('usb_license')).toBe('/dashboard')
  })
})
