import { describe, expect, it, vi, afterEach } from "vitest";
import {
  buildSettleGroupWebhookPayload,
  buildSubmitScoreWebhookPayload,
  sendSettleGroupWebhook,
  sendSubmitScoreWebhook,
} from "../webhookClient";
import { settleGroup } from "../scoringEngine";

describe("webhookClient", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("builds flat top-level submit_score payload with no nested data wrapper or undefined fields", () => {
    const payload = buildSubmitScoreWebhookPayload({
      submittedAt: "2026-12-09T15:30:00.000Z",
      groupName: "歌唱組",
      judgeCode: "Judge-01",
      participantCode: "01",
      participantName: "王小明 / 3年2班",
      performanceItem: "自彈自唱《晴天》",
      scoresWithWeights: [
        { name: "技巧", score: 92, weight: 40 },
        { name: "創意", score: 88, weight: 30 },
        { name: "台風", score: 90, weight: 30 },
      ],
      weightedTotal: 90.2,
    });

    const parsed = JSON.parse(JSON.stringify(payload)) as Record<string, unknown>;
    expect(parsed).toEqual({
      action: "submit_score",
      submittedAt: "2026-12-09T15:30:00.000Z",
      groupName: "歌唱組",
      judgeCode: "Judge-01",
      participantNumber: "01",
      participantName: "王小明 / 3年2班",
      performanceItem: "自彈自唱《晴天》",
      weightedTotal: 90.2,
      criteriaBreakdown: {
        "[評分項] 技巧 (40%)": 92,
        "[評分項] 創意 (30%)": 88,
        "[評分項] 台風 (30%)": 90,
      },
    });
    expect("data" in parsed).toBe(false);
  });

  it("builds settle_group payload with settledAt and complete result fields", () => {
    const settlement = settleGroup({
      groupName: "歌唱組",
      criteria: [
        { name: "技巧", weight: 40 },
        { name: "創意", weight: 30 },
        { name: "台風", weight: 30 },
      ],
      specialAwards: [{ awardName: "最具創意獎", criterionName: "創意" }],
      participants: [
        {
          participantId: "01",
          participantName: "王小明 / 3年2班",
          performanceItem: "自彈自唱《晴天》",
          adminBonuses: [{ name: "團隊默契", points: 3 }],
          isOvertime: false,
          submissions: [
            {
              judgeId: "Judge-01",
              scores: [
                { name: "技巧", score: 92 },
                { name: "創意", score: 88 },
                { name: "台風", score: 90 },
              ],
            },
            {
              judgeId: "Judge-02",
              scores: [
                { name: "技巧", score: 85 },
                { name: "創意", score: 85 },
                { name: "台風", score: 85 },
              ],
            },
            {
              judgeId: "Judge-03",
              scores: [
                { name: "技巧", score: 95 },
                { name: "創意", score: 95 },
                { name: "台風", score: 93.33 },
              ],
            },
          ],
        },
      ],
    });

    const payload = buildSettleGroupWebhookPayload({
      settledAt: "2026-12-09T16:15:00.000Z",
      groupName: "歌唱組",
      results: settlement.googleSheetsResults,
    });

    expect(payload.action).toBe("settle_group");
    expect(payload.settledAt).toBe("2026-12-09T16:15:00.000Z");
    expect(payload.groupName).toBe("歌唱組");
    expect(payload.results).toHaveLength(1);
    expect(payload.results[0]).toMatchObject({
      rank: "冠軍",
      participantNumber: "01",
      participantName: "王小明 / 3年2班",
      performanceItem: "自彈自唱《晴天》",
      judgesAverage: 90.2,
      adminBonusTotal: 3,
      overtimePenalty: 0,
      finalAverage: 93.2,
      award: "冠軍、最具創意獎",
      judgeScoresBreakdown: {
        "[評審] Judge-01": 90.2,
        "[評審] Judge-02": 85,
        "[評審] Judge-03": 94.5,
      },
      criteriaAveragesBreakdown: {
        "[項目均分] 技巧": 90.67,
        "[項目均分] 創意": 89.33,
        "[項目均分] 台風": 89.44,
      },
      adminBonusesBreakdown: {
        "[行政加分] 團隊默契": 3,
      },
    });
  });

  it("posts submit_score and settle_group payloads with text/plain CORS-safe header", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => '{"ok":true}',
    });
    vi.stubGlobal("fetch", fetchMock);

    const submitPayload = buildSubmitScoreWebhookPayload({
      submittedAt: "2026-12-09T15:30:00.000Z",
      groupName: "歌唱組",
      judgeCode: "Judge-01",
      participantCode: "01",
      participantName: "王小明",
      performanceItem: "獨唱",
      scoresWithWeights: [{ name: "技巧", score: 90, weight: 100 }],
      weightedTotal: 90,
    });

    const submitRes = await sendSubmitScoreWebhook(
      "https://script.google.com/macros/s/test/exec",
      submitPayload
    );
    expect(submitRes.ok).toBe(true);

    const settleRes = await sendSettleGroupWebhook(
      "https://script.google.com/macros/s/test/exec",
      "歌唱組",
      [],
      "2026-12-09T16:15:00.000Z"
    );
    expect(settleRes.ok).toBe(true);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const call of fetchMock.mock.calls) {
      expect(call[1]?.method).toBe("POST");
      expect(call[1]?.headers).toEqual({
        "Content-Type": "text/plain;charset=utf-8",
      });
    }
  });
});
