import { describe, expect, it } from "vitest";
import {
  getFiscalQuarterNumber,
  getFiscalQuarterRangeLabel,
  getLogbookPeriodFields,
  getQuarterTargetSchedule,
  getSelectableFiscalQuarters,
  isRetiredKpiQuarterPlan,
  resolveQuarterTargetNumber,
} from "./logbook-entry-period";

describe("logbook achievement period", () => {
  it("uses the selected period only when creating an entry", () => {
    expect(getLogbookPeriodFields(false, "annual-new")).toEqual({
      strategicPeriodId: "annual-new",
    });
  });

  it("does not overwrite the stored period when editing observations", () => {
    const savedEntry = {
      strategicPeriodId: "annual-original",
      quarterPlanId: "approved-q1",
    };
    expect({
      ...savedEntry,
      ...getLogbookPeriodFields(true, "annual-other"),
    }).toEqual(savedEntry);
    expect(getLogbookPeriodFields(true, "annual-other")).not.toHaveProperty(
      "strategicPeriodId",
    );
  });

  it("does not substitute a dashboard period when a legacy entry omits its period", () => {
    expect(getLogbookPeriodFields(true)).toEqual({});
  });

  it("does not block normal 0-target quarters (e.g. Q1/Q2 of a Q3-starting KPI)", () => {
    const kpi = { kpiId: "kpi-1" };
    const zeroQuarterPlan = { originalTarget: 0, effectiveTarget: 0 };

    expect(
      isRetiredKpiQuarterPlan(kpi, zeroQuarterPlan, {
        isRetiredForQuarter: false,
      }),
    ).toBe(false);
    expect(isRetiredKpiQuarterPlan(kpi, zeroQuarterPlan, undefined)).toBe(false);
  });

  it("blocks a 0-target quarter only when backend confirms role rebalancing retirement", () => {
    const kpi = { kpiId: "kpi-1" };
    const zeroQuarterPlan = { originalTarget: 0, effectiveTarget: 0 };

    expect(
      isRetiredKpiQuarterPlan(kpi, zeroQuarterPlan, {
        isRetiredForQuarter: true,
      }),
    ).toBe(true);
    expect(
      isRetiredKpiQuarterPlan(
        kpi,
        { originalTarget: 90, effectiveTarget: 90 },
        { isRetiredForQuarter: true },
      ),
    ).toBe(false);
  });

  it("computes fiscal quarters and disables future quarters relative to today", () => {
    const today = new Date(2026, 11, 15, 9, 0, 0, 0); // Dec 15, 2026 (Q2)
    const selectedDate = new Date(2026, 11, 15, 9, 30, 0, 0);

    expect(getFiscalQuarterNumber(new Date(2026, 6, 15))).toBe(1);
    expect(getFiscalQuarterNumber(selectedDate)).toBe(2);
    expect(getFiscalQuarterNumber(new Date(2027, 1, 10))).toBe(3);
    expect(getFiscalQuarterNumber(new Date(2027, 4, 1))).toBe(4);
    expect(getFiscalQuarterRangeLabel(1)).toBe("Jul–Sep");
    expect(getFiscalQuarterRangeLabel(2)).toBe("Oct–Dec");

    const options = getSelectableFiscalQuarters(selectedDate, today, "2026-07-01");
    expect(options.map((o) => o.isSelectable)).toEqual([true, true, false, false]);
    expect(options.map((o) => o.isCurrent)).toEqual([false, true, false, false]);

    // Switching to Q1 targets Sep 30, 2026 while keeping 09:30 time
    expect(options[0].targetDate.getFullYear()).toBe(2026);
    expect(options[0].targetDate.getMonth()).toBe(8);
    expect(options[0].targetDate.getDate()).toBe(30);
    expect(options[0].targetDate.getHours()).toBe(9);
    expect(options[0].targetDate.getMinutes()).toBe(30);

    // Current quarter targets today (Dec 15, 2026)
    expect(options[1].targetDate.getMonth()).toBe(11);
    expect(options[1].targetDate.getDate()).toBe(15);
  });

  it("preserves explicit 0 quarterly targets instead of falling back to annual target", () => {
    const kpi = {
      targetValue: 5,
      unitType: "NUMBER",
      quarterPlans: [
        { quarterNumber: 1, originalTarget: 0, effectiveTarget: 0 },
        { quarterNumber: 2, originalTarget: 0, effectiveTarget: 0 },
        { quarterNumber: 3, originalTarget: 2, effectiveTarget: 2 },
        { quarterNumber: 4, originalTarget: 3, effectiveTarget: 3 },
      ],
    };

    expect(getQuarterTargetSchedule(kpi)).toEqual([
      { quarterNumber: 1, target: 0 },
      { quarterNumber: 2, target: 0 },
      { quarterNumber: 3, target: 2 },
      { quarterNumber: 4, target: 3 },
    ]);

    expect(
      resolveQuarterTargetNumber(kpi, kpi.quarterPlans[1], 2, "5"),
    ).toBe(0);
    expect(
      resolveQuarterTargetNumber(kpi, kpi.quarterPlans[2], 3, "5"),
    ).toBe(2);
  });
});
