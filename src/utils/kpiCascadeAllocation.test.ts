import { describe, expect, it } from "vitest";
import type { Kpi } from "@/types/graphql";
import {
  buildExistingKpiAllocationsMap,
  computeKpiCascadeQuota,
} from "./kpiCascadeAllocation";

const parentKpi = {
  kpiId: "kpi-rev",
  name: "Total Revenue Achievement",
  baseline: 0,
  weight: 40,
  unitType: "CURRENCY",
  status: "APPROVED",
  kpiMode: "AGGREGATED",
  aggregationMethod: "SUM",
  calculationBasisSource: "NONE",
  targetValue: 283695000,
  targets: [{ timeline: "2026/27", target: 283695000 }],
} as unknown as Kpi;

const makeChild = (
  kpiId: string,
  assigneeType: string,
  assigneeId: string,
  targetValue: number,
  isDeleted = false,
) =>
  ({
    kpiId,
    name: "Total Revenue Achievement",
    unitType: "CURRENCY",
    assigneeType,
    assigneeId,
    targetValue,
    assignedTargetValue: 283695000,
    isDeleted,
    parent: { kpiId: "kpi-rev" },
    targets: [{ timeline: "2026/27", target: targetValue }],
  }) as unknown as Kpi;

describe("kpiCascadeAllocation", () => {
  it("computes already assigned and remaining target from child targetValue rather than viewer assignedTargetValue", () => {
    const children = [
      makeChild("child-1", "DIVISION", "div-1", 100000000),
      makeChild("child-2", "DIVISION", "div-2", 50000000),
      makeChild("child-deleted", "DIVISION", "div-3", 99999999, true),
    ];

    const map = buildExistingKpiAllocationsMap([parentKpi], children);
    expect(map["kpi-rev"].totalTarget).toBe(150000000);
    expect(map["kpi-rev"].allocations).toHaveLength(2);

    const quota = computeKpiCascadeQuota({
      kpi: parentKpi,
      existing: map["kpi-rev"],
      stagedAssignments: [
        {
          assigneeId: "div-4",
          assigneeType: "DIVISION",
          assigneeName: "New Division",
          kpis: ["kpi-rev"],
        },
      ],
      stagedTargets: { "div-4": 140000000 },
    });

    expect(quota.cascadeTarget).toBe(283695000);
    expect(quota.existingTotalTarget).toBe(150000000);
    expect(quota.remainingBeforeStagingTarget).toBe(133695000);
    expect(quota.otherAllocatedTarget).toBe(150000000);
    expect(quota.availableToAssignTarget).toBe(133695000);
    expect(quota.totalOverallTarget).toBe(290000000);
    expect(quota.remainingTargetQuota).toBe(-6305000);
    expect(quota.isTargetOverAllocated).toBe(true);
  });

  it("excludes an already-assigned recipient from otherAllocatedTarget only when re-staged in the current session", () => {
    const children = [
      makeChild("child-1", "DEPARTMENT", "dept-1", 100000000),
      makeChild("child-2", "DEPARTMENT", "dept-2", 50000000),
    ];
    const map = buildExistingKpiAllocationsMap([parentKpi], children);

    const quota = computeKpiCascadeQuota({
      kpi: parentKpi,
      existing: map["kpi-rev"],
      stagedAssignments: [
        {
          assigneeId: "dept-1",
          assigneeType: "DEPARTMENT",
          assigneeName: "DAS",
          kpis: ["kpi-rev"],
        },
      ],
      stagedTargets: { "dept-1": 120000000 },
    });

    expect(quota.otherAllocatedTarget).toBe(50000000);
    expect(quota.availableToAssignTarget).toBe(233695000);
    expect(quota.totalOverallTarget).toBe(170000000);
    expect(quota.remainingTargetQuota).toBe(113695000);
    expect(quota.isTargetOverAllocated).toBe(false);
  });
});

describe("hybrid target units", () => {
  const hybrid = { ...parentKpi, kpiMode: "HYBRID", managerRetentionPercent: 30 };

  it.each(["NUMBER", "COUNT"] as const)("splits a seven-unit %s target into two and five", (unitType) => {
    const quota = computeKpiCascadeQuota({ kpi: { ...hybrid, unitType, targetValue: 7 } as Kpi });
    expect(quota).toMatchObject({ managerTarget: 2, cascadeTarget: 5, fullParentTarget: 7 });
  });

  it("retains the same target rate and splits only shareable percentage points", () => {
    const rate = computeKpiCascadeQuota({ kpi: { ...hybrid, unitType: "PERCENT", targetValue: 90 } as Kpi });
    const points = computeKpiCascadeQuota({ kpi: { ...hybrid, unitType: "PERCENTAGE_POINTS", targetValue: 20 } as Kpi });
    expect(rate).toMatchObject({ managerTarget: 90, cascadeTarget: 90, isAdditive: false });
    expect(points).toMatchObject({ managerTarget: 6, cascadeTarget: 14, isAdditive: true });
  });
});

it("recognizes existing percentage KPIs explicitly configured to sum percentage points", () => {
  const quota = computeKpiCascadeQuota({
    kpi: {
      ...parentKpi,
      unitType: "PERCENT",
      kpiMode: "HYBRID",
      managerRetentionPercent: 30,
      targetValue: 20,
      quarterlyAggregationMethod: "SUM",
    } as Kpi,
  });
  expect(quota).toMatchObject({ managerTarget: 6, cascadeTarget: 14, isAdditive: true });
});

it("gives 100% of count target and full direct basis denominator in Supervisory mode", () => {
  const supervisoryCount = computeKpiCascadeQuota({
    kpi: {
      ...parentKpi,
      unitType: "COUNT",
      kpiMode: "HYBRID",
      isSupervisoryMode: true,
      managerRetentionPercent: 10,
      targetValue: 20,
    } as Kpi,
  });
  expect(supervisoryCount).toMatchObject({
    isHybrid: true,
    isSupervisoryMode: true,
    fullParentTarget: 20,
    cascadeTarget: 20,
    managerTarget: 20,
  });

  const supervisoryBasis = computeKpiCascadeQuota({
    kpi: {
      ...parentKpi,
      unitType: "PERCENT",
      kpiMode: "HYBRID",
      isSupervisoryMode: true,
      managerRetentionPercent: 10,
      targetValue: 100,
      calculationBasisSource: "DIRECT_VALUE",
      directBasisValue: "20",
      aggregationMethod: "DENOMINATOR_WEIGHTED_AVERAGE",
    } as Kpi,
  });
  expect(supervisoryBasis).toMatchObject({
    isDirectBasis: true,
    isSupervisoryMode: true,
    cascadeTarget: 100,
    cascadeBasis: 20,
    cascadeBasisString: "20",
  });
});
