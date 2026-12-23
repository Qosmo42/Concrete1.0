import { db } from './db.ts';

export interface RiskFeatureContribution {
  name: string;
  impact: number;
  value: string;
  explanation: string;
}

export interface RiskAnalysisResult {
  riskScore: number;
  riskStatus: 'SAFE' | 'WARNING' | 'HIGH_RISK';
  blocked: boolean;
  engineType: 'rule_based_explainable' | 'hybrid_rule_plus_gemini';
  modelDisclaimer: string;
  summary: string;
  aiExplanation: string;
  features: RiskFeatureContribution[];
  alerts: string[];
  recipientInfo: {
    mobile: string;
    name: string;
    isNewRecipient: boolean;
    priorConfirmedCount: number;
    communityReportCount: number;
    avgRating: number | null;
  };
}

export function evaluateTransactionRisk(params: {
  senderId: string;
  receiverId: string;
  receiverMobile: string;
  receiverName: string;
  amount: number;
  senderBalance: number;
  failedPinAttempts: number;
}): RiskAnalysisResult {
  const { senderId, receiverId, receiverMobile, receiverName, amount, senderBalance, failedPinAttempts } = params;

  const features: RiskFeatureContribution[] = [];
  const alerts: string[] = [];

  // Baseline risk prior
  let score = 8;
  features.push({
    name: 'Baseline Prior',
    impact: 8,
    value: 'Standard wallet transfer',
    explanation: 'Base starting risk score before inspecting transaction signals.',
  });

  // 1. Historical average send amount for this sender
  const avgRow = db
    .prepare(`SELECT AVG(amount) as avg_amt, COUNT(*) as cnt FROM transactions WHERE sender_id = ? AND status IN ('confirmed','sent_pending_confirm')`)
    .get(senderId) as { avg_amt: number | null; cnt: number };
  const avgAmt = avgRow.avg_amt && avgRow.avg_amt > 0 ? avgRow.avg_amt : 1500;
  const ratioToAvg = amount / avgAmt;

  if (ratioToAvg >= 8) {
    const impact = 24;
    score += impact;
    features.push({
      name: 'Unusual Amount Spike',
      impact,
      value: `₹${amount.toLocaleString('en-IN')} (${ratioToAvg.toFixed(1)}× avg)`,
      explanation: 'Amount is dramatically above your typical transfer average.',
    });
    alerts.push(`Unusual transaction amount: ${ratioToAvg.toFixed(1)}× higher than your usual average of ₹${Math.round(avgAmt).toLocaleString('en-IN')}.`);
  } else if (ratioToAvg >= 4) {
    const impact = 14;
    score += impact;
    features.push({
      name: 'Elevated Amount vs Avg',
      impact,
      value: `₹${amount.toLocaleString('en-IN')} (${ratioToAvg.toFixed(1)}× avg)`,
      explanation: 'Amount is notably larger than your past average.',
    });
    alerts.push(`Higher-than-usual payment amount compared to your history.`);
  } else {
    const impact = ratioToAvg <= 1.5 ? 2 : 6;
    score += impact;
    features.push({
      name: 'Amount vs Average',
      impact,
      value: `₹${amount.toLocaleString('en-IN')} vs ₹${Math.round(avgAmt).toLocaleString('en-IN')} avg`,
      explanation: 'Amount fits within your normal spending range.',
    });
  }

  // 2. Balance depletion ratio
  const balanceRatio = senderBalance > 0 ? amount / senderBalance : 1;
  if (balanceRatio >= 0.85 && amount >= 3000) {
    const impact = 15;
    score += impact;
    features.push({
      name: 'High Balance Share',
      impact,
      value: `${Math.round(balanceRatio * 100)}% of wallet`,
      explanation: 'Transfers draining almost the entire wallet carry elevated scam risk.',
    });
    alerts.push(`This payment uses ${Math.round(balanceRatio * 100)}% of your current available balance.`);
  }

  // 3. New recipient vs verified confirmed contact
  const pairRow = db
    .prepare(`SELECT COUNT(*) as total, SUM(CASE WHEN status = 'confirmed' THEN 1 ELSE 0 END) as confirmed FROM transactions WHERE sender_id = ? AND receiver_id = ?`)
    .get(senderId, receiverId) as { total: number; confirmed: number | null };
  const isNewRecipient = pairRow.total === 0;
  const priorConfirmedCount = pairRow.confirmed ?? 0;

  if (isNewRecipient) {
    const impact = amount >= 5000 ? 18 : 10;
    score += impact;
    features.push({
      name: 'New Recipient',
      impact,
      value: 'No prior transfers',
      explanation: 'First-time recipient accounts have no established trust history.',
    });
    if (amount >= 5000) {
      alerts.push(`First-time transfer of a large amount (₹${amount.toLocaleString('en-IN')}) to a new recipient.`);
    }
  } else if (priorConfirmedCount > 0) {
    const impact = -6;
    score += impact;
    features.push({
      name: 'Trusted Contact History',
      impact,
      value: `${priorConfirmedCount} Green Tick confirmed`,
      explanation: 'Previous confirmed transfers lower estimated risk.',
    });
  }

  // 4. Repeated transaction detection (last 10 minutes)
  const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const repeatRow = db
    .prepare(`SELECT COUNT(*) as cnt FROM transactions WHERE sender_id = ? AND receiver_id = ? AND created_at >= ?`)
    .get(senderId, receiverId, tenMinAgo) as { cnt: number };

  if (repeatRow.cnt >= 2) {
    const impact = 24;
    score += impact;
    features.push({
      name: 'Rapid Repeat Pattern',
      impact,
      value: `${repeatRow.cnt} transfers in 10 min`,
      explanation: 'Multiple back-to-back transfers to the same mobile may indicate error or coercion.',
    });
    alerts.push(`Detected ${repeatRow.cnt} recent transfers to ${receiverName} within the last 10 minutes.`);
  } else if (repeatRow.cnt === 1) {
    const impact = 10;
    score += impact;
    features.push({
      name: 'Recent Duplicate Check',
      impact,
      value: '1 transfer in 10 min',
      explanation: 'You recently paid this same recipient; verify this is not accidental.',
    });
    alerts.push(`You sent money to ${receiverName} within the last 10 minutes.`);
  }

  // 5. Community scam reports (clearly labeled as unverified!)
  const scamRow = db
    .prepare(`SELECT COUNT(*) as cnt FROM scam_reports WHERE target_mobile = ? AND status != 'dismissed'`)
    .get(receiverMobile) as { cnt: number };
  const communityReportCount = scamRow.cnt;

  if (communityReportCount >= 3) {
    const impact = 46;
    score += impact;
    features.push({
      name: 'Community Reports (Unverified)',
      impact,
      value: `${communityReportCount} open reports`,
      explanation: 'Multiple users submitted unverified scam warnings for this number.',
    });
    alerts.push(`Warning: ${communityReportCount} unverified community reports exist for ${receiverMobile}. Reports are user-submitted and not proof of fraud, but transfers are blocked for safety.`);
  } else if (communityReportCount > 0) {
    const impact = 22;
    score += impact;
    features.push({
      name: 'Community Reports (Unverified)',
      impact,
      value: `${communityReportCount} open report(s)`,
      explanation: 'At least one unverified community report was filed against this number.',
    });
    alerts.push(`Caution: ${communityReportCount} unverified community report(s) filed for this number.`);
  } else {
    features.push({
      name: 'Community Safety',
      impact: 0,
      value: '0 open reports',
      explanation: 'No community scam reports are recorded for this mobile number.',
    });
  }

  // 6. Multiple failed PIN attempts
  if (failedPinAttempts >= 3) {
    const impact = 28;
    score += impact;
    features.push({
      name: 'Failed PIN Attempts',
      impact,
      value: `${failedPinAttempts} recent failures`,
      explanation: 'Repeated invalid PIN entries trigger heightened account protection.',
    });
    alerts.push(`Multiple failed PIN attempts (${failedPinAttempts}) were detected on your account.`);
  } else if (failedPinAttempts > 0) {
    const impact = 8;
    score += impact;
    features.push({
      name: 'Failed PIN Attempts',
      impact,
      value: `${failedPinAttempts} recent failure(s)`,
      explanation: 'Recent incorrect PIN entry slightly increases scrutiny.',
    });
  }

  // 7. Absolute high-value check
  if (amount >= 40000) {
    const impact = 16;
    score += impact;
    features.push({
      name: 'Large Value Threshold',
      impact,
      value: `≥ ₹40,000 demo cap alert`,
      explanation: 'Very high single transfers require extra verification.',
    });
    alerts.push(`Large transfer amount of ₹${amount.toLocaleString('en-IN')} exceeds standard threshold.`);
  }

  // 8. Community review rating
  const ratingRow = db
    .prepare(`SELECT AVG(rating) as avg_rating FROM user_reviews WHERE target_mobile = ?`)
    .get(receiverMobile) as { avg_rating: number | null };
  const avgRating = ratingRow.avg_rating !== null ? Number(ratingRow.avg_rating.toFixed(1)) : null;

  const clampedScore = Math.max(0, Math.min(100, Math.round(score)));
  const riskStatus: 'SAFE' | 'WARNING' | 'HIGH_RISK' =
    clampedScore >= 70 ? 'HIGH_RISK' : clampedScore >= 35 ? 'WARNING' : 'SAFE';
  const blocked = riskStatus === 'HIGH_RISK';

  const summary =
    riskStatus === 'HIGH_RISK'
      ? `Blocked for protection: Risk score ${clampedScore}/100 due to high-risk signals.`
      : riskStatus === 'WARNING'
      ? `Proceed carefully: Elevated risk signals detected (${clampedScore}/100).`
      : `Normal transaction pattern and no suspicious activity detected.`;

  const aiExplanation =
    riskStatus === 'HIGH_RISK'
      ? `AccessiblePay AI stopped this demo transfer because the risk score reached ${clampedScore}/100. ${alerts[0] || 'Multiple high-risk factors triggered together.'} Please double-check the recipient before trying again.`
      : riskStatus === 'WARNING'
      ? `This payment has a moderate risk score of ${clampedScore}/100. ${alerts[0] || 'Review the recipient mobile number carefully.'} Confirm only if you personally know and trust ${receiverName}.`
      : `This transfer of ₹${amount.toLocaleString('en-IN')} to ${receiverName} looks safe (${clampedScore}/100). It matches your normal wallet usage.`;

  return {
    riskScore: clampedScore,
    riskStatus,
    blocked,
    engineType: 'rule_based_explainable',
    modelDisclaimer:
      'Transparent feature-attribution rule scorer (SHAP-style additive breakdown). Clearly labeled as rule-based heuristics — not a black-box trained ML model.',
    summary,
    aiExplanation,
    features,
    alerts,
    recipientInfo: {
      mobile: receiverMobile,
      name: receiverName,
      isNewRecipient,
      priorConfirmedCount,
      communityReportCount,
      avgRating,
    },
  };
}
