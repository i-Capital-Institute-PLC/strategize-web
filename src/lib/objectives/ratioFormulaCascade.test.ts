import { describe, expect, it } from "vitest";
import {
  buildFullSupervisoryRatioQuarters,
  computeRatioTargetFromQuarters,
  extractParentRatioFormulaPool,
  splitRatioFormulaPoolEvenly,
  validateRatioFormulaAllocations,
} from "./ratioFormulaCascade";

const buildYeabsiraPlans = () => [
  {
    quarterPlan: { quarterNumber: 1, timeline: "2026/27-Q1", isApplicable: true },
    numeratorPlannedValue: "1",
    denominatorPlannedValue: "3",
    formulaDefinition: {
      calculationType: "RATIO_FORMULA",
      multiplier: 100,
      temporalRollupMethod: "SUM_COMPONENTS_THEN_DIVIDE",
    },
    expressionTermPlans: [
      {
        plannedValue: "1",
        formulaExpressionTerm: {
          side: "NUMERATOR",
          sourceType: "METRIC",
          metricDefinition: { name: "Proposals Won" },
        },
      },
      {
        plannedValue: "3",
        formulaExpressionTerm: {
          side: "DENOMINATOR",
          sourceType: "METRIC",
          metricDefinition: { name: "Proposals Submitted" },
        },
      },
    ],
  },
  {
    quarterPlan: { quarterNumber: 2, timeline: "2026/27-Q2", isApplicable: true },
    numeratorPlannedValue: "1",
    denominatorPlannedValue: "3",
    expressionTermPlans: [],
  },
  {
    quarterPlan: { quarterNumber: 3, timeline: "2026/27-Q3", isApplicable: true },
    numeratorPlannedValue: "2",
    denominatorPlannedValue: "6",
    expressionTermPlans: [],
  },
  {
    quarterPlan: { quarterNumber: 4, timeline: "2026/27-Q4", isApplicable: true },
    numeratorPlannedValue: "4",
    denominatorPlannedValue: "12",
    expressionTermPlans: [],
  },
];

