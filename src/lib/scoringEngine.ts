/**
 * 多組別才藝比賽實時評分系統 — 純邏輯計分與獎項判定引擎
 *
 * 嚴格遵守核心開發規範：
 * - 同一組別套用完全相同的評分項目與權重（總和必須為 100%）
 * - 單一評審對單一參賽者僅能計入一次正式評分
 * - 單項給分範圍為 1 至 100（整數或小數）
 * - N >= 3 時去除 1 個最低分與 1 個最高分；N <= 2 時不去極值並標記 isTrimmed: false
 * - 總成績採用標準競賽排名（1, 1, 3），支援並列標示與單項最高分獎
 */

export interface CriterionConfig {
  name: string;
  weight: number;
  description?: string | null;
}

export interface CriterionScoreInput {
  name: string;
  score: number;
}

export interface SpecialAwardConfig {
  awardName: string;
  criterionName: string;
}

export interface JudgeSubmissionInput {
  judgeId: string;
  scores: CriterionScoreInput[];
}

export interface AdminBonusInput {
  id?: string;
  name: string;
  points: number;
}

export interface ParticipantScoringInput {
  participantId: string;
  participantName: string;
  performanceItem: string;
  submissions: JudgeSubmissionInput[];
  adminBonuses?: AdminBonusInput[];
  isOvertime?: boolean;
}

export interface SettleGroupInput {
  groupName: string;
  criteria: CriterionConfig[];
  specialAwards?: SpecialAwardConfig[];
  participants: ParticipantScoringInput[];
}

export interface JudgeWeightedScoreResult {
  weightedTotal: number;
  scoresWithWeights: Array<{
    name: string;
    score: number;
    weight: number;
  }>;
}

export interface FinalAverageResult {
  judgeCount: number;
  finalAverage: number | null;
  isTrimmed: boolean;
  droppedLow: number | null;
  droppedHigh: number | null;
  effectiveScores: number[];
}

export interface ParticipantSettlementResult {
  participantId: string;
  participantName: string;
  performanceItem: string;
  judgeCount: number;
  isTrimmed: boolean;
  droppedLow: number | null;
  droppedHigh: number | null;
  judgesAverage: number | null;
  adminBonusTotal: number;
  adminBonusDetail: string;
  adminBonusesBreakdown: Record<string, number>;
  overtimePenalty: number;
  finalAverage: number | null;
  rankNumber: number | null;
  rank: string;
  awards: string[];
  criterionAverages: Record<string, number>;
  judgesBreakdown: string;
  judgeTotals: Array<{
    judgeId: string;
    weightedTotal: number;
  }>;
}

