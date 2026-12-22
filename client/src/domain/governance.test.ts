import { describe, expect, it } from "vitest";
import type { AuthorizationProfile, PrivacySettings } from "./d13";
import {
  activeAuthorizationProfiles,
  authorizationTransitionNeedsConfirmation,
  backupActionNeedsConfirmation,
  backupPasswordIsValid,
  buildRelationshipCreatePayload,
  buildSecureExportPayload,
  canSubmitExternalQuestion,
  governanceRoutes,
  l3ExportBlocked,
  mayUseControlledStorage,
  privacyChangeNeedsConfirmation,
  relationshipEvidencePath,
  relationshipGraphRequest,
  relationshipReviewActions,
} from "./governance";

const privacy: PrivacySettings = {
  default_meeting_classification: "L2",
  default_person_classification: "L2",
  third_party_asr_enabled: false,
  third_party_model_enabled: false,
  third_party_tts_enabled: false,
  question_audio_retention_hours: 24,
  answer_audio_retention_hours: 24,
  auto_cleanup_enabled: true,
  auto_cleanup_policy: { enabled: true },
  allow_save_voice_answers: false,
  l3_export_enabled: false,
  version: 2,
  updated_at: "2026-08-14T00:00:00Z",
};

const profile: AuthorizationProfile = {
  id: "profile-active",
  project_id: "project-1",
  name: "对外回答",
  description: null,
  classification_max: "L2",
  knowledge_type_whitelist: [],
  person_whitelist: [],
  prohibited_topic_count: 0,
  provider_policy: "private_only",
  require_citations: true,
  require_manual_confirmation: true,
  is_active: true,
  version: 1,
  deleted_at: null,
  created_at: "2026-08-14T00:00:00Z",
  updated_at: "2026-08-14T00:00:00Z",
};

