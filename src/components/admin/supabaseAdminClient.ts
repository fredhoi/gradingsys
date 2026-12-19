import type {
  AdminBonusItem,
  CompetitionGroupRow,
  GroupCriterionRow,
  GroupJudgeRow,
  GroupStatus,
  JudgeGroupProgressRow,
  ParticipantRow,
  ScoreItemRow,
  ScoreSubmissionRow,
  SettlementResultRow,
  SpecialAwardRow,
} from "@/types/database";
import {
  calculateJudgeWeightedScore,
  type CriterionConfig,
} from "@/lib/scoringEngine";
import { fetchAllSupabaseRestRows } from "@/lib/supabasePagination";

export interface AdminSession {
  mode: "supabase" | "demo";
  accessToken: string | null;
  email: string;
  expiresAt?: number;
}

export interface GroupBundle {
  group: CompetitionGroupRow;
  criteria: GroupCriterionRow[];
  specialAwards: SpecialAwardRow[];
  participants: ParticipantRow[];
  judges: GroupJudgeRow[];
  submissions: ScoreSubmissionRow[];
  scoreItems: ScoreItemRow[];
  settlementResults: SettlementResultRow[];
}

export interface GroupRecordSummary {
  group: CompetitionGroupRow;
  participantCount: number;
  judgeSeatCount: number;
  completedJudgeCount: number;
  submittedJudgeCount: number;
  submittedScoreCount: number;
}

export interface CsvParticipantInput {
  participant_code: string;
  name_or_class: string;
  performance_item: string;
}

export type RealtimeStatus = "connected" | "connecting" | "disconnected" | "demo";

const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
const ADMIN_DEMO_PASSWORD =
  process.env.NEXT_PUBLIC_ADMIN_PASSWORD ?? "admin2026";

const SESSION_STORAGE_KEY = "gradingsys_admin_session_v1";
const DEMO_STORE_KEY = "gradingsys_demo_store_v1";
const GLOBAL_JUDGE_COUNT_KEY = "gradingsys_global_judge_count_v1";
const BONUS_PRESETS_CACHE_PREFIX = "gradingsys_bonus_presets_v1:";

export interface AffectedJudgeReductionGroup {
  groupId: string;
  groupName: string;
  scoredJudges: Array<{ code: string; count: number }>;
}

function clampJudgeCount(value: unknown, fallback = 3): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 1) return fallback;
  return Math.min(50, Math.floor(num));
}

function buildJudgeCode(indexZeroBased: number): string {
  return `Judge-${String(indexZeroBased + 1).padStart(2, "0")}`;
}

function readLocalGlobalJudgeCount(): number {
  if (typeof window === "undefined") return 3;
  try {
    const raw = window.localStorage.getItem(GLOBAL_JUDGE_COUNT_KEY);
    return raw ? clampJudgeCount(raw, 3) : 3;
  } catch {
    return 3;
  }
}

function writeLocalGlobalJudgeCount(count: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(GLOBAL_JUDGE_COUNT_KEY, String(clampJudgeCount(count)));
  } catch {
    // Ignore storage quota errors
  }
}

function normalizeBonusPresets(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    let name = "";
    if (typeof item === "string") {
      name = item.trim();
    } else if (item && typeof item === "object" && "name" in item) {
      name = String((item as { name?: unknown }).name ?? "").trim();
    }
    if (name && !seen.has(name)) {
      seen.add(name);
      result.push(name);
    }
  }
  return result;
}

