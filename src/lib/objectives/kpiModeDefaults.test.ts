import { describe, expect, it } from "vitest";
import {
  getDefaultKpiMode,
  isPersonnelKpi,
  isPersonnelObjective,
  normalizeAggregationMethodForMode,
  resolveEffectiveKpiMode,
} from "./kpiModeDefaults";

describe("kpiModeDefaults", () => {
  it("detects PERSONNEL objectives from assigneeType or type", () => {
    expect(isPersonnelObjective({ type: "PERSONNEL" })).toBe(true);
    expect(isPersonnelObjective({ assigneeType: "personnel" })).toBe(true);
    expect(
      isPersonnelObjective({ type: "DEPARTMENT", assigneeType: "DEPARTMENT" }),
    ).toBe(false);
    expect(isPersonnelObjective(null)).toBe(false);
  });

  it("detects PERSONNEL KPIs from KPI assigneeType, objectiveOverride, or kpi.objective", () => {
    expect(isPersonnelKpi({ assigneeType: "PERSONNEL" })).toBe(true);
    expect(
      isPersonnelKpi(
        { assigneeType: null, objective: null },
        { type: "PERSONNEL", assigneeType: "PERSONNEL" },
      ),
    ).toBe(true);
    expect(
      isPersonnelKpi({
        assigneeType: null,
        objective: { type: "PERSONNEL" },
      }),
    ).toBe(true);
    expect(
      isPersonnelKpi({
        assigneeType: "DEPARTMENT",
        objective: { type: "DEPARTMENT" },
      }),
    ).toBe(false);
  });

  it("defaults PERSONNEL and SUPPORT KPIs to DIRECT and non-support unit KPIs to AGGREGATED", () => {
    expect(getDefaultKpiMode({ isPersonnel: true })).toBe("DIRECT");
    expect(getDefaultKpiMode({ isSupport: true })).toBe("DIRECT");
    expect(getDefaultKpiMode({ isSupport: false, isPersonnel: false })).toBe(
      "AGGREGATED",
    );
  });

  it("forces PERSONNEL KPIs to DIRECT even when stale AGGREGATED or HYBRID mode is stored", () => {
    expect(
      resolveEffectiveKpiMode({ kpiMode: "AGGREGATED", isPersonnel: true }),
    ).toBe("DIRECT");
    expect(
      resolveEffectiveKpiMode({ kpiMode: "HYBRID", isPersonnel: true }),
    ).toBe("DIRECT");
    expect(
      resolveEffectiveKpiMode({ kpiMode: "AGGREGATED", isPersonnel: false }),
    ).toBe("AGGREGATED");
    expect(
      resolveEffectiveKpiMode({ kpiMode: undefined, isSupport: true }),
    ).toBe("DIRECT");
  });

  it("replaces SIMPLE_AVERAGE when effective mode is non-AGGREGATED", () => {
    expect(
      normalizeAggregationMethodForMode({
        method: "SIMPLE_AVERAGE",
        kpiMode: "DIRECT",
        calculationBasisSource: "NONE",
      }),
    ).toBe("SUM");
    expect(
      normalizeAggregationMethodForMode({
        method: "SIMPLE_AVERAGE",
        kpiMode: "DIRECT",
        calculationBasisSource: "DIRECT_VALUE",
      }),
    ).toBe("DENOMINATOR_WEIGHTED_AVERAGE");
    expect(
      normalizeAggregationMethodForMode({
        method: "SIMPLE_AVERAGE",
        kpiMode: "AGGREGATED",
        calculationBasisSource: "NONE",
      }),
    ).toBe("SIMPLE_AVERAGE");
    expect(
      normalizeAggregationMethodForMode({
        method: "DENOMINATOR_WEIGHTED_AVERAGE",
        kpiMode: "DIRECT",
        calculationBasisSource: "NONE",
        hasWeightingBasisKpi: false,
      }),
    ).toBe("SUM");
    expect(
      normalizeAggregationMethodForMode({
        method: "DENOMINATOR_WEIGHTED_AVERAGE",
        kpiMode: "AGGREGATED",
        calculationBasisSource: "NONE",
        hasWeightingBasisKpi: false,
      }),
    ).toBe("DENOMINATOR_WEIGHTED_AVERAGE");
  });
});
