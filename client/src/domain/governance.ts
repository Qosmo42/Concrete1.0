import type {
  AuthorizationProfile,
  Classification,
  PrivacySettings,
  RelationshipStatus,
} from "./d13";
import type { StartupStatus } from "./runtime";

/** D14 页面使用的固定路由，导航和路由声明都从这里取值。 */
export const governanceRoutes = {
  relationships: "/relationships",
  projectAuthorizations: "/project-authorizations",
  projectAuthorizationDetail: "/project-authorizations/:profileId",
  privacy: "/privacy",
} as const;

export type RelationshipDraft = {
  targetPersonId: string;
  relationshipType: string;
  title: string;
  projectId: string | null;
  classification: Classification;
  meetingId: string;
  candidateId: string;
  segmentId: string;
  sourceContentHash: string;
  description: string;
};

export type RelationshipCreatePayload = {
  source_person_id: string;
  target_person_id: string;
  relationship_type: string;
  title: string;
  project_id: string;
  classification: Classification;
  description: string | null;
  evidence: Array<{
    meeting_id: string;
    candidate_id: string;
    segment_id: string;
    source_content_hash: string;
  }>;
};

/**
 * 关系只能由真实会议分段举证。这里不接受逐字稿正文，正文始终由服务端按 ID 校验。
 */
export function buildRelationshipCreatePayload(
  sourcePersonId: string,
  draft: RelationshipDraft,
): RelationshipCreatePayload {
  const sourcePerson = sourcePersonId.trim();
  const targetPerson = draft.targetPersonId.trim();
  const projectId = draft.projectId?.trim() ?? "";
  const relationshipType = draft.relationshipType.trim().toLowerCase();
  const title = draft.title.trim();
  const meetingId = draft.meetingId.trim();
  const candidateId = draft.candidateId.trim();
  const segmentId = draft.segmentId.trim();
  const sourceContentHash = draft.sourceContentHash.trim().toLowerCase();

  if (
    !sourcePerson ||
    !targetPerson ||
    !projectId ||
    !title ||
    !meetingId ||
    !candidateId ||
    !segmentId ||
    !sourceContentHash
  ) {
    throw new Error("请完整选择目标人物、项目、标题及真实来源定位");
  }
  if (sourcePerson === targetPerson) throw new Error("不能创建人物与自身的关系");
  if (!/^[a-z][a-z0-9_-]*$/.test(relationshipType)) {
    throw new Error("关系类型只能包含小写字母、数字、下划线或连字符");
  }
  if (!/^[0-9a-f]{64}$/.test(sourceContentHash)) {
    throw new Error("来源哈希必须是 64 位 SHA-256");
  }

  return {
    source_person_id: sourcePerson,
    target_person_id: targetPerson,
    relationship_type: relationshipType,
    title,
    project_id: projectId,
    classification: draft.classification,
    description: draft.description.trim() || null,
    evidence: [
      {
        meeting_id: meetingId,
        candidate_id: candidateId,
        segment_id: segmentId,
        source_content_hash: sourceContentHash,
      },
    ],
  };
}

export function relationshipReviewActions(status: RelationshipStatus) {
  return {
    canConfirm: status === "needs_review",
    canReject: status === "needs_review",
  };
}

export function relationshipEvidencePath(locator: {
  meeting_id: string;
  segment_id?: string;
  start_ms?: number;
}) {
  const segmentId = locator.segment_id ?? "";
  const startMs = locator.start_ms ?? "";
  return `/meetings/${encodeURIComponent(locator.meeting_id)}/transcript?segment_id=${encodeURIComponent(segmentId)}&start_ms=${encodeURIComponent(String(startMs))}`;
}

export type RelationshipGraphFilters = {
  keyword: string;
  projectId: string;
  relationshipType: string;
  status: string;
  confirmedOnly: boolean;
  createdFrom: string;
  createdTo: string;
};

