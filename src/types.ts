export type ScreenId =
  | 'home'
  | 'wallet'
  | 'send'
  | 'receive'
  | 'scan_qr'
  | 'my_qr'
  | 'history'
  | 'tx_detail'
  | 'cards'
  | 'scam_alerts'
  | 'report_scam'
  | 'converter'
  | 'offline'
  | 'analytics'
  | 'notifications'
  | 'profile'
  | 'accessibility'
  | 'languages'
  | 'admin';

export type LanguageCode = 'en' | 'ta' | 'hi' | 'te' | 'ml' | 'kn' | 'bn' | 'mr' | 'gu' | 'pa' | 'or' | 'ur';

export interface UserProfile {
  id: string;
  full_name: string;
  mobile: string;
  email: string;
  pin_length: number;
  avatar_url: string;
  role: string;
  failed_pin_attempts: number;
  pin_locked_until: number | null;
  created_at: string;
  balance: number;
  currency: string;
  wallet_code: string;
}

export interface UserSettings {
  language: LanguageCode;
  theme: 'light' | 'dark';
  high_contrast: number | boolean;
  font_scale: 'normal' | 'large' | 'xlarge';
  voice_auto_read: number | boolean;
  voice_captions: number | boolean;
  large_targets: number | boolean;
  simple_mode: number | boolean;
  notify_payments: number | boolean;
  notify_security: number | boolean;
}

export interface WalletContact {
  id: string;
  full_name: string;
  mobile: string;
  avatar_url: string;
  wallet_code: string;
  report_count: number;
  avg_rating: number | null;
}

export interface TransactionRecord {
  id: string;
  tx_code: string;
  sender_id: string;
  receiver_id: string;
  sender_name: string;
  sender_mobile: string;
  sender_avatar?: string;
  receiver_name: string;
  receiver_mobile: string;
  receiver_avatar?: string;
  amount: number;
  currency: string;
  category: string;
  note: string;
  mode: string;
  status: 'sent_pending_confirm' | 'confirmed' | 'failed' | 'blocked_high_risk';
  risk_score: number;
  risk_status: 'SAFE' | 'WARNING' | 'HIGH_RISK';
  created_at: string;
  updated_at: string;
  confirmed_at?: string | null;
  confirmation_note?: string | null;
}

export interface RiskFeature {
  name: string;
  impact: number;
  value: string;
  explanation: string;
}

export interface RiskAnalysisResponse {
  analysisId: string;
  riskScore: number;
  riskStatus: 'SAFE' | 'WARNING' | 'HIGH_RISK';
  blocked: boolean;
  engineType: 'rule_based_explainable' | 'hybrid_rule_plus_gemini';
  modelDisclaimer: string;
  summary: string;
  aiExplanation: string;
  features: RiskFeature[];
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

export interface VoiceIntentResponse {
  intent: string;
  amount: number | null;
  recipientMobile: string | null;
  recipientName: string | null;
  targetScreen: ScreenId | null;
  targetLanguage: LanguageCode | null;
  reply: string;
  usedGemini: boolean;
  requiresConfirmation: boolean;
}

export interface CreditCardItem {
  id: string;
  nickname: string;
  card_type: string;
  last4: string;
  expiry: string;
  credit_limit: number;
  available_credit: number;
  spend_alert_threshold: number;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  is_read: number;
  related_tx_id: string | null;
  created_at: string;
}

export interface OfflineQueueItem {
  id: string;
  client_queue_id: string;
  receiver_mobile: string;
  amount: number;
  note: string;
  status: 'queued' | 'synced' | 'conflict';
  conflict_reason: string;
  synced_tx_id: string | null;
  created_at: string;
  synced_at: string | null;
}

export interface SendDraft {
  mobile?: string;
  name?: string;
  amount?: string;
  note?: string;
  mode?: 'wallet' | 'qr' | 'voice';
}
