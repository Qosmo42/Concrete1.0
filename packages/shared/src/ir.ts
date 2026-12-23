/** 中间表示（IR）：解析器唯一产物，生成器与 UI 只见 IR，不见原始 OpenAPI 文档。 */

export type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete' | 'head' | 'options'

export interface EndpointIR {
  /** operationId；缺失时由 method+path 派生（见 normalize） */
  id: string
  method: HttpMethod
  /** OpenAPI 原始路径，如 /users/{id} */
  path: string
  /** 首个 tag，缺省 default */
  tag: string
  summary?: string
  description?: string
  deprecated?: boolean
  params: ParamIR[]
  body?: BodyIR
  responses: ResponseIR[]
}

export interface ParamIR {
  name: string
  in: 'path' | 'query' | 'header'
  required: boolean
  type: TypeIR
  description?: string
  /** 示例值（用于生成 mock 默认参数与请求预填） */
  example?: string
}

export interface BodyIR {
  required: boolean
  type: TypeIR
  description?: string
}

export interface ResponseIR {
  status: string
  description?: string
  type: TypeIR
}

/**
 * schema 归一化后的类型树。$ref 在首层展开，循环引用处挂 RefPlaceholder（仅命名引用，不再展开）。
 * 必须可 JSON 序列化（写入版本快照、供 UI 直接消费）。
 */
export type TypeIR =
  | {
      kind: 'primitive'
      name: 'string' | 'number' | 'boolean'
      format?: string
      /** 枚举候选值 */
      enum?: (string | number)[]
      pattern?: string
      /** 覆盖字符串长度与数值域 */
      min?: number
      max?: number
    }
  | { kind: 'object'; properties: Record<string, TypeIR>; required: string[] }
  | { kind: 'array'; item: TypeIR; minItems?: number; maxItems?: number }
  /** oneOf / anyOf */
  | { kind: 'union'; options: TypeIR[] }
  /** allOf 合并失败时的兜底（常规对象 allOf 已在解析期合并） */
  | { kind: 'intersection'; parts: TypeIR[] }
  /** additionalProperties: schema */
  | { kind: 'record'; value: TypeIR }
  /** 循环引用占位（name 为已注册的具名类型） */
  | { kind: 'ref'; name: string }
  /** 无法识别 → 降级并留痕（生成报告中列出） */
  | { kind: 'unknown'; reason?: string }

export interface NamedTypeDef {
  name: string
  /** 原始 schema key */
  source: string
  description?: string
  type: TypeIR
}

export interface ParseResult {
  endpoints: EndpointIR[]
  /** components.schemas（2.0 definitions）归一化后的具名类型表 */
  namedTypes: NamedTypeDef[]
  /** 解析警告（重复 operationId、忽略的关键字等），进入生成报告 */
  warnings: string[]
  /** oas 版本：2.0 | 3.0.x | 3.1.x */
  specVersion: string
}
