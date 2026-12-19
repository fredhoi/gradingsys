/**
 * Supabase PostgREST 自動分頁讀取工具
 * 解決 PostgREST 預設單次查詢上限（1,000 筆 / db-max-rows）導致大量評分明細被截斷的問題。
 */

const DEFAULT_PAGE_SIZE = 1000;
const DEFAULT_MAX_PAGES = 100;

export function parseContentRangeTotal(contentRange: string | null): number | null {
  if (!contentRange) return null;
  const match = contentRange.trim().match(/\/(\d+)$/);
  if (!match) return null;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function appendPaginationParams(
  path: string,
  limit: number,
  offset: number
): string {
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}limit=${limit}&offset=${offset}`;
}

export async function fetchAllSupabaseRestRows<T>(params: {
  baseUrl: string;
  path: string;
  headers: Record<string, string>;
  pageSize?: number;
  maxPages?: number;
}): Promise<T[]> {
  const {
    baseUrl,
    path,
    headers,
    pageSize = DEFAULT_PAGE_SIZE,
    maxPages = DEFAULT_MAX_PAGES,
  } = params;

  const trimmedBase = baseUrl.replace(/\/+$/, "");
  const existingPrefer = headers.Prefer ?? headers.prefer;
  const mergedPrefer = existingPrefer
    ? existingPrefer.includes("count=")
      ? existingPrefer
      : `${existingPrefer},count=exact`
    : "count=exact";

  const requestHeaders: Record<string, string> = {
    ...headers,
    Prefer: mergedPrefer,
  };

  const allRows: T[] = [];
  let offset = 0;

  for (let page = 0; page < maxPages; page++) {
    const pagedPath = appendPaginationParams(path, pageSize, offset);
    const res = await fetch(`${trimmedBase}/rest/v1/${pagedPath}`, {
      method: "GET",
      cache: "no-store",
      headers: requestHeaders,
    });

    if (!res.ok) {
      const errBody = await res.json().catch(() => null);
      const errMsg =
        (errBody &&
          (errBody.message || errBody.details || errBody.hint)) ||
        `Supabase 請求失敗 (${res.status})`;
      throw new Error(errMsg);
    }

    if (res.status === 204) {
      break;
    }

    const text = await res.text();
    const chunk = text ? (JSON.parse(text) as T[]) : [];
    if (!Array.isArray(chunk) || chunk.length === 0) {
      break;
    }

    allRows.push(...chunk);
    offset += chunk.length;

    const total = parseContentRangeTotal(res.headers.get("content-range"));
    if (total !== null) {
      if (allRows.length >= total) {
        break;
      }
      continue;
    }

    if (chunk.length < pageSize) {
      break;
    }
  }

  return allRows;
}
