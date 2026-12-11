import { describe, it, expect } from "vitest";
import { validateQuarterlyBreakdown } from "./validation";
import type { Kpi } from "@/types/graphql";

describe("validateQuarterlyBreakdown", () => {
  it("averages only active quarters for percentage KPIs (e.g. Q1=100%, Q3=100%, Q2=0%, Q4=0%)", () => {
    const kpi: Partial<Kpi> = {
      kpiId: "kpi-test",
      unitType: "PERCENT",
      targets: [
        { timeline: "2026", target: 100 },
      ],
    };

    const yearlyQuarters = {
      "2026": {
        q1: "100",
        q2: "0",
        q3: "100",
        q4: "0",
      },
    };

    const result = validateQuarterlyBreakdown(
      "2026",
      yearlyQuarters,
      kpi as Kpi,
      null,
    );

    expect(result.isValid).toBe(true);
    expect(result.currentSum).toBe(100);
    expect(result.message).toContain("Perfect! Quarterly planning matches Target");
  });

  it("averages when only 1 quarter is active", () => {
    const kpi: Partial<Kpi> = {
      kpiId: "kpi-test",
      unitType: "PERCENT",
      targets: [
        { timeline: "2026", target: 100 },
      ],
    };

    const yearlyQuarters = {
      "2026": {
        q1: "100",
        q2: "",
        q3: "",
        q4: "",
      },
    };

    const result = validateQuarterlyBreakdown(
      "2026",
      yearlyQuarters,
      kpi as Kpi,
      null,
    );

    expect(result.isValid).toBe(true);
    expect(result.currentSum).toBe(100);
  });

  it("fails when average of active quarters does not match target", () => {
    const kpi: Partial<Kpi> = {
      kpiId: "kpi-test",
      unitType: "PERCENT",
      targets: [
        { timeline: "2026", target: 100 },
      ],
    };

    const yearlyQuarters = {
      "2026": {
        q1: "80",
        q2: "0",
        q3: "60",
        q4: "0",
      },
    };

    const result = validateQuarterlyBreakdown(
      "2026",
      yearlyQuarters,
      kpi as Kpi,
      null,
    );

    // (80 + 60) / 2 = 70 != 100
    expect(result.isValid).toBe(false);
    expect(result.currentSum).toBe(70);
    expect(result.message).toContain("Average (70 %) is below Target (100 %)");
  });

  it("excludes Not Applicable quarters from average and sum validation", () => {
    const pctKpi: Partial<Kpi> = {
      kpiId: "kpi-pct-na",
      unitType: "PERCENT",
      targets: [{ timeline: "2026", target: 90 }],
    };

    const pctResult = validateQuarterlyBreakdown(
      "2026",
      {
        "2026": {
          q1: "0",
          q2: "90",
          q3: "90",
          q4: "90",
          notApplicable: { q1: true },
        },
      },
      pctKpi as Kpi,
      null,
    );

    expect(pctResult.isValid).toBe(true);
    expect(pctResult.currentSum).toBe(90);

    const countKpi: Partial<Kpi> = {
      kpiId: "kpi-count-na",
      name: "New features developed",
      unitType: "COUNT",
      targets: [{ timeline: "2026", target: 5 }],
    };

    const countResult = validateQuarterlyBreakdown(
      "2026",
      {
        "2026": {
          q1: "0",
          q2: "2",
          q3: "2",
          q4: "1",
          notApplicable: { q1: true },
        },
      },
      countKpi as Kpi,
      null,
    );

    expect(countResult.isValid).toBe(true);
    expect(countResult.currentSum).toBe(5);
  });
});


it("accepts the 8-out-of-10 annual target with a weighted quarterly breakdown", () => {
  const kpi = {
    kpiId: "delivery",
    unitType: "PERCENT",
    quarterlyAggregationMethod: "AVERAGE",
    targets: [{ timeline: "2026", target: 80 }],
  } as Kpi;
  const quarters = {
    "2026": { q1: "80", q2: "100", q3: "50", q4: "0", notApplicable: { q4: true } },
  };
  const validation = validateQuarterlyBreakdown(
    "2026", quarters, kpi, null, undefined, undefined,
    { source: "DIRECT_VALUE", quarters: { q1: "5", q2: "3", q3: "2", q4: "0" } },
  );
  expect(validation.isValid).toBe(true);
  expect(validation.currentSum).toBe(80);
});
