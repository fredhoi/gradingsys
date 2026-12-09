import {
  calculateJudgeWeightedScore,
  type CriterionConfig,
  type CriterionScoreInput,
} from "@/lib/scoringEngine";
import type {
  CompetitionGroupRow,
  GroupCriterionRow,
  GroupJudgeRow,
  ParticipantRow,
  ScoreItemRow,
  ScoreSubmissionRow,
  SubmitScoreWebhookPayload,
} from "@/types/database";

export interface LockedScoreItemView {
  criterionId: string;
  name: string;
  weight: number;
  score: number;
}

export interface LockedSubmissionView {
  submissionId: string;
  participantId: string;
  weightedTotal: number;
  submittedAt: string;
  lockedAt: string;
  items: LockedScoreItemView[];
  sheetsSynced?: boolean;
}

export interface JudgeGroupBundle {
  group: CompetitionGroupRow;
  criteria: GroupCriterionRow[];
  participants: ParticipantRow[];
  judgeRecord: GroupJudgeRow | null;
  submissionsByParticipant: Record<string, LockedSubmissionView>;
}

interface StoredAnonSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  userId: string;
}

const AUTH_STORAGE_KEY = "gradingsys_judge_anon_session_v1";
const DEMO_SUBMISSIONS_PREFIX = "gradingsys_judge_demo_submissions_v1";
const ADMIN_DEMO_STORE_KEY = "gradingsys_demo_store_v1";
const WEBHOOK_STORAGE_KEY = "gradingsys_google_sheets_webhook_url";

interface SharedDemoStoreState {
  groups: CompetitionGroupRow[];
  criteria: GroupCriterionRow[];
  specialAwards: Array<{ id: string; group_id: string; award_name: string; criterion_id: string; sort_order: number; created_at: string }>;
  participants: ParticipantRow[];
  judges: GroupJudgeRow[];
  submissions: ScoreSubmissionRow[];
  scoreItems: ScoreItemRow[];
  settlementResults: unknown[];
}

function readSharedDemoStore(): SharedDemoStoreState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(ADMIN_DEMO_STORE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as SharedDemoStoreState;
  } catch {
    return null;
  }
}

function writeSharedDemoStore(store: SharedDemoStoreState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ADMIN_DEMO_STORE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
}

function getSupabaseConfig(): { url: string; anonKey: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "");
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) {
    return null;
  }
  return { url, anonKey };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

export function resolveWebhookUrl(explicitUrl?: string | null): string {
  if (explicitUrl && explicitUrl.trim()) {
    return explicitUrl.trim();
  }
  const envUrl =
    process.env.NEXT_PUBLIC_WEBHOOK_URL?.trim() ||
    process.env.NEXT_PUBLIC_GOOGLE_SHEETS_WEBHOOK_URL?.trim();
  if (envUrl) {
    return envUrl;
  }
  if (typeof window !== "undefined") {
    return window.localStorage.getItem(WEBHOOK_STORAGE_KEY)?.trim() ?? "";
  }
  return "";
}

async function fetchWebhookUrlFromSupabase(accessToken: string): Promise<string> {
  try {
    const rows = await supabaseRestGet<Array<{ value: string }>>(
      "app_settings?key=eq.google_sheets_webhook_url&select=value&limit=1",
      accessToken
    );
    return rows[0]?.value?.trim() ?? "";
  } catch {
    return "";
  }
}

export function saveWebhookUrl(url: string): void {
  if (typeof window === "undefined") return;
  const trimmed = url.trim();
  if (trimmed) {
    window.localStorage.setItem(WEBHOOK_STORAGE_KEY, trimmed);
  } else {
    window.localStorage.removeItem(WEBHOOK_STORAGE_KEY);
  }
}

// ----------------------------------------------------------------------------
// Demo / Local Mode 資料（未設定 Supabase 環境變數時自動啟用）
// ----------------------------------------------------------------------------

