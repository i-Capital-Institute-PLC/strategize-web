import { describe, expect, it } from "vitest";
import {
  getLogbookPeriodFields,
  isRetiredKpiQuarterPlan,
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
});
