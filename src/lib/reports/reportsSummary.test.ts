import { describe, expect, it } from "vitest";
import { summarizeReportsTeamPerformance } from "./reportsSummary";

describe("summarizeReportsTeamPerformance", () => {
  it("counts active employees separately from rankable individual-KPI staff and excludes DISABLED/DELETED rows", () => {
    const metrics = summarizeReportsTeamPerformance([
      {
        employeeId: "emp-1",
        employee: { status: "ACTIVE" },
        rating: "Below Expectations",
        breakdown: {
          kpiScore: { scope: "INDIVIDUAL", isAvailable: true, percentageAchieved: 20 },
          competencyScore: { isAvailable: true, percentageAchieved: 0 },
          activityScore: { isAvailable: true, percentageAchieved: 50 },
        },
      },
      {
        employeeId: "emp-2",
        employee: { status: "ACTIVE" },
        rating: "Below Expectations",
        breakdown: {
          kpiScore: { scope: "DEPARTMENT", isAvailable: true, percentageAchieved: 60 },
          competencyScore: { isAvailable: false, percentageAchieved: 0 },
          activityScore: { isAvailable: true, percentageAchieved: 80 },
        },
      },
      {
        employeeId: "emp-3",
        employee: { status: "ACTIVE" },
        rating: "Below Expectations",
        breakdown: {
          kpiScore: { scope: "INDIVIDUAL", isAvailable: false, percentageAchieved: 0 },
        },
      },
      {
        employeeId: "emp-4",
        employee: { status: "DISABLED" },
        rating: "Below Expectations",
        breakdown: {
          kpiScore: { scope: "INDIVIDUAL", isAvailable: true, percentageAchieved: 10 },
        },
      },
      {
        employeeId: "emp-5",
        employee: { status: "DELETED" },
        rating: "Below Expectations",
        breakdown: {
          kpiScore: { scope: "INDIVIDUAL", isAvailable: true, percentageAchieved: 90 },
        },
      },
    ]);

    expect(metrics.activeEmployeesCount).toBe(3);
    expect(metrics.evaluatedEmployeesCount).toBe(1);
    expect(metrics.ratingDistribution).toEqual({ "Below Expectations": 1 });
    expect(metrics.avgKPI).toBe(20);
    expect(metrics.avgCompetency).toBe(0);
    expect(metrics.avgActivity).toBe(50);
  });
});