describe("ratioFormulaCascade", () => {
  it("extracts team cascade pool after retention when Supervisory is OFF", () => {
    const pool = extractParentRatioFormulaPool(
      {
        kpiId: "kpi-cds",
        calculationType: "RATIO_FORMULA",
        calculationBasisSource: "NONE",
        kpiMode: "HYBRID",
        isSupervisoryMode: false,
        managerRetentionPercent: 25,
      } as any,
      buildYeabsiraPlans(),
    );

    expect(pool).not.toBeNull();
    expect(pool?.isSupervisoryMode).toBe(false);
    expect(pool?.cascadePercent).toBe(75);
    expect(pool?.numeratorLabel).toBe("Proposals Won");
    expect(pool?.denominatorLabel).toBe("Proposals Submitted");
    expect(pool?.quarters[3]).toEqual(
      expect.objectContaining({
        quarterNumber: 4,
        parentNumerator: 4,
        parentDenominator: 12,
        teamNumerator: 3,
        teamDenominator: 9,
      }),
    );
  });

  it("splits Q1-Q4 integer numerators and denominators evenly across employees without fractional proposals", () => {
    const pool = extractParentRatioFormulaPool(
      {
        kpiId: "kpi-cds",
        calculationType: "RATIO_FORMULA",
        calculationBasisSource: "NONE",
        kpiMode: "AGGREGATED",
        isSupervisoryMode: false,
      } as any,
      buildYeabsiraPlans(),
    )!;

    const split = splitRatioFormulaPoolEvenly(pool, ["tsegaab", "daniel"]);

    // Q1 (1/3) -> tsegaab 1/2, daniel 0/1; Q2 (1/3) -> tsegaab 0/1, daniel 1/2; Q3 (2/6) -> 1/3 each; Q4 (4/12) -> 2/6 each
    expect(split.tsegaab).toEqual([
      { quarterNumber: 1, numeratorPlannedValue: "1", denominatorPlannedValue: "2" },
      { quarterNumber: 2, numeratorPlannedValue: "0", denominatorPlannedValue: "1" },
      { quarterNumber: 3, numeratorPlannedValue: "1", denominatorPlannedValue: "3" },
      { quarterNumber: 4, numeratorPlannedValue: "2", denominatorPlannedValue: "6" },
    ]);
    expect(split.daniel).toEqual([
      { quarterNumber: 1, numeratorPlannedValue: "0", denominatorPlannedValue: "1" },
      { quarterNumber: 2, numeratorPlannedValue: "1", denominatorPlannedValue: "2" },
      { quarterNumber: 3, numeratorPlannedValue: "1", denominatorPlannedValue: "3" },
      { quarterNumber: 4, numeratorPlannedValue: "2", denominatorPlannedValue: "6" },
    ]);

    expect(computeRatioTargetFromQuarters(split.tsegaab)).toBe(33.33);
    expect(computeRatioTargetFromQuarters(split.daniel)).toBe(33.33);

    const validation = validateRatioFormulaAllocations(pool, [
      split.tsegaab,
      split.daniel,
    ]);
    expect(validation.valid).toBe(true);
    expect(validation.isOverAllocated).toBe(false);
  });

  it("detects mismatched and over-allocated quarters", () => {
    const pool = extractParentRatioFormulaPool(
      {
        kpiId: "kpi-cds",
        calculationType: "RATIO_FORMULA",
        calculationBasisSource: "NONE",
        kpiMode: "AGGREGATED",
        isSupervisoryMode: false,
      } as any,
      buildYeabsiraPlans(),
    )!;

    const split = splitRatioFormulaPoolEvenly(pool, ["tsegaab", "daniel"]);
    split.daniel[0].denominatorPlannedValue = "3"; // duplicates Q1 denominator!

    const validation = validateRatioFormulaAllocations(pool, [
      split.tsegaab,
      split.daniel,
    ]);
    expect(validation.valid).toBe(false);
    expect(validation.isOverAllocated).toBe(true);
    expect(validation.firstIssue).toContain("Q1 Proposals Submitted");
  });

  it("supports both explicit Q1-Q4 splits and shared Copy Full Pool when Supervisory is ON", () => {
    const pool = extractParentRatioFormulaPool(
      {
        kpiId: "kpi-cds",
        calculationType: "RATIO_FORMULA",
        calculationBasisSource: "NONE",
        kpiMode: "HYBRID",
        isSupervisoryMode: true,
        managerRetentionPercent: 30,
      } as any,
      buildYeabsiraPlans(),
    )!;

    // 100% pool available for split in Supervisory mode (8 won / 24 submitted across Q1-Q4)
    expect(pool.cascadePercent).toBe(100);

    // Split evenly -> 4/12 + 4/12 cleanly without decimals
    const split = splitRatioFormulaPoolEvenly(pool, ["tsegaab", "daniel"]);
    expect(split.tsegaab).toEqual([
      { quarterNumber: 1, numeratorPlannedValue: "1", denominatorPlannedValue: "2" },
      { quarterNumber: 2, numeratorPlannedValue: "0", denominatorPlannedValue: "1" },
      { quarterNumber: 3, numeratorPlannedValue: "1", denominatorPlannedValue: "3" },
      { quarterNumber: 4, numeratorPlannedValue: "2", denominatorPlannedValue: "6" },
    ]);
    expect(split.daniel).toEqual([
      { quarterNumber: 1, numeratorPlannedValue: "0", denominatorPlannedValue: "1" },
      { quarterNumber: 2, numeratorPlannedValue: "1", denominatorPlannedValue: "2" },
      { quarterNumber: 3, numeratorPlannedValue: "1", denominatorPlannedValue: "3" },
      { quarterNumber: 4, numeratorPlannedValue: "2", denominatorPlannedValue: "6" },
    ]);
    const splitValidation = validateRatioFormulaAllocations(pool, [
      split.tsegaab,
      split.daniel,
    ]);
    expect(splitValidation.valid).toBe(true);
    expect(splitValidation.isSharedFullPool).toBe(false);
    expect(splitValidation.isOverAllocated).toBe(false);

    // Copy Full Pool -> every child matches 100% of parent Q1-Q4 counts
    const fullCopyA = buildFullSupervisoryRatioQuarters(pool);
    const fullCopyB = buildFullSupervisoryRatioQuarters(pool);
    const fullValidation = validateRatioFormulaAllocations(pool, [
      fullCopyA,
      fullCopyB,
    ]);
    expect(fullValidation.valid).toBe(true);
    expect(fullValidation.isSharedFullPool).toBe(true);
    expect(fullValidation.isOverAllocated).toBe(false);

    // Partial / mismatched Supervisory allocation is rejected
    const invalid = splitRatioFormulaPoolEvenly(pool, ["tsegaab", "daniel"]);
    invalid.daniel[0].denominatorPlannedValue = "3";
    const invalidValidation = validateRatioFormulaAllocations(pool, [
      invalid.tsegaab,
      invalid.daniel,
    ]);
    expect(invalidValidation.valid).toBe(false);
    expect(invalidValidation.isSharedFullPool).toBe(false);
    expect(invalidValidation.isOverAllocated).toBe(true);
  });
});
