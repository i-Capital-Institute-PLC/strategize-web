import { describe, expect, it } from "vitest";
import {
  computeLiveKpiImpact,
  evaluateLogbookFormulaPreview,
} from "./live-kpi-impact";
import type { LogbookFormulaDefinition } from "@/types/logbook";

describe("computeLiveKpiImpact", () => {
  it("keeps baseline when input is empty and averages hybrid percentage entries instead of summing", () => {
    const kpi = {
      kpiId: "kpi-pct-hybrid",
      unitType: "PERCENT",
      measurementUnit: "percentage",
      quarterlyAggregationMethod: "AVERAGE",
      kpiMode: "HYBRID",
      managerRetentionPercent: 50,
      quarterPlans: [
        { kpiQuarterPlanId: "q1", quarterNumber: 1, isApplicable: true },
        { kpiQuarterPlanId: "q2", quarterNumber: 2, isApplicable: true },
        { kpiQuarterPlanId: "q3", quarterNumber: 3, isApplicable: true },
        { kpiQuarterPlanId: "q4", quarterNumber: 4, isApplicable: true },
      ],
      quarterResults: [
        {
          quarterPlanId: "q2",
          calculationStatus: "CALCULATED",
          directActual: 90,
          aggregateActual: 85,
          finalActual: 87.5,
        },
      ],
    };

    const approvedEntries = [
      { logbookEntryId: "e1", kpiAchievedValue: 100 },
      { logbookEntryId: "e2", kpiAchievedValue: 80 },
    ];

    const baselineOnly = computeLiveKpiImpact({
      kpi,
      activeQuarterPlan: kpi.quarterPlans[1],
      quarterNumber: 2,
      quarterTarget: 100,
      annualTarget: 100,
      approvedQuarterEntries: approvedEntries,
      enteredValue: null,
    });

    expect(baselineOnly.isRateKpi).toBe(true);
    expect(baselineOnly.isAverageAcrossQuarters).toBe(true);
    expect(baselineOnly.hasEnteredValue).toBe(false);
    expect(baselineOnly.baselineQuarter).toBe(87.5);
    expect(baselineOnly.projectedQuarter).toBe(87.5);
    // Annual divides across all 4 applicable quarters: (0 + 87.5 + 0 + 0) / 4 = 21.875
    expect(baselineOnly.baselineAnnual).toBe(21.875);
    expect(baselineOnly.projectedAnnual).toBe(21.875);

    const withNewEntry = computeLiveKpiImpact({
      kpi,
      activeQuarterPlan: kpi.quarterPlans[1],
      quarterNumber: 2,
      quarterTarget: 100,
      annualTarget: 100,
      approvedQuarterEntries: approvedEntries,
      enteredValue: 50,
    });

    // Direct avg = (100 + 80 + 50) / 3 = 76.6667; Hybrid 50/50 with team 85 => 80.8333
    expect(withNewEntry.hasEnteredValue).toBe(true);
    expect(withNewEntry.projectedQuarter).toBeCloseTo(80.8333, 3);
    // Annual avg across 4 applicable quarters: (0 + 80.8333 + 0 + 0) / 4 => 20.2083
    expect(withNewEntry.projectedAnnual).toBeCloseTo(20.2083, 3);
  });

  it("averages direct percentage KPI entries including explicit zero", () => {
    const kpi = {
      kpiId: "kpi-pct-direct",
      unitType: "PERCENT",
      measurementUnit: "percentage",
      quarterlyAggregationMethod: "AVERAGE",
      kpiMode: "DIRECT",
      quarterPlans: [
        { kpiQuarterPlanId: "q2", quarterNumber: 2, isApplicable: true },
      ],
      quarterResults: [
        {
          quarterPlanId: "q2",
          calculationStatus: "CALCULATED",
          directActual: 90,
          finalActual: 90,
        },
      ],
    };

    const with100 = computeLiveKpiImpact({
      kpi,
      activeQuarterPlan: kpi.quarterPlans[0],
      quarterNumber: 2,
      quarterTarget: 100,
      annualTarget: 100,
      approvedQuarterEntries: [{ logbookEntryId: "e1", kpiAchievedValue: 90 }],
      enteredValue: 100,
    });
    expect(with100.projectedQuarter).toBe(95);
    expect(with100.projectedAnnual).toBe(95);

    const withZero = computeLiveKpiImpact({
      kpi,
      activeQuarterPlan: kpi.quarterPlans[0],
      quarterNumber: 2,
      quarterTarget: 100,
      annualTarget: 100,
      approvedQuarterEntries: [{ logbookEntryId: "e1", kpiAchievedValue: 90 }],
      enteredValue: 0,
    });
    expect(withZero.hasEnteredValue).toBe(true);
    expect(withZero.projectedQuarter).toBe(45);
    expect(withZero.projectedAnnual).toBe(45);
  });

  it("sums numerators against resolved basis for basis-driven percentage KPIs", () => {
    const kpi = {
      kpiId: "kpi-basis",
      unitType: "PERCENT",
      measurementUnit: "percentage",
      quarterlyAggregationMethod: "AVERAGE",
      calculationBasisSource: "DIRECT_VALUE",
      kpiMode: "DIRECT",
      quarterPlans: [
        { kpiQuarterPlanId: "q2", quarterNumber: 2, isApplicable: true },
      ],
      quarterResults: [
        {
          quarterPlanId: "q2",
          calculationStatus: "CALCULATED",
          directActual: 25,
          finalActual: 25,
        },
      ],
    };

    const result = computeLiveKpiImpact({
      kpi,
      activeQuarterPlan: kpi.quarterPlans[0],
      quarterNumber: 2,
      quarterTarget: 100,
      annualTarget: 100,
      approvedQuarterEntries: [
        { logbookEntryId: "e1", kpiActualNumeratorExact: "5", kpiAchievedValue: 5 },
      ],
      enteredValue: 25,
      enteredNumerator: 5,
      isBasisDriven: true,
      resolvedBasis: 20,
      isRateInputMode: false,
    });

    // (5 + 5) / 20 * 100 = 50%
    expect(result.projectedQuarter).toBe(50);
    expect(result.projectedAnnual).toBe(50);
  });

  it("still sums quarter and annual values for additive count KPIs", () => {
    const kpi = {
      kpiId: "kpi-sum",
      unitType: "NUMBER",
      measurementUnit: "number",
      quarterlyAggregationMethod: "SUM",
      kpiMode: "DIRECT",
      quarterPlans: [
        { kpiQuarterPlanId: "q1", quarterNumber: 1, isApplicable: true },
        { kpiQuarterPlanId: "q2", quarterNumber: 2, isApplicable: true },
      ],
      quarterResults: [
        { quarterPlanId: "q1", calculationStatus: "CALCULATED", finalActual: 3 },
        { quarterPlanId: "q2", calculationStatus: "CALCULATED", finalActual: 2 },
      ],
    };

    const result = computeLiveKpiImpact({
      kpi,
      activeQuarterPlan: kpi.quarterPlans[1],
      quarterNumber: 2,
      quarterTarget: 10,
      annualTarget: 40,
      enteredValue: 4,
    });

    expect(result.isRateKpi).toBe(false);
    expect(result.isAverageAcrossQuarters).toBe(false);
    expect(result.baselineQuarter).toBe(2);
    expect(result.projectedQuarter).toBe(6);
    expect(result.baselineAnnual).toBe(5);
    expect(result.projectedAnnual).toBe(9);
  });

  it("evaluates multi-term expression formulas like Gross Profit Margin accurately including negative margins", () => {
    const formula = {
      id: "fml-gpm",
      organizationId: "org-1",
      kpiId: "kpi-gpm",
      calculationType: "RATIO_FORMULA",
      components: [],
      multiplier: 100,
      temporalRollupMethod: "SUM_COMPONENTS_THEN_DIVIDE",
      zeroDenominatorPolicy: "BLOCK",
      resultDirection: "HIGHER_IS_BETTER",
      status: "APPROVED",
      version: 1,
      createdById: "user-1",
      createdAt: "2026-08-14T00:00:00Z",
      updatedAt: "2026-08-14T00:00:00Z",
      expressionTerms: [
        {
          id: "t1",
          position: 1,
          side: "NUMERATOR",
          operator: "ADD",
          sourceType: "METRIC",
          metricDefinitionId: "m-rev",
          factorExact: "1/1",
        },
        {
          id: "t2",
          position: 2,
          side: "NUMERATOR",
          operator: "SUBTRACT",
          sourceType: "METRIC",
          metricDefinitionId: "m-cost",
          factorExact: "1/1",
        },
        {
          id: "t3",
          position: 1,
          side: "DENOMINATOR",
          operator: "ADD",
          sourceType: "METRIC",
          metricDefinitionId: "m-rev",
          factorExact: "1/1",
        },
      ],
    } as LogbookFormulaDefinition;

    // Small Total Revenue (55.3) with larger Delivery Cost (42265) -> -76328.57%
    const negative = evaluateLogbookFormulaPreview({
      formula,
      metricValues: { "m-rev": "55.3", "m-cost": "42265" },
    });
    expect(negative).not.toBeNull();
    expect(negative!.entryRate).toBeCloseTo(-76328.5714, 3);
    expect(negative!.combinedQuarterRate).toBeCloseTo(-76328.5714, 3);

    // Combined with a prior approved entry under SUM_COMPONENTS_THEN_DIVIDE:
    // Revenue = 100000 + 55.3 = 100055.3, Cost = 20000 + 42265 = 62265 -> 37.7694%
    const combined = evaluateLogbookFormulaPreview({
      formula,
      metricValues: { "m-rev": "55.3", "m-cost": "42265" },
      approvedQuarterEntries: [
        {
          logbookEntryId: "prev-1",
          metricObservations: [
            { metricDefinitionId: "m-rev", value: "100000" },
            { metricDefinitionId: "m-cost", value: "20000" },
          ],
        },
      ],
    });
    expect(combined!.combinedQuarterRate).toBeCloseTo(37.7694, 3);
  });

  it("ignores NOT_CALCULABLE placeholder result rows when projecting the first rate entry", () => {
    const kpi = {
      kpiId: "kpi-rate-empty",
      unitType: "PERCENT",
      measurementUnit: "percentage",
      quarterlyAggregationMethod: "AVERAGE",
      kpiMode: "DIRECT",
      assigneeType: "PERSONNEL",
      quarterPlans: [
        { kpiQuarterPlanId: "q1", quarterNumber: 1, isApplicable: true },
        { kpiQuarterPlanId: "q2", quarterNumber: 2, isApplicable: true },
        { kpiQuarterPlanId: "q3", quarterNumber: 3, isApplicable: true },
        { kpiQuarterPlanId: "q4", quarterNumber: 4, isApplicable: true },
      ],
      quarterResults: [
        { quarterPlanId: "q1", calculationStatus: "CALCULATED", directActual: 100, finalActual: 100 },
        { quarterPlanId: "q2", calculationStatus: "NOT_CALCULABLE", directActual: 0, finalActual: 0 },
      ],
    };

    const result = computeLiveKpiImpact({
      kpi,
      activeQuarterPlan: kpi.quarterPlans[1],
      quarterNumber: 2,
      quarterTarget: 100,
      annualTarget: 100,
      approvedQuarterEntries: [],
      enteredValue: 100,
    });

    expect(result.baselineQuarter).toBe(0);
    expect(result.projectedQuarter).toBe(100);
    expect(result.projectedAnnual).toBe(50);
  });
});
