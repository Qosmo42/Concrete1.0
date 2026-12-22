export type Classification = "L0" | "L1" | "L2" | "L3";
export type RelationshipStatus = "needs_review" | "confirmed" | "rejected";

export type RelationshipEvidence = {
  id: string;
  meeting_id: string;
  candidate_id: string;
  segment_id: string;
  source_content_hash: string;
  locator: { meeting_id: string; segment_id?: string; start_ms?: number };
  created_at: string;
};

export type PersonRelationship = {
  id: string;
  source_person_id: string;
  source_person_name: string;
  target_person_id: string;
  target_person_name: string;
  relationship_type: string;
  project_id: string;
  classification: Classification;
  status: RelationshipStatus;
  description: string | null;
  evidence_count: number;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type RelationshipDetail = PersonRelationship & {
  evidence: RelationshipEvidence[];
};
export type RelationshipPage = {
  items: PersonRelationship[];
  next_cursor: string | null;
};

export type RelationshipGraph = {
  nodes: Array<{
    id: string;
    display_name: string;
    classification: Classification;
    project_id: string;
  }>;
  edges: Array<{
    id: string;
    source_person_id: string;
    target_person_id: string;
    relationship_type: string;
    status: RelationshipStatus;
    classification: Classification;
    evidence_count: number;
    can_open_evidence: boolean;
  }>;
  truncated: boolean;
  max_nodes: number;
};

export type AuthorizationProfile = {
  id: string;
  project_id: string;
  name: string;
  description: string | null;
  classification_max: Classification;
  knowledge_type_whitelist: string[];
  person_whitelist: string[];
  prohibited_topic_count: number;
  provider_policy: string;
  require_citations: boolean;
  require_manual_confirmation: boolean;
  is_active: boolean;
  version: number;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  prohibited_topics?: string[];
};

export type AuthorizationProfilePage = {
  items: AuthorizationProfile[];
  next_cursor: string | null;
};

export type PrivacySettings = {
  default_meeting_classification: Classification;
  default_person_classification: Classification;
  third_party_asr_enabled: boolean;
  third_party_model_enabled: boolean;
  third_party_tts_enabled: boolean;
  question_audio_retention_hours: number;
  answer_audio_retention_hours: number;
  auto_cleanup_enabled: boolean;
  auto_cleanup_policy: Record<string, unknown>;
  allow_save_voice_answers: boolean;
  l3_export_enabled: boolean;
  version: number;
  updated_at: string;
};

export type Backup = {
  id: string;
  scope: string;
  status: string;
  size_bytes: number;
  created_at: string;
  verified_at: string | null;
  last_restore_at: string | null;
  rollback_status: string | null;
};

export type ExportRecord = {
  id: string;
  status: string;
  include_audio: boolean;
  format: string;
  size_bytes: number | null;
  error_code: string | null;
  created_at: string;
  completed_at: string | null;
};

function object(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error(`${label}响应格式无效`);
  return value as Record<string, unknown>;
}

function string(
  value: unknown,
  field: string,
  nullable = false,
): string | null {
  // Server read models may omit optional display-only fields entirely. Treat
  // both null and an omitted value as absent so relationship IDs can remain
  // authoritative even when names are intentionally not disclosed.
  if ((value === null || value === undefined) && nullable) return null;
  if (typeof value !== "string" || !value) throw new Error(`响应缺少${field}`);
  return value;
}

function number(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value))
    throw new Error(`响应缺少${field}`);
  return value;
}

function bool(value: unknown, field: string): boolean {
  if (typeof value !== "boolean") throw new Error(`响应缺少${field}`);
  return value;
}

function strings(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string"))
    throw new Error(`响应缺少${field}`);
  return value as string[];
}

function classification(value: unknown): Classification {
  if (value === "L0" || value === "L1" || value === "L2" || value === "L3")
    return value;
  throw new Error("响应包含无效密级");
}

function relationshipStatus(value: unknown): RelationshipStatus {
  if (value === "needs_review" || value === "confirmed" || value === "rejected")
    return value;
  throw new Error("响应包含无效关系状态");
}

export function parseRelationship(value: unknown): PersonRelationship {
  const data = object(value, "关系");
  return {
    id: string(data.id, "关系ID")!,
    source_person_id: string(data.source_person_id, "源人物")!,
    source_person_name:
      string(data.source_person_name, "源人物姓名", true) ??
      string(data.source_person_id, "源人物")!,
    target_person_id: string(data.target_person_id, "目标人物")!,
    target_person_name:
      string(data.target_person_name, "目标人物姓名", true) ??
      string(data.target_person_id, "目标人物")!,
    relationship_type: string(data.relationship_type, "关系类型")!,
    project_id: string(data.project_id, "项目")!,
    classification: classification(data.classification),
    status: relationshipStatus(data.review_status ?? data.status),
    description: string(data.description, "关系说明", true),
    evidence_count: number(data.evidence_count, "证据数"),
    version: number(data.row_version ?? data.version, "版本"),
    created_at: string(data.created_at, "创建时间")!,
    updated_at: string(data.updated_at, "更新时间")!,
    deleted_at: string(data.deleted_at, "删除时间", true),
  };
}

