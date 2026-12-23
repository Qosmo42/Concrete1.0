/** 统一错误模型：CLI 与 UI 共用文案模板（发生了什么 → 原因 → 下一步）。 */

export type FApiErrorCode =
  | 'CONFIG_INVALID'
  | 'DOC_UNREACHABLE'
  | 'DOC_INVALID'
  | 'GEN_FAILED'
  | 'PORT_IN_USE'
  | 'TARGET_NOT_ALLOWED'
  | 'VERSION_NOT_FOUND'
  | 'SCRIPT_ERROR'

export class FApiError extends Error {
  readonly code: FApiErrorCode
  readonly hint?: string

  constructor(code: FApiErrorCode, message: string, hint?: string, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause })
    this.name = 'FApiError'
    this.code = code
    this.hint = hint
  }

  /** 面向终端的完整文案 */
  toStringFull(): string {
    return this.hint ? `${this.message}\n  ↳ ${this.hint}` : this.message
  }
}
