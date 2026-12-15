import { apportionWholeTarget } from "@/utils/hybrid-targets";
import type { Kpi } from "@/types/graphql";

export interface RatioFormulaQuarterAllocation {
  quarterNumber: 1 | 2 | 3 | 4;
  numeratorPlannedValue: string;
  denominatorPlannedValue: string;
}

export interface FormulaQuarterPlanLike {
  quarterPlan?: {
    quarterNumber?: number | null;
    timeline?: string | null;
    isApplicable?: boolean | null;
  } | null;
  numeratorPlannedValue?: string | null;
  denominatorPlannedValue?: string | null;
  formulaDefinition?: {
    calculationType?: string | null;
    multiplier?: number | null;
    temporalRollupMethod?: string | null;
    expressionTerms?: Array<{
      side: string;
      sourceType: string;
      metricDefinition?: { name?: string | null } | null;
    }> | null;
    numeratorSourceType?: string | null;
    denominatorSourceType?: string | null;
    numeratorMetricDefinition?: { name?: string | null } | null;
    denominatorMetricDefinition?: { name?: string | null } | null;
  } | null;
  expressionTermPlans?: Array<{
    plannedValue?: string | null;
    formulaExpressionTerm?: {
      side: string;
      sourceType: string;
      metricDefinition?: { name?: string | null } | null;
    } | null;
  }> | null;
}

export interface ParentRatioFormulaPool {
  kpiId: string;
  isSupervisoryMode: boolean;
  cascadePercent: number;
  multiplier: number;
  temporalRollupMethod: string;
  numeratorLabel: string;
  denominatorLabel: string;
  quarters: Array<{
    quarterNumber: 1 | 2 | 3 | 4;
    timeline: string;
    isApplicable: boolean;
    parentNumerator: number;
    parentDenominator: number;
    teamNumerator: number;
    teamDenominator: number;
  }>;
}

const EPSILON = 1e-4;

const roundFour = (value: number): number => {
  const rounded = Math.round(value * 10000) / 10000;
  return Object.is(rounded, -0) ? 0 : rounded;
};

const roundTwo = (value: number): number => {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
};

const formatClean = (value: number): string => {
  const rounded = roundFour(value);
  return String(rounded);
};