describe("D14 governance client policies", () => {
  it("creates a relationship only with real evidence and supports the review lifecycle", () => {
    expect(() =>
      buildRelationshipCreatePayload("person-a", {
        targetPersonId: "person-b",
        relationshipType: "supervisor_subordinate",
        title: "汇报关系",
        projectId: "project-1",
        classification: "L2",
        meetingId: "",
        candidateId: "candidate-1",
        segmentId: "segment-1",
        sourceContentHash: "a".repeat(64),
        description: "",
      }),
    ).toThrow();

    expect(
      buildRelationshipCreatePayload("person-a", {
        targetPersonId: "person-b",
        relationshipType: "SUPERVISOR_SUBORDINATE",
        title: "汇报关系",
        projectId: "project-1",
        classification: "L2",
        meetingId: "meeting-1",
        candidateId: "candidate-1",
        segmentId: "segment-1",
        sourceContentHash: "a".repeat(64),
        description: "汇报关系",
      }),
    ).toEqual({
      source_person_id: "person-a",
      target_person_id: "person-b",
      relationship_type: "supervisor_subordinate",
      title: "汇报关系",
      project_id: "project-1",
      classification: "L2",
      description: "汇报关系",
      evidence: [{
        meeting_id: "meeting-1",
        candidate_id: "candidate-1",
        segment_id: "segment-1",
        source_content_hash: "a".repeat(64),
      }],
    });
    expect(relationshipReviewActions("needs_review")).toEqual({
      canConfirm: true,
      canReject: true,
    });
    expect(relationshipReviewActions("confirmed")).toEqual({
      canConfirm: false,
      canReject: false,
    });
  });

  it("encodes relationship evidence locators and graph filters without content", () => {
    expect(
      relationshipEvidencePath({
        meeting_id: "meeting/1",
        segment_id: "segment 1",
        start_ms: 1200,
      }),
    ).toBe(
      "/meetings/meeting%2F1/transcript?segment_id=segment%201&start_ms=1200",
    );
    expect(
      relationshipGraphRequest({
        keyword: " 王 ",
        projectId: " project-1 ",
        relationshipType: "REPORTS_TO",
        status: "confirmed",
        confirmedOnly: true,
        createdFrom: "2026-08-01",
        createdTo: "2026-08-14",
      }),
    ).toEqual({
      personKeyword: "王",
      projectId: "project-1",
      relationshipType: "reports_to",
      status: "confirmed",
      confirmedOnly: true,
      createdFrom: "2026-08-01",
      createdTo: "2026-08-14",
    });
  });

  it("requires a live authorization card for external text and voice questions", () => {
    expect(activeAuthorizationProfiles([profile, { ...profile, id: "deleted", deleted_at: "2026-08-14T00:00:00Z" }])).toEqual([profile]);
    expect(canSubmitExternalQuestion("project-1", "profile-active")).toBe(true);
    expect(canSubmitExternalQuestion("project-1", "")).toBe(false);
    expect(authorizationTransitionNeedsConfirmation("enable")).toBe(true);
    expect(authorizationTransitionNeedsConfirmation("disable")).toBe(false);
  });

  it("requires confirmation for high-risk privacy changes and never enables L3 by default", () => {
    expect(
      privacyChangeNeedsConfirmation(privacy, {
        third_party_asr_enabled: false,
        third_party_model_enabled: true,
        third_party_tts_enabled: false,
        l3_export_enabled: false,
      }),
    ).toBe(true);
    expect(
      privacyChangeNeedsConfirmation(privacy, {
        third_party_asr_enabled: false,
        third_party_model_enabled: false,
        third_party_tts_enabled: false,
        l3_export_enabled: false,
      }),
    ).toBe(false);
    expect(l3ExportBlocked({ contains_l3: true }, privacy)).toBe(true);
    expect(l3ExportBlocked({ contains_l3: true }, { ...privacy, l3_export_enabled: true })).toBe(false);
  });

  it("keeps backup passwords ephemeral, requires restore confirmation, and builds scoped exports", () => {
    expect(backupPasswordIsValid("short")).toBe(false);
    expect(backupPasswordIsValid("a-long-passphrase")).toBe(true);
    expect(backupActionNeedsConfirmation("restore")).toBe(true);
    expect(backupActionNeedsConfirmation("delete")).toBe(true);
    expect(() =>
      buildSecureExportPayload({
        meetings: "",
        projects: "",
        people: "",
        knowledge: "",
        createdFrom: "",
        createdTo: "",
        includeAudio: false,
        format: "json",
      }),
    ).toThrow();
    expect(
      buildSecureExportPayload({
        meetings: "meeting-1, meeting-2",
        projects: "",
        people: "person-1",
        knowledge: "",
        createdFrom: "2026-08-01",
        createdTo: "2026-08-14",
        includeAudio: false,
        format: "json",
      }),
    ).toEqual({
      meeting_ids: ["meeting-1", "meeting-2"],
      project_ids: [],
      person_ids: ["person-1"],
      knowledge_object_ids: [],
      created_from: "2026-08-01",
      created_to: "2026-08-14",
      include_audio: false,
      format: "json",
    });
  });

  it("blocks backup and export after USB removal but allows isolated dev_local storage", () => {
    expect(
      mayUseControlledStorage({
        mode: "usb_license",
        authorization: "usb_missing",
        business_allowed: false,
        message: "internal details",
      }),
    ).toBe(false);
    expect(
      mayUseControlledStorage({
        mode: "usb_license",
        authorization: "authorized",
        business_allowed: true,
        message: "ok",
      }),
    ).toBe(true);
    expect(
      mayUseControlledStorage({
        mode: "dev_local",
        authorization: "authorized",
        business_allowed: false,
        message: "dev",
      }),
    ).toBe(true);
    expect(mayUseControlledStorage(null)).toBe(false);
  });

  it("declares every D14 navigation route, while dev login remains governed by runtime tests", () => {
    expect(governanceRoutes).toEqual({
      relationships: "/relationships",
      projectAuthorizations: "/project-authorizations",
      projectAuthorizationDetail: "/project-authorizations/:profileId",
      privacy: "/privacy",
    });
  });
});
