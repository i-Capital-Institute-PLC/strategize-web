import { describe, expect, it } from "vitest";
import type { Kpi } from "@/types/graphql";
import { getWeightAllocationForObjective } from "./kpiWeightScope";

const kpi = (id: string, weight: number, status: string, objectiveId = "o1") =>
  ({ kpiId: id, weight, status, objective: { objectiveId } }) as unknown as Kpi;

describe("getWeightAllocationForObjective", () => {
  const kpis = [
    kpi("a", 40, "APPROVED"),
    kpi("b", 30, "REJECTED"),
    kpi("c", 10, "PENDING_APPROVAL"),
    kpi("x", 50, "APPROVED", "other"),
  ];

  it("keeps a rejected KPI's weight in the 100% budget", () => {
    const result = getWeightAllocationForObjective("o1", kpis);
    expect(result.used).toBe(80);
    expect(result.remaining).toBe(20);
  });

  it("reports the approved weights separately", () => {
    expect(getWeightAllocationForObjective("o1", kpis).approved).toBe(40);
  });

  it("excludes the KPI being edited and other objectives", () => {
    const result = getWeightAllocationForObjective("o1", kpis, 5, "b");
    expect(result.used).toBe(50);
    expect(result.total).toBe(55);
  });
});