const DEMO_GROUPS: CompetitionGroupRow[] = [
  {
    id: "demo-group-vocal",
    group_name: "歌唱組",
    status: "active",
    settled_at: null,
    created_at: "2026-12-07T08:00:00.000Z",
    updated_at: "2026-12-07T08:00:00.000Z",
  },
  {
    id: "demo-group-dance",
    group_name: "舞蹈組",
    status: "active",
    settled_at: null,
    created_at: "2026-12-07T08:30:00.000Z",
    updated_at: "2026-12-07T08:30:00.000Z",
  },
  {
    id: "demo-group-drama",
    group_name: "戲劇組",
    status: "settled",
    settled_at: "2026-12-07T11:00:00.000Z",
    created_at: "2026-12-07T07:00:00.000Z",
    updated_at: "2026-12-07T11:00:00.000Z",
  },
];

const DEMO_CRITERIA: Record<string, GroupCriterionRow[]> = {
  "demo-group-vocal": [
    {
      id: "crit-vocal-1",
      group_id: "demo-group-vocal",
      name: "技巧",
      weight: 40,
      sort_order: 1,
      created_at: "2026-12-07T08:00:00.000Z",
    },
    {
      id: "crit-vocal-2",
      group_id: "demo-group-vocal",
      name: "創意",
      weight: 30,
      sort_order: 2,
      created_at: "2026-12-07T08:00:00.000Z",
    },
    {
      id: "crit-vocal-3",
      group_id: "demo-group-vocal",
      name: "台風",
      weight: 30,
      sort_order: 3,
      created_at: "2026-12-07T08:00:00.000Z",
    },
  ],
  "demo-group-dance": [
    {
      id: "crit-dance-1",
      group_id: "demo-group-dance",
      name: "節奏與整齊度",
      weight: 45,
      sort_order: 1,
      created_at: "2026-12-07T08:30:00.000Z",
    },
    {
      id: "crit-dance-2",
      group_id: "demo-group-dance",
      name: "編舞創意",
      weight: 35,
      sort_order: 2,
      created_at: "2026-12-07T08:30:00.000Z",
    },
    {
      id: "crit-dance-3",
      group_id: "demo-group-dance",
      name: "舞台魅力",
      weight: 20,
      sort_order: 3,
      created_at: "2026-12-07T08:30:00.000Z",
    },
  ],
  "demo-group-drama": [
    {
      id: "crit-drama-1",
      group_id: "demo-group-drama",
      name: "演技張力",
      weight: 50,
      sort_order: 1,
      created_at: "2026-12-07T07:00:00.000Z",
    },
    {
      id: "crit-drama-2",
      group_id: "demo-group-drama",
      name: "劇本創意",
      weight: 30,
      sort_order: 2,
      created_at: "2026-12-07T07:00:00.000Z",
    },
    {
      id: "crit-drama-3",
      group_id: "demo-group-drama",
      name: "道具與默契",
      weight: 20,
      sort_order: 3,
      created_at: "2026-12-07T07:00:00.000Z",
    },
  ],
};

