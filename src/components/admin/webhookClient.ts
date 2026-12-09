import type {
  GoogleSheetsWebhookPayload,
  SettleGroupWebhookResultItem,
} from "@/types/database";

const WEBHOOK_STORAGE_KEY = "gradingsys_google_sheets_webhook_url";

export interface WebhookCallResult {
  ok: boolean;
  status: number;
  message: string;
  rawText?: string;
}

export function loadSavedWebhookUrl(): string {
  const envUrl =
    process.env.NEXT_PUBLIC_WEBHOOK_URL?.trim() ||
    process.env.NEXT_PUBLIC_GOOGLE_SHEETS_WEBHOOK_URL?.trim() ||
    "";
  if (typeof window === "undefined") return envUrl;
  try {
    return window.localStorage.getItem(WEBHOOK_STORAGE_KEY)?.trim() || envUrl;
  } catch {
    return envUrl;
  }
}

export function saveWebhookUrl(url: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(WEBHOOK_STORAGE_KEY, url.trim());
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

/**
 * 嚴格遵守規範第五節：
 * 呼叫 Google Apps Script Web App URL 時，必須使用 POST 且 headers 設為 "Content-Type": "text/plain;charset=utf-8"
 * 避免觸發瀏覽器 CORS OPTIONS 預檢請求被拒。
 */
async function postToAppsScriptWebhook(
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

export async function sendSettleGroupWebhook(
  webhookUrl: string,
  groupName: string,
  results: SettleGroupWebhookResultItem[]
): Promise<WebhookCallResult> {
  return postToAppsScriptWebhook(webhookUrl, {
    action: "settle_group",
    groupName,
    results,
  });
}
