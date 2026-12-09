import type {
  GoogleSheetsWebhookPayload,
  SettleGroupWebhookPayload,
  SettleGroupWebhookResultItem,
  SubmitScoreWebhookPayload,
} from "@/types/database";

export const WEBHOOK_STORAGE_KEY = "gradingsys_google_sheets_webhook_url";

export interface WebhookCallResult {
  ok: boolean;
  status: number;
  message: string;
  rawText?: string;
}

function getEnvWebhookUrl(): string {
  return (
    process.env.NEXT_PUBLIC_WEBHOOK_URL?.trim() ||
    process.env.NEXT_PUBLIC_GOOGLE_SHEETS_WEBHOOK_URL?.trim() ||
    ""
  );
}

export function loadSavedWebhookUrl(): string {
  const envUrl = getEnvWebhookUrl();
  if (typeof window === "undefined") return envUrl;
  try {
    return window.localStorage.getItem(WEBHOOK_STORAGE_KEY)?.trim() || envUrl;
  } catch {
    return envUrl;
  }
}

export function saveWebhookUrl(url: string): void {
  if (typeof window === "undefined") return;
  const trimmed = url.trim();
  try {
    if (trimmed) {
      window.localStorage.setItem(WEBHOOK_STORAGE_KEY, trimmed);
    } else {
      window.localStorage.removeItem(WEBHOOK_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function resolveWebhookUrl(explicitUrl?: string | null): string {
  if (explicitUrl && explicitUrl.trim()) {
    return explicitUrl.trim();
  }
  const envUrl = getEnvWebhookUrl();
  if (envUrl) {
    return envUrl;
  }
  if (typeof window !== "undefined") {
    try {
      return window.localStorage.getItem(WEBHOOK_STORAGE_KEY)?.trim() ?? "";
    } catch {
      return "";
    }
  }
  return "";
}

function toFiniteNumber(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function toNullableFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function normalizeNumberRecord(
  record: Record<string, unknown> | undefined | null
): Record<string, number> {
  const normalized: Record<string, number> = {};
  if (!record || typeof record !== "object") return normalized;
  for (const [key, val] of Object.entries(record)) {
    const trimmedKey = String(key ?? "").trim();
    if (!trimmedKey) continue;
    normalized[trimmedKey] = toFiniteNumber(val, 0);
  }
  return normalized;
}

export interface BuildSubmitScoreWebhookParams {
  submittedAt?: string;
  groupName: string;
  judgeCode: string;
  participantCode?: string;
  participantNumber?: string;
  participantName: string;
  performanceItem: string;
  scoresWithWeights: Array<{ name: string; score: number; weight: number }>;
  weightedTotal: number;
}

/**
 * 建構 Google Sheets `submit_score` 標準扁平 JSON Payload：
 * 所有欄位皆直接放在最外層，不包裹於未展開的嵌套屬性中，且不輸出 undefined。
 */
export function buildSubmitScoreWebhookPayload(
  params: BuildSubmitScoreWebhookParams
): SubmitScoreWebhookPayload {
  const criteriaBreakdown: Record<string, number> = {};
  for (const item of params.scoresWithWeights ?? []) {
    const name = String(item.name ?? "").trim();
    const weight = toFiniteNumber(item.weight, 0);
    const score = toFiniteNumber(item.score, 0);
    criteriaBreakdown[`[評分項] ${name} (${weight}%)`] = score;
  }

  const submittedAt =
    typeof params.submittedAt === "string" && params.submittedAt.trim()
      ? params.submittedAt.trim()
      : new Date().toISOString();

  const participantNumber = String(
    params.participantNumber ?? params.participantCode ?? ""
  ).trim();

  return {
    action: "submit_score",
    submittedAt,
    groupName: String(params.groupName ?? "").trim(),
    judgeCode: String(params.judgeCode ?? "").trim(),
    participantNumber,
    participantName: String(params.participantName ?? "").trim(),
    performanceItem: String(params.performanceItem ?? "").trim(),
    weightedTotal: toFiniteNumber(params.weightedTotal, 0),
    criteriaBreakdown,
  };
}

/**
 * 建構 Google Sheets `settle_group` 標準 JSON Payload，
 * 確保最外層包含 action、settledAt、groupName 與完整標準化 results 陣列。
 */
export function buildSettleGroupWebhookPayload(params: {
  settledAt?: string;
  groupName: string;
  results: SettleGroupWebhookResultItem[];
}): SettleGroupWebhookPayload {
  const settledAt =
    typeof params.settledAt === "string" && params.settledAt.trim()
      ? params.settledAt.trim()
      : new Date().toISOString();

  const results: SettleGroupWebhookResultItem[] = (params.results ?? []).map(
    (item) => {
      const participantNumber = String(
        item.participantNumber ?? item.participantId ?? ""
      ).trim();
      const participantId = String(
        item.participantId ?? participantNumber
      ).trim();
      const awards = Array.isArray(item.awards)
        ? item.awards.map((a) => String(a ?? "").trim()).filter(Boolean)
        : [];
      const award =
        typeof item.award === "string" ? item.award : awards.join("、");

      return {
        participantId,
        participantNumber,
        participantName: String(item.participantName ?? "").trim(),
        performanceItem: String(item.performanceItem ?? "").trim(),
        judgesBreakdown: String(item.judgesBreakdown ?? ""),
        judgeScoresBreakdown: normalizeNumberRecord(item.judgeScoresBreakdown),
        judgesAverage: toNullableFiniteNumber(item.judgesAverage),
        criteriaAveragesBreakdown: normalizeNumberRecord(
          item.criteriaAveragesBreakdown
        ),
        adminBonusTotal: toFiniteNumber(item.adminBonusTotal, 0),
        adminBonusDetail: String(item.adminBonusDetail ?? ""),
        adminBonusesBreakdown: normalizeNumberRecord(item.adminBonusesBreakdown),
        overtimePenalty: toFiniteNumber(item.overtimePenalty, 0),
        finalAverage: toNullableFiniteNumber(item.finalAverage),
        rank: String(item.rank ?? "").trim(),
        awards,
        award,
      };
    }
  );

  return {
    action: "settle_group",
    settledAt,
    groupName: String(params.groupName ?? "").trim(),
    results,
  };
}

/**
 * 嚴格遵守規範第五節：
 * 呼叫 Google Apps Script Web App URL 時，必須使用 POST 且 headers 設為 "Content-Type": "text/plain;charset=utf-8"
 * 避免觸發瀏覽器 CORS OPTIONS 預檢請求被拒。
 */
export async function postToAppsScriptWebhook(
  webhookUrl: string,
  payload: GoogleSheetsWebhookPayload
): Promise<WebhookCallResult> {
  const trimmedUrl = webhookUrl.trim();
  if (!trimmedUrl) {
    return {
      ok: false,
      status: 0,
      message: "請先輸入 Google Apps Script Web App URL。",
    };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmedUrl);
  } catch {
    return {
      ok: false,
      status: 0,
      message: "Webhook URL 格式不正確，請確認是否為有效的 https:// 網址。",
    };
  }

  if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
    return {
      ok: false,
      status: 0,
      message: "Webhook URL 必須使用 http:// 或 https:// 通訊協定。",
    };
  }

  try {
    const response = await fetch(trimmedUrl, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain;charset=utf-8",
      },
      body: JSON.stringify(payload),
    });

    const rawText = await response.text().catch(() => "");

    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        message: `Webhook 回傳錯誤狀態碼 ${response.status}${rawText ? `: ${rawText.slice(0, 160)}` : ""}`,
        rawText,
      };
    }

    return {
      ok: true,
      status: response.status,
      message: rawText
        ? `同步成功 (${response.status})：${rawText.slice(0, 160)}`
        : `同步成功 (HTTP ${response.status})`,
      rawText,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      status: 0,
      message: `連線失敗：${msg}（請確認 Apps Script 部署權限已設為「所有人」且 URL 正確）`,
    };
  }
}

export async function testGoogleSheetsWebhook(
  webhookUrl: string
): Promise<WebhookCallResult> {
  return postToAppsScriptWebhook(webhookUrl, { action: "test" });
}

export async function sendSubmitScoreWebhook(
  webhookUrl: string,
  payload: SubmitScoreWebhookPayload
): Promise<WebhookCallResult> {
  return postToAppsScriptWebhook(webhookUrl, payload);
}

export async function sendSettleGroupWebhook(
  webhookUrl: string,
  groupName: string,
  results: SettleGroupWebhookResultItem[],
  settledAt?: string
): Promise<WebhookCallResult> {
  const payload = buildSettleGroupWebhookPayload({
    settledAt,
    groupName,
    results,
  });
  return postToAppsScriptWebhook(webhookUrl, payload);
}
