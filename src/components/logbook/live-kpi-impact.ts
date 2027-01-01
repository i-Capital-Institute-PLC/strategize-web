import type { LogbookFormulaDefinition } from "@/types/logbook";
import { isRateTargetUnit, isShareablePercentageTarget } from "@/utils/hybrid-targets";

export interface LiveKpiQuarterResultLike {
  quarterPlanId?: string | null;
  calculationStatus?: string | null;
  directActual?: number | string | null;
  aggregateActual?: number | string | null;
  finalActual?: number | string | null;
}

export interface LiveKpiQuarterPlanLike {
  kpiQuarterPlanId?: string | null;
  quarterNumber?: number | null;
  effectiveTarget?: number | string | null;
  originalTarget?: number | string | null;
  isApplicable?: boolean | null;
}

export interface LiveKpiApprovedEntryLike {
  logbookEntryId?: string;
  linkedKpiId?: string | null;
  quarterPlanId?: string | null;
  entryDate?: string | null;
  kpiAchievedValue?: number | string | null;
  kpiActualNumeratorExact?: string | null;
  kpiActualRateExact?: string | null;
  metricObservations?: Array<{
    metricDefinitionId?: string | null;
    value?: string | number | null;
  }> | null;
}

export interface LiveKpiShape {
  kpiId?: string;
  unitType?: string | null;
  measurementUnit?: string | null;
  quarterlyAggregationMethod?: string | null;
  aggregationMethod?: string | null;
  calculationBasisSource?: string | null;
  calculationType?: string | null;
  kpiMode?: string | null;
  managerRetentionPercent?: number | string | null;
  isSupervisoryMode?: boolean | null;
  assigneeType?: string | null;
  objective?: { assigneeType?: string | null; type?: string | null } | null;
  quarterPlans?: LiveKpiQuarterPlanLike[] | null;
  quarterResults?: LiveKpiQuarterResultLike[] | null;
  latestUpdate?: { achievedValue?: number | string | null } | null;
}

export interface ComputeLiveKpiImpactArgs {
  kpi: LiveKpiShape | null | undefined;
  activeQuarterPlan?: LiveKpiQuarterPlanLike | null;
  quarterNumber: number;
  quarterTarget: number;
  annualTarget: number;
  approvedQuarterEntries?: LiveKpiApprovedEntryLike[];
  enteredValue: number | null;
  enteredNumerator?: number | null;
  isBasisDriven?: boolean;
  isFormulaKpi?: boolean;
  resolvedBasis?: number | null;
  isRateInputMode?: boolean;
  projectedDirectOverride?: number | null;
}

export interface LiveKpiImpactSummary {
  isRateKpi: boolean;
  isAverageAcrossQuarters: boolean;
  baselineQuarter: number;
  projectedQuarter: number;
  baselineAnnual: number;
  projectedAnnual: number;
  hasEnteredValue: boolean;
}

const toFiniteNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "string" && value.includes("/")) {
    const [numStr, denStr] = value.split("/");
    const num = Number(numStr);
    const den = Number(denStr);
    return Number.isFinite(num) && Number.isFinite(den) && den !== 0
      ? num / den
      : null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const isUsableResult = (result?: LiveKpiQuarterResultLike | null): boolean =>
  Boolean(
    result &&
      result.finalActual != null &&
      result.calculationStatus !== "NOT_CALCULABLE",
  );

export function evaluateLogbookFormulaPreview({
  formula,
  metricValues,
  resolvedQuarterDenominator,
  approvedQuarterEntries = [],
}: {
  formula: LogbookFormulaDefinition | null | undefined;
  metricValues: Record<string, string>;
  resolvedQuarterDenominator?: string | null;
  approvedQuarterEntries?: LiveKpiApprovedEntryLike[];
}): {
  entryRate: number;
  combinedQuarterRate: number;
  multiplier: number;
} | null {
  if (!formula) return null;
  const multiplier = Number(formula.multiplier) || 100;

  const evalTerms = (
    resolveMetric: (metricId: string, side: string) => number | null,
  ): number | null => {
    if (formula.expressionTerms && formula.expressionTerms.length > 0) {
      let num = 0;
      let den = 0;
      let scalar = 0;
      let hasNum = false;
      let hasDen = false;
      let hasScalar = false;

      for (const term of formula.expressionTerms) {
        if (term.sourceType === "KPI") return null;

        let rawVal: number | null = null;
        if (term.sourceType === "CONSTANT") {
          rawVal = toFiniteNumber(term.constantValueExact);
        } else if (term.sourceType === "METRIC" && term.metricDefinitionId) {
          rawVal = resolveMetric(term.metricDefinitionId, term.side);
        }
        if (rawVal === null) return null;

        const factor = toFiniteNumber(term.factorExact) ?? 1;
        const sign = term.operator === "SUBTRACT" ? -1 : 1;
        const contribution = sign * rawVal * factor;

        if (term.side === "NUMERATOR") {
          num += contribution;
          hasNum = true;
        } else if (term.side === "DENOMINATOR") {
          den += contribution;
          hasDen = true;
        } else if (term.side === "SCALAR") {
          scalar += contribution;
          hasScalar = true;
        }
      }

      if (formula.calculationType === "SCALAR_FORMULA" && hasScalar) {
        return scalar * multiplier;
      }
      if (!hasNum || !hasDen || den === 0) return null;
      return (num / den) * multiplier;
    }

    if (
      formula.calculationType === "RATIO_FORMULA" &&
      formula.numeratorSourceType === "METRIC" &&
      formula.denominatorSourceType === "METRIC" &&
      formula.numeratorMetricDefinitionId &&
      formula.denominatorMetricDefinitionId
    ) {
      const num = resolveMetric(formula.numeratorMetricDefinitionId, "NUMERATOR");
      const den = resolveMetric(formula.denominatorMetricDefinitionId, "DENOMINATOR");
      if (num === null || den === null || den === 0) return null;
      return (num / den) * multiplier;
    }

    return null;
  };

  const resolveCurrentMetric = (metricId: string, side: string): number | null => {
    if (side === "DENOMINATOR" && resolvedQuarterDenominator) {
      return toFiniteNumber(resolvedQuarterDenominator);
    }
    return toFiniteNumber(metricValues[metricId]);
  };

  const entryRate = evalTerms(resolveCurrentMetric);
  if (entryRate === null || !Number.isFinite(entryRate)) return null;

  let combinedQuarterRate = entryRate;
  if (
    formula.temporalRollupMethod === "SUM_COMPONENTS_THEN_DIVIDE" &&
    !resolvedQuarterDenominator &&
    approvedQuarterEntries.length > 0
  ) {
    const priorSums = new Map<string, number>();
    let hasAnyObservation = false;
    for (const entry of approvedQuarterEntries) {
      for (const obs of entry.metricObservations ?? []) {
        const val = toFiniteNumber(obs.value);
        if (obs.metricDefinitionId && val !== null) {
          priorSums.set(
            obs.metricDefinitionId,
            (priorSums.get(obs.metricDefinitionId) ?? 0) + val,
          );
          hasAnyObservation = true;
        }
      }
    }
    if (hasAnyObservation) {
      const combined = evalTerms((metricId, side) => {
        const current = resolveCurrentMetric(metricId, side);
        if (current === null) return null;
        return (priorSums.get(metricId) ?? 0) + current;
      });
      if (combined !== null && Number.isFinite(combined)) {
        combinedQuarterRate = combined;
      }
    }
  }

  return { entryRate, combinedQuarterRate, multiplier };
}

export function computeLiveKpiImpact({
  kpi,
  activeQuarterPlan,
  quarterTarget,
  annualTarget,
  approvedQuarterEntries = [],
  enteredValue,
  enteredNumerator = null,
  isBasisDriven = false,
  isFormulaKpi = false,
  resolvedBasis = null,
  isRateInputMode = false,
  projectedDirectOverride = null,
}: ComputeLiveKpiImpactArgs): LiveKpiImpactSummary {
  const unitSpec = {
    unitType: kpi?.unitType,
    measurementUnit: kpi?.measurementUnit,
    quarterlyAggregationMethod: kpi?.quarterlyAggregationMethod,
    aggregationMethod: kpi?.aggregationMethod,
    calculationBasisSource: kpi?.calculationBasisSource,
    calculationType: kpi?.calculationType,
    isSupervisoryMode: kpi?.isSupervisoryMode,
  };
  const isRateKpi = Boolean(kpi && isRateTargetUnit(unitSpec));
  const isAverageAcrossQuarters = Boolean(
    kpi &&
      !isShareablePercentageTarget(unitSpec) &&
      (kpi.quarterlyAggregationMethod
        ? kpi.quarterlyAggregationMethod === "AVERAGE"
        : isRateKpi),
  );

  const quarterResults = kpi?.quarterResults ?? [];
  const quarterPlans = kpi?.quarterPlans ?? [];
  const applicablePlanIds = new Set(
    quarterPlans
      .filter((plan) => plan.isApplicable !== false && plan.kpiQuarterPlanId)
      .map((plan) => plan.kpiQuarterPlanId as string),
  );

  const activeResult = activeQuarterPlan?.kpiQuarterPlanId
    ? quarterResults.find(
        (result) => result.quarterPlanId === activeQuarterPlan.kpiQuarterPlanId,
      )
    : undefined;

  const usableActiveResult = isUsableResult(activeResult)
    ? activeResult
    : undefined;
  const baselineQuarter = toFiniteNumber(usableActiveResult?.finalActual) ?? 0;

  // Baseline annual: average usable applicable quarters for rate/AVERAGE KPIs, sum otherwise.
  const usableResults = quarterResults.filter(
    (result) =>
      isUsableResult(result) &&
      (!result.quarterPlanId ||
        applicablePlanIds.size === 0 ||
        applicablePlanIds.has(result.quarterPlanId)),
  );

  const applicableCount =
    applicablePlanIds.size > 0
      ? applicablePlanIds.size
      : quarterPlans.length > 0
        ? quarterPlans.length
        : 4;

  let baselineAnnual = 0;
  if (usableResults.length > 0) {
    const sumAll = usableResults.reduce(
      (acc, result) => acc + (toFiniteNumber(result.finalActual) ?? 0),
      0,
    );
    const annualDivisor = Math.max(applicableCount, usableResults.length);
    baselineAnnual = isAverageAcrossQuarters ? sumAll / annualDivisor : sumAll;
  } else {
    const fallback =
      toFiniteNumber(kpi?.latestUpdate?.achievedValue) ?? baselineQuarter;
    baselineAnnual = isAverageAcrossQuarters
      ? fallback / applicableCount
      : fallback;
  }

  const hasEnteredValue = enteredValue !== null && Number.isFinite(enteredValue);
  if (!hasEnteredValue || !kpi) {
    return {
      isRateKpi,
      isAverageAcrossQuarters,
      baselineQuarter,
      projectedQuarter: baselineQuarter,
      baselineAnnual,
      projectedAnnual: baselineAnnual,
      hasEnteredValue: false,
    };
  }

  // Compute projected quarter value matching backend aggregation rules.
  let projectedQuarter = baselineQuarter + enteredValue;
  if (isRateKpi) {
    const entryValues = approvedQuarterEntries
      .map((entry) => {
        if (isBasisDriven && !isRateInputMode) {
          return (
            toFiniteNumber(entry.kpiActualNumeratorExact) ??
            toFiniteNumber(entry.kpiAchievedValue)
          );
        }
        return (
          toFiniteNumber(entry.kpiActualRateExact) ??
          toFiniteNumber(entry.kpiAchievedValue)
        );
      })
      .filter((value): value is number => value !== null);

    let projectedDirect: number;
    if (
      projectedDirectOverride !== null &&
      projectedDirectOverride !== undefined &&
      Number.isFinite(projectedDirectOverride)
    ) {
      projectedDirect = projectedDirectOverride;
    } else if (
      isBasisDriven &&
      !isRateInputMode &&
      resolvedBasis != null &&
      resolvedBasis > 0 &&
      enteredNumerator !== null
    ) {
      const priorNumeratorSum = entryValues.reduce((acc, v) => acc + v, 0);
      const multiplier = kpi.unitType === "RATIO" ? 1 : 100;
      projectedDirect = ((priorNumeratorSum + enteredNumerator) / resolvedBasis) * multiplier;
    } else if (!isFormulaKpi) {
      const priorDirect = toFiniteNumber(usableActiveResult?.directActual);
      const priorSum =
        entryValues.length > 0
          ? entryValues.reduce((acc, v) => acc + v, 0)
          : (priorDirect ?? (usableActiveResult ? baselineQuarter : 0));
      const priorCount =
        entryValues.length > 0
          ? entryValues.length
          : priorDirect !== null || usableActiveResult != null
            ? 1
            : 0;
      projectedDirect = (priorSum + enteredValue) / (priorCount + 1);
    } else {
      const priorDirect = toFiniteNumber(usableActiveResult?.directActual);
      const hasPrior = priorDirect !== null || usableActiveResult != null;
      const base = priorDirect ?? baselineQuarter;
      projectedDirect = hasPrior ? (base + enteredValue) / 2 : enteredValue;
    }

    const isIndividual =
      kpi.assigneeType === "PERSONNEL" ||
      kpi.objective?.assigneeType === "PERSONNEL";
    if (!isIndividual && kpi.kpiMode === "HYBRID") {
      const managerWeight = Math.min(
        100,
        Math.max(0, toFiniteNumber(kpi.managerRetentionPercent) ?? 50),
      );
      const teamWeight = 100 - managerWeight;
      const teamActual = toFiniteNumber(activeResult?.aggregateActual) ?? 0;
      projectedQuarter =
        (managerWeight * projectedDirect + teamWeight * teamActual) / 100;
    } else {
      projectedQuarter = projectedDirect;
    }
  }

  // Compute projected annual value across all applicable quarters.
  let projectedAnnual: number;
  const otherUsableResults = usableResults.filter(
    (result) =>
      !activeQuarterPlan?.kpiQuarterPlanId ||
      result.quarterPlanId !== activeQuarterPlan.kpiQuarterPlanId,
  );
  const otherQuartersSum = otherUsableResults.reduce(
    (acc, result) => acc + (toFiniteNumber(result.finalActual) ?? 0),
    0,
  );
  if (isAverageAcrossQuarters) {
    const annualDivisor = Math.max(
      applicableCount,
      otherUsableResults.length + 1,
    );
    projectedAnnual = (otherQuartersSum + projectedQuarter) / annualDivisor;
  } else {
    projectedAnnual = otherQuartersSum + projectedQuarter;
  }

  void quarterTarget;
  void annualTarget;

  return {
    isRateKpi,
    isAverageAcrossQuarters,
    baselineQuarter,
    projectedQuarter,
    baselineAnnual,
    projectedAnnual,
    hasEnteredValue: true,
  };
}
