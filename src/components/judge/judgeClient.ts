import {
  calculateJudgeWeightedScore,
  type CriterionConfig,
  type CriterionScoreInput,
} from "@/lib/scoringEngine";
import type {
  CompetitionGroupRow,
  GroupCriterionRow,
  GroupJudgeRow,
  GroupStatus,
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

async function fetchWebhookUrlFromSupabase(): Promise<string> {
  try {
    const rows = await supabaseRestRequest<Array<{ value: string }>>(
      "app_settings?key=eq.google_sheets_webhook_url&select=value&limit=1"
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
    sort_order: 1,
    settled_at: null,
    created_at: "2026-12-07T08:00:00.000Z",
    updated_at: "2026-12-07T08:00:00.000Z",
  },
  {
    id: "demo-group-dance",
    group_name: "舞蹈組",
    status: "active",
    sort_order: 2,
    settled_at: null,
    created_at: "2026-12-07T08:30:00.000Z",
    updated_at: "2026-12-07T08:30:00.000Z",
  },
  {
    id: "demo-group-drama",
    group_name: "戲劇組",
    status: "settled",
    sort_order: 3,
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
      description: "音準穩定度、節奏掌握與歌唱技巧表現",
      sort_order: 1,
      created_at: "2026-12-07T08:00:00.000Z",
    },
    {
      id: "crit-vocal-2",
      group_id: "demo-group-vocal",
      name: "創意",
      weight: 30,
      description: "編曲改編巧思與曲目詮釋特色",
      sort_order: 2,
      created_at: "2026-12-07T08:00:00.000Z",
    },
    {
      id: "crit-vocal-3",
      group_id: "demo-group-vocal",
      name: "台風",
      weight: 30,
      description: "舞台魅力、情感表達與觀眾互動",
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
      description: "動作精準度、隊形變換與團隊默契",
      sort_order: 1,
      created_at: "2026-12-07T08:30:00.000Z",
    },
    {
      id: "crit-dance-2",
      group_id: "demo-group-dance",
      name: "編舞創意",
      weight: 35,
      description: "",
      sort_order: 2,
      created_at: "2026-12-07T08:30:00.000Z",
    },
    {
      id: "crit-dance-3",
      group_id: "demo-group-dance",
      name: "舞台魅力",
      weight: 20,
      description: "",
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
      description: "",
      sort_order: 1,
      created_at: "2026-12-07T07:00:00.000Z",
    },
    {
      id: "crit-drama-2",
      group_id: "demo-group-drama",
      name: "劇本創意",
      weight: 30,
      description: "",
      sort_order: 2,
      created_at: "2026-12-07T07:00:00.000Z",
    },
    {
      id: "crit-drama-3",
      group_id: "demo-group-drama",
      name: "道具與默契",
      weight: 20,
      description: "",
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
// Supabase Anon REST Client (Native Fetch — 不強制依賴匿名登入)
// ----------------------------------------------------------------------------

async function supabaseRestRequest<T>(
  pathWithQuery: string,
  options: RequestInit = {}
): Promise<T> {
  const cfg = getSupabaseConfig();
  if (!cfg) throw new Error("Supabase not configured.");

  const headers: Record<string, string> = {
    apikey: cfg.anonKey,
    Authorization: `Bearer ${cfg.anonKey}`,
    Accept: "application/json",
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...(options.headers as Record<string, string> | undefined),
  };

  const res = await fetch(`${cfg.url}/rest/v1/${pathWithQuery}`, {
    cache: "no-store",
    ...options,
    headers,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`資料庫請求失敗 (${res.status}): ${errText}`);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

async function resolveJudgeSeat(
  groupId: string,
  groupName: string,
  judgeCode: string
): Promise<GroupJudgeRow> {
  const trimmedCode = judgeCode.trim();
  if (!trimmedCode) {
    throw new Error("請輸入有效的評審代碼。");
  }

  const encodedGroupId = encodeURIComponent(groupId);
  const judges = await supabaseRestRequest<GroupJudgeRow[]>(
    `group_judges?group_id=eq.${encodedGroupId}&select=*`
  );

  const matched = judges.find(
    (j) => j.judge_code.toLowerCase() === trimmedCode.toLowerCase()
  );

  if (!matched) {
    throw new Error(
      `評審代碼「${trimmedCode}」尚未派發至「${groupName}」，請確認代碼或聯繫管理員。`
    );
  }

  if (matched.status === "revoked") {
    throw new Error(`評審代碼「${trimmedCode}」已被停用，請聯繫管理員。`);
  }

  return matched;
}

function sortGroupsByOrder(
  groups: CompetitionGroupRow[]
): CompetitionGroupRow[] {
  return [...groups]
    .map((g) => ({ ...g, sort_order: Number(g.sort_order ?? 0) }))
    .sort((a, b) => {
      const orderDiff = a.sort_order - b.sort_order;
      if (orderDiff !== 0) return orderDiff;
      return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    });
}

export async function fetchCompetitionGroups(
  _judgeCode?: string
): Promise<CompetitionGroupRow[]> {
  if (!isSupabaseConfigured()) {
    const shared = readSharedDemoStore();
    if (shared) {
      return sortGroupsByOrder(shared.groups);
    }
    return sortGroupsByOrder(DEMO_GROUPS);
  }

  try {
    const rows = await supabaseRestRequest<CompetitionGroupRow[]>(
      "competition_groups?select=*&order=sort_order.asc,created_at.asc"
    );
    return sortGroupsByOrder(rows);
  } catch {
    const rows = await supabaseRestRequest<CompetitionGroupRow[]>(
      "competition_groups?select=*&order=created_at.asc"
    );
    return sortGroupsByOrder(rows);
  }
}

export async function fetchLatestGroupStatus(
  groupId: string
): Promise<GroupStatus | null> {
  if (!isSupabaseConfigured()) {
    const shared = readSharedDemoStore();
    if (shared) {
      return shared.groups.find((g) => g.id === groupId)?.status ?? null;
    }
    return DEMO_GROUPS.find((g) => g.id === groupId)?.status ?? null;
  }

  const rows = await supabaseRestRequest<Array<{ id: string; status: GroupStatus }>>(
    `competition_groups?id=eq.${encodeURIComponent(groupId)}&select=id,status&limit=1`
  );
  return rows[0]?.status ?? null;
}

export function subscribeToJudgeGroupsRealtime(
  onGroupsChange: () => void
): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  const handleVisibility = () => {
    if (document.visibilityState === "visible") {
      onGroupsChange();
    }
  };
  const handleFocus = () => {
    onGroupsChange();
  };

  window.addEventListener("focus", handleFocus);
  document.addEventListener("visibilitychange", handleVisibility);

  if (!isSupabaseConfigured()) {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === ADMIN_DEMO_STORE_KEY) {
        onGroupsChange();
      }
    };
    window.addEventListener("storage", handleStorage);
    const pollTimer = setInterval(onGroupsChange, 5000);
    return () => {
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("storage", handleStorage);
      clearInterval(pollTimer);
    };
  }

  const cfg = getSupabaseConfig()!;
  const wsBase = cfg.url.replace(/^https:/, "wss:").replace(/^http:/, "ws:");
  const wsUrl = `${wsBase}/realtime/v1/websocket?apikey=${encodeURIComponent(
    cfg.anonKey
  )}&vsn=1.0.0`;

  let closed = false;
  let ws: WebSocket | null = null;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let refCounter = 1;
  const fallbackPollTimer = setInterval(onGroupsChange, 5000);

  try {
    ws = new WebSocket(wsUrl);
  } catch {
    ws = null;
  }

  if (ws) {
    ws.onopen = () => {
      if (closed || !ws || ws.readyState !== WebSocket.OPEN) return;
      const ref = String(refCounter++);
      ws.send(
        JSON.stringify({
          topic: "realtime:public:competition_groups",
          event: "phx_join",
          payload: {
            config: {
              broadcast: { self: false },
              presence: { key: "" },
              postgres_changes: [
                {
                  event: "*",
                  schema: "public",
                  table: "competition_groups",
                },
              ],
            },
            access_token: cfg.anonKey,
          },
          ref,
        })
      );

      heartbeatTimer = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              topic: "phoenix",
              event: "heartbeat",
              payload: {},
              ref: String(refCounter++),
            })
          );
        }
      }, 25000);
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.event === "postgres_changes") {
          onGroupsChange();
        }
      } catch {
        // Ignore malformed frames
      }
    };
  }

  return () => {
    closed = true;
    window.removeEventListener("focus", handleFocus);
    document.removeEventListener("visibilitychange", handleVisibility);
    clearInterval(fallbackPollTimer);
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      ws.close();
    }
  };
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

  const encodedGroupId = encodeURIComponent(group.id);
  const matchedJudge = await resolveJudgeSeat(
    group.id,
    group.group_name,
    judgeCode
  );

  // 非阻斷式更新評審在線狀態與最後活動時間（同步反映於 judge_group_progress）
  const nowIso = new Date().toISOString();
  const nextStatus =
    matchedJudge.status === "pending" ? "active" : matchedJudge.status;
  let judgeRecord: GroupJudgeRow = {
    ...matchedJudge,
    joined_at: matchedJudge.joined_at ?? nowIso,
    last_active_at: nowIso,
    status: nextStatus,
  };
  try {
    const updatedRows = await supabaseRestRequest<GroupJudgeRow[]>(
      `group_judges?id=eq.${encodeURIComponent(matchedJudge.id)}`,
      {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({
          joined_at: judgeRecord.joined_at,
          last_active_at: nowIso,
          status: nextStatus,
        }),
      }
    );
    if (updatedRows?.[0]) {
      judgeRecord = updatedRows[0];
    }
  } catch {
    // Graceful fallback: continue loading group criteria & participants
  }

  const encodedJudgeId = encodeURIComponent(judgeRecord.id);
  const [criteria, participants, submissions] = await Promise.all([
    supabaseRestRequest<GroupCriterionRow[]>(
      `group_criteria?group_id=eq.${encodedGroupId}&order=sort_order.asc,name.asc`
    ),
    supabaseRestRequest<ParticipantRow[]>(
      `participants?group_id=eq.${encodedGroupId}&order=display_order.asc,participant_code.asc`
    ),
    supabaseRestRequest<ScoreSubmissionRow[]>(
      `score_submissions?group_id=eq.${encodedGroupId}&judge_id=eq.${encodedJudgeId}&select=id,group_id,participant_id,judge_id,weighted_total,is_locked,submitted_at,locked_at`
    ),
  ]);

  const submissionIds = submissions.map((s) => s.id);
  let scoreItems: ScoreItemRow[] = [];
  if (submissionIds.length > 0) {
    const inList = submissionIds.map((id) => encodeURIComponent(id)).join(",");
    scoreItems = await supabaseRestRequest<ScoreItemRow[]>(
      `score_items?submission_id=in.(${inList})`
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
    criteria: criteria.map((c) => ({ ...c, description: c.description ?? "" })),
    participants,
    judgeRecord,
    submissionsByParticipant,
  };
}

