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

export type FiscalQuarterNumber = 1 | 2 | 3 | 4;

export interface FiscalQuarterOption {
  quarterNumber: FiscalQuarterNumber;
  label: string;
  rangeLabel: string;
  isSelectable: boolean;
  isCurrent: boolean;
  targetDate: Date;
}

export interface QuarterTargetItem {
  quarterNumber: number;
  target: number;
}

const FISCAL_QUARTER_RANGES: Record<FiscalQuarterNumber, string> = {
  1: "Jul–Sep",
  2: "Oct–Dec",
  3: "Jan–Mar",
  4: "Apr–Jun",
};

export function getFiscalQuarterNumber(date: Date): FiscalQuarterNumber {
  const m = date.getMonth();
  if (m >= 6 && m <= 8) return 1;
  if (m >= 9 && m <= 11) return 2;
  if (m >= 0 && m <= 2) return 3;
  return 4;
}

export function getFiscalQuarterRangeLabel(quarter: FiscalQuarterNumber): string {
  return FISCAL_QUARTER_RANGES[quarter];
}

function resolveFiscalYearStart(
  today: Date,
  periodStartDate?: string | null,
): number {
  if (periodStartDate) {
    const match = /^(\d{4})-(\d{2})/.exec(periodStartDate);
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      return month >= 7 ? year : year - 1;
    }
    const parsed = new Date(periodStartDate);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.getMonth() >= 6
        ? parsed.getFullYear()
        : parsed.getFullYear() - 1;
    }
  }
  return today.getMonth() >= 6 ? today.getFullYear() : today.getFullYear() - 1;
}

function getFiscalQuarterBounds(
  fyStartYear: number,
  quarter: FiscalQuarterNumber,
): { start: Date; end: Date } {
  switch (quarter) {
    case 1:
      return {
        start: new Date(fyStartYear, 6, 1, 0, 0, 0, 0),
        end: new Date(fyStartYear, 8, 30, 23, 59, 59, 999),
      };
    case 2:
      return {
        start: new Date(fyStartYear, 9, 1, 0, 0, 0, 0),
        end: new Date(fyStartYear, 11, 31, 23, 59, 59, 999),
      };
    case 3:
      return {
        start: new Date(fyStartYear + 1, 0, 1, 0, 0, 0, 0),
        end: new Date(fyStartYear + 1, 2, 31, 23, 59, 59, 999),
      };
    case 4:
      return {
        start: new Date(fyStartYear + 1, 3, 1, 0, 0, 0, 0),
        end: new Date(fyStartYear + 1, 5, 30, 23, 59, 59, 999),
      };
  }
}

/**
 * Builds selectable Q1–Q4 chips for the Logbook entry date picker.
 * Future quarters (start > today) are disabled; clicking a past quarter picks its
 * final day while preserving the user's selected time of day.
 */
export function getSelectableFiscalQuarters(
  selectedDate: Date,
  today: Date = new Date(),
  periodStartDate?: string | null,
): FiscalQuarterOption[] {
  const fyStartYear = resolveFiscalYearStart(today, periodStartDate);
  const endOfToday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
    23,
    59,
    59,
    999,
  );
  const activeQuarter = getFiscalQuarterNumber(selectedDate);
  const hours = selectedDate.getHours();
  const minutes = selectedDate.getMinutes();

  return ([1, 2, 3, 4] as FiscalQuarterNumber[]).map((quarterNumber) => {
    const { start, end } = getFiscalQuarterBounds(fyStartYear, quarterNumber);
    const isSelectable = start.getTime() <= endOfToday.getTime();
    const isTodayInQuarter =
      today.getTime() >= start.getTime() && today.getTime() <= end.getTime();

    const baseDate = isTodayInQuarter ? today : end;
    const targetDate = new Date(
      baseDate.getFullYear(),
      baseDate.getMonth(),
      baseDate.getDate(),
      hours,
      minutes,
      0,
      0,
    );

    return {
      quarterNumber,
      label: `Q${quarterNumber}`,
      rangeLabel: FISCAL_QUARTER_RANGES[quarterNumber],
      isSelectable,
      isCurrent: activeQuarter === quarterNumber,
      targetDate,
    };
  });
}

export function getQuarterTargetSchedule(kpi?: {
  quarterPlans?: Array<{
    quarterNumber?: number | null;
    effectiveTarget?: number | string | null;
    directBasisTarget?: number | string | null;
    originalTarget?: number | string | null;
  }> | null;
  targets?: Array<{
    timeline?: string | null;
    target?: number | string | null;
  }> | null;
} | null): QuarterTargetItem[] {
  if (!kpi) return [];

  const items: QuarterTargetItem[] = [];
  for (const quarterNumber of [1, 2, 3, 4]) {
    const plan = kpi.quarterPlans?.find((q) => q.quarterNumber === quarterNumber);
    let resolved: number | null = null;
    if (plan?.effectiveTarget != null && !Number.isNaN(Number(plan.effectiveTarget))) {
      resolved = Number(plan.effectiveTarget);
    } else if (
      plan?.directBasisTarget != null &&
      !Number.isNaN(Number(plan.directBasisTarget))
    ) {
      resolved = Number(plan.directBasisTarget);
    } else if (
      plan?.originalTarget != null &&
      !Number.isNaN(Number(plan.originalTarget))
    ) {
      resolved = Number(plan.originalTarget);
    } else {
      const timelineTarget = kpi.targets?.find(
        (t) =>
          t.timeline &&
          (t.timeline.toUpperCase().endsWith(`-Q${quarterNumber}`) ||
            t.timeline.toUpperCase().endsWith(`Q${quarterNumber}`)),
      );
      if (
        timelineTarget?.target != null &&
        !Number.isNaN(Number(timelineTarget.target))
      ) {
        resolved = Number(timelineTarget.target);
      }
    }

    if (resolved !== null) {
      items.push({ quarterNumber, target: resolved });
    }
  }

  return items;
}

export function resolveQuarterTargetNumber(
  selectedKpi?: {
    targetValue?: number | null;
    unitType?: string | null;
    targets?: Array<{
      timeline?: string | null;
      target?: number | string | null;
    }> | null;
  } | null,
  activeQuarterPlan?: {
    effectiveTarget?: number | string | null;
    directBasisTarget?: number | string | null;
  } | null,
  quarterNumber?: number,
  fallbackInput?: string | number | null,
): number {
  if (!selectedKpi) return 0;
  if (activeQuarterPlan?.effectiveTarget != null) {
    const val = Number(activeQuarterPlan.effectiveTarget);
    if (!Number.isNaN(val)) return val;
  }
  if (activeQuarterPlan?.directBasisTarget != null) {
    const val = parseFloat(String(activeQuarterPlan.directBasisTarget));
    if (!Number.isNaN(val)) return val;
  }
  if (quarterNumber) {
    const timelineTarget = selectedKpi.targets?.find(
      (t) =>
        t.timeline &&
        (t.timeline.toUpperCase().endsWith(`-Q${quarterNumber}`) ||
          t.timeline.toUpperCase().endsWith(`Q${quarterNumber}`)),
    );
    if (timelineTarget?.target != null) {
      const val = Number(timelineTarget.target);
      if (!Number.isNaN(val)) return val;
    }
  }
  if (selectedKpi.targetValue != null) {
    return selectedKpi.unitType === "PERCENT" || selectedKpi.unitType === "RATIO"
      ? Number(selectedKpi.targetValue)
      : Number(selectedKpi.targetValue) / 4;
  }
  if (fallbackInput != null && fallbackInput !== "") {
    const parsed = parseFloat(String(fallbackInput));
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}