export function extractParentRatioFormulaPool(
  kpi: Pick<
    Kpi,
    | "kpiId"
    | "calculationType"
    | "calculationBasisSource"
    | "kpiMode"
    | "isSupervisoryMode"
    | "managerRetentionPercent"
  >,
  parentPlans: FormulaQuarterPlanLike[] | undefined,
): ParentRatioFormulaPool | null {
  if (kpi.calculationType !== "RATIO_FORMULA") return null;
  if ((kpi.calculationBasisSource ?? "NONE") !== "NONE") return null;
  if (!parentPlans || parentPlans.length !== 4) return null;

  const sorted = [...parentPlans].sort(
    (a, b) =>
      (a.quarterPlan?.quarterNumber ?? 0) - (b.quarterPlan?.quarterNumber ?? 0),
  );
  if (
    sorted.some(
      (plan, index) => plan.quarterPlan?.quarterNumber !== index + 1,
    )
  ) {
    return null;
  }

  const first = sorted[0];
  const termPlans = first.expressionTermPlans ?? [];
  let numeratorLabel = "Numerator";
  let denominatorLabel = "Denominator";

  if (termPlans.length > 0) {
    const numTerms = termPlans.filter(
      (tp) => tp.formulaExpressionTerm?.side === "NUMERATOR",
    );
    const denTerms = termPlans.filter(
      (tp) => tp.formulaExpressionTerm?.side === "DENOMINATOR",
    );
    if (numTerms.length !== 1 || denTerms.length !== 1) return null;
    if (
      numTerms[0].formulaExpressionTerm?.sourceType !== "METRIC" ||
      denTerms[0].formulaExpressionTerm?.sourceType !== "METRIC"
    ) {
      return null;
    }
    numeratorLabel =
      numTerms[0].formulaExpressionTerm?.metricDefinition?.name || "Numerator";
    denominatorLabel =
      denTerms[0].formulaExpressionTerm?.metricDefinition?.name ||
      "Denominator";
  } else if (first.formulaDefinition) {
    const def = first.formulaDefinition;
    if (
      def.numeratorSourceType &&
      def.numeratorSourceType !== "METRIC"
    ) {
      return null;
    }
    if (
      def.denominatorSourceType &&
      def.denominatorSourceType !== "METRIC"
    ) {
      return null;
    }
    numeratorLabel = def.numeratorMetricDefinition?.name || "Numerator";
    denominatorLabel = def.denominatorMetricDefinition?.name || "Denominator";
  }

  const isHybrid = (kpi.kpiMode || "AGGREGATED") === "HYBRID";
  const isSupervisoryMode = isHybrid && Boolean(kpi.isSupervisoryMode);
  const cascadePercent =
    isHybrid && !isSupervisoryMode
      ? Math.max(0, 100 - Number(kpi.managerRetentionPercent || 0))
      : 100;

  const quarters = sorted.map((plan, index) => {
    const num = Number(plan.numeratorPlannedValue ?? NaN);
    const den = Number(plan.denominatorPlannedValue ?? NaN);
    const parentNumerator = Number.isFinite(num) ? num : 0;
    const parentDenominator = Number.isFinite(den) ? den : 0;
    return {
      quarterNumber: (index + 1) as 1 | 2 | 3 | 4,
      timeline: plan.quarterPlan?.timeline || `Q${index + 1}`,
      isApplicable: plan.quarterPlan?.isApplicable !== false,
      parentNumerator,
      parentDenominator,
      teamNumerator: roundFour((parentNumerator * cascadePercent) / 100),
      teamDenominator: roundFour((parentDenominator * cascadePercent) / 100),
    };
  });

  if (
    sorted.some(
      (plan) =>
        plan.numeratorPlannedValue == null ||
        plan.denominatorPlannedValue == null,
    )
  ) {
    return null;
  }

  return {
    kpiId: kpi.kpiId,
    isSupervisoryMode,
    cascadePercent,
    multiplier: Number(first.formulaDefinition?.multiplier ?? 100) || 100,
    temporalRollupMethod:
      first.formulaDefinition?.temporalRollupMethod ||
      "SUM_COMPONENTS_THEN_DIVIDE",
    numeratorLabel,
    denominatorLabel,
    quarters,
  };
}

export function buildFullSupervisoryRatioQuarters(
  pool: ParentRatioFormulaPool,
): RatioFormulaQuarterAllocation[] {
  return pool.quarters.map((q) => ({
    quarterNumber: q.quarterNumber,
    numeratorPlannedValue: formatClean(q.teamNumerator),
    denominatorPlannedValue: formatClean(q.teamDenominator),
  }));
}

export function buildEmptyRatioQuarters(): RatioFormulaQuarterAllocation[] {
  return ([1, 2, 3, 4] as const).map((quarterNumber) => ({
    quarterNumber,
    numeratorPlannedValue: "0",
    denominatorPlannedValue: "0",
  }));
}

function splitQuarterValue(
  total: number,
  count: number,
  quarterOffset: number,
): number[] {
  if (count <= 0) return [];
  const cleanTotal = roundFour(Math.max(0, total));
  if (Number.isInteger(cleanTotal)) {
    const baseShares = apportionWholeTarget(
      cleanTotal,
      Array.from({ length: count }, () => 1),
    );
    // Rotate which assignee receives the extra unit across quarters so workloads stay balanced.
    return baseShares.map((_, idx) => {
      const shiftedIdx = (idx - quarterOffset + count * 4) % count;
      return baseShares[shiftedIdx];
    });
  }
  const perChild = roundFour(cleanTotal / count);
  return Array.from({ length: count }, (_, idx) =>
    idx === count - 1
      ? roundFour(cleanTotal - perChild * (count - 1))
      : perChild,
  );
}

