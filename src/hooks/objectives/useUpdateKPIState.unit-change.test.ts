import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { validateTargetsForUnit } from "@/lib/objectives/kpiUnitChange";

const { kpiRef, updateKpi, client } = vi.hoisted(() => ({
  kpiRef: { current: null as unknown },
  updateKpi: vi.fn(),
  client: {
    refetchQueries: vi.fn().mockResolvedValue(undefined),
    cache: { evict: vi.fn(), gc: vi.fn() },
  },
}));

vi.mock("@apollo/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@apollo/client")>()),
  useApolloClient: () => client,
}));
vi.mock("@/hooks/objectives/useKPIs", () => ({
  useKPI: (variables: { kpiId: string }) => ({
    kpi: variables.kpiId === "kpi-1" ? kpiRef.current : undefined,
    loading: false,
    error: undefined,
    refetch: vi.fn(),
  }),
}));
vi.mock("@/hooks/objectives/useKPIMutations", () => ({
  useKPIMutations: () => ({ updateKpi }),
}));
vi.mock("@/hooks/auth/useAuth", () => ({
  useAuth: () => ({ user: { employeeId: "manager", role: "MANAGER" } }),
}));
vi.mock("sonner", () => ({ toast: { warning: vi.fn(), error: vi.fn() } }));
vi.mock("@/stores", () => ({
  useStrategicPeriodStore: (selector: (s: unknown) => unknown) =>
    selector({
      selectedPeriod: {
        startDate: "2026-01-01",
        endDate: "2026-12-31",
      },
      annualTimeline: "2026",
    }),
}));

import { useUpdateKPIState } from "./useUpdateKPIState";

const numberKpi = () => ({
  kpiId: "kpi-1",
  name: "x",
  weight: 10,
  baseline: 0,
  status: "DRAFT",
  unitType: "NUMBER",
  measurementUnit: "NUMBER",
  quarterlyAggregationMethod: "SUM",
  kpiMode: "AGGREGATED",
  calculationBasisSource: "NONE",
  aggregationMethod: "SUM",
  carryPolicy: "ADDITIVE",
  objective: {
    type: "DEPARTMENT",
    strategicPeriod: { startDate: "2026-01-01", endDate: "2026-12-31" },
  },
  targets: [
    { timeline: "2026-Q1", target: 12 },
    { timeline: "2026-Q2", target: 12 },
    { timeline: "2026-Q3", target: 13 },
    { timeline: "2026-Q4", target: 13 },
  ],
});

