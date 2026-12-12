import { describe, expect, it } from "vitest";
import {
  calculateClassParticipationScore,
  calculateJudgeWeightedScore,
  calculateParticipantFinalAverage,
  roundToTwoDecimals,
  settleGroup,
  validateGroupCriteria,
  type CriterionConfig,
} from "../scoringEngine";

const DEFAULT_CRITERIA: CriterionConfig[] = [
  { name: "技巧", weight: 40 },
  { name: "創意", weight: 30 },
  { name: "台風", weight: 30 },
];

describe("roundToTwoDecimals", () => {
  it("eliminates IEEE 754 floating-point artifacts and rounds half-up to 2 decimals", () => {
    expect(roundToTwoDecimals(89.19999999999999)).toBe(89.2);
    expect(roundToTwoDecimals(83.33333333333333)).toBe(83.33);
    expect(roundToTwoDecimals(90.125)).toBe(90.13);
    expect(roundToTwoDecimals(90.124)).toBe(90.12);
  });
});

describe("validateGroupCriteria", () => {
  it("accepts valid criteria summing to 100%", () => {
    expect(() => validateGroupCriteria(DEFAULT_CRITERIA)).not.toThrow();
    expect(() =>
      validateGroupCriteria([
        { name: "音準", weight: 33.33 },
        { name: "節奏", weight: 33.33 },
        { name: "情感", weight: 33.34 },
      ])
    ).not.toThrow();
  });

  it("rejects empty criteria, duplicate names, invalid weights, or sum != 100%", () => {
    expect(() => validateGroupCriteria([])).toThrow(/at least one/i);
    expect(() =>
      validateGroupCriteria([
        { name: "技巧", weight: 50 },
        { name: "技巧", weight: 50 },
      ])
    ).toThrow(/Duplicate/i);
    expect(() =>
      validateGroupCriteria([
        { name: "技巧", weight: 40 },
        { name: "創意", weight: 30 },
      ])
    ).toThrow(/100%/);
    expect(() =>
      validateGroupCriteria([
        { name: "技巧", weight: 100 },
        { name: "創意", weight: 0 },
      ])
    ).toThrow(/weight/i);
  });
});

describe("calculateJudgeWeightedScore", () => {
  it("calculates exact weighted score from scoring-rules.md example (90.2)", () => {
    const result = calculateJudgeWeightedScore(DEFAULT_CRITERIA, [
      { name: "技巧", score: 92 },
      { name: "創意", score: 88 },
      { name: "台風", score: 90 },
    ]);
    expect(result.weightedTotal).toBe(90.2);
  });

  it("handles IEEE 754 float precision (91*0.4 + 87*0.3 + 89*0.3 = 89.2)", () => {
    const result = calculateJudgeWeightedScore(DEFAULT_CRITERIA, [
      { name: "技巧", score: 91 },
      { name: "創意", score: 87 },
      { name: "台風", score: 89 },
    ]);
    expect(result.weightedTotal).toBe(89.2);
  });

  it("supports decimal scores and exact boundary scores (1 and 100)", () => {
    const minRes = calculateJudgeWeightedScore(DEFAULT_CRITERIA, [
      { name: "技巧", score: 1 },
      { name: "創意", score: 1 },
      { name: "台風", score: 1 },
    ]);
    expect(minRes.weightedTotal).toBe(1);

    const maxRes = calculateJudgeWeightedScore(DEFAULT_CRITERIA, [
      { name: "技巧", score: 100 },
      { name: "創意", score: 100 },
      { name: "台風", score: 100 },
    ]);
    expect(maxRes.weightedTotal).toBe(100);

    const decRes = calculateJudgeWeightedScore(DEFAULT_CRITERIA, [
      { name: "技巧", score: 92.5 },
      { name: "創意", score: 88.5 },
      { name: "台風", score: 90.0 },
    ]);
    // 92.5*0.4 + 88.5*0.3 + 90*0.3 = 37 + 26.55 + 27 = 90.55
    expect(decRes.weightedTotal).toBe(90.55);
  });

  it("rejects out-of-range scores, missing criteria, or extra unknown criteria", () => {
    expect(() =>
      calculateJudgeWeightedScore(DEFAULT_CRITERIA, [
        { name: "技巧", score: 0 },
        { name: "創意", score: 80 },
        { name: "台風", score: 80 },
      ])
    ).toThrow(/between 1 and 100/i);

    expect(() =>
      calculateJudgeWeightedScore(DEFAULT_CRITERIA, [
        { name: "技巧", score: 100.5 },
        { name: "創意", score: 80 },
        { name: "台風", score: 80 },
      ])
    ).toThrow(/between 1 and 100/i);

    expect(() =>
      calculateJudgeWeightedScore(DEFAULT_CRITERIA, [
        { name: "技巧", score: 80 },
        { name: "創意", score: 80 },
      ])
    ).toThrow(/Missing score/i);

    expect(() =>
      calculateJudgeWeightedScore(DEFAULT_CRITERIA, [
        { name: "技巧", score: 80 },
        { name: "創意", score: 80 },
        { name: "台風", score: 80 },
        { name: "服裝", score: 90 },
      ])
    ).toThrow(/Unexpected criterion/i);
  });
});

