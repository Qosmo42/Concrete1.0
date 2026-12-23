export interface User {
  user_id: string;
  display_name: string;
  email: string;
}
export interface Dataset {
  dataset_id: string;
  dataset_name: string;
  description: string;
  schema_policy: string;
  notification_email: string;
  last_run_id: string;
  last_run_status: string;
  last_quality_score: string;
}
export interface Session {
  user: User;
  token: string;
}
export interface Rule {
  rule_type: string;
  column_or_columns: string[];
  parameters: Record<string, any>;
  enabled?: boolean;
  severity?: string;
  failure_threshold?: number;
}
export interface Run {
  run_id: string;
  dataset_id: string;
  dataset_name: string;
  status: string;
  created_at: string;
  quality_score: string;
  row_count: string;
  clean_row_count: string;
  quarantined_row_count: string;
  anomaly_count: string;
  source_file_name: string;
}
export interface Ses {
  simulation: boolean;
  sender_email: string;
  sender_status: string;
  user_email: string;
  user_email_status: string;
  region: string;
  sandbox_mode: boolean;
  sending_enabled: boolean;
}
export interface Upload {
  upload_id: string;
  multipart: boolean;
  parts: { url: string; size: number; part_number: number }[];
}