export function parseRelationshipPage(value: unknown): RelationshipPage {
  const data = object(value, "关系列表");
  if (!Array.isArray(data.items)) throw new Error("关系列表缺少条目");
  return {
    items: data.items.map(parseRelationship),
    next_cursor: string(data.next_cursor, "下一页游标", true),
  };
}

export function parseRelationshipGraph(value: unknown): RelationshipGraph {
  const data = object(value, "关系图谱");
  if (!Array.isArray(data.nodes) || !Array.isArray(data.edges)) {
    throw new Error("关系图谱缺少节点或边");
  }
  return {
    nodes: data.nodes.map((raw) => {
      const node = object(raw, "关系图谱节点");
      return {
        id: string(node.id, "人物ID")!,
        display_name: string(node.display_name, "人物姓名")!,
        project_id: string(node.project_id, "项目")!,
        classification: classification(node.classification),
      };
    }),
    edges: data.edges.map((raw) => {
      const edge = object(raw, "关系图谱边");
      return {
        id: string(edge.id, "关系ID")!,
        source_person_id: string(edge.source_person_id, "源人物")!,
        target_person_id: string(edge.target_person_id, "目标人物")!,
        relationship_type: string(edge.relationship_type, "关系类型")!,
        status: relationshipStatus(edge.review_status ?? edge.status),
        classification: classification(edge.classification),
        evidence_count: number(edge.evidence_count, "证据数"),
        can_open_evidence: bool(edge.can_open_evidence, "证据权限"),
      };
    }),
    truncated: bool(data.truncated, "截断标记"),
    max_nodes: number(data.node_limit ?? data.max_nodes, "节点上限"),
  };
}

export function parseRelationshipDetail(value: unknown): RelationshipDetail {
  const data = object(value, "关系详情");
  if (!Array.isArray(data.evidence)) throw new Error("关系详情缺少证据");
  return {
    ...parseRelationship(data),
    evidence: data.evidence.map((item) => {
      const evidence = object(item, "关系证据");
      const locator =
        evidence.locator && typeof evidence.locator === "object" && !Array.isArray(evidence.locator)
          ? evidence.locator as Record<string, unknown>
          : { meeting_id: evidence.meeting_id, segment_id: evidence.segment_id };
      return {
        id: string(evidence.id, "证据ID")!,
        meeting_id: string(evidence.meeting_id, "会议ID")!,
        candidate_id: string(evidence.candidate_id, "候选ID")!,
        segment_id: string(evidence.segment_id, "分段ID")!,
        source_content_hash: string(evidence.source_content_hash, "来源校验值")!,
        locator: {
          meeting_id: string(locator.meeting_id, "来源会议")!,
          segment_id: string(locator.segment_id, "来源分段", true) ?? undefined,
          start_ms:
            typeof locator.start_ms === "number" ? locator.start_ms : undefined,
        },
        created_at: string(evidence.created_at, "证据创建时间")!,
      };
    }),
  };
}

export function parseAuthorizationProfile(
  value: unknown,
): AuthorizationProfile {
  const data = object(value, "授权卡");
  const forbiddenTopics = Array.isArray(data.forbidden_topics)
    ? strings(data.forbidden_topics, "禁止主题")
    : Array.isArray(data.prohibited_topics)
      ? strings(data.prohibited_topics, "禁止主题")
      : [];
  const status = typeof data.status === "string" ? data.status : null;
  return {
    id: string(data.id, "授权卡ID")!,
    project_id: string(data.project_id, "项目")!,
    name: string(data.name, "名称")!,
    description: typeof data.description === "string" ? data.description : null,
    classification_max: classification(data.classification_max),
    knowledge_type_whitelist: strings(
      data.allowed_object_types ?? data.knowledge_type_whitelist ?? [],
      "知识类型",
    ),
    person_whitelist: strings(
      data.allowed_person_ids ?? data.person_whitelist ?? [],
      "人物白名单",
    ),
    prohibited_topic_count:
      typeof data.prohibited_topic_count === "number"
        ? number(data.prohibited_topic_count, "禁止主题数量")
        : forbiddenTopics.length,
    provider_policy: string(
      data.allowed_provider_policy ?? data.provider_policy,
      "供应商策略",
    )!,
    require_citations: bool(data.require_citations, "引用要求"),
    require_manual_confirmation: bool(
      data.require_confirmation ?? data.require_manual_confirmation,
      "人工确认要求",
    ),
    is_active:
      typeof data.is_active === "boolean"
        ? bool(data.is_active, "启用状态")
        : status === "active",
    version: number(data.row_version ?? data.version, "版本"),
    deleted_at: string(data.deleted_at, "删除时间", true),
    created_at: string(data.created_at, "创建时间")!,
    updated_at: string(data.updated_at, "更新时间")!,
    prohibited_topics: forbiddenTopics,
  };
}

