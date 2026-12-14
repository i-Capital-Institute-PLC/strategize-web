/** Editing achievements must never move an entry to the dashboard's period. */
export function getLogbookPeriodFields(
  isEditing: boolean,
  selectedPeriodId?: string,
): { strategicPeriodId?: string } {
  return isEditing ? {} : { strategicPeriodId: selectedPeriodId };
}

/**
 * Only a 0-target quarter confirmed by the backend rebalancing ledger
 * (TargetAdjustmentLedger) is retired; normal 0-target or Q3/Q4-starting KPIs
 * remain loggable.
 */
export function isRetiredKpiQuarterPlan(
  selectedKpi: unknown,
  activeQuarterPlan?: {
    effectiveTarget?: number | string | null;
    originalTarget?: number | string | null;
  } | null,
  resultEntryContext?: {
    isRetiredForQuarter?: boolean | null;
  } | null,
): boolean {
  if (!selectedKpi || !activeQuarterPlan) return false;
  if (
    Number(activeQuarterPlan.effectiveTarget) !== 0 ||
    Number(activeQuarterPlan.originalTarget) !== 0
  ) {
    return false;
  }
  return Boolean(resultEntryContext?.isRetiredForQuarter);
}