const DEMO_PARTICIPANTS: Record<string, ParticipantRow[]> = {
  "demo-group-vocal": [
    {
      id: "part-v-1",
      group_id: "demo-group-vocal",
      participant_code: "A01",
      name_or_class: "王小明 / 3年2班",
      performance_item: "自彈自唱《晴天》",
      display_order: 1,
      admin_bonuses: [],
      is_overtime: false,
      created_at: "2026-12-07T08:00:00.000Z",
    },
    {
      id: "part-v-2",
      group_id: "demo-group-vocal",
      participant_code: "A02",
      name_or_class: "陳詩涵 / 2年5班",
      performance_item: "獨唱《小幸運》",
      display_order: 2,
      admin_bonuses: [],
      is_overtime: false,
      created_at: "2026-12-07T08:00:00.000Z",
    },
    {
      id: "part-v-3",
      group_id: "demo-group-vocal",
      participant_code: "A03",
      name_or_class: "林宇軒 / 4年1班",
      performance_item: "阿卡貝拉重唱《稻香》",
      display_order: 3,
      admin_bonuses: [],
      is_overtime: false,
      created_at: "2026-12-07T08:00:00.000Z",
    },
    {
      id: "part-v-4",
      group_id: "demo-group-vocal",
      participant_code: "A04",
      name_or_class: "張語桐 / 5年3班",
      performance_item: "鋼琴彈唱《刻在我心底的名字》",
      display_order: 4,
      admin_bonuses: [],
      is_overtime: false,
      created_at: "2026-12-07T08:00:00.000Z",
    },
  ],
  "demo-group-dance": [
    {
      id: "part-d-1",
      group_id: "demo-group-dance",
      participant_code: "B01",
      name_or_class: "熱舞社 A 隊 / 國二聯隊",
      performance_item: "Street Jazz《Supernova》",
      display_order: 1,
      admin_bonuses: [],
      is_overtime: false,
      created_at: "2026-12-07T08:30:00.000Z",
    },
    {
      id: "part-d-2",
      group_id: "demo-group-dance",
      participant_code: "B02",
      name_or_class: "李佳穎 / 6年1班",
      performance_item: "現代舞《風之谷》",
      display_order: 2,
      admin_bonuses: [],
      is_overtime: false,
      created_at: "2026-12-07T08:30:00.000Z",
    },
    {
      id: "part-d-3",
      group_id: "demo-group-dance",
      participant_code: "B03",
      name_or_class: "霹靂雙人組 / 5年4班",
      performance_item: "Breaking Battle",
      display_order: 3,
      admin_bonuses: [],
      is_overtime: false,
      created_at: "2026-12-07T08:30:00.000Z",
    },
  ],
  "demo-group-drama": [
    {
      id: "part-dr-1",
      group_id: "demo-group-drama",
      participant_code: "C01",
      name_or_class: "戲劇社 / 3年1班",
      performance_item: "短劇《時光膠囊》",
      display_order: 1,
      admin_bonuses: [],
      is_overtime: false,
      created_at: "2026-12-07T07:00:00.000Z",
    },
  ],
};

function getDemoStorageKey(judgeCode: string, groupId: string): string {
  return `${DEMO_SUBMISSIONS_PREFIX}:${judgeCode.trim()}:${groupId}`;
}

function loadDemoSubmissions(
  judgeCode: string,
  groupId: string
): Record<string, LockedSubmissionView> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(getDemoStorageKey(judgeCode, groupId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, LockedSubmissionView>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveDemoSubmissions(
  judgeCode: string,
  groupId: string,
  map: Record<string, LockedSubmissionView>
): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(
    getDemoStorageKey(judgeCode, groupId),
    JSON.stringify(map)
  );
}

// ----------------------------------------------------------------------------
// Supabase Anonymous Auth + REST/RPC Client (Native Fetch)
// ----------------------------------------------------------------------------

async function readStoredSession(): Promise<StoredAnonSession | null> {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredAnonSession;
    if (!parsed.accessToken || !parsed.refreshToken || !parsed.userId) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeStoredSession(session: StoredAnonSession): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
}

async function ensureAnonymousSession(judgeCode: string): Promise<StoredAnonSession> {
  const cfg = getSupabaseConfig();
  if (!cfg) {
    throw new Error("Supabase environment variables are not configured.");
  }

  const existing = await readStoredSession();
  const nowSec = Math.floor(Date.now() / 1000);

  if (existing && existing.expiresAt > nowSec + 60) {
    return existing;
  }

  if (existing && existing.refreshToken) {
    const refreshRes = await fetch(
      `${cfg.url}/auth/v1/token?grant_type=refresh_token`,
      {
        method: "POST",
        headers: {
          apikey: cfg.anonKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ refresh_token: existing.refreshToken }),
      }
    );

    if (refreshRes.ok) {
      const data = await refreshRes.json();
      const refreshed: StoredAnonSession = {
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        expiresAt:
          typeof data.expires_at === "number"
            ? data.expires_at
            : nowSec + (Number(data.expires_in) || 3600),
        userId: data.user?.id ?? existing.userId,
      };
      writeStoredSession(refreshed);
      return refreshed;
    }
  }

  // Anonymous sign-up via Supabase GoTrue
  const signupRes = await fetch(`${cfg.url}/auth/v1/signup`, {
    method: "POST",
    headers: {
      apikey: cfg.anonKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      data: { judge_code: judgeCode },
    }),
  });

  if (!signupRes.ok) {
    const errText = await signupRes.text();
    throw new Error(`匿名登入失敗 (${signupRes.status}): ${errText}`);
  }

  const data = await signupRes.json();
  if (!data.access_token || !data.user?.id) {
    throw new Error("Supabase 未回傳有效的匿名登入憑證，請確認已啟用 Anonymous Sign-Ins。");
  }

  const created: StoredAnonSession = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt:
      typeof data.expires_at === "number"
        ? data.expires_at
        : nowSec + (Number(data.expires_in) || 3600),
    userId: data.user.id,
  };
  writeStoredSession(created);
  return created;
}

