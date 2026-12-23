import { describe, expect, it } from 'vitest'
import { deriveOperationId, isTsIdentifier, kebabToCamel, toKebab, toPascalCase, toSafeIdentifier } from '@fapi/shared'

describe('naming', () => {
  it('deriveOperationId：路径 + 路径参数 → 合法驼峰（回归：连字符曾漏入函数名）', () => {
    expect(deriveOperationId('get', '/citadel/{citadelId}/info')).toBe('getCitadelByCitadelIdInfo')
    expect(deriveOperationId('get', '/users/{id}')).toBe('getUsersById')
    expect(deriveOperationId('post', '/anchor/streamKey')).toBe('postAnchorStreamKey')
    expect(deriveOperationId('put', '/user/security/email/validate/{code}')).toBe('putUserSecurityEmailValidateByCode')
  })

  it('deriveOperationId：产物恒为合法 TS 标识符', () => {
    for (const path of ['/a/{x}/b-{y}/c.d', '/中文/路径/{id}', '/deep/1/2/3']) {
      for (const method of ['get', 'post', 'delete']) {
        const id = deriveOperationId(method, path)
        expect(isTsIdentifier(id)).toBe(true)
      }
    }
  })

  it('toSafeIdentifier：清洗非法字符并保持驼峰', () => {
    expect(toSafeIdentifier('getCitadel-ByCitadelId')).toBe('getCitadelByCitadelId')
    expect(toSafeIdentifier('list@users!')).toBe('listUsers')
    expect(toSafeIdentifier('2fa-login')).toBe('op2faLogin')
    expect(toSafeIdentifier('')).toBe('op')
    expect(toSafeIdentifier('legalOperationId')).toBe('legalOperationId')
  })

  it('kebabToCamel：大小写连字符均可', () => {
    expect(kebabToCamel('get-users-by-id')).toBe('getUsersById')
    expect(kebabToCamel('citadel-ByX')).toBe('citadelByX')
  })

  it('toKebab：保留中文 tag 字符（回归：中文 tag 曾塌缩为空）', () => {
    expect(toKebab('用户')).toBe('用户')
    expect(toKebab('Admin Home')).toBe('admin-home')
    expect(toKebab('!!!')).toBe('default')
  })

  it('toPascalCase：非法首字符加前缀', () => {
    expect(toPascalCase('user_info')).toBe('UserInfo')
    expect(toPascalCase('2fa')).toBe('T2fa')
  })
})