// ----------------------------------------------------------------------------
// Google Sheets 實時同步（規範第五條：嚴禁使用 application/json）
// ----------------------------------------------------------------------------

export function buildSubmitScoreWebhookPayload(params: {
  submittedAt: string;
  groupName: string;
  judgeCode: string;
  participantCode: string;
  participantName: string;
  performanceItem: string;
  scoresWithWeights: Array<{ name: string; score: number; weight: number }>;
  weightedTotal: number;
}): SubmitScoreWebhookPayload {
  const criteriaBreakdown: Record<string, number> = {};
  for (const item of params.scoresWithWeights) {
    criteriaBreakdown[`[評分項] ${item.name} (${item.weight}%)`] = item.score;
  }

  return {
    action: "submit_score",
    data: {
      submittedAt: params.submittedAt,
      groupName: params.groupName,
      judgeId: params.judgeCode,
      judgeCode: params.judgeCode,
      participantId: params.participantCode,
      participantNumber: params.participantCode,
      participantName: params.participantName,
      performanceItem: params.performanceItem,
      scores: params.scoresWithWeights,
      criteriaBreakdown,
      weightedTotal: params.weightedTotal,
    },
  };
}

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

  // 送出前二次檢查組別最新狀態，防止管理員退回準備中後仍寫入
  const latestStatus = await fetchLatestGroupStatus(group.id);
  if (latestStatus === "draft") {
    throw new Error("目前組別已暫停開放評分（準備中），暫時無法送出成績");
  }
  if (latestStatus !== null && latestStatus !== "active") {
    throw new Error("此組別目前非開放評分狀態，無法送出評分。");
  }
  if (group.status !== "active") {
    throw new Error(
      group.status === "draft"
        ? "目前組別已暫停開放評分（準備中），暫時無法送出成績"
        : "此組別目前非開放評分狀態，無法送出評分。"
    );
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
        lockedView.sheetsSynced = await syncScoreToGoogleSheets(
          resolvedWebhook,
          buildSubmitScoreWebhookPayload({
            submittedAt: nowIso,
            groupName: group.group_name,
            judgeCode,
            participantCode: participant.participant_code,
            participantName: participant.name_or_class,
            performanceItem: participant.performance_item,
            scoresWithWeights: computed.scoresWithWeights,
            weightedTotal: computed.weightedTotal,
          })
        );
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
      lockedView.sheetsSynced = await syncScoreToGoogleSheets(
        resolvedWebhook,
        buildSubmitScoreWebhookPayload({
          submittedAt: nowIso,
          groupName: group.group_name,
          judgeCode,
          participantCode: participant.participant_code,
          participantName: participant.name_or_class,
          performanceItem: participant.performance_item,
          scoresWithWeights: computed.scoresWithWeights,
          weightedTotal: computed.weightedTotal,
        })
      );
    }

    existing[participant.id] = lockedView;
    saveDemoSubmissions(judgeCode, group.id, existing);
    return lockedView;
  }

  const cfg = getSupabaseConfig()!;
  const matchedJudge = await resolveJudgeSeat(
    group.id,
    group.group_name,
    judgeCode
  );

  const subRes = await fetch(`${cfg.url}/rest/v1/score_submissions`, {
    method: "POST",
    headers: {
      apikey: cfg.anonKey,
      Authorization: `Bearer ${cfg.anonKey}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify({
      group_id: group.id,
      participant_id: participant.id,
      judge_id: matchedJudge.id,
      weighted_total: computed.weightedTotal,
      is_locked: true,
    }),
  });

  if (!subRes.ok) {
    const errText = await subRes.text();
    if (
      errText.includes("duplicate key") ||
      errText.includes("unique") ||
      errText.includes("23505")
    ) {
      throw new Error("您已對此參賽者完成評分並鎖定，資料庫拒絕重複提交。");
    }
    throw new Error(`提交評分失敗 (${subRes.status}): ${errText}`);
  }

  const createdSubmissions = (await subRes.json()) as ScoreSubmissionRow[];
  submissionId = createdSubmissions[0]?.id ?? "";
  if (!submissionId) {
    throw new Error("建立評分紀錄失敗，請稍後再試。");
  }

  const itemPayloads = criteria.map((c) => ({
    group_id: group.id,
    submission_id: submissionId,
    criterion_id: c.id,
    criterion_name: c.name,
    weight_snapshot: Number(c.weight),
    score: scoresByCriterionId[c.id],
  }));

  const itemsRes = await fetch(`${cfg.url}/rest/v1/score_items`, {
    method: "POST",
    headers: {
      apikey: cfg.anonKey,
      Authorization: `Bearer ${cfg.anonKey}`,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    },
    body: JSON.stringify(itemPayloads),
  });

  if (!itemsRes.ok) {
    const errText = await itemsRes.text();
    throw new Error(`寫入評分明細失敗 (${itemsRes.status}): ${errText}`);
  }

  // 更新 group_judges 完成進度（同步反映於 judge_group_progress）
  try {
    const encodedGroupId = encodeURIComponent(group.id);
    const encodedJudgeId = encodeURIComponent(matchedJudge.id);
    const [groupParticipants, judgeSubmissions] = await Promise.all([
      supabaseRestRequest<Array<{ id: string }>>(
        `participants?group_id=eq.${encodedGroupId}&select=id`
      ),
      supabaseRestRequest<Array<{ id: string }>>(
        `score_submissions?group_id=eq.${encodedGroupId}&judge_id=eq.${encodedJudgeId}&select=id`
      ),
    ]);
    const isCompleted =
      groupParticipants.length > 0 &&
      judgeSubmissions.length >= groupParticipants.length;

    await supabaseRestRequest<void>(
      `group_judges?id=eq.${encodedJudgeId}`,
      {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({
          joined_at: matchedJudge.joined_at ?? nowIso,
          last_active_at: nowIso,
          status: isCompleted ? "completed" : "active",
          completed_at: isCompleted ? nowIso : null,
        }),
      }
    );
  } catch {
    // Non-blocking: submission is already persisted and locked
  }

  let sheetsSynced: boolean | undefined;
  const resolvedWebhook =
    (await fetchWebhookUrlFromSupabase()) || resolveWebhookUrl(webhookUrl);
  if (resolvedWebhook) {
    sheetsSynced = await syncScoreToGoogleSheets(
      resolvedWebhook,
      buildSubmitScoreWebhookPayload({
        submittedAt: nowIso,
        groupName: group.group_name,
        judgeCode,
        participantCode: participant.participant_code,
        participantName: participant.name_or_class,
        performanceItem: participant.performance_item,
        scoresWithWeights: computed.scoresWithWeights,
        weightedTotal: computed.weightedTotal,
      })
    );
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