export function splitRatioFormulaPoolEvenly(
  pool: ParentRatioFormulaPool,
  assigneeIds: string[],
  otherChildrenPlans: FormulaQuarterPlanLike[][] = [],
): Record<string, RatioFormulaQuarterAllocation[]> {
  const result: Record<string, RatioFormulaQuarterAllocation[]> = {};
  if (assigneeIds.length === 0) return result;

  for (const id of assigneeIds) {
    result[id] = [];
  }

  pool.quarters.forEach((q, qIdx) => {
    const usedNum = otherChildrenPlans.reduce((sum, plans) => {
      const match = plans.find(
        (p) => p.quarterPlan?.quarterNumber === q.quarterNumber,
      );
      return sum + (Number(match?.numeratorPlannedValue) || 0);
    }, 0);
    const usedDen = otherChildrenPlans.reduce((sum, plans) => {
      const match = plans.find(
        (p) => p.quarterPlan?.quarterNumber === q.quarterNumber,
      );
      return sum + (Number(match?.denominatorPlannedValue) || 0);
    }, 0);

    const remNum = Math.max(0, roundFour(q.teamNumerator - usedNum));
    const remDen = Math.max(0, roundFour(q.teamDenominator - usedDen));

    const numShares = splitQuarterValue(remNum, assigneeIds.length, qIdx);
    const denShares = splitQuarterValue(remDen, assigneeIds.length, qIdx);

    assigneeIds.forEach((assigneeId, idx) => {
      result[assigneeId].push({
        quarterNumber: q.quarterNumber,
        numeratorPlannedValue: formatClean(numShares[idx]),
        denominatorPlannedValue: formatClean(denShares[idx]),
      });
    });
  });

  return result;
}

export function computeRatioTargetFromQuarters(
  quarters: RatioFormulaQuarterAllocation[],
  multiplier = 100,
  temporalRollupMethod = "SUM_COMPONENTS_THEN_DIVIDE",
): number {
  if (temporalRollupMethod === "AVERAGE") {
    const rates = quarters
      .map((q) => {
        const num = Number(q.numeratorPlannedValue);
        const den = Number(q.denominatorPlannedValue);
        if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0) {
          return null;
        }
        return (num / den) * multiplier;
      })
      .filter((rate): rate is number => rate !== null);
    if (rates.length === 0) return 0;
    const avg = rates.reduce((a, b) => a + b, 0) / rates.length;
    return roundTwo(avg);
  }

  let totalNum = 0;
  let totalDen = 0;
  for (const q of quarters) {
    const num = Number(q.numeratorPlannedValue);
    const den = Number(q.denominatorPlannedValue);
    if (Number.isFinite(num)) totalNum += num;
    if (Number.isFinite(den)) totalDen += den;
  }
  if (totalDen <= 0) return 0;
  return roundTwo((totalNum / totalDen) * multiplier);
}

export interface RatioQuarterValidation {
  quarterNumber: 1 | 2 | 3 | 4;
  expectedNumerator: number;
  expectedDenominator: number;
  totalNumerator: number;
  totalDenominator: number;
  numeratorMatches: boolean;
  denominatorMatches: boolean;
}

export interface RatioAllocationValidationResult {
  valid: boolean;
  isOverAllocated: boolean;
  isSharedFullPool: boolean;
  quarters: RatioQuarterValidation[];
  firstIssue: string | null;
}

const matchesQuarterValue = (
  raw: string | number | null | undefined,
  expected: number,
): boolean => {
  if (raw === null || raw === undefined || raw === "") return false;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && Math.abs(parsed - expected) <= EPSILON;
};