export function parseAuthorizationProfilePage(
  value: unknown,
): AuthorizationProfilePage {
  const data = object(value, "授权卡列表");
  if (!Array.isArray(data.items)) throw new Error("授权卡列表缺少条目");
  return {
    items: data.items.map(parseAuthorizationProfile),
    next_cursor: string(data.next_cursor, "下一页游标", true),
  };
}

export function parsePrivacySettings(value: unknown): PrivacySettings {
  const data = object(value, "隐私设置");
  const meetingClassification = classification(
    data.default_meeting_classification,
  );
  const personClassification = classification(data.default_person_classification);
  const autoCleanupPolicy = object(data.auto_cleanup_policy, "自动清理策略");
  return {
    default_meeting_classification: meetingClassification,
    default_person_classification: personClassification,
    third_party_asr_enabled: bool(data.allow_third_party_asr, "ASR开关"),
    third_party_model_enabled: bool(data.allow_third_party_model, "模型开关"),
    third_party_tts_enabled: bool(data.allow_third_party_tts, "TTS开关"),
    question_audio_retention_hours: number(
      data.question_audio_retention_hours,
      "问题音频保留时间",
    ),
    answer_audio_retention_hours: number(
      data.answer_audio_retention_hours,
      "回答音频保留时间",
    ),
    auto_cleanup_enabled: autoCleanupPolicy.enabled === true,
    auto_cleanup_policy: autoCleanupPolicy,
    allow_save_voice_answers: bool(
      data.allow_save_voice_answers,
      "保存语音回答开关",
    ),
    l3_export_enabled: bool(data.allow_export_l3, "L3导出"),
    version: number(data.row_version, "版本"),
    updated_at: string(data.updated_at, "更新时间")!,
  };
}

export function parseBackupPage(value: unknown): {
  items: Backup[];
  next_cursor: string | null;
} {
  const data = object(value, "备份列表");
  if (!Array.isArray(data.items)) throw new Error("备份列表缺少条目");
  return {
    items: data.items.map((item) => {
      const backup = object(item, "备份");
      return {
        id: string(backup.id, "备份ID")!,
        scope: string(backup.filename, "备份文件名")!,
        status: string(backup.status, "备份状态")!,
        size_bytes: number(backup.size_bytes, "备份大小"),
        created_at: string(backup.created_at, "创建时间")!,
        verified_at: string(backup.verified_at, "验证时间", true),
        last_restore_at: null,
        rollback_status: null,
      };
    }),
    next_cursor: string(data.next_cursor, "下一页游标", true),
  };
}

export function parseExportRecord(value: unknown): ExportRecord {
  const data = object(value, "导出任务");
  return {
    id: string(data.id, "导出ID")!,
    status: string(data.status, "导出状态")!,
    include_audio: bool(data.include_audio, "音频选项"),
    format: string(data.export_format, "导出格式")!,
    size_bytes:
      data.size_bytes === null ? null : number(data.size_bytes, "导出大小"),
    error_code: string(data.error_code, "错误码", true),
    created_at: string(data.created_at, "创建时间")!,
    completed_at: string(data.completed_at, "完成时间", true),
  };
}

export function parseExportPage(value: unknown): {
  items: ExportRecord[];
  next_cursor: string | null;
} {
  const data = object(value, "导出列表");
  if (!Array.isArray(data.items)) throw new Error("导出列表缺少条目");
  return {
    items: data.items.map(parseExportRecord),
    next_cursor: string(data.next_cursor, "下一页游标", true),
  };
}

export function mergeById<T extends { id: string }>(
  current: T[],
  incoming: T[],
): T[] {
  return [
    ...new Map(
      [...current, ...incoming].map((item) => [item.id, item]),
    ).values(),
  ];
}

export function safeD13Error(reason: unknown): string {
  const raw = reason instanceof Error ? reason.message : String(reason);
  if (raw.includes("VERSION_CONFLICT") || raw.includes("|409|"))
    return "数据已被更新，请刷新后重试";
  if (raw.includes("FORBIDDEN") || raw.includes("|403|"))
    return "无权访问该资源";
  if (raw.includes("NOT_FOUND") || raw.includes("|404|"))
    return "资源不存在或已不可访问";
  if (raw.includes("USB_") || raw.includes("APP_NOT_ON_LICENSED_USB"))
    return "授权存储不可用，当前操作已被阻止";
  if (raw.includes("INVALID_")) return "提交内容不符合要求，请检查后重试";
  if (raw.includes("NETWORK_ERROR")) return "网络连接失败，请稍后重试";
  const parts = raw.split("|");
  return parts.length >= 4 ? parts.slice(3).join("|") : raw;
}
