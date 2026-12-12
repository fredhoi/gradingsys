/**
 * Supabase PostgreSQL Schema 對應之 TypeScript 型別定義
 * 與 Google Sheets Webhook 標準 Payload 型別
 */

export type GroupStatus = "draft" | "active" | "settled";

export type JudgeStatus = "pending" | "active" | "completed" | "revoked";

export interface AdminBonusItem {
  id: string;
  name: string;
  points: number;
}

export interface CompetitionSettingsRow {
  id: number;
  judge_count: number;
  updated_at: string;
}

export interface CompetitionGroupRow {
  id: string;
  group_name: string;
  status: GroupStatus;
  judge_count?: number;
  bonus_presets?: string[];
  enable_class_participation?: boolean;
  class_participation_max_points?: number;
  sort_order: number;
  settled_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface GroupCriterionRow {
  id: string;
  group_id: string;
  name: string;
  weight: number;
  description?: string | null;
  sort_order: number;
  created_at: string;
}

export interface SpecialAwardRow {
  id: string;
  group_id: string;
  award_name: string;
  criterion_id: string;
  sort_order: number;
  created_at: string;
}

export interface ParticipantRow {
  id: string;
  group_id: string;
  participant_code: string;
  name_or_class: string;
  performance_item: string;
  display_order: number;
  admin_bonuses: AdminBonusItem[];
  is_overtime: boolean;
  total_class_size?: number | null;
  actual_attendance?: number | null;
  created_at: string;
}

export interface GroupJudgeRow {
  id: string;
  group_id: string;
  auth_user_id: string | null;
  judge_code: string;
  display_label: string | null;
  status: JudgeStatus;
  joined_at: string | null;
  last_active_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface JudgeGroupProgressRow {
  judge_id: string;
  group_id: string;
  judge_code: string;
  display_label: string | null;
  status: JudgeStatus;
  joined_at: string | null;
  last_active_at: string | null;
  completed_at: string | null;
  total_participants: number;
  scored_count: number;
}

export interface ScoreSubmissionRow {
  id: string;
  group_id: string;
  participant_id: string;
  judge_id: string;
  weighted_total: number;
  is_locked: true;
  submitted_at: string;
  locked_at: string;
}

export interface ScoreItemRow {
  id: string;
  group_id: string;
  submission_id: string;
  criterion_id: string;
  criterion_name: string;
  weight_snapshot: number;
  score: number;
  created_at: string;
}

export interface SettlementResultRow {
  id: string;
  group_id: string;
  participant_id: string;
  participant_code: string;
  participant_name: string;
  performance_item: string;
  judge_count: number;
  is_trimmed: boolean;
  dropped_low: number | null;
  dropped_high: number | null;
  judges_average: number | null;
  admin_bonus_total: number;
  admin_bonus_detail: string;
  overtime_penalty: number;
  final_average: number | null;
  rank_number: number | null;
  rank_label: string;
  awards: string[];
  criterion_averages: Record<string, number>;
  judges_breakdown: string;
  settled_at: string;
}

// ----------------------------------------------------------------------------
// Google Sheets Apps Script Webhook 標準 JSON Payload 型別（規範第五節）
// ----------------------------------------------------------------------------

export interface TestWebhookPayload {
  action: "test";
}

export interface SubmitScoreWebhookPayload {
  action: "submit_score";
  submittedAt: string;
  groupName: string;
  judgeCode: string;
  participantNumber: string;
  participantName: string;
  performanceItem: string;
  weightedTotal: number;
  criteriaBreakdown: Record<string, number>;
}

export interface SettleGroupWebhookResultItem {
  participantId: string;
  participantNumber: string;
  participantName: string;
  performanceItem: string;
  judgesBreakdown: string;
  judgeScoresBreakdown: Record<string, number>;
  judgesAverage: number | null;
  criteriaAveragesBreakdown: Record<string, number>;
  adminBonusTotal: number;
  adminBonusDetail: string;
  adminBonusesBreakdown: Record<string, number>;
  overtimePenalty: number;
  finalAverage: number | null;
  rank: string;
  awards: string[];
  award: string;
}

export interface SettleGroupWebhookPayload {
  action: "settle_group";
  settledAt: string;
  groupName: string;
  results: SettleGroupWebhookResultItem[];
}

export type GoogleSheetsWebhookPayload =
  | TestWebhookPayload
  | SubmitScoreWebhookPayload
  | SettleGroupWebhookPayload;