export function validateRatioFormulaAllocations(
  pool: ParentRatioFormulaPool,
  stagedByAssignee: RatioFormulaQuarterAllocation[][],
  otherChildrenPlans: FormulaQuarterPlanLike[][] = [],
): RatioAllocationValidationResult {
  if (pool.isSupervisoryMode && stagedByAssignee.length > 0) {
    const allQuartersSharedFull = pool.quarters.every((q) => {
      const stagedMatch = stagedByAssignee.every((rows) => {
        const row = rows.find((r) => r.quarterNumber === q.quarterNumber);
        return (
          matchesQuarterValue(row?.numeratorPlannedValue, q.teamNumerator) &&
          matchesQuarterValue(row?.denominatorPlannedValue, q.teamDenominator)
        );
      });
      const existingMatch = otherChildrenPlans.every((plans) => {
        const match = plans.find(
          (p) => p.quarterPlan?.quarterNumber === q.quarterNumber,
        );
        return (
          matchesQuarterValue(match?.numeratorPlannedValue, q.teamNumerator) &&
          matchesQuarterValue(match?.denominatorPlannedValue, q.teamDenominator)
        );
      });
      return stagedMatch && existingMatch;
    });

    if (allQuartersSharedFull) {
      return {
        valid: true,
        isOverAllocated: false,
        isSharedFullPool: true,
        quarters: pool.quarters.map((q) => ({
          quarterNumber: q.quarterNumber,
          expectedNumerator: q.teamNumerator,
          expectedDenominator: q.teamDenominator,
          totalNumerator: q.teamNumerator,
          totalDenominator: q.teamDenominator,
          numeratorMatches: true,
          denominatorMatches: true,
        })),
        firstIssue: null,
      };
    }
  }

  const quarters: RatioQuarterValidation[] = [];
  let isOverAllocated = false;
  let firstIssue: string | null = null;

  for (const q of pool.quarters) {
    const existingNum = otherChildrenPlans.reduce((sum, plans) => {
      const match = plans.find(
        (p) => p.quarterPlan?.quarterNumber === q.quarterNumber,
      );
      return sum + (Number(match?.numeratorPlannedValue) || 0);
    }, 0);
    const existingDen = otherChildrenPlans.reduce((sum, plans) => {
      const match = plans.find(
        (p) => p.quarterPlan?.quarterNumber === q.quarterNumber,
      );
      return sum + (Number(match?.denominatorPlannedValue) || 0);
    }, 0);

    const stagedNum = stagedByAssignee.reduce((sum, rows) => {
      const row = rows.find((r) => r.quarterNumber === q.quarterNumber);
      const val = Number(row?.numeratorPlannedValue ?? NaN);
      return sum + (Number.isFinite(val) ? val : 0);
    }, 0);
    const stagedDen = stagedByAssignee.reduce((sum, rows) => {
      const row = rows.find((r) => r.quarterNumber === q.quarterNumber);
      const val = Number(row?.denominatorPlannedValue ?? NaN);
      return sum + (Number.isFinite(val) ? val : 0);
    }, 0);

    const totalNum = roundFour(existingNum + stagedNum);
    const totalDen = roundFour(existingDen + stagedDen);
    const numDiff = totalNum - q.teamNumerator;
    const denDiff = totalDen - q.teamDenominator;

    const numeratorMatches = Math.abs(numDiff) <= EPSILON;
    const denominatorMatches = Math.abs(denDiff) <= EPSILON;

    if (numDiff > EPSILON || denDiff > EPSILON) {
      isOverAllocated = true;
    }

    if (!numeratorMatches && !firstIssue) {
      firstIssue = `Q${q.quarterNumber} ${pool.numeratorLabel}: ${totalNum} / ${q.teamNumerator}`;
    } else if (!denominatorMatches && !firstIssue) {
      firstIssue = `Q${q.quarterNumber} ${pool.denominatorLabel}: ${totalDen} / ${q.teamDenominator}`;
    }

    quarters.push({
      quarterNumber: q.quarterNumber,
      expectedNumerator: q.teamNumerator,
      expectedDenominator: q.teamDenominator,
      totalNumerator: totalNum,
      totalDenominator: totalDen,
      numeratorMatches,
      denominatorMatches,
    });
  }

  return {
    valid: firstIssue === null && stagedByAssignee.length > 0,
    isOverAllocated,
    isSharedFullPool: false,
    quarters,
    firstIssue,
  };
}
