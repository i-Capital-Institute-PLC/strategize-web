type TargetUnit = {
  unitType?: string | null;
  measurementUnit?: string | null;
  quarterlyAggregationMethod?: string | null;
  aggregationMethod?: string | null;
  calculationBasisSource?: string | null;
  calculationType?: string | null;
  isSupervisoryMode?: boolean | null;
};

export function isWholeTargetUnit({ unitType, measurementUnit }: TargetUnit): boolean {
  return unitType === 'NUMBER' || unitType === 'COUNT' ||
    (!unitType && measurementUnit?.toLowerCase() === 'number');
}

export function isShareablePercentageTarget(unit: TargetUnit): boolean {
  return unit.unitType === 'PERCENTAGE_POINTS' || (
    unit.unitType === 'PERCENT' &&
    unit.quarterlyAggregationMethod === 'SUM' &&
    (!unit.aggregationMethod || unit.aggregationMethod === 'SUM') &&
    (!unit.calculationBasisSource || unit.calculationBasisSource === 'NONE') &&
    (!unit.calculationType || unit.calculationType === 'MANUAL_VALUE')
  );
}

export function isRateTargetUnit(unit: TargetUnit): boolean {
  return !isShareablePercentageTarget(unit) && (
    unit.unitType === 'PERCENT' || unit.unitType === 'RATIO' ||
    unit.measurementUnit?.toLowerCase() === 'percentage'
  );
}

export function hybridTargets(target: number, retention: number, unit: TargetUnit) {
  if (unit.isSupervisoryMode || isRateTargetUnit(unit)) {
    return { managerTarget: target, teamTarget: target };
  }

  const share = Math.min(100, Math.max(0, retention || 0));
  const portion = target * share / 100;
  const managerTarget = isWholeTargetUnit(unit) && Number.isSafeInteger(target)
    ? Math.round(portion)
    : isShareablePercentageTarget(unit)
      ? Number(portion.toFixed(4))
      : portion;
  const remainder = target - managerTarget;
  return {
    managerTarget,
    teamTarget: isShareablePercentageTarget(unit)
      ? Number(remainder.toFixed(4))
      : remainder,
  };
}

/** Allocate an integer proportionally, with stable input order for tied remainders. */
export function apportionWholeTarget(total: number, weights: number[]): number[] {
  if (weights.length === 0) return [];
  const sum = weights.reduce((value, weight) => value + weight, 0);
  const shares = weights.map((weight) => sum > 0 ? (weight / sum) * total : total / weights.length);
  const allocated = shares.map(Math.floor);
  const remainder = total - allocated.reduce((value, share) => value + share, 0);
  const ranked = shares.map((share, index) => ({ index, fraction: share - allocated[index] }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (const { index } of ranked.slice(0, remainder)) allocated[index]++;
  return allocated;
}

/** Reconcile a set of additive quarter plans to the annual hybrid allocation. */
export function hybridQuarterTargets(quarters: number[], retention: number, unit: TargetUnit) {
  if (unit.isSupervisoryMode) {
    return quarters.map((target) => ({ managerTarget: target, teamTarget: target }));
  }
  const scale = isShareablePercentageTarget(unit) ? 10000 : 1;
  if ((!isWholeTargetUnit(unit) && scale === 1) ||
      !quarters.every((value) => value >= 0 && Number.isSafeInteger(scale === 1 ? value : Math.round(value * scale)))) {
    return quarters.map((target) => hybridTargets(target, retention, unit));
  }
  const annual = quarters.reduce((sum, value) => sum + value, 0);
  const { managerTarget } = hybridTargets(annual, retention, unit);
  const original = quarters.map((value) => Math.round(value * scale));
  return apportionWholeTarget(Math.round(managerTarget * scale), original).map((manager, index) => ({
    managerTarget: manager / scale,
    teamTarget: (original[index] - manager) / scale,
  }));
}