describe("calculateParticipantFinalAverage", () => {
  it("handles N = 0 gracefully without throwing", () => {
    expect(calculateParticipantFinalAverage([])).toEqual({
      judgeCount: 0,
      finalAverage: null,
      isTrimmed: false,
      droppedLow: null,
      droppedHigh: null,
      effectiveScores: [],
    });
  });

  it("handles N = 1 and N = 2 without trimming and sets isTrimmed: false", () => {
    expect(calculateParticipantFinalAverage([88.5])).toEqual({
      judgeCount: 1,
      finalAverage: 88.5,
      isTrimmed: false,
      droppedLow: null,
      droppedHigh: null,
      effectiveScores: [88.5],
    });

    expect(calculateParticipantFinalAverage([90.12, 90.13])).toEqual({
      judgeCount: 2,
      finalAverage: 90.13,
      isTrimmed: false,
      droppedLow: null,
      droppedHigh: null,
      effectiveScores: [90.12, 90.13],
    });
  });

  it("trims 1 lowest and 1 highest when N = 3", () => {
    expect(calculateParticipantFinalAverage([94.5, 85.0, 90.2])).toEqual({
      judgeCount: 3,
      finalAverage: 90.2,
      isTrimmed: true,
      droppedLow: 85.0,
      droppedHigh: 94.5,
      effectiveScores: [90.2],
    });
  });

  it("trims only one lowest and one highest even when extremes are duplicated (N = 5)", () => {
    const res = calculateParticipantFinalAverage([70, 95, 85, 70, 95]);
    // Sorted: [70, 70, 85, 95, 95] -> drop one 70 and one 95 -> [70, 85, 95] -> avg = 250/3 = 83.33
    expect(res).toEqual({
      judgeCount: 5,
      finalAverage: 83.33,
      isTrimmed: true,
      droppedLow: 70,
      droppedHigh: 95,
      effectiveScores: [70, 85, 95],
    });
  });
});