async function supabaseRestGet<T>(
  pathWithQuery: string,
  accessToken: string
): Promise<T> {
  const cfg = getSupabaseConfig();
  if (!cfg) throw new Error("Supabase not configured.");

  const res = await fetch(`${cfg.url}/rest/v1/${pathWithQuery}`, {
    method: "GET",
    headers: {
      apikey: cfg.anonKey,
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
    },
    cache: "no-store",
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`讀取資料失敗 (${res.status}): ${text}`);
  }

  return (await res.json()) as T;
}

export async function fetchCompetitionGroups(
  judgeCode: string
): Promise<CompetitionGroupRow[]> {
  if (!isSupabaseConfigured()) {
    const shared = readSharedDemoStore();
    if (shared) {
      return shared.groups.filter((g) => g.status === "active" || g.status === "settled");
    }
    return DEMO_GROUPS;
  }

  const session = await ensureAnonymousSession(judgeCode);
  return supabaseRestGet<CompetitionGroupRow[]>(
    "competition_groups?status=in.(active,settled)&order=created_at.desc",
    session.accessToken
  );
}

export async function fetchJudgeGroupBundle(
  group: CompetitionGroupRow,
  judgeCode: string
): Promise<JudgeGroupBundle> {
  if (!isSupabaseConfigured()) {
    const shared = readSharedDemoStore();
    if (shared && shared.groups.some((g) => g.id === group.id)) {
      const criteria = shared.criteria
        .filter((c) => c.group_id === group.id)
        .sort((a, b) => a.sort_order - b.sort_order);
      const participants = shared.participants
        .filter((p) => p.group_id === group.id)
        .sort((a, b) => a.display_order - b.display_order);
      const existingJudge =
        shared.judges.find(
          (j) =>
            j.group_id === group.id &&
            j.judge_code.toLowerCase() === judgeCode.trim().toLowerCase()
        ) ?? null;

      const submissionsByParticipant: Record<string, LockedSubmissionView> = {};
      if (existingJudge) {
        const judgeSubs = shared.submissions.filter(
          (s) => s.group_id === group.id && s.judge_id === existingJudge.id
        );
        for (const sub of judgeSubs) {
          const items = shared.scoreItems
            .filter((si) => si.submission_id === sub.id)
            .map((si) => ({
              criterionId: si.criterion_id,
              name: si.criterion_name,
              weight: Number(si.weight_snapshot),
              score: Number(si.score),
            }));
          submissionsByParticipant[sub.participant_id] = {
            submissionId: sub.id,
            participantId: sub.participant_id,
            weightedTotal: Number(sub.weighted_total),
            submittedAt: sub.submitted_at,
            lockedAt: sub.locked_at,
            items,
          };
        }
      }

      const scoredCount = Object.keys(submissionsByParticipant).length;
      const nowIso = new Date().toISOString();
      const judgeRecord: GroupJudgeRow = existingJudge ?? {
        id: `demo-judge-${judgeCode}-${group.id}`,
        group_id: group.id,
        auth_user_id: "demo-anon-user",
        judge_code: judgeCode,
        display_label: judgeCode,
        status:
          participants.length > 0 && scoredCount >= participants.length
            ? "completed"
            : scoredCount > 0
              ? "active"
              : "pending",
        joined_at: nowIso,
        last_active_at: nowIso,
        completed_at:
          participants.length > 0 && scoredCount >= participants.length ? nowIso : null,
        created_at: nowIso,
      };

      return {
        group,
        criteria,
        participants,
        judgeRecord,
        submissionsByParticipant,
      };
    }

    const criteria = DEMO_CRITERIA[group.id] ?? [];
    const participants = DEMO_PARTICIPANTS[group.id] ?? [];
    const submissionsByParticipant = loadDemoSubmissions(judgeCode, group.id);
    const scoredCount = Object.keys(submissionsByParticipant).length;

    const judgeRecord: GroupJudgeRow = {
      id: `demo-judge-${judgeCode}-${group.id}`,
      group_id: group.id,
      auth_user_id: "demo-anon-user",
      judge_code: judgeCode,
      display_label: judgeCode,
      status:
        participants.length > 0 && scoredCount >= participants.length
          ? "completed"
          : scoredCount > 0
            ? "active"
            : "pending",
      joined_at: new Date().toISOString(),
      last_active_at: new Date().toISOString(),
      completed_at:
        participants.length > 0 && scoredCount >= participants.length
          ? new Date().toISOString()
          : null,
      created_at: new Date().toISOString(),
    };

    return {
      group,
      criteria,
      participants,
      judgeRecord,
      submissionsByParticipant,
    };
  }

  const cfg = getSupabaseConfig()!;
  const session = await ensureAnonymousSession(judgeCode);
  const encodedGroupId = encodeURIComponent(group.id);

  // 先認領或驗證匿名評審席次（將 auth.uid() 綁定至對應 Judge-01..Judge-N）
  const claimRes = await fetch(`${cfg.url}/rest/v1/rpc/claim_judge_seat`, {
    method: "POST",
    headers: {
      apikey: cfg.anonKey,
      Authorization: `Bearer ${session.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      p_group_id: group.id,
      p_judge_code: judgeCode,
    }),
  });

  if (!claimRes.ok) {
    const errText = await claimRes.text();
    throw new Error(`無法認領評審席次 (${claimRes.status}): ${errText}`);
  }

  const judgeRecord = (await claimRes.json()) as GroupJudgeRow;

  const [criteria, participants, submissions] = await Promise.all([
    supabaseRestGet<GroupCriterionRow[]>(
      `group_criteria?group_id=eq.${encodedGroupId}&order=sort_order.asc,name.asc`,
      session.accessToken
    ),
    supabaseRestGet<ParticipantRow[]>(
      `participants?group_id=eq.${encodedGroupId}&order=display_order.asc,participant_code.asc`,
      session.accessToken
    ),
    supabaseRestGet<ScoreSubmissionRow[]>(
      `score_submissions?group_id=eq.${encodedGroupId}&select=id,group_id,participant_id,judge_id,weighted_total,is_locked,submitted_at,locked_at`,
      session.accessToken
    ),
  ]);

  const submissionIds = submissions.map((s) => s.id);
  let scoreItems: ScoreItemRow[] = [];
  if (submissionIds.length > 0) {
    const inList = submissionIds.map((id) => encodeURIComponent(id)).join(",");
    scoreItems = await supabaseRestGet<ScoreItemRow[]>(
      `score_items?submission_id=in.(${inList})`,
      session.accessToken
    );
  }

  const itemsBySubmission = new Map<string, LockedScoreItemView[]>();
  for (const item of scoreItems) {
    const list = itemsBySubmission.get(item.submission_id) ?? [];
    list.push({
      criterionId: item.criterion_id,
      name: item.criterion_name,
      weight: Number(item.weight_snapshot),
      score: Number(item.score),
    });
    itemsBySubmission.set(item.submission_id, list);
  }

  const submissionsByParticipant: Record<string, LockedSubmissionView> = {};
  for (const sub of submissions) {
    submissionsByParticipant[sub.participant_id] = {
      submissionId: sub.id,
      participantId: sub.participant_id,
      weightedTotal: Number(sub.weighted_total),
      submittedAt: sub.submitted_at,
      lockedAt: sub.locked_at,
      items: itemsBySubmission.get(sub.id) ?? [],
    };
  }

  return {
    group,
    criteria,
    participants,
    judgeRecord,
    submissionsByParticipant,
  };
}

// ----------------------------------------------------------------------------
// Google Sheets 實時同步（規範第五條：嚴禁使用 application/json）
// ----------------------------------------------------------------------------

export async function syncScoreToGoogleSheets(
  webhookUrl: string,
  payload: SubmitScoreWebhookPayload
): Promise<boolean> {
  const trimmedUrl = webhookUrl.trim();
  if (!trimmedUrl) return false;

  try {
    const res = await fetch(trimmedUrl, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain;charset=utf-8",
      },
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export interface SubmitJudgeScoreParams {
  group: CompetitionGroupRow;
  criteria: GroupCriterionRow[];
  participant: ParticipantRow;
  judgeCode: string;
  scoresByCriterionId: Record<string, number>;
  webhookUrl?: string;
}

export async function submitAndLockScore(
  params: SubmitJudgeScoreParams
): Promise<LockedSubmissionView> {
  const { group, criteria, participant, judgeCode, scoresByCriterionId, webhookUrl } =
    params;

  if (group.status !== "active") {
    throw new Error("此組別目前非開放評分狀態，無法送出評分。");
  }

  const engineCriteria: CriterionConfig[] = criteria.map((c) => ({
    name: c.name,
    weight: Number(c.weight),
  }));

  const engineScores: CriterionScoreInput[] = criteria.map((c) => {
    const val = scoresByCriterionId[c.id];
    if (typeof val !== "number" || !Number.isFinite(val)) {
      throw new Error(`請填寫「${c.name}」的有效分數（1 至 100）。`);
    }
    return { name: c.name, score: val };
  });

  const computed = calculateJudgeWeightedScore(engineCriteria, engineScores);
  const nowIso = new Date().toISOString();

  let submissionId = "";

  if (!isSupabaseConfigured()) {
    const shared = readSharedDemoStore();
    if (shared && shared.groups.some((g) => g.id === group.id)) {
      let judgeRow = shared.judges.find(
        (j) =>
          j.group_id === group.id &&
          j.judge_code.toLowerCase() === judgeCode.trim().toLowerCase()
      );
      if (!judgeRow) {
        judgeRow = {
          id: `demo-judge-${judgeCode}-${group.id}`,
          group_id: group.id,
          auth_user_id: null,
          judge_code: judgeCode.trim(),
          display_label: judgeCode.trim(),
          status: "active",
          joined_at: nowIso,
          last_active_at: nowIso,
          completed_at: null,
          created_at: nowIso,
        };
        shared.judges.push(judgeRow);
      }

      const duplicate = shared.submissions.some(
        (s) =>
          s.group_id === group.id &&
          s.participant_id === participant.id &&
          s.judge_id === judgeRow!.id
      );
      if (duplicate) {
        throw new Error("您已對此參賽者完成評分並鎖定，禁止重複提交。");
      }

      submissionId = `demo-sub-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const submissionRow: ScoreSubmissionRow = {
        id: submissionId,
        group_id: group.id,
        participant_id: participant.id,
        judge_id: judgeRow.id,
        weighted_total: computed.weightedTotal,
        is_locked: true,
        submitted_at: nowIso,
        locked_at: nowIso,
      };
      shared.submissions.push(submissionRow);

      const newItems: ScoreItemRow[] = criteria.map((c) => ({
        id: `demo-item-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        group_id: group.id,
        submission_id: submissionId,
        criterion_id: c.id,
        criterion_name: c.name,
        weight_snapshot: Number(c.weight),
        score: scoresByCriterionId[c.id],
        created_at: nowIso,
      }));
      shared.scoreItems.push(...newItems);

      const totalParticipants = shared.participants.filter((p) => p.group_id === group.id).length;
      const judgeScoredCount = shared.submissions.filter(
        (s) => s.group_id === group.id && s.judge_id === judgeRow!.id
      ).length;
      judgeRow.joined_at = judgeRow.joined_at ?? nowIso;
      judgeRow.last_active_at = nowIso;
      judgeRow.status =
        totalParticipants > 0 && judgeScoredCount >= totalParticipants ? "completed" : "active";
      judgeRow.completed_at = judgeRow.status === "completed" ? nowIso : null;

      writeSharedDemoStore(shared);

      const lockedView: LockedSubmissionView = {
        submissionId,
        participantId: participant.id,
        weightedTotal: computed.weightedTotal,
        submittedAt: nowIso,
        lockedAt: nowIso,
        items: criteria.map((c) => ({
          criterionId: c.id,
          name: c.name,
          weight: Number(c.weight),
          score: scoresByCriterionId[c.id],
        })),
      };

      const resolvedWebhook = resolveWebhookUrl(webhookUrl);
      if (resolvedWebhook) {
        lockedView.sheetsSynced = await syncScoreToGoogleSheets(resolvedWebhook, {
          action: "submit_score",
          data: {
            groupName: group.group_name,
            judgeId: judgeCode,
            participantId: participant.participant_code,
            participantName: participant.name_or_class,
            performanceItem: participant.performance_item,
            scores: computed.scoresWithWeights,
            weightedTotal: computed.weightedTotal,
          },
        });
      }

      return lockedView;
    }

    const existing = loadDemoSubmissions(judgeCode, group.id);
    if (existing[participant.id]) {
      throw new Error("您已對此參賽者完成評分並鎖定，禁止重複提交。");
    }

    submissionId = `demo-sub-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const lockedView: LockedSubmissionView = {
      submissionId,
      participantId: participant.id,
      weightedTotal: computed.weightedTotal,
      submittedAt: nowIso,
      lockedAt: nowIso,
      items: criteria.map((c) => ({
        criterionId: c.id,
        name: c.name,
        weight: Number(c.weight),
        score: scoresByCriterionId[c.id],
      })),
    };

    const resolvedWebhook = resolveWebhookUrl(webhookUrl);
    if (resolvedWebhook) {
      lockedView.sheetsSynced = await syncScoreToGoogleSheets(resolvedWebhook, {
        action: "submit_score",
        data: {
          groupName: group.group_name,
          judgeId: judgeCode,
          participantId: participant.participant_code,
          participantName: participant.name_or_class,
          performanceItem: participant.performance_item,
          scores: computed.scoresWithWeights,
          weightedTotal: computed.weightedTotal,
        },
      });
    }

    existing[participant.id] = lockedView;
    saveDemoSubmissions(judgeCode, group.id, existing);
    return lockedView;
  }

  const cfg = getSupabaseConfig()!;
  const session = await ensureAnonymousSession(judgeCode);

  const rpcRes = await fetch(`${cfg.url}/rest/v1/rpc/submit_locked_score`, {
    method: "POST",
    headers: {
      apikey: cfg.anonKey,
      Authorization: `Bearer ${session.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      p_group_id: group.id,
      p_participant_id: participant.id,
      p_scores: scoresByCriterionId,
    }),
  });

  if (!rpcRes.ok) {
    const errText = await rpcRes.text();
    if (
      errText.includes("duplicate key") ||
      errText.includes("unique") ||
      errText.includes("23505")
    ) {
      throw new Error("您已對此參賽者完成評分並鎖定，資料庫拒絕重複提交。");
    }
    throw new Error(`提交評分失敗 (${rpcRes.status}): ${errText}`);
  }

  const rpcData = await rpcRes.json();
  submissionId = typeof rpcData === "string" ? rpcData : String(rpcData);

  let sheetsSynced: boolean | undefined;
  const resolvedWebhook =
    (await fetchWebhookUrlFromSupabase(session.accessToken)) ||
    resolveWebhookUrl(webhookUrl);
  if (resolvedWebhook) {
    sheetsSynced = await syncScoreToGoogleSheets(resolvedWebhook, {
      action: "submit_score",
      data: {
        groupName: group.group_name,
        judgeId: judgeCode,
        participantId: participant.participant_code,
        participantName: participant.name_or_class,
        performanceItem: participant.performance_item,
        scores: computed.scoresWithWeights,
        weightedTotal: computed.weightedTotal,
      },
    });
  }

  return {
    submissionId,
    participantId: participant.id,
    weightedTotal: computed.weightedTotal,
    submittedAt: nowIso,
    lockedAt: nowIso,
    items: criteria.map((c) => ({
      criterionId: c.id,
      name: c.name,
      weight: Number(c.weight),
      score: scoresByCriterionId[c.id],
    })),
    sheetsSynced,
  };
}