function readBonusPresetsCache(groupId: string): string[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${BONUS_PRESETS_CACHE_PREFIX}${groupId}`);
    if (!raw) return null;
    return normalizeBonusPresets(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeBonusPresetsCache(groupId: string, presets: string[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `${BONUS_PRESETS_CACHE_PREFIX}${groupId}`,
      JSON.stringify(normalizeBonusPresets(presets))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

export function getDemoPasswordHint(): string {
  return process.env.NEXT_PUBLIC_ADMIN_PASSWORD
    ? "請輸入環境變數設定的管理員密碼"
    : "預設演示密碼：admin2026";
}

export function loadAdminSession(): AdminSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AdminSession;
    if (isSupabaseConfigured() && parsed.mode === "demo") {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    if (parsed.expiresAt && Date.now() > parsed.expiresAt) {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveAdminSession(session: AdminSession): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage errors
  }
}

export function clearAdminSession(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

// ----------------------------------------------------------------------------
// Demo LocalStorage Store (graceful fallback when Supabase env vars absent)
// ----------------------------------------------------------------------------

interface DemoStoreState {
  globalJudgeCount?: number;
  groups: CompetitionGroupRow[];
  criteria: GroupCriterionRow[];
  specialAwards: SpecialAwardRow[];
  participants: ParticipantRow[];
  judges: GroupJudgeRow[];
  submissions: ScoreSubmissionRow[];
  scoreItems: ScoreItemRow[];
  settlementResults: SettlementResultRow[];
}

function createUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function sortGroupsByOrder<T extends { sort_order?: number; created_at: string }>(
  groups: T[]
): T[] {
  return [...groups].sort((a, b) => {
    const orderDiff = Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0);
    if (orderDiff !== 0) return orderDiff;
    return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
  });
}

function createInitialDemoStore(): DemoStoreState {
  const now = new Date().toISOString();
  const groupId = createUuid();
  const c1Id = createUuid();
  const c2Id = createUuid();
  const c3Id = createUuid();

  return {
    globalJudgeCount: 3,
    groups: [
      {
        id: groupId,
        group_name: "示範組別 — 歌唱組",
        status: "draft",
        judge_count: 3,
        bonus_presets: [],
        sort_order: 1,
        settled_at: null,
        created_at: now,
        updated_at: now,
      },
    ],
    criteria: [
      { id: c1Id, group_id: groupId, name: "技巧", weight: 40, description: "", sort_order: 0, created_at: now },
      { id: c2Id, group_id: groupId, name: "創意", weight: 30, description: "", sort_order: 1, created_at: now },
      { id: c3Id, group_id: groupId, name: "台風", weight: 30, description: "", sort_order: 2, created_at: now },
    ],
    specialAwards: [
      {
        id: createUuid(),
        group_id: groupId,
        award_name: "最具創意獎",
        criterion_id: c2Id,
        sort_order: 0,
        created_at: now,
      },
    ],
    participants: [
      {
        id: createUuid(),
        group_id: groupId,
        participant_code: "A01",
        name_or_class: "王小明 / 3年2班",
        performance_item: "自彈自唱《晴天》",
        display_order: 0,
        admin_bonuses: [],
        is_overtime: false,
        created_at: now,
      },
      {
        id: createUuid(),
        group_id: groupId,
        participant_code: "A02",
        name_or_class: "李美華 / 2年5班",
        performance_item: "流行獨唱《小幸運》",
        display_order: 1,
        admin_bonuses: [],
        is_overtime: false,
        created_at: now,
      },
      {
        id: createUuid(),
        group_id: groupId,
        participant_code: "A03",
        name_or_class: "張大偉 / 1年1班",
        performance_item: "民謠吉他《稻香》",
        display_order: 2,
        admin_bonuses: [],
        is_overtime: false,
        created_at: now,
      },
    ],
    judges: [
      {
        id: createUuid(),
        group_id: groupId,
        auth_user_id: null,
        judge_code: "Judge-01",
        display_label: "評審 01",
        status: "pending",
        joined_at: null,
        last_active_at: null,
        completed_at: null,
        created_at: now,
      },
      {
        id: createUuid(),
        group_id: groupId,
        auth_user_id: null,
        judge_code: "Judge-02",
        display_label: "評審 02",
        status: "pending",
        joined_at: null,
        last_active_at: null,
        completed_at: null,
        created_at: now,
      },
      {
        id: createUuid(),
        group_id: groupId,
        auth_user_id: null,
        judge_code: "Judge-03",
        display_label: "評審 03",
        status: "pending",
        joined_at: null,
        last_active_at: null,
        completed_at: null,
        created_at: now,
      },
    ],
    submissions: [],
    scoreItems: [],
    settlementResults: [],
  };
}

function readDemoStore(): DemoStoreState {
  if (typeof window === "undefined") {
    return createInitialDemoStore();
  }
  try {
    const raw = window.localStorage.getItem(DEMO_STORE_KEY);
    if (!raw) {
      const initial = createInitialDemoStore();
      window.localStorage.setItem(DEMO_STORE_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw) as DemoStoreState;
    parsed.globalJudgeCount = clampJudgeCount(
      parsed.globalJudgeCount ?? readLocalGlobalJudgeCount(),
      3
    );
    parsed.groups = (parsed.groups ?? []).map((g, idx) => ({
      ...g,
      judge_count: Number(g.judge_count ?? 0),
      bonus_presets: normalizeBonusPresets(g.bonus_presets),
      sort_order: Number(g.sort_order ?? idx + 1),
    }));
    parsed.participants = (parsed.participants ?? []).map((p) => ({
      ...p,
      admin_bonuses: Array.isArray(p.admin_bonuses) ? p.admin_bonuses : [],
      is_overtime: Boolean(p.is_overtime),
    }));
    parsed.settlementResults = (parsed.settlementResults ?? []).map((sr) => ({
      ...sr,
      judges_average: sr.judges_average ?? sr.final_average ?? null,
      admin_bonus_total: Number(sr.admin_bonus_total ?? 0),
      admin_bonus_detail: sr.admin_bonus_detail ?? "",
      overtime_penalty: Number(sr.overtime_penalty ?? 0),
    }));
    return parsed;
  } catch {
    return createInitialDemoStore();
  }
}

function writeDemoStore(store: DemoStoreState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DEMO_STORE_KEY, JSON.stringify(store));
  } catch {
    // Ignore quota errors
  }
}

// ----------------------------------------------------------------------------
// Auth Functions
// ----------------------------------------------------------------------------

export async function loginAdminWithPassword(password: string): Promise<AdminSession> {
  const res = await fetch("/api/admin-auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    mode?: "supabase" | "demo";
    error?: string;
  };

  if (!res.ok || !data.ok) {
    throw new Error(data.error || "管理員密碼錯誤，請重新確認。");
  }

  const resolvedMode: "supabase" | "demo" = isSupabaseConfigured()
    ? "supabase"
    : data.mode ?? "demo";

  const session: AdminSession = {
    mode: resolvedMode,
    accessToken: null,
    email: resolvedMode === "supabase" ? "admin@env-auth" : "admin@local-demo",
    expiresAt: Date.now() + 12 * 60 * 60 * 1000,
  };
  saveAdminSession(session);
  return session;
}

export async function loginAdminWithSupabase(
  email: string,
  password: string
): Promise<AdminSession> {
  if (!isSupabaseConfigured()) {
    throw new Error("尚未設定 NEXT_PUBLIC_SUPABASE_URL 與 NEXT_PUBLIC_SUPABASE_ANON_KEY。");
  }
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      apikey: SUPABASE_ANON_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email: email.trim(), password }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      data?.error_description || data?.msg || data?.message || `登入失敗 (${res.status})`
    );
  }

  const expiresIn = typeof data.expires_in === "number" ? data.expires_in : 3600;
  const session: AdminSession = {
    mode: "supabase",
    accessToken: data.access_token,
    email: data.user?.email ?? email.trim(),
    expiresAt: Date.now() + expiresIn * 1000,
  };
  saveAdminSession(session);
  return session;
}

// ----------------------------------------------------------------------------
// Supabase REST / RPC Helpers
// ----------------------------------------------------------------------------

async function supabaseRest<T>(
  session: AdminSession,
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = session.accessToken ?? SUPABASE_ANON_KEY;
  const headers: Record<string, string> = {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };

  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    cache: "no-store",
    ...options,
    headers,
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(
      errBody?.message || errBody?.details || errBody?.hint || `Supabase 請求失敗 (${res.status})`
    );
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

async function supabaseRestFetchAll<T>(
  session: AdminSession,
  path: string
): Promise<T[]> {
  const token = session.accessToken ?? SUPABASE_ANON_KEY;
  return fetchAllSupabaseRestRows<T>({
    baseUrl: SUPABASE_URL,
    path,
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
  });
}

// ----------------------------------------------------------------------------
// Domain Operations (Unified for Supabase & Demo Mode)
// ----------------------------------------------------------------------------

export async function fetchAllGroups(
  session: AdminSession
): Promise<CompetitionGroupRow[]> {
  if (session.mode === "demo") {
    const store = readDemoStore();
    return sortGroupsByOrder(store.groups);
  }

  try {
    const rows = await supabaseRest<CompetitionGroupRow[]>(
      session,
      "competition_groups?select=*&order=sort_order.asc,created_at.asc"
    );
    return sortGroupsByOrder(
      rows.map((g) => ({ ...g, sort_order: Number(g.sort_order ?? 0) }))
    );
  } catch {
    const rows = await supabaseRest<CompetitionGroupRow[]>(
      session,
      "competition_groups?select=*&order=created_at.asc"
    );
    return sortGroupsByOrder(
      rows.map((g) => ({ ...g, sort_order: Number(g.sort_order ?? 0) }))
    );
  }
}

export async function fetchGroupBundle(
  session: AdminSession,
  groupId: string
): Promise<GroupBundle> {
  if (session.mode === "demo") {
    const store = readDemoStore();
    const group = store.groups.find((g) => g.id === groupId);
    if (!group) {
      throw new Error("找不到指定的比賽組別。");
    }
    const dbPresets = normalizeBonusPresets(group.bonus_presets);
    const cachedPresets = readBonusPresetsCache(groupId);
    const resolvedPresets =
      dbPresets.length > 0 ? dbPresets : (cachedPresets ?? []);

    return {
      group: {
        ...group,
        judge_count: Number(group.judge_count ?? 0),
        bonus_presets: resolvedPresets,
      },
      criteria: store.criteria
        .filter((c) => c.group_id === groupId)
        .map((c) => ({ ...c, description: c.description ?? "" }))
        .sort((a, b) => a.sort_order - b.sort_order),
      specialAwards: store.specialAwards
        .filter((a) => a.group_id === groupId)
        .sort((a, b) => a.sort_order - b.sort_order),
      participants: store.participants
        .filter((p) => p.group_id === groupId)
        .map((p) => ({
          ...p,
          admin_bonuses: Array.isArray(p.admin_bonuses) ? p.admin_bonuses : [],
          is_overtime: Boolean(p.is_overtime),
        }))
        .sort((a, b) => a.display_order - b.display_order),
      judges: store.judges
        .filter((j) => j.group_id === groupId)
        .sort((a, b) => a.judge_code.localeCompare(b.judge_code)),
      submissions: store.submissions.filter((s) => s.group_id === groupId),
      scoreItems: store.scoreItems.filter((si) => si.group_id === groupId),
      settlementResults: store.settlementResults
        .filter((sr) => sr.group_id === groupId)
        .map((sr) => ({
          ...sr,
          judges_average: sr.judges_average ?? sr.final_average ?? null,
          admin_bonus_total: Number(sr.admin_bonus_total ?? 0),
          admin_bonus_detail: sr.admin_bonus_detail ?? "",
          overtime_penalty: Number(sr.overtime_penalty ?? 0),
        }))
        .sort((a, b) => (a.rank_number ?? 9999) - (b.rank_number ?? 9999)),
    };
  }

  const encodedId = encodeURIComponent(groupId);
  const [
    groups,
    criteria,
    specialAwards,
    participants,
    judges,
    submissions,
    scoreItems,
    settlementResults,
  ] = await Promise.all([
    supabaseRest<CompetitionGroupRow[]>(
      session,
      `competition_groups?id=eq.${encodedId}&select=*`
    ),
    supabaseRest<GroupCriterionRow[]>(
      session,
      `group_criteria?group_id=eq.${encodedId}&select=*&order=sort_order.asc,name.asc`
    ),
    supabaseRest<SpecialAwardRow[]>(
      session,
      `special_awards?group_id=eq.${encodedId}&select=*&order=sort_order.asc`
    ),
    supabaseRestFetchAll<ParticipantRow>(
      session,
      `participants?group_id=eq.${encodedId}&select=*&order=display_order.asc,participant_code.asc,id.asc`
    ),
    supabaseRestFetchAll<GroupJudgeRow>(
      session,
      `group_judges?group_id=eq.${encodedId}&select=*&order=judge_code.asc,id.asc`
    ),
    supabaseRestFetchAll<ScoreSubmissionRow>(
      session,
      `score_submissions?group_id=eq.${encodedId}&select=*&order=id.asc`
    ),
    supabaseRestFetchAll<ScoreItemRow>(
      session,
      `score_items?group_id=eq.${encodedId}&select=*&order=id.asc`
    ),
    supabaseRestFetchAll<SettlementResultRow>(
      session,
      `settlement_results?group_id=eq.${encodedId}&select=*&order=rank_number.asc.nullslast,participant_code.asc,id.asc`
    ),
  ]);

  if (!groups[0]) {
    throw new Error("找不到指定的比賽組別。");
  }

  const rawGroup = groups[0];
  const cachedPresets = readBonusPresetsCache(groupId);
  const dbHasPresets = Array.isArray(rawGroup.bonus_presets);
  const normalizedDbPresets = normalizeBonusPresets(rawGroup.bonus_presets);
  const resolvedPresets =
    dbHasPresets && (normalizedDbPresets.length > 0 || cachedPresets === null)
      ? normalizedDbPresets
      : (cachedPresets ?? []);
  if (dbHasPresets && normalizedDbPresets.length > 0) {
    writeBonusPresetsCache(groupId, normalizedDbPresets);
  }

  return {
    group: {
      ...rawGroup,
      judge_count: Number(rawGroup.judge_count ?? judges.length),
      bonus_presets: resolvedPresets,
      sort_order: Number(rawGroup.sort_order ?? 0),
    },
    criteria: criteria.map((c) => ({ ...c, description: c.description ?? "" })),
    specialAwards,
    participants: participants.map((p) => ({
      ...p,
      admin_bonuses: Array.isArray(p.admin_bonuses) ? p.admin_bonuses : [],
      is_overtime: Boolean(p.is_overtime),
    })),
    judges,
    submissions,
    scoreItems,
    settlementResults: settlementResults.map((sr) => ({
      ...sr,
      judges_average: sr.judges_average ?? sr.final_average ?? null,
      admin_bonus_total: Number(sr.admin_bonus_total ?? 0),
      admin_bonus_detail: sr.admin_bonus_detail ?? "",
      overtime_penalty: Number(sr.overtime_penalty ?? 0),
    })),
  };
}

/**
 * 嚴格遵守多組別隔離與歷史永久保存規範：
 * 每次匯入 CSV 必定建立全新 groupId，絕不覆蓋或刪除既有組別。
 */
export async function createGroupFromCsv(
  session: AdminSession,
  groupName: string,
  participants: CsvParticipantInput[]
): Promise<CompetitionGroupRow> {
  const trimmedName = groupName.trim();
  if (!trimmedName) {
    throw new Error("請輸入比賽組別名稱。");
  }
  if (participants.length === 0) {
    throw new Error("CSV 至少需要包含一筆有效的參賽者資料。");
  }

  if (session.mode === "demo") {
    const store = readDemoStore();
    if (store.groups.some((g) => g.group_name === trimmedName)) {
      throw new Error(`組別名稱「${trimmedName}」已存在，請使用不重複的名稱以隔離歷史紀錄。`);
    }

    const now = new Date().toISOString();
    const globalCount = clampJudgeCount(store.globalJudgeCount, 3);
    const maxOrder = store.groups.reduce(
      (max, g) => Math.max(max, Number(g.sort_order ?? 0)),
      0
    );
    const newGroup: CompetitionGroupRow = {
      id: createUuid(),
      group_name: trimmedName,
      status: "draft",
      judge_count: globalCount,
      bonus_presets: [],
      enable_class_participation: false,
      class_participation_max_points: 5,
      sort_order: maxOrder + 1,
      settled_at: null,
      created_at: now,
      updated_at: now,
    };

    const newParticipants: ParticipantRow[] = participants.map((p, idx) => ({
      id: createUuid(),
      group_id: newGroup.id,
      participant_code:
        p.participant_code.trim() || String(idx + 1).padStart(2, "0"),
      name_or_class: p.name_or_class.trim() || "-",
      performance_item: p.performance_item.trim() || "-",
      display_order: idx,
      admin_bonuses: [],
      is_overtime: false,
      total_class_size: null,
      actual_attendance: null,
      created_at: now,
    }));

    // 預設附帶 3 項合計 100% 的評分標準方便管理員微調
    const defaultCriteria: GroupCriterionRow[] = [
      { id: createUuid(), group_id: newGroup.id, name: "技巧", weight: 40, description: "", sort_order: 0, created_at: now },
      { id: createUuid(), group_id: newGroup.id, name: "創意", weight: 30, description: "", sort_order: 1, created_at: now },
      { id: createUuid(), group_id: newGroup.id, name: "台風", weight: 30, description: "", sort_order: 2, created_at: now },
    ];

    // 自動繼承全場統一評審人數並初始化 Judge-01..Judge-N 進度列
    const initialJudges: GroupJudgeRow[] = Array.from(
      { length: globalCount },
      (_, idx) => ({
        id: createUuid(),
        group_id: newGroup.id,
        auth_user_id: null,
        judge_code: buildJudgeCode(idx),
        display_label: `評審 ${String(idx + 1).padStart(2, "0")}`,
        status: "pending",
        joined_at: null,
        last_active_at: null,
        completed_at: null,
        created_at: now,
      })
    );

    store.groups.push(newGroup);
    store.participants.push(...newParticipants);
    store.criteria.push(...defaultCriteria);
    store.judges.push(...initialJudges);
    writeDemoStore(store);
    return newGroup;
  }

  // Supabase 模式：取得全場評審人數與目前最大 sort_order，建立新組別並自動初始化評審席次
  const globalCount = await fetchGlobalJudgeCount(session);
  let nextSortOrder = 1;
  try {
    const maxRows = await supabaseRest<Array<{ sort_order?: number }>>(
      session,
      "competition_groups?select=sort_order&order=sort_order.desc&limit=1"
    );
    nextSortOrder = Number(maxRows?.[0]?.sort_order ?? 0) + 1;
  } catch {
    nextSortOrder = 1;
  }

  let createdGroups: CompetitionGroupRow[];
  try {
    createdGroups = await supabaseRest<CompetitionGroupRow[]>(
      session,
      "competition_groups",
      {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({
          group_name: trimmedName,
          status: "draft",
          judge_count: globalCount,
          sort_order: nextSortOrder,
        }),
      }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : "";
    if (msg.includes("sort_order") || msg.includes("judge_count")) {
      createdGroups = await supabaseRest<CompetitionGroupRow[]>(
        session,
        "competition_groups",
        {
          method: "POST",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify({ group_name: trimmedName, status: "draft" }),
        }
      );
    } else {
      throw err;
    }
  }

  const newGroup = createdGroups[0];
  if (!newGroup) {
    throw new Error("建立比賽組別失敗。");
  }

  await supabaseRest<ParticipantRow[]>(session, "participants", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(
      participants.map((p, idx) => ({
        group_id: newGroup.id,
        participant_code:
          p.participant_code.trim() || String(idx + 1).padStart(2, "0"),
        name_or_class: p.name_or_class.trim() || "-",
        performance_item: p.performance_item.trim() || "-",
        display_order: idx,
      }))
    ),
  });

  await supabaseRest<GroupCriterionRow[]>(
    session,
    "rpc/save_group_criteria",
    {
      method: "POST",
      body: JSON.stringify({
        p_group_id: newGroup.id,
        p_criteria: [
          { name: "技巧", weight: 40, description: "", sort_order: 0 },
          { name: "創意", weight: 30, description: "", sort_order: 1 },
          { name: "台風", weight: 30, description: "", sort_order: 2 },
        ],
      }),
    }
  );

  // 為新建組別初始化全場統一評審席次（Judge-01..Judge-N）
  const initialJudgeRows = Array.from({ length: globalCount }, (_, idx) => ({
    group_id: newGroup.id,
    judge_code: buildJudgeCode(idx),
    display_label: `評審 ${String(idx + 1).padStart(2, "0")}`,
    status: "pending" as const,
  }));
  if (initialJudgeRows.length > 0) {
    await supabaseRest<GroupJudgeRow[]>(session, "group_judges", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(initialJudgeRows),
    });
  }

  return newGroup;
}

export async function saveGroupCriteria(
  session: AdminSession,
  groupId: string,
  criteria: CriterionConfig[]
): Promise<GroupCriterionRow[]> {
  if (session.mode === "demo") {
    const store = readDemoStore();
    const group = store.groups.find((g) => g.id === groupId);
    if (!group) throw new Error("找不到組別。");
    if (group.status !== "draft") {
      throw new Error("組別已開放評分或已結算，無法修改評分標準。");
    }

    const now = new Date().toISOString();
    // 保留名稱相同項目的 ID 以維持 special_awards 關聯，其餘重建
    const existingByName = new Map(
      store.criteria
        .filter((c) => c.group_id === groupId)
        .map((c) => [c.name, c])
    );

    const nextCriteria: GroupCriterionRow[] = criteria.map((c, idx) => {
      const prev = existingByName.get(c.name.trim());
      return {
        id: prev?.id ?? createUuid(),
        group_id: groupId,
        name: c.name.trim(),
        weight: c.weight,
        description: (c.description ?? "").trim(),
        sort_order: idx,
        created_at: prev?.created_at ?? now,
      };
    });

    const validIds = new Set(nextCriteria.map((c) => c.id));
    store.specialAwards = store.specialAwards.filter(
      (a) => a.group_id !== groupId || validIds.has(a.criterion_id)
    );
    store.criteria = store.criteria.filter((c) => c.group_id !== groupId);
    store.criteria.push(...nextCriteria);
    writeDemoStore(store);
    return nextCriteria;
  }

  return supabaseRest<GroupCriterionRow[]>(session, "rpc/save_group_criteria", {
    method: "POST",
    body: JSON.stringify({
      p_group_id: groupId,
      p_criteria: criteria.map((c, idx) => ({
        name: c.name.trim(),
        weight: c.weight,
        description: (c.description ?? "").trim(),
        sort_order: idx,
      })),
    }),
  });
}

export async function addSpecialAward(
  session: AdminSession,
  groupId: string,
  awardName: string,
  criterionId: string
): Promise<SpecialAwardRow> {
  const trimmed = awardName.trim();
  if (!trimmed) throw new Error("請輸入單項獎名稱。");

  if (session.mode === "demo") {
    const store = readDemoStore();
    const group = store.groups.find((g) => g.id === groupId);
    if (!group) throw new Error("找不到組別。");
    if (group.status === "settled") throw new Error("已結算組別不可修改單項獎。");
    if (
      store.specialAwards.some(
        (a) => a.group_id === groupId && a.award_name === trimmed
      )
    ) {
      throw new Error(`單項獎「${trimmed}」已存在。`);
    }

    const next: SpecialAwardRow = {
      id: createUuid(),
      group_id: groupId,
      award_name: trimmed,
      criterion_id: criterionId,
      sort_order: store.specialAwards.filter((a) => a.group_id === groupId).length,
      created_at: new Date().toISOString(),
    };
    store.specialAwards.push(next);
    writeDemoStore(store);
    return next;
  }

  const rows = await supabaseRest<SpecialAwardRow[]>(session, "special_awards", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      group_id: groupId,
      award_name: trimmed,
      criterion_id: criterionId,
    }),
  });
  return rows[0];
}

export async function removeSpecialAward(
  session: AdminSession,
  groupId: string,
  awardId: string
): Promise<void> {
  if (session.mode === "demo") {
    const store = readDemoStore();
    const group = store.groups.find((g) => g.id === groupId);
    if (group?.status === "settled") throw new Error("已結算組別不可刪除單項獎。");
    store.specialAwards = store.specialAwards.filter(
      (a) => !(a.group_id === groupId && a.id === awardId)
    );
    writeDemoStore(store);
    return;
  }

  await supabaseRest<void>(
    session,
    `special_awards?id=eq.${encodeURIComponent(awardId)}&group_id=eq.${encodeURIComponent(groupId)}`,
    { method: "DELETE" }
  );
}

export async function fetchGlobalJudgeCount(
  session: AdminSession
): Promise<number> {
  if (session.mode === "demo") {
    const store = readDemoStore();
    return clampJudgeCount(store.globalJudgeCount, 3);
  }

  try {
    const rows = await supabaseRest<Array<{ judge_count?: number }>>(
      session,
      "competition_settings?id=eq.1&select=judge_count&limit=1"
    );
    if (rows?.[0] && typeof rows[0].judge_count === "number") {
      return clampJudgeCount(rows[0].judge_count, 3);
    }
  } catch {
    // Graceful fallback if competition_settings table hasn't been created yet
  }

  try {
    const appRows = await supabaseRest<Array<{ value?: string }>>(
      session,
      "app_settings?key=eq.global_judge_count&select=value&limit=1"
    );
    if (appRows?.[0]?.value) {
      return clampJudgeCount(appRows[0].value, 3);
    }
  } catch {
    // Ignore
  }

  try {
    const groups = await fetchAllGroups(session);
    const maxFromGroups = groups.reduce(
      (max, g) => Math.max(max, Number(g.judge_count ?? 0)),
      0
    );
    if (maxFromGroups > 0) {
      return clampJudgeCount(maxFromGroups, 3);
    }
  } catch {
    // Ignore
  }

  return readLocalGlobalJudgeCount();
}

export async function previewGlobalJudgeReduction(
  session: AdminSession,
  targetCount: number
): Promise<AffectedJudgeReductionGroup[]> {
  if (!Number.isInteger(targetCount) || targetCount < 1 || targetCount > 50) {
    throw new Error("評審人數 N 須為 1 至 50 之間的整數。");
  }

  const desiredSet = new Set(
    Array.from({ length: targetCount }, (_, idx) => buildJudgeCode(idx))
  );

  if (session.mode === "demo") {
    const store = readDemoStore();
    const affected: AffectedJudgeReductionGroup[] = [];
    for (const group of sortGroupsByOrder(store.groups)) {
      const excessJudges = store.judges.filter(
        (j) => j.group_id === group.id && !desiredSet.has(j.judge_code)
      );
      const scoredJudges = excessJudges
        .map((j) => ({
          code: j.judge_code,
          count: store.submissions.filter(
            (s) => s.group_id === group.id && s.judge_id === j.id
          ).length,
        }))
        .filter((item) => item.count > 0)
        .sort((a, b) => a.code.localeCompare(b.code));

      if (scoredJudges.length > 0) {
        affected.push({
          groupId: group.id,
          groupName: group.group_name,
          scoredJudges,
        });
      }
    }
    return affected;
  }

  const [groups, allJudges, allSubmissions] = await Promise.all([
    fetchAllGroups(session),
    supabaseRestFetchAll<{ id: string; group_id: string; judge_code: string }>(
      session,
      "group_judges?select=id,group_id,judge_code&order=id.asc"
    ),
    supabaseRestFetchAll<{ id: string; group_id: string; judge_id: string }>(
      session,
      "score_submissions?select=id,group_id,judge_id&order=id.asc"
    ),
  ]);

  const subCountByJudgeId = new Map<string, number>();
  for (const s of allSubmissions) {
    subCountByJudgeId.set(s.judge_id, (subCountByJudgeId.get(s.judge_id) ?? 0) + 1);
  }

  const affected: AffectedJudgeReductionGroup[] = [];
  for (const group of groups) {
    const scoredJudges = allJudges
      .filter((j) => j.group_id === group.id && !desiredSet.has(j.judge_code))
      .map((j) => ({
        code: j.judge_code,
        count: subCountByJudgeId.get(j.id) ?? 0,
      }))
      .filter((item) => item.count > 0)
      .sort((a, b) => a.code.localeCompare(b.code));

    if (scoredJudges.length > 0) {
      affected.push({
        groupId: group.id,
        groupName: group.group_name,
        scoredJudges,
      });
    }
  }

  return affected;
}

export async function dispatchGlobalJudges(
  session: AdminSession,
  judgeCount: number,
  confirmDeleteScored = false
): Promise<number> {
  if (!Number.isInteger(judgeCount) || judgeCount < 1 || judgeCount > 50) {
    throw new Error("評審人數 N 須為 1 至 50 之間的整數。");
  }

  const desiredCodes = Array.from({ length: judgeCount }, (_, idx) =>
    buildJudgeCode(idx)
  );
  const desiredSet = new Set(desiredCodes);

  if (session.mode === "demo") {
    const store = readDemoStore();
    const now = new Date().toISOString();

    const affected = await previewGlobalJudgeReduction(session, judgeCount);
    if (affected.length > 0 && !confirmDeleteScored) {
      const summary = affected
        .map(
          (ag) =>
            `${ag.groupName}（${ag.scoredJudges.map((j) => j.code).join("、")}）`
        )
        .join("、");
      throw new Error(`以下組別已有正式評分紀錄：${summary}，需確認後方可移除。`);
    }

    for (const group of store.groups) {
      const existing = store.judges.filter((j) => j.group_id === group.id);
      const existingByCode = new Map(existing.map((j) => [j.judge_code, j]));

      for (let i = 0; i < desiredCodes.length; i++) {
        const code = desiredCodes[i];
        if (!existingByCode.has(code)) {
          store.judges.push({
            id: createUuid(),
            group_id: group.id,
            auth_user_id: null,
            judge_code: code,
            display_label: `評審 ${String(i + 1).padStart(2, "0")}`,
            status: "pending",
            joined_at: null,
            last_active_at: null,
            completed_at: null,
            created_at: now,
          });
        } else {
          const prev = existingByCode.get(code)!;
          if (prev.status === "revoked") {
            prev.status = "pending";
          }
        }
      }

      const excessJudgeIds = new Set(
        existing.filter((j) => !desiredSet.has(j.judge_code)).map((j) => j.id)
      );
      if (excessJudgeIds.size > 0) {
        const removedSubmissionIds = new Set(
          store.submissions
            .filter((s) => s.group_id === group.id && excessJudgeIds.has(s.judge_id))
            .map((s) => s.id)
        );
        store.scoreItems = store.scoreItems.filter(
          (si) => !removedSubmissionIds.has(si.submission_id)
        );
        store.submissions = store.submissions.filter(
          (s) => !(s.group_id === group.id && excessJudgeIds.has(s.judge_id))
        );
        store.judges = store.judges.filter(
          (j) => !(j.group_id === group.id && excessJudgeIds.has(j.id))
        );
      }

      group.judge_count = judgeCount;
      group.updated_at = now;
    }

    store.globalJudgeCount = judgeCount;
    writeLocalGlobalJudgeCount(judgeCount);
    writeDemoStore(store);
    return judgeCount;
  }

  // Supabase 模式：優先呼叫原子化 RPC admin_dispatch_global_judges
  try {
    const saved = await supabaseRest<number>(
      session,
      "rpc/admin_dispatch_global_judges",
      {
        method: "POST",
        body: JSON.stringify({
          p_judge_count: judgeCount,
          p_confirm_delete_scored: confirmDeleteScored,
        }),
      }
    );
    writeLocalGlobalJudgeCount(judgeCount);
    return clampJudgeCount(saved, judgeCount);
  } catch (err) {
    if (!isMissingRpcError(err)) {
      throw err;
    }
  }

  // Fallback（若資料庫尚未更新至最新 RPC）：逐表同步 competition_settings / competition_groups / group_judges
  const affected = await previewGlobalJudgeReduction(session, judgeCount);
  if (affected.length > 0 && !confirmDeleteScored) {
    const summary = affected
      .map(
        (ag) =>
          `${ag.groupName}（${ag.scoredJudges.map((j) => j.code).join("、")}）`
      )
      .join("、");
    throw new Error(`以下組別已有正式評分紀錄：${summary}，需確認後方可移除。`);
  }

  const now = new Date().toISOString();
  try {
    const updatedSettings = await supabaseRest<Array<{ id: number }>>(
      session,
      "competition_settings?id=eq.1",
      {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ judge_count: judgeCount, updated_at: now }),
      }
    );
    if (updatedSettings.length === 0) {
      await supabaseRest(session, "competition_settings?on_conflict=id", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({ id: 1, judge_count: judgeCount, updated_at: now }),
      });
    }
  } catch {
    await supabaseRest(session, "app_settings?on_conflict=key", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({
        key: "global_judge_count",
        value: String(judgeCount),
        updated_at: now,
      }),
    }).catch(() => {});
  }

  const [groups, allJudges, allSubmissions] = await Promise.all([
    fetchAllGroups(session),
    supabaseRestFetchAll<GroupJudgeRow>(session, "group_judges?select=*&order=id.asc"),
    supabaseRestFetchAll<{ id: string; group_id: string; judge_id: string }>(
      session,
      "score_submissions?select=id,group_id,judge_id&order=id.asc"
    ),
  ]);

  const toInsert: Array<{
    group_id: string;
    judge_code: string;
    display_label: string;
    status: "pending";
  }> = [];

  for (const group of groups) {
    const gJudges = allJudges.filter((j) => j.group_id === group.id);
    const existingCodes = new Set(gJudges.map((j) => j.judge_code));
    for (let i = 0; i < desiredCodes.length; i++) {
      const code = desiredCodes[i];
      if (!existingCodes.has(code)) {
        toInsert.push({
          group_id: group.id,
          judge_code: code,
          display_label: `評審 ${String(i + 1).padStart(2, "0")}`,
          status: "pending",
        });
      }
    }
  }

  if (toInsert.length > 0) {
    await supabaseRest<GroupJudgeRow[]>(session, "group_judges", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(toInsert),
    });
  }

  for (const group of groups) {
    const excessJudges = allJudges.filter(
      (j) => j.group_id === group.id && !desiredSet.has(j.judge_code)
    );
    if (excessJudges.length > 0) {
      const excessIds = excessJudges.map((j) => j.id);
      const hasScored = excessJudges.some((j) =>
        allSubmissions.some((s) => s.group_id === group.id && s.judge_id === j.id)
      );
      if (hasScored) {
        await supabaseRest<void>(session, "rpc/remove_group_judges", {
          method: "POST",
          body: JSON.stringify({
            p_group_id: group.id,
            p_judge_ids: excessIds,
          }),
        });
      } else {
        const idFilter = excessIds.map((id) => encodeURIComponent(id)).join(",");
        await supabaseRest<void>(
          session,
          `group_judges?group_id=eq.${encodeURIComponent(group.id)}&id=in.(${idFilter})`,
          { method: "DELETE" }
        );
      }
    }
  }

  // 全表批次同步 judge_count 時必須帶明確 WHERE 條件以符合 Supabase safeupdate 規範
  await supabaseRest<void>(
    session,
    "competition_groups?id=not.is.null&status=neq.settled",
    {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ judge_count: judgeCount }),
    }
  ).catch(() => {});

  writeLocalGlobalJudgeCount(judgeCount);
  return judgeCount;
}

export async function dispatchAnonymousJudges(
  session: AdminSession,
  groupId: string,
  judgeCount: number,
  confirmDeleteScored = false
): Promise<GroupJudgeRow[]> {
  if (!Number.isInteger(judgeCount) || judgeCount < 1 || judgeCount > 50) {
    throw new Error("評審人數 N 須為 1 至 50 之間的整數。");
  }

  const desiredCodes = Array.from({ length: judgeCount }, (_, idx) => {
    const num = String(idx + 1).padStart(2, "0");
    return `Judge-${num}`;
  });
  const desiredSet = new Set(desiredCodes);

  if (session.mode === "demo") {
    const store = readDemoStore();
    const group = store.groups.find((g) => g.id === groupId);
    if (!group) throw new Error("找不到組別。");
    if (group.status === "settled") throw new Error("已結算組別不可變更評審席次。");

    const now = new Date().toISOString();
    const existing = store.judges.filter((j) => j.group_id === groupId);
    const existingByCode = new Map(existing.map((j) => [j.judge_code, j]));

    const excessJudges = existing.filter((j) => !desiredSet.has(j.judge_code));
    const excessJudgeIds = new Set(excessJudges.map((j) => j.id));
    const scoredExcessJudges = excessJudges.filter((j) =>
      store.submissions.some(
        (s) => s.group_id === groupId && s.judge_id === j.id
      )
    );

    if (scoredExcessJudges.length > 0 && !confirmDeleteScored) {
      const codes = scoredExcessJudges.map((j) => j.judge_code).join("、");
      throw new Error(`${codes} 已有正式評分紀錄，需確認後方可移除。`);
    }

    for (let i = 0; i < desiredCodes.length; i++) {
      const code = desiredCodes[i];
      if (!existingByCode.has(code)) {
        store.judges.push({
          id: createUuid(),
          group_id: groupId,
          auth_user_id: null,
          judge_code: code,
          display_label: `評審 ${String(i + 1).padStart(2, "0")}`,
          status: "pending",
          joined_at: null,
          last_active_at: null,
          completed_at: null,
          created_at: now,
        });
      } else {
        const prev = existingByCode.get(code)!;
        if (prev.status === "revoked") {
          prev.status = "pending";
        }
      }
    }

    if (excessJudgeIds.size > 0) {
      const removedSubmissionIds = new Set(
        store.submissions
          .filter((s) => s.group_id === groupId && excessJudgeIds.has(s.judge_id))
          .map((s) => s.id)
      );
      store.scoreItems = store.scoreItems.filter(
        (si) => !removedSubmissionIds.has(si.submission_id)
      );
      store.submissions = store.submissions.filter(
        (s) => !(s.group_id === groupId && excessJudgeIds.has(s.judge_id))
      );
      store.judges = store.judges.filter(
        (j) => !(j.group_id === groupId && excessJudgeIds.has(j.id))
      );
    }

    group.judge_count = judgeCount;
    group.updated_at = now;
    writeDemoStore(store);

    return store.judges
      .filter((j) => j.group_id === groupId)
      .sort((a, b) => a.judge_code.localeCompare(b.judge_code));
  }

  // Supabase 模式：查詢現有席次並補齊缺少的 Judge-01..Judge-N，同時移除多餘席次
  const existing = await supabaseRest<GroupJudgeRow[]>(
    session,
    `group_judges?group_id=eq.${encodeURIComponent(groupId)}&select=*`
  );
  const existingCodes = new Set(existing.map((j) => j.judge_code));

  const toInsert = desiredCodes
    .map((code, idx) => ({
      group_id: groupId,
      judge_code: code,
      display_label: `評審 ${String(idx + 1).padStart(2, "0")}`,
      status: "pending" as const,
    }))
    .filter((item) => !existingCodes.has(item.judge_code));

  if (toInsert.length > 0) {
    await supabaseRest<GroupJudgeRow[]>(session, "group_judges", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(toInsert),
    });
  }

  const excessJudges = existing.filter((j) => !desiredSet.has(j.judge_code));
  if (excessJudges.length > 0) {
    const excessIds = excessJudges.map((j) => j.id);
    const submissions = await supabaseRest<Array<{ id: string; judge_id: string }>>(
      session,
      `score_submissions?group_id=eq.${encodeURIComponent(groupId)}&select=id,judge_id`
    );
    const scoredExcess = excessJudges.filter((j) =>
      submissions.some((s) => s.judge_id === j.id)
    );

    if (scoredExcess.length > 0 && !confirmDeleteScored) {
      const codes = scoredExcess.map((j) => j.judge_code).join("、");
      throw new Error(`${codes} 已有正式評分紀錄，需確認後方可移除。`);
    }

    if (scoredExcess.length > 0) {
      await supabaseRest<void>(session, "rpc/remove_group_judges", {
        method: "POST",
        body: JSON.stringify({
          p_group_id: groupId,
          p_judge_ids: excessIds,
        }),
      });
    } else {
      const idFilter = excessIds.map((id) => encodeURIComponent(id)).join(",");
      await supabaseRest<void>(
        session,
        `group_judges?group_id=eq.${encodeURIComponent(groupId)}&id=in.(${idFilter})`,
        { method: "DELETE" }
      );
    }
  }

  // 同步更新 competition_groups.judge_count（若舊資料庫尚未新增此欄位則忽略錯誤）
  try {
    await supabaseRest<void>(
      session,
      `competition_groups?id=eq.${encodeURIComponent(groupId)}`,
      {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ judge_count: judgeCount }),
      }
    );
  } catch {
    // Graceful fallback if judge_count column hasn't been migrated yet
  }

  return supabaseRest<GroupJudgeRow[]>(
    session,
    `group_judges?group_id=eq.${encodeURIComponent(groupId)}&select=*&order=judge_code.asc`
  );
}

export async function updateGroupBonusPresets(
  session: AdminSession,
  groupId: string,
  presets: string[]
): Promise<string[]> {
  const normalized = normalizeBonusPresets(presets);
  writeBonusPresetsCache(groupId, normalized);

  if (session.mode === "demo") {
    const store = readDemoStore();
    const group = store.groups.find((g) => g.id === groupId);
    if (!group) throw new Error("找不到比賽組別。");
    if (group.status === "settled") {
      throw new Error("已結算組別不可變更常用加分項。");
    }
    group.bonus_presets = normalized;
    group.updated_at = new Date().toISOString();
    writeDemoStore(store);
    return normalized;
  }

  try {
    await supabaseRest<void>(
      session,
      `competition_groups?id=eq.${encodeURIComponent(groupId)}`,
      {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ bonus_presets: normalized }),
      }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (
      !msg.toLowerCase().includes("bonus_presets") &&
      !msg.toLowerCase().includes("schema cache") &&
      !msg.toLowerCase().includes("column")
    ) {
      throw err;
    }
  }

  return normalized;
}

export async function updateGroupStatus(
  session: AdminSession,
  groupId: string,
  nextStatus: GroupStatus
): Promise<CompetitionGroupRow> {
  if (session.mode === "demo") {
    const store = readDemoStore();
    const group = store.groups.find((g) => g.id === groupId);
    if (!group) throw new Error("找不到組別。");
    if (group.status === "settled") {
      throw new Error("已結算組別永久鎖定，無法變更狀態。");
    }

    if (nextStatus === "active") {
      const criteria = store.criteria.filter((c) => c.group_id === groupId);
      const sum = criteria.reduce((acc, c) => acc + c.weight, 0);
      if (criteria.length === 0 || Math.abs(sum - 100) > 1e-6) {
        throw new Error(`無法開放評分：評分項目權重總和必須為 100%（目前為 ${sum}%）。`);
      }
      const participants = store.participants.filter((p) => p.group_id === groupId);
      if (participants.length === 0) {
        throw new Error("無法開放評分：組內至少需要 1 位參賽者。");
      }
    }

    const now = new Date().toISOString();
    group.status = nextStatus;
    group.updated_at = now;
    if (nextStatus === "settled") {
      group.settled_at = now;
    }
    writeDemoStore(store);
    return { ...group };
  }

  const payload: Record<string, unknown> = { status: nextStatus };
  if (nextStatus === "settled") {
    payload.settled_at = new Date().toISOString();
  }

  const updated = await supabaseRest<CompetitionGroupRow[]>(
    session,
    `competition_groups?id=eq.${encodeURIComponent(groupId)}`,
    {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(payload),
    }
  );
  return updated[0];
}

export async function persistSettlementResults(
  session: AdminSession,
  groupId: string,
  rows: Omit<SettlementResultRow, "id" | "settled_at">[]
): Promise<SettlementResultRow[]> {
  const now = new Date().toISOString();

  if (session.mode === "demo") {
    const store = readDemoStore();
    const group = store.groups.find((g) => g.id === groupId);
    if (!group) throw new Error("找不到組別。");

    const savedRows: SettlementResultRow[] = rows.map((r) => ({
      ...r,
      id: createUuid(),
      settled_at: now,
    }));

    store.settlementResults = store.settlementResults.filter(
      (sr) => sr.group_id !== groupId
    );
    store.settlementResults.push(...savedRows);
    group.status = "settled";
    group.settled_at = now;
    group.updated_at = now;
    writeDemoStore(store);
    return savedRows;
  }

  const inserted = await supabaseRest<SettlementResultRow[]>(
    session,
    "settlement_results",
    {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(rows),
    }
  );

  await updateGroupStatus(session, groupId, "settled");
  return inserted;
}

export async function updateParticipantBonuses(
  session: AdminSession,
  groupId: string,
  participantId: string,
  adminBonuses: AdminBonusItem[]
): Promise<ParticipantRow> {
  if (session.mode === "demo") {
    const store = readDemoStore();
    const group = store.groups.find((g) => g.id === groupId);
    if (!group) throw new Error("找不到比賽組別。");
    if (group.status === "settled") {
      throw new Error("已結算組別不可修改行政加分。");
    }
    const participant = store.participants.find(
      (p) => p.id === participantId && p.group_id === groupId
    );
    if (!participant) throw new Error("找不到指定的參賽隊伍。");
    participant.admin_bonuses = adminBonuses;
    writeDemoStore(store);
    return { ...participant };
  }

  const updated = await supabaseRest<ParticipantRow[]>(
    session,
    `participants?id=eq.${encodeURIComponent(participantId)}&group_id=eq.${encodeURIComponent(groupId)}`,
    {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ admin_bonuses: adminBonuses }),
    }
  );
  if (!updated[0]) {
    throw new Error("更新行政加分失敗。");
  }
  return {
    ...updated[0],
    admin_bonuses: Array.isArray(updated[0].admin_bonuses) ? updated[0].admin_bonuses : [],
    is_overtime: Boolean(updated[0].is_overtime),
    total_class_size: updated[0].total_class_size ?? null,
    actual_attendance: updated[0].actual_attendance ?? null,
  };
}

export async function updateParticipantOvertime(
  session: AdminSession,
  groupId: string,
  participantId: string,
  isOvertime: boolean
): Promise<ParticipantRow> {
  if (session.mode === "demo") {
    const store = readDemoStore();
    const group = store.groups.find((g) => g.id === groupId);
    if (!group) throw new Error("找不到比賽組別。");
    if (group.status === "settled") {
      throw new Error("已結算組別不可修改超時懲罰。");
    }
    const participant = store.participants.find(
      (p) => p.id === participantId && p.group_id === groupId
    );
    if (!participant) throw new Error("找不到指定的參賽隊伍。");
    participant.is_overtime = isOvertime;
    writeDemoStore(store);
    return { ...participant };
  }

  const updated = await supabaseRest<ParticipantRow[]>(
    session,
    `participants?id=eq.${encodeURIComponent(participantId)}&group_id=eq.${encodeURIComponent(groupId)}`,
    {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ is_overtime: isOvertime }),
    }
  );
  if (!updated[0]) {
    throw new Error("更新超時懲罰失敗。");
  }
  return {
    ...updated[0],
    admin_bonuses: Array.isArray(updated[0].admin_bonuses) ? updated[0].admin_bonuses : [],
    is_overtime: Boolean(updated[0].is_overtime),
    total_class_size: updated[0].total_class_size ?? null,
    actual_attendance: updated[0].actual_attendance ?? null,
  };
}

export async function updateGroupClassParticipationConfig(
  session: AdminSession,
  groupId: string,
  config: {
    enable_class_participation: boolean;
    class_participation_max_points: number;
  }
): Promise<CompetitionGroupRow> {
  const maxPoints = Number(config.class_participation_max_points);
  if (!Number.isFinite(maxPoints) || maxPoints <= 0) {
    throw new Error("參與度滿分基準必須為大於 0 的數字。");
  }

  if (session.mode === "demo") {
    const store = readDemoStore();
    const group = store.groups.find((g) => g.id === groupId);
    if (!group) throw new Error("找不到比賽組別。");
    if (group.status === "settled") {
      throw new Error("已結算組別不可修改班級參與度設定。");
    }
    group.enable_class_participation = config.enable_class_participation;
    group.class_participation_max_points = maxPoints;
    group.updated_at = new Date().toISOString();
    writeDemoStore(store);
    return { ...group };
  }

  const updated = await supabaseRest<CompetitionGroupRow[]>(
    session,
    `competition_groups?id=eq.${encodeURIComponent(groupId)}`,
    {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        enable_class_participation: config.enable_class_participation,
        class_participation_max_points: maxPoints,
      }),
    }
  );
  if (!updated[0]) {
    throw new Error("更新班級參與度設定失敗。");
  }
  return updated[0];
}

export async function updateParticipantClassParticipation(
  session: AdminSession,
  groupId: string,
  participantId: string,
  payload: {
    total_class_size: number | null;
    actual_attendance?: number | null;
    admin_bonuses?: AdminBonusItem[];
  }
): Promise<ParticipantRow> {
  if (session.mode === "demo") {
    const store = readDemoStore();
    const group = store.groups.find((g) => g.id === groupId);
    if (!group) throw new Error("找不到比賽組別。");
    if (group.status === "settled") {
      throw new Error("已結算組別不可修改參賽隊伍資料。");
    }
    const participant = store.participants.find(
      (p) => p.id === participantId && p.group_id === groupId
    );
    if (!participant) throw new Error("找不到指定的參賽隊伍。");
    participant.total_class_size = payload.total_class_size;
    if (payload.actual_attendance !== undefined) {
      participant.actual_attendance = payload.actual_attendance;
    }
    if (payload.admin_bonuses !== undefined) {
      participant.admin_bonuses = payload.admin_bonuses;
    }
    writeDemoStore(store);
    return { ...participant };
  }

  const patchBody: Record<string, unknown> = {
    total_class_size: payload.total_class_size,
  };
  if (payload.actual_attendance !== undefined) {
    patchBody.actual_attendance = payload.actual_attendance;
  }
  if (payload.admin_bonuses !== undefined) {
    patchBody.admin_bonuses = payload.admin_bonuses;
  }

  const updated = await supabaseRest<ParticipantRow[]>(
    session,
    `participants?id=eq.${encodeURIComponent(participantId)}&group_id=eq.${encodeURIComponent(groupId)}`,
    {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(patchBody),
    }
  );
  if (!updated[0]) {
    throw new Error("儲存班級參與度資料失敗。");
  }
  return {
    ...updated[0],
    admin_bonuses: Array.isArray(updated[0].admin_bonuses) ? updated[0].admin_bonuses : [],
    is_overtime: Boolean(updated[0].is_overtime),
    total_class_size: updated[0].total_class_size ?? null,
    actual_attendance: updated[0].actual_attendance ?? null,
  };
}

export async function fetchSavedClassSizesByName(
  session: AdminSession
): Promise<Record<string, number>> {
  const result: Record<string, number> = {};
  if (session.mode === "demo") {
    const store = readDemoStore();
    for (const p of store.participants) {
      const key = p.name_or_class.trim();
      const size = Number(p.total_class_size ?? 0);
      if (key && Number.isInteger(size) && size > 0) {
        result[key] = size;
      }
    }
    return result;
  }

  try {
    const rows = await supabaseRestFetchAll<{
      name_or_class: string;
      total_class_size: number | null;
    }>(
      session,
      "participants?total_class_size=not.is.null&select=name_or_class,total_class_size&order=id.asc"
    );
    for (const row of rows) {
      const key = row.name_or_class.trim();
      const size = Number(row.total_class_size ?? 0);
      if (key && Number.isInteger(size) && size > 0) {
        result[key] = size;
      }
    }
  } catch {
    // Graceful fallback if total_class_size column hasn't been migrated yet
  }
  return result;
}

/**
 * 僅供本機 Demo 模式測試即時矩陣與結算流程使用
 */
export async function simulateDemoJudgeSubmission(
  groupId: string,
  judgeId: string,
  participantId: string
): Promise<void> {
  const store = readDemoStore();
  const group = store.groups.find((g) => g.id === groupId);
  if (!group || group.status !== "active") {
    throw new Error("組別必須處於「開放評分中 (active)」才可模擬評分。");
  }
  const already = store.submissions.some(
    (s) =>
      s.group_id === groupId &&
      s.judge_id === judgeId &&
      s.participant_id === participantId
  );
  if (already) {
    throw new Error("該評審對此參賽者已提交評分（鎖定不可重複）。");
  }

  const criteria = store.criteria.filter((c) => c.group_id === groupId);
  const rawScores = criteria.map((c) => ({
    criterion: c,
    score: Math.floor(78 + Math.random() * 21), // 78 - 98
  }));

  const weighted = calculateJudgeWeightedScore(
    criteria.map((c) => ({ name: c.name, weight: c.weight })),
    rawScores.map((r) => ({ name: r.criterion.name, score: r.score }))
  );

  const now = new Date().toISOString();
  const submissionId = createUuid();
  store.submissions.push({
    id: submissionId,
    group_id: groupId,
    participant_id: participantId,
    judge_id: judgeId,
    weighted_total: weighted.weightedTotal,
    is_locked: true,
    submitted_at: now,
    locked_at: now,
  });

  for (const r of rawScores) {
    store.scoreItems.push({
      id: createUuid(),
      group_id: groupId,
      submission_id: submissionId,
      criterion_id: r.criterion.id,
      criterion_name: r.criterion.name,
      weight_snapshot: r.criterion.weight,
      score: r.score,
      created_at: now,
    });
  }

  const judge = store.judges.find((j) => j.id === judgeId);
  if (judge) {
    const totalP = store.participants.filter((p) => p.group_id === groupId).length;
    const scoredCount = store.submissions.filter(
      (s) => s.group_id === groupId && s.judge_id === judgeId
    ).length;
    judge.joined_at = judge.joined_at ?? now;
    judge.last_active_at = now;
    judge.status = totalP > 0 && scoredCount >= totalP ? "completed" : "active";
    if (judge.status === "completed") {
      judge.completed_at = now;
    }
  }

  writeDemoStore(store);
}

// ----------------------------------------------------------------------------
// 組別紀錄總覽與管理維護操作（刪除、清空、改名、解除結算、單筆退回）
// ----------------------------------------------------------------------------

function isMissingRpcError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  return (
    lower.includes("could not find the function") ||
    lower.includes("pgrst202") ||
    lower.includes("404")
  );
}

export async function fetchGroupRecordSummaries(
  session: AdminSession
): Promise<GroupRecordSummary[]> {
  if (session.mode === "demo") {
    const store = readDemoStore();
    const globalCount = clampJudgeCount(store.globalJudgeCount, 3);
    const sortedGroups = sortGroupsByOrder(store.groups);
    return sortedGroups.map((group) => {
      const pCount = store.participants.filter((p) => p.group_id === group.id).length;
      const activeJudges = store.judges.filter(
        (j) => j.group_id === group.id && j.status !== "revoked"
      );
      const groupSubs = store.submissions.filter((s) => s.group_id === group.id);
      const completedCount = activeJudges.filter((j) => {
        if (j.status === "completed") return true;
        if (pCount === 0) return false;
        const jSubs = groupSubs.filter((s) => s.judge_id === j.id).length;
        return jSubs >= pCount;
      }).length;
      return {
        group,
        participantCount: pCount,
        judgeSeatCount: globalCount,
        completedJudgeCount: completedCount,
        submittedJudgeCount: new Set(groupSubs.map((s) => s.judge_id)).size,
        submittedScoreCount: groupSubs.length,
      };
    });
  }

  const [globalCount, groups, participants, progressRows, submissions] =
    await Promise.all([
      fetchGlobalJudgeCount(session),
      fetchAllGroups(session),
      supabaseRestFetchAll<{ id: string; group_id: string }>(
        session,
        "participants?select=id,group_id&order=id.asc"
      ),
      supabaseRestFetchAll<JudgeGroupProgressRow>(
        session,
        "judge_group_progress?select=judge_id,group_id,status,total_participants,scored_count&order=group_id.asc,judge_id.asc"
      ).catch(() => [] as JudgeGroupProgressRow[]),
      supabaseRestFetchAll<{ id: string; group_id: string; judge_id: string }>(
        session,
        "score_submissions?select=id,group_id,judge_id&order=id.asc"
      ).catch(() => [] as Array<{ id: string; group_id: string; judge_id: string }>),
    ]);

  const participantsByGroup = new Map<string, number>();
  for (const p of participants) {
    participantsByGroup.set(p.group_id, (participantsByGroup.get(p.group_id) ?? 0) + 1);
  }

  const submissionsByGroup = new Map<string, number>();
  const submittedJudgesByGroup = new Map<string, Set<string>>();
  for (const s of submissions) {
    submissionsByGroup.set(s.group_id, (submissionsByGroup.get(s.group_id) ?? 0) + 1);
    const set = submittedJudgesByGroup.get(s.group_id) ?? new Set<string>();
    set.add(s.judge_id);
    submittedJudgesByGroup.set(s.group_id, set);
  }

  const judgesByGroup = new Map<string, JudgeGroupProgressRow[]>();
  for (const row of progressRows) {
    if (row.status === "revoked") continue;
    const list = judgesByGroup.get(row.group_id) ?? [];
    list.push(row);
    judgesByGroup.set(row.group_id, list);
  }

  return groups.map((group) => {
    const pCount = participantsByGroup.get(group.id) ?? 0;
    const gJudges = judgesByGroup.get(group.id) ?? [];
    const completedCount = gJudges.filter(
      (j) =>
        j.status === "completed" ||
        (j.total_participants > 0 && j.scored_count >= j.total_participants)
    ).length;

    return {
      group,
      participantCount: pCount,
      judgeSeatCount: globalCount,
      completedJudgeCount: completedCount,
      submittedJudgeCount: submittedJudgesByGroup.get(group.id)?.size ?? 0,
      submittedScoreCount: submissionsByGroup.get(group.id) ?? 0,
    };
  });
}

export async function deleteCompetitionGroup(
  session: AdminSession,
  groupId: string
): Promise<void> {
  if (session.mode === "demo") {
    const store = readDemoStore();
    store.settlementResults = store.settlementResults.filter((r) => r.group_id !== groupId);
    store.scoreItems = store.scoreItems.filter((si) => si.group_id !== groupId);
    store.submissions = store.submissions.filter((s) => s.group_id !== groupId);
    store.specialAwards = store.specialAwards.filter((a) => a.group_id !== groupId);
    store.judges = store.judges.filter((j) => j.group_id !== groupId);
    store.participants = store.participants.filter((p) => p.group_id !== groupId);
    store.criteria = store.criteria.filter((c) => c.group_id !== groupId);
    store.groups = store.groups.filter((g) => g.id !== groupId);
    writeDemoStore(store);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(`${BONUS_PRESETS_CACHE_PREFIX}${groupId}`);
      } catch {
        // Ignore storage errors
      }
    }
    return;
  }

  try {
    await supabaseRest<void>(session, "rpc/admin_delete_group", {
      method: "POST",
      body: JSON.stringify({ p_group_id: groupId }),
    });
  } catch (err) {
    if (isMissingRpcError(err)) {
      throw new Error(
        "資料庫尚未部署 admin_delete_group 函式，請先於 Supabase SQL Editor 執行最新的 supabase/migrations/0001_initial_schema.sql。"
      );
    }
    throw err;
  }
}

export async function resetGroupScores(
  session: AdminSession,
  groupId: string
): Promise<CompetitionGroupRow> {
  if (session.mode === "demo") {
    const store = readDemoStore();
    const group = store.groups.find((g) => g.id === groupId);
    if (!group) throw new Error("找不到指定的比賽組別。");

    const now = new Date().toISOString();
    store.settlementResults = store.settlementResults.filter((r) => r.group_id !== groupId);
    store.scoreItems = store.scoreItems.filter((si) => si.group_id !== groupId);
    store.submissions = store.submissions.filter((s) => s.group_id !== groupId);

    for (const judge of store.judges) {
      if (judge.group_id === groupId && judge.status !== "revoked") {
        judge.status = "pending";
        judge.joined_at = null;
        judge.last_active_at = null;
        judge.completed_at = null;
      }
    }

    for (const participant of store.participants) {
      if (participant.group_id === groupId) {
        participant.admin_bonuses = [];
        participant.is_overtime = false;
      }
    }

    group.status = "active";
    group.settled_at = null;
    group.updated_at = now;
    writeDemoStore(store);
    return { ...group };
  }

  try {
    return await supabaseRest<CompetitionGroupRow>(
      session,
      "rpc/admin_reset_group_scores",
      {
        method: "POST",
        body: JSON.stringify({ p_group_id: groupId }),
      }
    );
  } catch (err) {
    if (isMissingRpcError(err)) {
      throw new Error(
        "資料庫尚未部署 admin_reset_group_scores 函式，請先於 Supabase SQL Editor 執行最新的 supabase/migrations/0001_initial_schema.sql。"
      );
    }
    throw err;
  }
}

export async function renameCompetitionGroup(
  session: AdminSession,
  groupId: string,
  newName: string
): Promise<CompetitionGroupRow> {
  const trimmed = newName.trim();
  if (!trimmed) {
    throw new Error("組別名稱不可為空白。");
  }

  if (session.mode === "demo") {
    const store = readDemoStore();
    const group = store.groups.find((g) => g.id === groupId);
    if (!group) throw new Error("找不到指定的比賽組別。");
    if (
      store.groups.some(
        (g) => g.id !== groupId && g.group_name.toLowerCase() === trimmed.toLowerCase()
      )
    ) {
      throw new Error(`組別名稱「${trimmed}」已存在，請使用不重複的名稱。`);
    }
    group.group_name = trimmed;
    group.updated_at = new Date().toISOString();
    writeDemoStore(store);
    return { ...group };
  }

  try {
    return await supabaseRest<CompetitionGroupRow>(
      session,
      "rpc/admin_rename_group",
      {
        method: "POST",
        body: JSON.stringify({
          p_group_id: groupId,
          p_group_name: trimmed,
        }),
      }
    );
  } catch (err) {
    if (isMissingRpcError(err)) {
      const updated = await supabaseRest<CompetitionGroupRow[]>(
        session,
        `competition_groups?id=eq.${encodeURIComponent(groupId)}`,
        {
          method: "PATCH",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify({ group_name: trimmed }),
        }
      );
      if (!updated[0]) throw new Error("更新組別名稱失敗。");
      return updated[0];
    }
    throw err;
  }
}

export async function reorderCompetitionGroups(
  session: AdminSession,
  orderedGroupIds: string[]
): Promise<CompetitionGroupRow[]> {
  if (orderedGroupIds.length === 0) return [];

  if (session.mode === "demo") {
    const store = readDemoStore();
    const now = new Date().toISOString();
    const orderById = new Map(orderedGroupIds.map((id, idx) => [id, idx + 1]));
    for (const g of store.groups) {
      const nextOrder = orderById.get(g.id);
      if (nextOrder !== undefined) {
        g.sort_order = nextOrder;
        g.updated_at = now;
      }
    }
    writeDemoStore(store);
    return sortGroupsByOrder(store.groups);
  }

  try {
    const rows = await supabaseRest<CompetitionGroupRow[]>(
      session,
      "rpc/admin_reorder_groups",
      {
        method: "POST",
        body: JSON.stringify({ p_group_ids: orderedGroupIds }),
      }
    );
    return sortGroupsByOrder(
      rows.map((g) => ({ ...g, sort_order: Number(g.sort_order ?? 0) }))
    );
  } catch (err) {
    if (isMissingRpcError(err)) {
      await Promise.all(
        orderedGroupIds.map((id, idx) =>
          supabaseRest<void>(
            session,
            `competition_groups?id=eq.${encodeURIComponent(id)}`,
            {
              method: "PATCH",
              headers: { Prefer: "return=minimal" },
              body: JSON.stringify({ sort_order: idx + 1 }),
            }
          )
        )
      );
      return fetchAllGroups(session);
    }
    throw err;
  }
}

export async function unlockGroupSettlement(
  session: AdminSession,
  groupId: string
): Promise<CompetitionGroupRow> {
  if (session.mode === "demo") {
    const store = readDemoStore();
    const group = store.groups.find((g) => g.id === groupId);
    if (!group) throw new Error("找不到指定的比賽組別。");

    store.settlementResults = store.settlementResults.filter((r) => r.group_id !== groupId);
    group.status = "active";
    group.settled_at = null;
    group.updated_at = new Date().toISOString();
    writeDemoStore(store);
    return { ...group };
  }

  try {
    return await supabaseRest<CompetitionGroupRow>(
      session,
      "rpc/admin_unlock_group_settlement",
      {
        method: "POST",
        body: JSON.stringify({ p_group_id: groupId }),
      }
    );
  } catch (err) {
    if (isMissingRpcError(err)) {
      throw new Error(
        "資料庫尚未部署 admin_unlock_group_settlement 函式，請先於 Supabase SQL Editor 執行最新的 supabase/migrations/0001_initial_schema.sql。"
      );
    }
    throw err;
  }
}

export async function deleteParticipant(
  session: AdminSession,
  groupId: string,
  participantId: string
): Promise<void> {
  if (session.mode === "demo") {
    const store = readDemoStore();
    const group = store.groups.find((g) => g.id === groupId);
    if (!group) throw new Error("找不到指定的比賽組別。");
    if (group.status === "settled") {
      throw new Error("組別已結算，請先「解除結算」後再刪除參賽隊伍。");
    }

    const removedSubmissionIds = new Set(
      store.submissions
        .filter((s) => s.group_id === groupId && s.participant_id === participantId)
        .map((s) => s.id)
    );
    store.settlementResults = store.settlementResults.filter(
      (r) => !(r.group_id === groupId && r.participant_id === participantId)
    );
    store.scoreItems = store.scoreItems.filter(
      (si) => !removedSubmissionIds.has(si.submission_id)
    );
    store.submissions = store.submissions.filter(
      (s) => !(s.group_id === groupId && s.participant_id === participantId)
    );
    store.participants = store.participants.filter(
      (p) => !(p.group_id === groupId && p.id === participantId)
    );

    const remainingCount = store.participants.filter((p) => p.group_id === groupId).length;
    const now = new Date().toISOString();
    for (const judge of store.judges) {
      if (judge.group_id !== groupId || judge.status === "revoked") continue;
      const jSubCount = store.submissions.filter(
        (s) => s.group_id === groupId && s.judge_id === judge.id
      ).length;
      if (remainingCount > 0 && jSubCount >= remainingCount) {
        judge.status = "completed";
        judge.completed_at = judge.completed_at ?? now;
      } else if (jSubCount > 0 || judge.joined_at) {
        judge.status = "active";
        judge.completed_at = null;
      } else {
        judge.status = "pending";
        judge.completed_at = null;
      }
    }

    writeDemoStore(store);
    return;
  }

  try {
    await supabaseRest<void>(session, "rpc/admin_delete_participant", {
      method: "POST",
      body: JSON.stringify({
        p_group_id: groupId,
        p_participant_id: participantId,
      }),
    });
  } catch (err) {
    if (isMissingRpcError(err)) {
      throw new Error(
        "資料庫尚未部署 admin_delete_participant 函式，請先於 Supabase SQL Editor 執行最新的 supabase/migrations/0001_initial_schema.sql。"
      );
    }
    throw err;
  }
}

export async function resetJudgeProgress(
  session: AdminSession,
  groupId: string,
  judgeId: string
): Promise<void> {
  if (session.mode === "demo") {
    const store = readDemoStore();
    const group = store.groups.find((g) => g.id === groupId);
    if (!group) throw new Error("找不到指定的比賽組別。");
    if (group.status === "settled") {
      throw new Error("組別已結算，請先「解除結算」後再退回評審進度。");
    }

    const removedSubmissionIds = new Set(
      store.submissions
        .filter((s) => s.group_id === groupId && s.judge_id === judgeId)
        .map((s) => s.id)
    );
    store.scoreItems = store.scoreItems.filter(
      (si) => !removedSubmissionIds.has(si.submission_id)
    );
    store.submissions = store.submissions.filter(
      (s) => !(s.group_id === groupId && s.judge_id === judgeId)
    );

    const judge = store.judges.find((j) => j.group_id === groupId && j.id === judgeId);
    if (judge && judge.status !== "revoked") {
      judge.status = "pending";
      judge.joined_at = null;
      judge.last_active_at = null;
      judge.completed_at = null;
    }

    writeDemoStore(store);
    return;
  }

  try {
    await supabaseRest<void>(session, "rpc/admin_reset_judge_progress", {
      method: "POST",
      body: JSON.stringify({
        p_group_id: groupId,
        p_judge_id: judgeId,
      }),
    });
  } catch (err) {
    if (isMissingRpcError(err)) {
      throw new Error(
        "資料庫尚未部署 admin_reset_judge_progress 函式，請先於 Supabase SQL Editor 執行最新的 supabase/migrations/0001_initial_schema.sql。"
      );
    }
    throw err;
  }
}

export async function fetchWebhookUrlSetting(
  session: AdminSession
): Promise<string> {
  const envDefault =
    process.env.NEXT_PUBLIC_WEBHOOK_URL?.trim() ||
    process.env.NEXT_PUBLIC_GOOGLE_SHEETS_WEBHOOK_URL?.trim() ||
    "";

  if (session.mode === "demo") {
    return envDefault;
  }

  try {
    const rows = await supabaseRest<Array<{ key: string; value: string }>>(
      session,
      "app_settings?key=eq.google_sheets_webhook_url&select=key,value&limit=1"
    );
    const dbVal = rows[0]?.value?.trim();
    return dbVal || envDefault;
  } catch {
    return envDefault;
  }
}

export async function saveWebhookUrlSetting(
  session: AdminSession,
  url: string
): Promise<void> {
  if (session.mode === "demo") return;
  const trimmed = url.trim();
  await supabaseRest(session, "app_settings?on_conflict=key", {
    method: "POST",
    headers: {
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify({
      key: "google_sheets_webhook_url",
      value: trimmed,
      updated_at: new Date().toISOString(),
    }),
  });
}

// ----------------------------------------------------------------------------
// Supabase Realtime WebSocket Subscription (Zero external dependencies)
// ----------------------------------------------------------------------------

export function subscribeToGroupRealtime(
  session: AdminSession,
  groupId: string,
  onChange: () => void,
  onStatusChange: (status: RealtimeStatus) => void
): () => void {
  if (session.mode === "demo" || !isSupabaseConfigured()) {
    onStatusChange("demo");
    const handleStorage = (e: StorageEvent) => {
      if (e.key === DEMO_STORE_KEY) {
        onChange();
      }
    };
    if (typeof window !== "undefined") {
      window.addEventListener("storage", handleStorage);
    }
    return () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("storage", handleStorage);
      }
    };
  }

  let closed = false;
  let ws: WebSocket | null = null;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let refCounter = 1;

  const wsBase = SUPABASE_URL.replace(/^https:/, "wss:").replace(/^http:/, "ws:");
  const wsUrl = `${wsBase}/realtime/v1/websocket?apikey=${encodeURIComponent(
    SUPABASE_ANON_KEY
  )}&vsn=1.0.0`;

  onStatusChange("connecting");

  try {
    ws = new WebSocket(wsUrl);
  } catch {
    onStatusChange("disconnected");
    return () => {};
  }

  const sendJoin = (table: string, filter: string) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const topic = `realtime:public:${table}:${filter}`;
    const ref = String(refCounter++);
    ws.send(
      JSON.stringify({
        topic,
        event: "phx_join",
        payload: {
          config: {
            broadcast: { self: false },
            presence: { key: "" },
            postgres_changes: [
              {
                event: "*",
                schema: "public",
                table,
                filter,
              },
            ],
          },
          access_token: session.accessToken ?? SUPABASE_ANON_KEY,
        },
        ref,
      })
    );
  };

  ws.onopen = () => {
    if (closed) return;
    onStatusChange("connected");
    sendJoin("score_submissions", `group_id=eq.${groupId}`);
    sendJoin("group_judges", `group_id=eq.${groupId}`);
    sendJoin("participants", `group_id=eq.${groupId}`);
    sendJoin("competition_groups", `id=eq.${groupId}`);
    sendJoin("settlement_results", `group_id=eq.${groupId}`);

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
        onChange();
      }
    } catch {
      // Ignore malformed frames
    }
  };

  ws.onerror = () => {
    if (!closed) onStatusChange("disconnected");
  };

  ws.onclose = () => {
    if (!closed) onStatusChange("disconnected");
    if (heartbeatTimer) clearInterval(heartbeatTimer);
  };

  return () => {
    closed = true;
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      ws.close();
    }
  };
}
