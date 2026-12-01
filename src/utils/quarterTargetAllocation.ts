import { apportionWholeTarget, hybridQuarterTargets, isRateTargetUnit, isShareablePercentageTarget, isWholeTargetUnit } from "./hybrid-targets";
interface QuarterTarget {
  timeline: string;
  target: number;
}

interface QuarterTargetSource {
  unitType?: string | null;
  measurementUnit?: string | null;
  aggregationMethod?: string | null;
  calculationBasisSource?: string | null;
  calculationType?: string | null;
  kpiMode?: string | null;
  managerRetentionPercent?: number | null;
  quarterlyAggregationMethod?: "AVERAGE" | "SUM" | null;
  targetValue?: number | null;
  targets?: QuarterTarget[] | null;
}

export function resolveAnnualKpiTarget(sourceKpi: QuarterTargetSource): number {
  if (
    sourceKpi.targetValue !== null &&
    sourceKpi.targetValue !== undefined &&
    Number.isFinite(Number(sourceKpi.targetValue))
  ) {
    return Number(sourceKpi.targetValue);
  }

  const annualTarget = sourceKpi.targets?.find(
    (target) => !/-Q[1-4]$/i.test(target.timeline),
  );
  if (annualTarget && Number.isFinite(Number(annualTarget.target))) {
    return Number(annualTarget.target);
  }

  const quarterTargets = (sourceKpi.targets || []).filter((target) =>
    /-Q[1-4]$/i.test(target.timeline),
  );
  if (quarterTargets.length === 0) return 0;

  const total = quarterTargets.reduce(
    (sum, target) => sum + Number(target.target || 0),
    0,
  );
  const shouldAverage = sourceKpi.quarterlyAggregationMethod
    ? sourceKpi.quarterlyAggregationMethod === "AVERAGE"
    : isRateTargetUnit(sourceKpi);
  return shouldAverage ? total / quarterTargets.length : total;
}

export function buildAssignedQuarterTargets(
  sourceKpi: QuarterTargetSource,
  assignedAnnualTarget: number,
  annualTimeline?: string,
): QuarterTarget[] {
  const quarterTargets = (sourceKpi.targets || []).filter((target) =>
    /-Q[1-4]$/i.test(target.timeline || ""),
  );
  const isAverageBased = sourceKpi.quarterlyAggregationMethod
    ? sourceKpi.quarterlyAggregationMethod === "AVERAGE"
    : isRateTargetUnit(sourceKpi);

  if (isAverageBased) {
    const timeline =
      annualTimeline ||
      quarterTargets[0]?.timeline?.replace(/-Q[1-4]$/i, "") ||
      sourceKpi.targets?.find((target) => !/-Q[1-4]$/i.test(target.timeline))
        ?.timeline;
    if (!timeline) return [];
    return [1, 2, 3, 4].map((quarter) => ({
      timeline: `${timeline}-Q${quarter}`,
      target: assignedAnnualTarget,
    }));
  }

  const scale = isShareablePercentageTarget(sourceKpi) ? 10000 : 1;
  if ((isWholeTargetUnit(sourceKpi) && Number.isSafeInteger(assignedAnnualTarget)) ||
      isShareablePercentageTarget(sourceKpi)) {
    const timeline = annualTimeline || quarterTargets[0]?.timeline.replace(/-Q[1-4]$/i, "") ||
      sourceKpi.targets?.find((target) => !/-Q[1-4]$/i.test(target.timeline))?.timeline;
    if (!timeline) return [];
    const periods = [1, 2, 3, 4].map((quarter) => {
      const existing = quarterTargets.find((target) => new RegExp("-Q" + quarter + "$", "i").test(target.timeline));
      return existing ?? { timeline: timeline + "-Q" + quarter, target: quarterTargets.length === 4 ? 0 : 1 };
    });
    const targets = periods.map((period) => Number(period.target));
    const weights = sourceKpi.kpiMode === "HYBRID" && quarterTargets.length === 4
      ? hybridQuarterTargets(targets, Number(sourceKpi.managerRetentionPercent), sourceKpi).map((split) => split.teamTarget)
      : targets;
    return apportionWholeTarget(Math.round(assignedAnnualTarget * scale), weights)
      .map((target, index) => ({ timeline: periods[index].timeline, target: target / scale }));
  }

  if (quarterTargets.length !== 4) {
    const timeline =
      annualTimeline ||
      sourceKpi.targets?.find((target) => !/-Q[1-4]$/i.test(target.timeline))
        ?.timeline;
    if (!timeline) return [];

    const baseValue = assignedAnnualTarget / 4;
    const generated = [1, 2, 3, 4].map((quarter) => ({
      timeline: `${timeline}-Q${quarter}`,
      target: Number(baseValue.toFixed(4)),
    }));
    const firstThree = generated
      .slice(0, 3)
      .reduce((sum, target) => sum + target.target, 0);
    generated[3].target = Number(
      (assignedAnnualTarget - firstThree).toFixed(4),
    );
    return generated;
  }

  const sourceValues = quarterTargets.map((target) =>
    Number(target.target || 0),
  );
  const sourceAnnual = sourceValues.reduce((sum, value) => sum + value, 0);

  if (sourceAnnual <= 0) return [];

  const proportion = assignedAnnualTarget / sourceAnnual;
  const assigned = quarterTargets.map((target) => ({
    timeline: target.timeline,
    target: Number((Number(target.target || 0) * proportion).toFixed(4)),
  }));

  // Keep additive KPIs exactly reconciled after decimal rounding.
  const firstThree = assigned
    .slice(0, 3)
    .reduce((sum, target) => sum + target.target, 0);
  assigned[3].target = Number(
    (assignedAnnualTarget - firstThree).toFixed(4),
  );

  return assigned;
}
