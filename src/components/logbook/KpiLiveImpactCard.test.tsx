import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { KpiLiveImpactCard } from "./KpiLiveImpactCard";

afterEach(() => {
  cleanup();
});

describe("KpiLiveImpactCard", () => {
  it("shows averaged percentage progress without triggering false target-exceeded warnings", () => {
    render(
      <KpiLiveImpactCard
        kpiName="Knowledge Product Completion Rate"
        quarterNumber={2}
        quarterTarget={100}
        annualTarget={100}
        unitType="PERCENT"
        measurementUnit="percentage"
        impact={{
          isRateKpi: true,
          isAverageAcrossQuarters: true,
          baselineQuarter: 87.5,
          projectedQuarter: 80.83,
          baselineAnnual: 87.5,
          projectedAnnual: 80.83,
          hasEnteredValue: true,
        }}
      />,
    );

    expect(screen.getByText(/Quarter Average:/i)).toBeTruthy();
    expect(screen.getByText(/Annual Average:/i)).toBeTruthy();
    expect(screen.getAllByText("-6.7% Live Impact")).toHaveLength(2);
    expect(screen.queryByText(/Quarterly Target Exceeded/i)).toBeNull();
  });

  it("displays the full quarterly quota schedule inside the zero-target banner", () => {
    render(
      <KpiLiveImpactCard
        kpiName="No. of Transaction Advisory Projects Managed and closed"
        quarterNumber={2}
        quarterTarget={0}
        annualTarget={5}
        quarterTargets={[
          { quarterNumber: 1, target: 0 },
          { quarterNumber: 2, target: 0 },
          { quarterNumber: 3, target: 2 },
          { quarterNumber: 4, target: 3 },
        ]}
        unitType="NUMBER"
        measurementUnit="NUMBER"
      />,
    );

    expect(
      screen.getByText(/No planned target this quarter \(0 target\)/i),
    ).toBeTruthy();
    expect(screen.getByText(/Planned quotas:/i)).toBeTruthy();
    expect(screen.getByText(/Q1:\s*0/i)).toBeTruthy();
    expect(screen.getByText(/Q2:\s*0/i)).toBeTruthy();
    expect(screen.getByText(/Q3:\s*2/i)).toBeTruthy();
    expect(screen.getByText(/Q4:\s*3/i)).toBeTruthy();
  });

  it("shows negative KPI warning when subtraction formula produces a negative result", () => {
    render(
      <KpiLiveImpactCard
        kpiName="CRS Gross profit Margin"
        quarterNumber={1}
        quarterTarget={75}
        annualTarget={75}
        unitType="PERCENT"
        measurementUnit="percentage"
        impact={{
          isRateKpi: true,
          isAverageAcrossQuarters: true,
          baselineQuarter: 0,
          projectedQuarter: -76328.5714,
          baselineAnnual: 0,
          projectedAnnual: -19082.14,
          hasEnteredValue: true,
        }}
      />,
    );

    expect(
      screen.getByText(/Negative KPI Result \(-101771\.4% Achievement\)/i),
    ).toBeTruthy();
    expect(screen.getByText(/-76328\.57%/i)).toBeTruthy();
  });
});
