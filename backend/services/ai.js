import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';

export async function analyzeMedia({ filePath, mimeType, complaint }) {
  if (filePath) {
    try {
      const buffer = await fs.readFile(filePath);
      const blob = new Blob([buffer], { type: mimeType || 'image/jpeg' });
      const form = new FormData();
      form.append('file', blob, path.basename(filePath));

      const isVideo = String(mimeType || '').startsWith('video/');
      const endpoint = isVideo ? '/detect-video' : '/detect-image';
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);

      const res = await fetch(`${config.aiServiceUrl}${endpoint}`, {
        method: 'POST',
        body: form,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (res.ok) {
        const raw = await res.json();
        return normalizeAi(raw.analysis || raw, complaint, 'ml-service');
      }
    } catch (err) {
      console.warn('[ai] ML service unavailable, using fallback:', err.message);
    }
  }

  return normalizeAi(
    {
      issue_type: complaint?.category || 'Pothole',
      confidence: 0.84,
      severity_score: severityScore(complaint?.severity),
      duplicate: false,
      bounding_boxes: [],
      annotated_image_url: null,
      source: 'fallback',
      model: 'sadaksaathi-demo-fallback',
    },
    complaint,
    'fallback'
  );
}

function normalizeAi(raw, complaint, sourceTag) {
  const rawConf = Number(raw.average_confidence ?? raw.confidence ?? 0.84);
  const confidencePct = Math.round(rawConf <= 1 ? rawConf * 100 : rawConf);

  // Map ML severity string or numeric score to 0-10 scale
  let sevScore = Number(raw.severity_score);
  if (!Number.isFinite(sevScore)) {
    const dom = String(raw.highest_severity || raw.dominant_severity || complaint?.severity || 'Medium').toUpperCase();
    sevScore = { LOW: 2.5, MEDIUM: 5.2, HIGH: 7.8, CRITICAL: 9.4 }[dom] || severityScore(complaint?.severity);
  }

  const issueType =
    raw.issue_type ||
    raw.detected_issue_type ||
    (Number(raw.pothole_count) > 0 ? 'Pothole' : null) ||
    complaint?.category ||
    'Pothole';

  return {
    issue_type: issueType,
    confidence: Math.max(0, Math.min(100, confidencePct)),
    severity_score: Number(sevScore.toFixed(1)),
    duplicate_detection: Boolean(raw.duplicate || raw.is_duplicate),
    bounding_boxes: raw.bounding_boxes || raw.detections || [],
    annotated_image: raw.annotated_image_url || raw.annotated_image || null,
    source: raw.source || sourceTag,
    detection_metadata: {
      source: raw.source || sourceTag,
      pothole_count: raw.pothole_count ?? 1,
      health: raw.health ?? null,
      risk_score: raw.risk_score ?? null,
      severity_distribution: raw.severity_distribution ?? null,
    },
  };
}

function severityScore(severity = 'Medium') {
  return { Low: 2.5, Medium: 5.2, High: 7.6, Critical: 9.2 }[severity] || 5.2;
}