export interface GoogleSheetsSettlementRow {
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

export interface GroupSettlementResult {
  groupName: string;
  participants: ParticipantSettlementResult[];
  googleSheetsResults: GoogleSheetsSettlementRow[];
}

const MIN_SCORE = 1;
const MAX_SCORE = 100;
const WEIGHT_SUM_TOLERANCE = 1e-9;
export const OVERTIME_PENALTY_POINTS = 5;

/**
 * 計算「班級參與度」人數比例加分：
 * 公式：(實際出席人數 / 全班人數) × 該組參與度滿分基準，四捨五入至小數點後兩位。
 */
export function calculateClassParticipationScore(params: {
  totalClassSize: number;
  actualAttendance: number;
  maxPoints: number;
}): number {
  const { totalClassSize, actualAttendance, maxPoints } = params;
  if (!Number.isInteger(totalClassSize) || totalClassSize <= 0) {
    throw new Error("全班人數必須為大於 0 的整數。");
  }
  if (!Number.isInteger(actualAttendance) || actualAttendance < 0) {
    throw new Error("實際出席人數不可小於 0。");
  }
  if (actualAttendance > totalClassSize) {
    throw new Error("實際出席人數不可大於全班人數。");
  }
  if (!Number.isFinite(maxPoints) || maxPoints <= 0) {
    throw new Error("參與度滿分基準必須大於 0。");
  }
  return (
    Math.round(((actualAttendance / totalClassSize) * maxPoints + Number.EPSILON) * 100) /
    100
  );
}

/**
 * 將數值四捨五入至小數點後 2 位，並修正 IEEE 754 二進位浮點誤差。
 */
export function roundToTwoDecimals(value: number): number {
  if (!Number.isFinite(value)) {
    throw new Error(`Invalid numeric value for rounding: ${value}`);
  }
  const adjusted = value >= 0 ? value + 1e-11 : value - 1e-11;
  const rounded = Math.round(adjusted * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * 驗證組別統一評分標準：
 * - 至少有一個評分項目
 * - 項目名稱不可為空且不可重複
 * - 各項權重須 > 0 且 <= 100，總和嚴格等於 100%
 */
export function validateGroupCriteria(criteria: CriterionConfig[]): void {
  if (!Array.isArray(criteria) || criteria.length === 0) {
    throw new Error("Group criteria must contain at least one criterion.");
  }

  const seenNames = new Set<string>();
  let weightSum = 0;

  for (const item of criteria) {
    const trimmedName = item.name?.trim();
    if (!trimmedName) {
      throw new Error("Criterion name must be a non-empty string.");
    }
    if (seenNames.has(trimmedName)) {
      throw new Error(`Duplicate criterion name "${trimmedName}" in group.`);
    }
    seenNames.add(trimmedName);

    if (!Number.isFinite(item.weight) || item.weight <= 0 || item.weight > 100) {
      throw new Error(
        `Criterion "${trimmedName}" weight must be > 0 and <= 100 (got ${item.weight}).`
      );
    }

    weightSum += item.weight;
  }

  if (Math.abs(weightSum - 100) > WEIGHT_SUM_TOLERANCE) {
    throw new Error(
      `Group criteria weights must sum to 100% (got ${roundToTwoDecimals(weightSum)}%).`
    );
  }
}

/**
 * 計算單一評審對單一參賽者的加權總分：
 * S_j = sum(score_i * (weight_i / 100))
 */
export function calculateJudgeWeightedScore(
  criteria: CriterionConfig[],
  scores: CriterionScoreInput[]
): JudgeWeightedScoreResult {
  validateGroupCriteria(criteria);

  if (!Array.isArray(scores)) {
    throw new Error("Judge scores must be an array.");
  }

  const scoreMap = new Map<string, number>();
  for (const entry of scores) {
    const trimmedName = entry.name?.trim();
    if (!trimmedName) {
      throw new Error("Score criterion name must be non-empty.");
    }
    if (scoreMap.has(trimmedName)) {
      throw new Error(`Duplicate score entry for criterion "${trimmedName}".`);
    }
    if (!Number.isFinite(entry.score) || entry.score < MIN_SCORE || entry.score > MAX_SCORE) {
      throw new Error(
        `Score for "${trimmedName}" must be between ${MIN_SCORE} and ${MAX_SCORE} (got ${entry.score}).`
      );
    }
    scoreMap.set(trimmedName, entry.score);
  }

  const criteriaNames = new Set(criteria.map((c) => c.name.trim()));
  for (const name of scoreMap.keys()) {
    if (!criteriaNames.has(name)) {
      throw new Error(`Unexpected criterion "${name}" not defined in group criteria.`);
    }
  }

  let weightedSum = 0;
  const scoresWithWeights: JudgeWeightedScoreResult["scoresWithWeights"] = [];

  for (const criterion of criteria) {
    const name = criterion.name.trim();
    const rawScore = scoreMap.get(name);
    if (rawScore === undefined) {
      throw new Error(`Missing score for group criterion "${name}".`);
    }

    weightedSum += (rawScore * criterion.weight) / 100;
    scoresWithWeights.push({
      name,
      score: rawScore,
      weight: criterion.weight,
    });
  }

  return {
    weightedTotal: roundToTwoDecimals(weightedSum),
    scoresWithWeights,
  };
}

/**
 * 計算參賽者最終平均分：
 * - N >= 3：由小到大排序後去除 1 個最低分與 1 個最高分，計算剩餘 N - 2 筆平均（四捨五入至小數點後 2 位）
 * - N <= 2：無法去除極值，保留全部評分平均並標記 isTrimmed: false
 * - N == 0：回傳 finalAverage: null, isTrimmed: false
 */
export function calculateParticipantFinalAverage(
  weightedScores: number[]
): FinalAverageResult {
  if (!Array.isArray(weightedScores)) {
    throw new Error("weightedScores must be an array.");
  }

  for (const score of weightedScores) {
    if (!Number.isFinite(score) || score < MIN_SCORE || score > MAX_SCORE) {
      throw new Error(
        `Weighted score must be between ${MIN_SCORE} and ${MAX_SCORE} (got ${score}).`
      );
    }
  }

  const judgeCount = weightedScores.length;
  if (judgeCount === 0) {
    return {
      judgeCount: 0,
      finalAverage: null,
      isTrimmed: false,
      droppedLow: null,
      droppedHigh: null,
      effectiveScores: [],
    };
  }

  const sorted = [...weightedScores].sort((a, b) => a - b);

  if (judgeCount <= 2) {
    const sum = sorted.reduce((acc, val) => acc + val, 0);
    return {
      judgeCount,
      finalAverage: roundToTwoDecimals(sum / judgeCount),
      isTrimmed: false,
      droppedLow: null,
      droppedHigh: null,
      effectiveScores: sorted,
    };
  }

  const droppedLow = sorted[0];
  const droppedHigh = sorted[sorted.length - 1];
  const effectiveScores = sorted.slice(1, -1);
  const sum = effectiveScores.reduce((acc, val) => acc + val, 0);

  return {
    judgeCount,
    finalAverage: roundToTwoDecimals(sum / effectiveScores.length),
    isTrimmed: true,
    droppedLow,
    droppedHigh,
    effectiveScores,
  };
}

function formatScoreForBreakdown(score: number): string {
  return Number.isInteger(score) ? score.toFixed(1) : String(score);
}

function getRankLabel(rankNumber: number, isTie: boolean): string {
  const suffix = isTie ? "（並列）" : "";
  if (rankNumber === 1) return `冠軍${suffix}`;
  if (rankNumber === 2) return `亞軍${suffix}`;
  if (rankNumber === 3) return `季軍${suffix}`;
  return `第 ${rankNumber} 名${suffix}`;
}

function validateSpecialAwards(
  criteria: CriterionConfig[],
  specialAwards: SpecialAwardConfig[]
): void {
  const criteriaNames = new Set(criteria.map((c) => c.name.trim()));
  const awardNames = new Set<string>();

  for (const award of specialAwards) {
    const awardName = award.awardName?.trim();
    const criterionName = award.criterionName?.trim();

    if (!awardName) {
      throw new Error("Special award name must be non-empty.");
    }
    if (awardNames.has(awardName)) {
      throw new Error(`Duplicate special award name "${awardName}".`);
    }
    awardNames.add(awardName);

    if (!criterionName || !criteriaNames.has(criterionName)) {
      throw new Error(
        `Special award "${awardName}" binds to unknown criterion "${award.criterionName}".`
      );
    }
  }
}

/**
 * 執行單一比賽組別的完整結算：
 * 1. 計算每位參賽者的評審加權總分與去極值最終平均分
 * 2. 依標準競賽排名（1, 1, 3）判定冠軍、亞軍、季軍與並列名次
 * 3. 依各單項原始平均分判定自訂單項最高分獎（支援並列）
 * 4. 輸出完整結算結果與 Google Sheets settle_group 標準格式
 */
export function settleGroup(input: SettleGroupInput): GroupSettlementResult {
  const groupName = input.groupName?.trim();
  if (!groupName) {
    throw new Error("groupName must be a non-empty string.");
  }

  validateGroupCriteria(input.criteria);
  const specialAwards = input.specialAwards ?? [];
  validateSpecialAwards(input.criteria, specialAwards);

  const seenParticipantIds = new Set<string>();

  interface WorkingParticipant {
    participantId: string;
    participantName: string;
    performanceItem: string;
    judgeCount: number;
    isTrimmed: boolean;
    droppedLow: number | null;
    droppedHigh: number | null;
    judgesAverage: number | null;
    adminBonusTotal: number;
    adminBonusDetail: string;
    adminBonusesBreakdown: Record<string, number>;
    overtimePenalty: number;
    finalAverage: number | null;
    criterionAverages: Record<string, number>;
    judgesBreakdown: string;
    judgeTotals: Array<{ judgeId: string; weightedTotal: number }>;
    rankNumber: number | null;
    rank: string;
    awards: string[];
  }

  const workingList: WorkingParticipant[] = input.participants.map((p) => {
    if (!p.participantId?.trim()) {
      throw new Error("participantId must be non-empty.");
    }
    if (seenParticipantIds.has(p.participantId)) {
      throw new Error(`Duplicate participantId "${p.participantId}" in group.`);
    }
    seenParticipantIds.add(p.participantId);

    const seenJudges = new Set<string>();
    const judgeTotals: Array<{ judgeId: string; weightedTotal: number }> = [];
    const criterionSums = new Map<string, number>();

    for (const c of input.criteria) {
      criterionSums.set(c.name.trim(), 0);
    }

    for (const submission of p.submissions) {
      const judgeId = submission.judgeId?.trim();
      if (!judgeId) {
        throw new Error(`Empty judgeId for participant "${p.participantId}".`);
      }
      if (seenJudges.has(judgeId)) {
        throw new Error(
          `Duplicate submission from judge "${judgeId}" for participant "${p.participantId}".`
        );
      }
      seenJudges.add(judgeId);

      const result = calculateJudgeWeightedScore(input.criteria, submission.scores);
      judgeTotals.push({ judgeId, weightedTotal: result.weightedTotal });

      for (const item of result.scoresWithWeights) {
        criterionSums.set(item.name, (criterionSums.get(item.name) ?? 0) + item.score);
      }
    }

    const avgResult = calculateParticipantFinalAverage(
      judgeTotals.map((jt) => jt.weightedTotal)
    );

    const criterionAverages: Record<string, number> = {};
    if (avgResult.judgeCount > 0) {
      for (const c of input.criteria) {
        const name = c.name.trim();
        const total = criterionSums.get(name) ?? 0;
        criterionAverages[name] = roundToTwoDecimals(total / avgResult.judgeCount);
      }
    }

    const judgesBreakdown = judgeTotals
      .map((jt) => `${jt.judgeId}: ${formatScoreForBreakdown(jt.weightedTotal)}`)
      .join(", ");

    const rawBonuses = Array.isArray(p.adminBonuses) ? p.adminBonuses : [];
    let adminBonusSum = 0;
    const bonusLabels: string[] = [];
    const adminBonusesMap = new Map<string, number>();

    for (const bonus of rawBonuses) {
      const bonusName = bonus.name?.trim();
      if (!bonusName) {
        throw new Error(`Admin bonus name must be non-empty for participant "${p.participantId}".`);
      }
      if (!Number.isFinite(bonus.points)) {
        throw new Error(
          `Admin bonus "${bonusName}" points must be a finite number for participant "${p.participantId}".`
        );
      }
      adminBonusSum += bonus.points;
      const sign = bonus.points >= 0 ? "+" : "";
      bonusLabels.push(`${bonusName}${sign}${bonus.points}`);
      adminBonusesMap.set(
        bonusName,
        roundToTwoDecimals((adminBonusesMap.get(bonusName) ?? 0) + bonus.points)
      );
    }

    const adminBonusesBreakdown: Record<string, number> = {};
    for (const [bonusName, sumPoints] of adminBonusesMap.entries()) {
      adminBonusesBreakdown[`[行政加分] ${bonusName}`] = sumPoints;
    }

    const adminBonusTotal = roundToTwoDecimals(adminBonusSum);
    const adminBonusDetail = bonusLabels.join(", ");
    const overtimePenalty = p.isOvertime ? OVERTIME_PENALTY_POINTS : 0;
    const judgesAverage = avgResult.finalAverage;
    const finalAverage =
      judgesAverage !== null
        ? roundToTwoDecimals(judgesAverage + adminBonusTotal - overtimePenalty)
        : null;

    return {
      participantId: p.participantId,
      participantName: p.participantName,
      performanceItem: p.performanceItem,
      judgeCount: avgResult.judgeCount,
      isTrimmed: avgResult.isTrimmed,
      droppedLow: avgResult.droppedLow,
      droppedHigh: avgResult.droppedHigh,
      judgesAverage,
      adminBonusTotal,
      adminBonusDetail,
      adminBonusesBreakdown,
      overtimePenalty,
      finalAverage,
      criterionAverages,
      judgesBreakdown,
      judgeTotals,
      rankNumber: null,
      rank: "未評分",
      awards: [],
    };
  });

  // 1. 總成績排序與標準競賽排名（1, 1, 3）
  const scoredParticipants = workingList
    .filter((item): item is WorkingParticipant & { finalAverage: number } => item.finalAverage !== null)
    .sort((a, b) => b.finalAverage - a.finalAverage);

  const rankCounts = new Map<number, number>();
  for (let i = 0; i < scoredParticipants.length; i++) {
    const current = scoredParticipants[i];
    if (i > 0 && current.finalAverage === scoredParticipants[i - 1].finalAverage) {
      current.rankNumber = scoredParticipants[i - 1].rankNumber;
    } else {
      current.rankNumber = i + 1;
    }
    const rankNum = current.rankNumber!;
    rankCounts.set(rankNum, (rankCounts.get(rankNum) ?? 0) + 1);
  }

  for (const item of scoredParticipants) {
    const rankNum = item.rankNumber!;
    const isTie = (rankCounts.get(rankNum) ?? 0) > 1;
    item.rank = getRankLabel(rankNum, isTie);
    if (rankNum <= 3) {
      item.awards.push(item.rank);
    }
  }

  // 2. 單項最高分獎判定（依原始平均分，支援同分並列）
  for (const award of specialAwards) {
    const awardName = award.awardName.trim();
    const criterionName = award.criterionName.trim();

    if (scoredParticipants.length === 0) {
      continue;
    }

    let maxCriterionAvg = -Infinity;
    for (const item of scoredParticipants) {
      const avg = item.criterionAverages[criterionName];
      if (avg > maxCriterionAvg) {
        maxCriterionAvg = avg;
      }
    }

    const winners = scoredParticipants.filter(
      (item) => item.criterionAverages[criterionName] === maxCriterionAvg
    );

    const awardLabel = winners.length > 1 ? `${awardName}（並列）` : awardName;
    for (const winner of winners) {
      winner.awards.push(awardLabel);
    }
  }

  // 依名次（未評分者排最後，同分保持原輸入順序）產出最終列表
  const unscoredParticipants = workingList.filter((item) => item.finalAverage === null);
  const orderedParticipants: ParticipantSettlementResult[] = [
    ...scoredParticipants,
    ...unscoredParticipants,
  ];

  const googleSheetsResults: GoogleSheetsSettlementRow[] = orderedParticipants.map((p) => {
    const judgeScoresBreakdown: Record<string, number> = {};
    for (const jt of p.judgeTotals) {
      judgeScoresBreakdown[`[評審] ${jt.judgeId}`] = jt.weightedTotal;
    }

    const criteriaAveragesBreakdown: Record<string, number> = {};
    for (const [criterionName, avgScore] of Object.entries(p.criterionAverages)) {
      criteriaAveragesBreakdown[`[項目均分] ${criterionName}`] = avgScore;
    }

    return {
      participantId: p.participantId,
      participantNumber: p.participantId,
      participantName: p.participantName,
      performanceItem: p.performanceItem,
      judgesBreakdown: p.judgesBreakdown,
      judgeScoresBreakdown,
      judgesAverage: p.judgesAverage,
      criteriaAveragesBreakdown,
      adminBonusTotal: p.adminBonusTotal,
      adminBonusDetail: p.adminBonusDetail,
      adminBonusesBreakdown: p.adminBonusesBreakdown,
      overtimePenalty: p.overtimePenalty > 0 ? -p.overtimePenalty : 0,
      finalAverage: p.finalAverage,
      rank: p.rank,
      awards: p.awards,
      award: p.awards.join("、"),
    };
  });

  return {
    groupName,
    participants: orderedParticipants,
    googleSheetsResults,
  };
}