describe("KPI edit form unit change", () => {
  beforeEach(() => {
    kpiRef.current = numberKpi();
    updateKpi.mockReset();
  });

  it("resets the target inputs when the unit changes and follows the selected unit", () => {
    const { result } = renderHook(() => useUpdateKPIState({ kpiId: "kpi-1" }));
    const key = result.current.strategicTimeline;
    expect(result.current.unitChanged).toBe(false);
    expect(result.current.yearlyQuarters[key]?.q1).toBe("12");

    act(() => result.current.updateField("unitType", "PERCENT"));
    expect(result.current.formData.unitType).toBe("PERCENT");
    expect(result.current.unitChanged).toBe(true);
    expect(result.current.yearlyQuarters[key]).toMatchObject({
      q1: "0",
      q2: "0",
      q3: "0",
      q4: "0",
    });
    expect(result.current.formData.quarterlyAggregationMethod).toBe("AVERAGE");
    expect(result.current.assignedAnnualTarget).toBeNull();

    // the input is editable again for the new unit
    act(() =>
      result.current.setYearlyQuarters((prev) => ({
        ...prev,
        [key]: { ...prev[key], q1: "80", q2: "80", q3: "80", q4: "80" },
      })),
    );
    expect(result.current.yearlyQuarters[key]?.q1).toBe("80");
  });

  it("restores the saved targets when switching back to the original unit", () => {
    const { result } = renderHook(() => useUpdateKPIState({ kpiId: "kpi-1" }));
    const key = result.current.strategicTimeline;

    act(() => result.current.updateField("unitType", "PERCENT"));
    act(() => result.current.updateField("unitType", "NUMBER"));

    expect(result.current.unitChanged).toBe(false);
    expect(result.current.formData.unitType).toBe("NUMBER");
    expect(result.current.formData.quarterlyAggregationMethod).toBe("SUM");
    expect(result.current.yearlyQuarters[key]?.q1).toBe("12");
  });

  it("blocks saving a unit change without a new target", async () => {
    const { result } = renderHook(() => useUpdateKPIState({ kpiId: "kpi-1" }));
    act(() => result.current.updateField("unitType", "PERCENT"));
    await expect(result.current.handleSubmit()).rejects.toThrow(
      /new target/i,
    );
    expect(updateKpi).not.toHaveBeenCalled();
  });

  it("rejects a percentage target above 100 and sends the new unit with a valid one", async () => {
    updateKpi.mockResolvedValue({ kpiMode: "AGGREGATED", cascadedChildCount: 0 });
    const { result } = renderHook(() => useUpdateKPIState({ kpiId: "kpi-1" }));
    const key = result.current.strategicTimeline;
    act(() => result.current.updateField("unitType", "PERCENT"));

    act(() =>
      result.current.setYearlyQuarters((prev) => ({
        ...prev,
        [key]: { ...prev[key], q1: "150", q2: "150", q3: "150", q4: "150" },
      })),
    );
    await expect(result.current.handleSubmit()).rejects.toThrow(/exceed 100/);

    act(() =>
      result.current.setYearlyQuarters((prev) => ({
        ...prev,
        [key]: { ...prev[key], q1: "80", q2: "80", q3: "80", q4: "80" },
      })),
    );
    await act(async () => {
      await result.current.handleSubmit();
    });
    const input = updateKpi.mock.calls[0][0].input;
    expect(input.unitType).toBe("PERCENT");
    expect(input.targetValue).toBe(80);
    expect(input.targets.map((t: { target: number }) => t.target)).toEqual([
      80, 80, 80, 80,
    ]);
    expect(client.cache.evict).toHaveBeenCalled();
  });

  it("allows updating annualTarget and quarterly sum on a standalone KPI even when assignedTargetValue mirrors the old target", async () => {
    updateKpi.mockResolvedValue({ kpiMode: "DIRECT", cascadedChildCount: 0 });
    kpiRef.current = {
      ...numberKpi(),
      kpiMode: "DIRECT",
      parent: null,
      assignedTargetValue: 4,
      targetValue: 4,
      objective: {
        type: "PERSONNEL",
        strategicPeriod: { startDate: "2026-01-01", endDate: "2026-12-31" },
      },
      targets: [
        { timeline: "2026-Q1", target: 0 },
        { timeline: "2026-Q2", target: 0 },
        { timeline: "2026-Q3", target: 2 },
        { timeline: "2026-Q4", target: 2 },
      ],
    };

    const { result } = renderHook(() => useUpdateKPIState({ kpiId: "kpi-1" }));
    const key = result.current.strategicTimeline;

    act(() => {
      result.current.handleAnnualTargetChange("6");
      result.current.setYearlyQuarters((prev) => ({
        ...prev,
        [key]: { ...prev[key], q1: "0", q2: "0", q3: "3", q4: "3" },
      }));
    });

    await act(async () => {
      await result.current.handleSubmit();
    });

    const input = updateKpi.mock.calls[0][0].input;
    expect(input.targetValue).toBe(6);
    expect(input.targets.map((t: { target: number }) => t.target)).toEqual([
      0, 0, 3, 3,
    ]);
  });

  it("still enforces assignedTargetValue on cascaded KPIs with a parent", async () => {
    kpiRef.current = {
      ...numberKpi(),
      kpiMode: "DIRECT",
      parent: { kpiId: "parent-1" },
      assignedTargetValue: 4,
      targetValue: 4,
      targets: [
        { timeline: "2026-Q1", target: 0 },
        { timeline: "2026-Q2", target: 0 },
        { timeline: "2026-Q3", target: 2 },
        { timeline: "2026-Q4", target: 2 },
      ],
    };

    const { result } = renderHook(() => useUpdateKPIState({ kpiId: "kpi-1" }));
    const key = result.current.strategicTimeline;

    act(() => {
      result.current.handleAnnualTargetChange("6");
      result.current.setYearlyQuarters((prev) => ({
        ...prev,
        [key]: { ...prev[key], q1: "0", q2: "0", q3: "3", q4: "3" },
      }));
    });

    await expect(result.current.handleSubmit()).rejects.toThrow(
      /Quarterly sum \(6\.00\) must match the annual target \(4\)/,
    );
    expect(updateKpi).not.toHaveBeenCalled();
  });
});

describe("validateTargetsForUnit", () => {
  it("applies percentage rules only to percentage units", () => {
    expect(validateTargetsForUnit("PERCENT", [80])).toBeNull();
    expect(validateTargetsForUnit("PERCENT", [150])).toMatch(/exceed 100/);
    expect(validateTargetsForUnit("NUMBER", [150])).toBeNull();
    expect(validateTargetsForUnit("NUMBER", [0, 0])).toMatch(/new target/);
    expect(validateTargetsForUnit("NUMBER", [-1])).toMatch(/non-negative/);
  });
});