describe("settleGroup — ranking, ties, special awards & Google Sheets output", () => {
  const uniformScores = (judgeId: string, score: number) => ({
    judgeId,
    scores: [
      { name: "技巧", score },
      { name: "創意", score },
      { name: "台風", score },
    ],
  });

  it("assigns standard 冠軍, 亞軍, 季軍, 第 4 名 when there are no ties", () => {
    const result = settleGroup({
      groupName: "歌唱組",
      criteria: DEFAULT_CRITERIA,
      participants: [
        {
          participantId: "A02",
          participantName: "陳小華 / 3年1班",
          performanceItem: "獨唱",
          submissions: [uniformScores("J1", 80), uniformScores("J2", 85), uniformScores("J3", 90)],
        },
        {
          participantId: "A01",
          participantName: "王小明 / 3年2班",
          performanceItem: "自彈自唱",
          submissions: [uniformScores("J1", 92), uniformScores("J2", 95), uniformScores("J3", 98)],
        },
        {
          participantId: "A03",
          participantName: "林美美 / 2年4班",
          performanceItem: "合唱",
          submissions: [uniformScores("J1", 88), uniformScores("J2", 90), uniformScores("J3", 92)],
        },
        {
          participantId: "A04",
          participantName: "張大強 / 1年3班",
          performanceItem: "Rap",
          submissions: [uniformScores("J1", 70), uniformScores("J2", 75), uniformScores("J3", 80)],
        },
      ],
    });

    expect(result.participants.map((p) => [p.participantId, p.finalAverage, p.rank, p.awards])).toEqual([
      ["A01", 95, "冠軍", ["冠軍"]],
      ["A03", 90, "亞軍", ["亞軍"]],
      ["A02", 85, "季軍", ["季軍"]],
      ["A04", 75, "第 4 名", []],
    ]);
  });

  it("applies standard competition ranking (1, 1, 3) on two-way tie for 1st place", () => {
    const result = settleGroup({
      groupName: "舞蹈組",
      criteria: DEFAULT_CRITERIA,
      participants: [
        {
          participantId: "B01",
          participantName: "甲",
          performanceItem: "街舞",
          submissions: [uniformScores("J1", 95)],
        },
        {
          participantId: "B02",
          participantName: "乙",
          performanceItem: "現代舞",
          submissions: [uniformScores("J1", 95)],
        },
        {
          participantId: "B03",
          participantName: "丙",
          performanceItem: "芭蕾",
          submissions: [uniformScores("J1", 90)],
        },
      ],
    });

    expect(result.participants.map((p) => [p.participantId, p.rank, p.awards])).toEqual([
      ["B01", "冠軍（並列）", ["冠軍（並列）"]],
      ["B02", "冠軍（並列）", ["冠軍（並列）"]],
      ["B03", "季軍", ["季軍"]],
    ]);
  });

  it("handles three-way tie for 1st and two-way ties for 2nd and 3rd", () => {
    const threeWayFirst = settleGroup({
      groupName: "組別一",
      criteria: DEFAULT_CRITERIA,
      participants: [
        { participantId: "P1", participantName: "1", performanceItem: "A", submissions: [uniformScores("J1", 90)] },
        { participantId: "P2", participantName: "2", performanceItem: "B", submissions: [uniformScores("J1", 90)] },
        { participantId: "P3", participantName: "3", performanceItem: "C", submissions: [uniformScores("J1", 90)] },
        { participantId: "P4", participantName: "4", performanceItem: "D", submissions: [uniformScores("J1", 80)] },
      ],
    });
    expect(threeWayFirst.participants.map((p) => [p.participantId, p.rank, p.awards])).toEqual([
      ["P1", "冠軍（並列）", ["冠軍（並列）"]],
      ["P2", "冠軍（並列）", ["冠軍（並列）"]],
      ["P3", "冠軍（並列）", ["冠軍（並列）"]],
      ["P4", "第 4 名", []],
    ]);

    const twoWaySecondAndThird = settleGroup({
      groupName: "組別二",
      criteria: DEFAULT_CRITERIA,
      participants: [
        { participantId: "Q1", participantName: "1", performanceItem: "A", submissions: [uniformScores("J1", 98)] },
        { participantId: "Q2", participantName: "2", performanceItem: "B", submissions: [uniformScores("J1", 90)] },
        { participantId: "Q3", participantName: "3", performanceItem: "C", submissions: [uniformScores("J1", 90)] },
        { participantId: "Q4", participantName: "4", performanceItem: "D", submissions: [uniformScores("J1", 85)] },
        { participantId: "Q5", participantName: "5", performanceItem: "E", submissions: [uniformScores("J1", 85)] },
      ],
    });
    expect(twoWaySecondAndThird.participants.map((p) => [p.participantId, p.rank])).toEqual([
      ["Q1", "冠軍"],
      ["Q2", "亞軍（並列）"],
      ["Q3", "亞軍（並列）"],
      ["Q4", "第 4 名（並列）"],
      ["Q5", "第 4 名（並列）"],
    ]);
  });

  it("awards special single-item awards using raw arithmetic mean and supports ties", () => {
    const result = settleGroup({
      groupName: "樂器組",
      criteria: DEFAULT_CRITERIA,
      specialAwards: [
        { awardName: "最具創意獎", criterionName: "創意" },
        { awardName: "最佳台風獎", criterionName: "台風" },
      ],
      participants: [
        {
          // 技巧高、總分最高（冠軍），同時台風最高（最佳台風獎）
          participantId: "C01",
          participantName: "林一",
          performanceItem: "鋼琴",
          submissions: [
            { judgeId: "J1", scores: [{ name: "技巧", score: 96 }, { name: "創意", score: 80 }, { name: "台風", score: 95 }] },
            { judgeId: "J2", scores: [{ name: "技巧", score: 96 }, { name: "創意", score: 80 }, { name: "台風", score: 95 }] },
            { judgeId: "J3", scores: [{ name: "技巧", score: 96 }, { name: "創意", score: 80 }, { name: "台風", score: 95 }] },
          ],
        },
        {
          // 總分亞軍，但創意原始平均分 (90 + 95 + 100)/3 = 95 與 C03 並列最高
          participantId: "C02",
          participantName: "陳二",
          performanceItem: "小提琴",
          submissions: [
            { judgeId: "J1", scores: [{ name: "技巧", score: 85 }, { name: "創意", score: 90 }, { name: "台風", score: 85 }] },
            { judgeId: "J2", scores: [{ name: "技巧", score: 85 }, { name: "創意", score: 95 }, { name: "台風", score: 85 }] },
            { judgeId: "J3", scores: [{ name: "技巧", score: 85 }, { name: "創意", score: 100 }, { name: "台風", score: 85 }] },
          ],
        },
        {
          // 總分季軍，創意原始平均分也是 (95+95+95)/3 = 95 -> 並列最具創意獎
          participantId: "C03",
          participantName: "張三",
          performanceItem: "吉他",
          submissions: [
            { judgeId: "J1", scores: [{ name: "技巧", score: 80 }, { name: "創意", score: 95 }, { name: "台風", score: 80 }] },
            { judgeId: "J2", scores: [{ name: "技巧", score: 80 }, { name: "創意", score: 95 }, { name: "台風", score: 80 }] },
            { judgeId: "J3", scores: [{ name: "技巧", score: 80 }, { name: "創意", score: 95 }, { name: "台風", score: 80 }] },
          ],
        },
      ],
    });

    expect(result.participants.map((p) => [p.participantId, p.awards])).toEqual([
      ["C01", ["冠軍", "最佳台風獎"]],
      ["C02", ["亞軍", "最具創意獎（並列）"]],
      ["C03", ["季軍", "最具創意獎（並列）"]],
    ]);
  });

  it("formats Google Sheets settle_group payload accurately and excludes unscored participants from awards", () => {
    const result = settleGroup({
      groupName: "歌唱組",
      criteria: DEFAULT_CRITERIA,
      specialAwards: [{ awardName: "最具創意獎", criterionName: "創意" }],
      participants: [
        {
          participantId: "A01",
          participantName: "王小明 / 3年2班",
          performanceItem: "自彈自唱《晴天》",
          submissions: [
            { judgeId: "Judge-01", scores: [{ name: "技巧", score: 92 }, { name: "創意", score: 88 }, { name: "台風", score: 90 }] }, // 90.2
            { judgeId: "Judge-02", scores: [{ name: "技巧", score: 85 }, { name: "創意", score: 85 }, { name: "台風", score: 85 }] }, // 85.0
            { judgeId: "Judge-03", scores: [{ name: "技巧", score: 95 }, { name: "創意", score: 95 }, { name: "台風", score: 93.33 }] }, // 94.5
          ],
        },
        {
          participantId: "A02",
          participantName: "缺席者 / 3年9班",
          performanceItem: "未登場",
          submissions: [],
        },
      ],
    });

    expect(result.googleSheetsResults).toEqual([
      {
        participantId: "A01",
        participantNumber: "A01",
        participantName: "王小明 / 3年2班",
        performanceItem: "自彈自唱《晴天》",
        judgesBreakdown: "Judge-01: 90.2, Judge-02: 85.0, Judge-03: 94.5",
        judgeScoresBreakdown: {
          "[評審] Judge-01": 90.2,
          "[評審] Judge-02": 85,
          "[評審] Judge-03": 94.5,
        },
        judgesAverage: 90.2,
        criteriaAveragesBreakdown: {
          "[項目均分] 技巧": 90.67,
          "[項目均分] 創意": 89.33,
          "[項目均分] 台風": 89.44,
        },
        adminBonusTotal: 0,
        adminBonusDetail: "",
        adminBonusesBreakdown: {},
        overtimePenalty: 0,
        finalAverage: 90.2,
        rank: "冠軍",
        awards: ["冠軍", "最具創意獎"],
        award: "冠軍、最具創意獎",
      },
      {
        participantId: "A02",
        participantNumber: "A02",
        participantName: "缺席者 / 3年9班",
        performanceItem: "未登場",
        judgesBreakdown: "",
        judgeScoresBreakdown: {},
        judgesAverage: null,
        criteriaAveragesBreakdown: {},
        adminBonusTotal: 0,
        adminBonusDetail: "",
        adminBonusesBreakdown: {},
        overtimePenalty: 0,
        finalAverage: null,
        rank: "未評分",
        awards: [],
        award: "",
      },
    ]);
  });

  it("rejects duplicate judge submissions for the same participant and invalid special award bindings", () => {
    expect(() =>
      settleGroup({
        groupName: "歌唱組",
        criteria: DEFAULT_CRITERIA,
        specialAwards: [{ awardName: "謎之獎", criterionName: "不存在項目" }],
        participants: [],
      })
    ).toThrow(/unknown criterion/i);

    expect(() =>
      settleGroup({
        groupName: "歌唱組",
        criteria: DEFAULT_CRITERIA,
        participants: [
          {
            participantId: "A01",
            participantName: "王小明",
            performanceItem: "歌唱",
            submissions: [uniformScores("Judge-01", 90), uniformScores("Judge-01", 95)],
          },
        ],
      })
    ).toThrow(/Duplicate submission/i);
  });

  it("applies admin bonuses, 5-point overtime penalty, and both combined without affecting single-item awards", () => {
    const result = settleGroup({
      groupName: "決賽組",
      criteria: DEFAULT_CRITERIA,
      specialAwards: [{ awardName: "最具創意獎", criterionName: "創意" }],
      participants: [
        {
          // 評審均分 90.0，但超時扣 5 分 -> 最終 85.0；單項創意 96 仍是全場最高
          participantId: "P01",
          participantName: "甲組",
          performanceItem: "節目一",
          submissions: [
            { judgeId: "J1", scores: [{ name: "技巧", score: 87 }, { name: "創意", score: 96 }, { name: "台風", score: 88 }] }, // 90.0
            { judgeId: "J2", scores: [{ name: "技巧", score: 87 }, { name: "創意", score: 96 }, { name: "台風", score: 88 }] }, // 90.0
            { judgeId: "J3", scores: [{ name: "技巧", score: 87 }, { name: "創意", score: 96 }, { name: "台風", score: 88 }] }, // 90.0
          ],
          isOvertime: true,
        },
        {
          // 評審均分 86.0，行政加分 (+3 +2 = +5) -> 最終 91.0（冠軍）
          participantId: "P02",
          participantName: "乙組",
          performanceItem: "節目二",
          submissions: [
            uniformScores("J1", 84),
            uniformScores("J2", 86),
            uniformScores("J3", 88),
          ],
          adminBonuses: [
            { id: "b1", name: "班級參與度", points: 3 },
            { id: "b2", name: "環保加分", points: 2 },
          ],
        },
        {
          // 評審均分 88.0，同時觸發行政加分 (+3) 與超時扣分 (-5) -> 最終 86.0（亞軍）
          participantId: "P03",
          participantName: "丙組",
          performanceItem: "節目三",
          submissions: [
            uniformScores("J1", 85),
            uniformScores("J2", 88),
            uniformScores("J3", 91),
          ],
          adminBonuses: [{ id: "b3", name: "班級參與度", points: 3 }],
          isOvertime: true,
        },
      ],
    });

    expect(
      result.participants.map((p) => ({
        id: p.participantId,
        judgesAverage: p.judgesAverage,
        adminBonusTotal: p.adminBonusTotal,
        adminBonusDetail: p.adminBonusDetail,
        overtimePenalty: p.overtimePenalty,
        finalAverage: p.finalAverage,
        rank: p.rank,
        awards: p.awards,
      }))
    ).toEqual([
      {
        id: "P02",
        judgesAverage: 86,
        adminBonusTotal: 5,
        adminBonusDetail: "班級參與度+3, 環保加分+2",
        overtimePenalty: 0,
        finalAverage: 91,
        rank: "冠軍",
        awards: ["冠軍"],
      },
      {
        id: "P03",
        judgesAverage: 88,
        adminBonusTotal: 3,
        adminBonusDetail: "班級參與度+3",
        overtimePenalty: 5,
        finalAverage: 86,
        rank: "亞軍",
        awards: ["亞軍"],
      },
      {
        id: "P01",
        judgesAverage: 90,
        adminBonusTotal: 0,
        adminBonusDetail: "",
        overtimePenalty: 5,
        finalAverage: 85,
        rank: "季軍",
        awards: ["季軍", "最具創意獎"],
      },
    ]);

    expect(result.googleSheetsResults[1]).toMatchObject({
      participantId: "P03",
      participantNumber: "P03",
      judgesAverage: 88,
      adminBonusTotal: 3,
      adminBonusDetail: "班級參與度+3",
      adminBonusesBreakdown: {
        "[行政加分] 班級參與度": 3,
      },
      overtimePenalty: -5,
      finalAverage: 86,
      rank: "亞軍",
      award: "亞軍",
    });

    expect(result.googleSheetsResults[0]).toMatchObject({
      participantId: "P02",
      judgeScoresBreakdown: {
        "[評審] J1": 84,
        "[評審] J2": 86,
        "[評審] J3": 88,
      },
      criteriaAveragesBreakdown: {
        "[項目均分] 技巧": 86,
        "[項目均分] 創意": 86,
        "[項目均分] 台風": 86,
      },
      adminBonusesBreakdown: {
        "[行政加分] 班級參與度": 3,
        "[行政加分] 環保加分": 2,
      },
    });
  });

  it("aggregates duplicate admin bonus names into adminBonusesBreakdown", () => {
    const result = settleGroup({
      groupName: "加分合併測試組",
      criteria: DEFAULT_CRITERIA,
      participants: [
        {
          participantId: "B01",
          participantName: "測試隊伍",
          performanceItem: "演出",
          submissions: [
            uniformScores("Judge-01", 80),
            uniformScores("Judge-02", 90),
            uniformScores("Judge-03", 85),
          ],
          adminBonuses: [
            { id: "1", name: "團隊默契", points: 1.5 },
            { id: "2", name: "團隊默契", points: 1.5 },
            { id: "3", name: "環保加分", points: 2 },
          ],
        },
      ],
    });

    expect(result.googleSheetsResults[0].adminBonusesBreakdown).toEqual({
      "[行政加分] 團隊默契": 3,
      "[行政加分] 環保加分": 2,
    });
    expect(result.googleSheetsResults[0].adminBonusTotal).toBe(5);
  });
});

