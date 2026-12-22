import { describe, expect, it } from "vitest";
import {
  mergeById,
  parseAuthorizationProfile,
  parseBackupPage,
  parseExportPage,
  parsePrivacySettings,
  parseRelationship,
  parseRelationshipDetail,
  parseRelationshipPage,
  safeD13Error,
} from "./d13";

const relationship = {
  id: "relationship-1",
  source_person_id: "person-a",
  source_person_name: "甲",
  target_person_id: "person-b",
  target_person_name: "乙",
  relationship_type: "reports_to",
  project_id: "project-1",
  classification: "L2",
  status: "needs_review",
  description: null,
  evidence_count: 1,
  version: 1,
  created_at: "2026-08-14T00:00:00Z",
  updated_at: "2026-08-14T00:00:00Z",
  deleted_at: null,
};

describe("D13 client contracts", () => {
  it("parses evidence without accepting transcript text", () => {
    const parsed = parseRelationshipDetail({
      ...relationship,
      evidence: [
        {
          id: "evidence-1",
          meeting_id: "meeting-1",
          candidate_id: "candidate-1",
          segment_id: "segment-1",
          source_content_hash: "a".repeat(64),
          locator: {
            meeting_id: "meeting-1",
            segment_id: "segment-1",
            start_ms: 1200,
          },
          created_at: "2026-08-14T00:00:00Z",
        },
      ],
    });
    expect(parsed.evidence[0].locator.start_ms).toBe(1200);
    expect(Object.hasOwn(parsed.evidence[0], "text")).toBe(false);
  });

  it("parses cursor pages and removes duplicate relationship IDs", () => {
    const first = parseRelationshipPage({
      items: [relationship],
      next_cursor: "cursor-1",
    });
    const second = parseRelationshipPage({
      items: [{ ...relationship, version: 2 }],
      next_cursor: null,
    });
    expect(mergeById(first.items, second.items)).toEqual([
      { ...relationship, version: 2 },
    ]);
  });

  it("keeps relationships usable when the server intentionally omits names", () => {
    const serverRelationship = parseRelationship({
      id: "relationship-2",
      source_person_id: "person-a",
      target_person_id: "person-b",
      relationship_type: "reports_to",
      project_id: "project-1",
      classification: "L1",
      review_status: "needs_review",
      description: null,
      evidence_count: 1,
      row_version: 1,
      created_at: "2026-08-14T00:00:00Z",
      updated_at: "2026-08-14T00:00:00Z",
      deleted_at: null,
    });
    expect(serverRelationship.source_person_name).toBe("person-a");
    expect(serverRelationship.target_person_name).toBe("person-b");
  });

  it("requires full authorization and privacy response fields", () => {
    const profile = parseAuthorizationProfile({
      id: "profile-1",
      project_id: "project-1",
      name: "对外回答",
      description: null,
      classification_max: "L1",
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
      prohibited_topics: [],
    });
    expect(profile.is_active).toBe(true);
    const serverProfile = parseAuthorizationProfile({
      id: "profile-2",
      project_id: "project-1",
      name: "服务端授权卡",
      status: "active",
      classification_max: "L2",
      allowed_object_types: ["decision"],
      allowed_person_ids: ["person-1"],
      forbidden_topics: ["禁止主题"],
      allowed_provider_policy: "private_only",
      require_citations: true,
      require_confirmation: false,
      row_version: 3,
      deleted_at: null,
      created_at: "2026-08-14T00:00:00Z",
      updated_at: "2026-08-14T00:00:00Z",
    });
    expect(serverProfile).toMatchObject({
      is_active: true,
      version: 3,
      knowledge_type_whitelist: ["decision"],
      prohibited_topic_count: 1,
    });
    expect(() => parsePrivacySettings({ id: "privacy-1" })).toThrow("无效密级");
  });

  it("parses the server privacy, backup, and export contracts", () => {
    const privacy = parsePrivacySettings({
      default_meeting_classification: "L2",
      default_person_classification: "L1",
      question_audio_retention_hours: 24,
      answer_audio_retention_hours: 12,
      allow_third_party_asr: true,
      allow_third_party_model: true,
      allow_third_party_tts: false,
      allow_save_voice_answers: false,
      allow_export_l3: false,
      auto_cleanup_policy: { enabled: true },
      row_version: 3,
      created_at: "2026-08-14T00:00:00Z",
      updated_at: "2026-08-14T00:00:00Z",
    });
    expect(privacy.auto_cleanup_enabled).toBe(true);
    expect(privacy.version).toBe(3);

    const backups = parseBackupPage({
      items: [
        {
          id: "backup-1",
          filename: "knowledge-vault-backup-opaque.kvb",
          status: "ready",
          format_version: 1,
          migration_revision: "0013",
          size_bytes: 128,
          package_sha256: "a".repeat(64),
          created_at: "2026-08-14T00:00:00Z",
          verified_at: null,
        },
      ],
      next_cursor: null,
    });
    expect(backups.items[0].scope).toBe("knowledge-vault-backup-opaque.kvb");

    const exports = parseExportPage({
      items: [
        {
          id: "export-1",
          status: "ready",
          include_audio: false,
          export_format: "json",
          size_bytes: 256,
          error_code: null,
          created_at: "2026-08-14T00:00:00Z",
          completed_at: "2026-08-14T00:00:01Z",
        },
      ],
      next_cursor: null,
    });
    expect(exports.items[0].format).toBe("json");
  });

  it("keeps the server-supported L0 classification when a person relation uses it", () => {
    expect(
      parseRelationship({ ...relationship, classification: "L0" }).classification,
    ).toBe("L0");
  });

  it("maps version conflicts to the shared safe Chinese prompt", () => {
    expect(safeD13Error("VERSION_CONFLICT|false|409|internal details")).toBe(
      "数据已被更新，请刷新后重试",
    );
  });
});