/** 将空筛选值规范为 undefined，避免客户端伪造“全部”的服务端筛选条件。 */
export function relationshipGraphRequest(filters: RelationshipGraphFilters) {
  return {
    personKeyword: filters.keyword.trim() || undefined,
    projectId: filters.projectId.trim() || undefined,
    relationshipType: filters.relationshipType.trim().toLowerCase() || undefined,
    status: filters.status || undefined,
    confirmedOnly: filters.confirmedOnly,
    createdFrom: filters.createdFrom || undefined,
    createdTo: filters.createdTo || undefined,
  };
}

export function activeAuthorizationProfiles(
  profiles: AuthorizationProfile[],
) {
  return profiles.filter((profile) => profile.is_active && !profile.deleted_at);
}

/** 对外模式必须同时拥有项目和仍有效的授权卡。 */
export function canSubmitExternalQuestion(
  projectId: string,
  authorizationProfileId: string,
) {
  return Boolean(projectId.trim() && authorizationProfileId.trim());
}

export function authorizationTransitionNeedsConfirmation(
  action: "enable" | "disable" | "delete",
) {
  return action === "enable" || action === "delete";
}

const highRiskPrivacyFields: Array<keyof Pick<
  PrivacySettings,
  | "third_party_asr_enabled"
  | "third_party_model_enabled"
  | "third_party_tts_enabled"
  | "l3_export_enabled"
>> = [
  "third_party_asr_enabled",
  "third_party_model_enabled",
  "third_party_tts_enabled",
  "l3_export_enabled",
];

/** 仅在把高风险能力从关闭改为开启时要求二次确认。 */
export function privacyChangeNeedsConfirmation(
  current: PrivacySettings,
  next: Pick<
    PrivacySettings,
    | "third_party_asr_enabled"
    | "third_party_model_enabled"
    | "third_party_tts_enabled"
    | "l3_export_enabled"
  >,
) {
  return highRiskPrivacyFields.some((field) => !current[field] && next[field]);
}

export type SecureExportDraft = {
  meetings: string;
  projects: string;
  people: string;
  knowledge: string;
  createdFrom: string;
  createdTo: string;
  includeAudio: boolean;
  format: "json" | "csv";
};

function splitIdentifiers(value: string) {
  return value
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

/** 安全导出只允许提交资源 ID 和时间范围，绝不携带服务端路径或导出正文。 */
export function buildSecureExportPayload(draft: SecureExportDraft) {
  const payload = {
    meeting_ids: splitIdentifiers(draft.meetings),
    project_ids: splitIdentifiers(draft.projects),
    person_ids: splitIdentifiers(draft.people),
    knowledge_object_ids: splitIdentifiers(draft.knowledge),
    created_from: draft.createdFrom || null,
    created_to: draft.createdTo || null,
    include_audio: draft.includeAudio,
    format: draft.format,
  };
  const hasScope =
    payload.meeting_ids.length > 0 ||
    payload.project_ids.length > 0 ||
    payload.person_ids.length > 0 ||
    payload.knowledge_object_ids.length > 0;
  if (!hasScope) throw new Error("至少选择一项会议、项目、人物或正式知识");
  return payload;
}

export function l3ExportBlocked(
  preview: { contains_l3?: unknown },
  settings: PrivacySettings | null,
) {
  return preview.contains_l3 === true && !settings?.l3_export_enabled;
}

export function backupPasswordIsValid(password: string) {
  return password.length >= 12;
}

export function backupActionNeedsConfirmation(action: "restore" | "delete") {
  return action === "restore" || action === "delete";
}

/**
 * USB 模式下，受控文件读写必须在本次启动状态仍允许业务时才可发起。
 * dev_local 使用隔离开发目录；非法或未初始化状态一律拒绝。
 */
export function mayUseControlledStorage(runtime: StartupStatus | null) {
  if (!runtime) return false;
  if (runtime.mode === "dev_local") return true;
  return runtime.mode === "usb_license" && runtime.business_allowed;
}
