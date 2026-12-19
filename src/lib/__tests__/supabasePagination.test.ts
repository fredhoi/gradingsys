import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchAllSupabaseRestRows,
  parseContentRangeTotal,
} from "../supabasePagination";

describe("parseContentRangeTotal", () => {
  it("extracts numeric total from PostgREST Content-Range headers", () => {
    expect(parseContentRangeTotal("0-999/1260")).toBe(1260);
    expect(parseContentRangeTotal("1000-1259/1260")).toBe(1260);
    expect(parseContentRangeTotal("*/0")).toBe(0);
    expect(parseContentRangeTotal("0-49/*")).toBeNull();
    expect(parseContentRangeTotal(null)).toBeNull();
  });
});

describe("fetchAllSupabaseRestRows", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("paginates past Supabase 1,000-row cap (e.g. 252 submissions x 5 criteria = 1,260 rows)", async () => {
    const dataset = Array.from({ length: 1260 }, (_, idx) => ({
      id: `item-${idx + 1}`,
      score: 90,
    }));

    const fetchMock = vi.fn().mockImplementation(async (input: string) => {
      const url = new URL(input);
      const offset = Number(url.searchParams.get("offset") ?? "0");
      const limit = Number(url.searchParams.get("limit") ?? "1000");
      const serverCap = Math.min(limit, 1000);
      const slice = dataset.slice(offset, offset + serverCap);
      const rangeHeader =
        slice.length > 0
          ? `${offset}-${offset + slice.length - 1}/${dataset.length}`
          : `*/${dataset.length}`;

      return {
        ok: true,
        status: 200,
        headers: new Headers({ "content-range": rangeHeader }),
        text: async () => JSON.stringify(slice),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const rows = await fetchAllSupabaseRestRows<{ id: string; score: number }>({
      baseUrl: "https://example.supabase.co",
      path: "score_items?group_id=eq.g1&select=*&order=id.asc",
      headers: { apikey: "anon", Authorization: "Bearer anon" },
    });

    expect(rows).toHaveLength(1260);
    expect(rows[0].id).toBe("item-1");
    expect(rows[1259].id).toBe("item-1260");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("handles server db-max-rows lower than requested pageSize using Content-Range total", async () => {
    const dataset = Array.from({ length: 1200 }, (_, idx) => ({ id: idx + 1 }));

    const fetchMock = vi.fn().mockImplementation(async (input: string) => {
      const url = new URL(input);
      const offset = Number(url.searchParams.get("offset") ?? "0");
      const slice = dataset.slice(offset, offset + 500);

      return {
        ok: true,
        status: 200,
        headers: new Headers({
          "content-range": `${offset}-${offset + slice.length - 1}/${dataset.length}`,
        }),
        text: async () => JSON.stringify(slice),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const rows = await fetchAllSupabaseRestRows<{ id: number }>({
      baseUrl: "https://example.supabase.co",
      path: "score_items?group_id=eq.g1&select=*&order=id.asc",
      headers: { apikey: "anon" },
      pageSize: 1000,
    });

    expect(rows).toHaveLength(1200);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("falls back to chunk length check when Content-Range header is absent", async () => {
    const dataset = Array.from({ length: 250 }, (_, idx) => ({ id: idx + 1 }));

    const fetchMock = vi.fn().mockImplementation(async (input: string) => {
      const url = new URL(input);
      const offset = Number(url.searchParams.get("offset") ?? "0");
      const limit = Number(url.searchParams.get("limit") ?? "100");
      const slice = dataset.slice(offset, offset + limit);

      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        text: async () => JSON.stringify(slice),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const rows = await fetchAllSupabaseRestRows<{ id: number }>({
      baseUrl: "https://example.supabase.co",
      path: "score_items?group_id=eq.g1&select=*&order=id.asc",
      headers: { apikey: "anon" },
      pageSize: 100,
    });

    expect(rows).toHaveLength(250);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
