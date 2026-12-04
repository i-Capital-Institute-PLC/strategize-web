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
});
