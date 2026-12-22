export type RuntimeMode = 'dev_local' | 'usb_license' | 'invalid'

export type AuthorizationState =
  | 'authorized'
  | 'usb_missing'
  | 'license_unauthorized'
  | 'license_damaged'
  | 'hardware_mismatch'
  | 'program_outside_usb'
  | 'integrity_failed'
  | 'session_unavailable'
  | 'invalid_runtime_mode'

export type StartupStatus = {
  mode: RuntimeMode
  authorization: AuthorizationState
  business_allowed: boolean
  message: string
}

/** 发布构建不会生成本地开发登录路由，避免入口以静态资源形式残留。 */
export const devLoginRoute = import.meta.env.DEV ? '/dev-login' : null

export const authorizationMessages: Record<AuthorizationState, string> = {
  authorized: '授权校验通过。',
  usb_missing: '未检测到授权U盘。',
  license_unauthorized: 'U盘未授权。',
  license_damaged: '授权文件损坏。',
  hardware_mismatch: '硬件指纹不匹配。',
  program_outside_usb: '程序不在原授权U盘目录运行。',
  integrity_failed: '程序文件被篡改、完整性失效。',
  session_unavailable: '服务端授权校验未通过。',
  invalid_runtime_mode: '客户端运行模式无效。',
}

export function blockedMessage(status: StartupStatus) {
  return authorizationMessages[status.authorization] ?? status.message
}

export function defaultRouteForMode(mode: RuntimeMode) {
  return mode === 'dev_local' && devLoginRoute ? devLoginRoute : '/dashboard'
}

export function mayAccessDevLogin(mode: RuntimeMode) {
  return mode === 'dev_local' && devLoginRoute !== null
}