describe("calculateClassParticipationScore", () => {
  it("computes (actual / total) * maxPoints rounded to 2 decimals", () => {
    expect(
      calculateClassParticipationScore({
        totalClassSize: 30,
        actualAttendance: 28,
        maxPoints: 5,
      })
    ).toBe(4.67);

    expect(
      calculateClassParticipationScore({
        totalClassSize: 30,
        actualAttendance: 30,
        maxPoints: 10,
      })
    ).toBe(10);

    expect(
      calculateClassParticipationScore({
        totalClassSize: 30,
        actualAttendance: 0,
        maxPoints: 5,
      })
    ).toBe(0);
  });

  it("rejects invalid class size, attendance, or maxPoints", () => {
    expect(() =>
      calculateClassParticipationScore({
        totalClassSize: 0,
        actualAttendance: 0,
        maxPoints: 5,
      })
    ).toThrow();

    expect(() =>
      calculateClassParticipationScore({
        totalClassSize: 30,
        actualAttendance: 31,
        maxPoints: 5,
      })
    ).toThrow();

    expect(() =>
      calculateClassParticipationScore({
        totalClassSize: 30,
        actualAttendance: -1,
        maxPoints: 5,
      })
    ).toThrow();
  });

  it("exports class participation bonus as [行政加分] 班級參與度 in settleGroup", () => {
    const score = calculateClassParticipationScore({
      totalClassSize: 30,
      actualAttendance: 28,
      maxPoints: 5,
    });
    const settled = settleGroup({
      groupName: "班際合唱組",
      criteria: DEFAULT_CRITERIA,
      participants: [
        {
          participantId: "01",
          participantName: "3年2班",
          performanceItem: "合唱",
          submissions: [
            {
              judgeId: "Judge-01",
              scores: [
                { name: "技巧", score: 80 },
                { name: "創意", score: 80 },
                { name: "台風", score: 80 },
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
                { name: "技巧", score: 90 },
                { name: "創意", score: 90 },
                { name: "台風", score: 90 },
              ],
            },
          ],
          adminBonuses: [{ id: "cp-1", name: "班級參與度", points: score }],
        },
      ],
    });

    expect(settled.googleSheetsResults[0].adminBonusesBreakdown).toEqual({
      "[行政加分] 班級參與度": 4.67,
    });
    expect(settled.googleSheetsResults[0].finalAverage).toBe(89.67);
  });
});
