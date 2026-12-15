import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LogbookContributionCell } from "./LogbookContributionCell";

afterEach(cleanup);

describe("LogbookContributionCell", () => {
  it("renders calculated formula contribution % and actual vs target instead of a dash", () => {
    render(
      <LogbookContributionCell
        entry={{
          logbookEntryId: "entry-1",
          kpiCompletionPercent: 33.34,
          kpiActualRateExact: "11.11",
          kpiTargetValue: 33.33,
          linkedKpi: {
            kpiId: "kpi-1",
            name: "Proposal Win Rate",
            measurementUnit: "%",
          },
        }}
      />,
    );

    expect(screen.getByText("33.34%")).toBeTruthy();
    expect(screen.getByText("11.11% / 33.33%")).toBeTruthy();
  });

  it("renders 0% instead of falling back to a dash", () => {
    render(
      <LogbookContributionCell
        entry={{
          logbookEntryId: "entry-zero",
          kpiCompletionPercent: 0,
          kpiAchievedValue: 0,
          kpiTargetValue: 100,
          linkedKpi: {
            kpiId: "kpi-1",
            name: "Completion Rate",
            measurementUnit: "%",
          },
        }}
      />,
    );

    expect(screen.getByText("0%")).toBeTruthy();
    expect(screen.queryByText("—")).toBeNull();
  });

  it("falls back to actual value or metric observations when completion % is unavailable", () => {
    const { rerender } = render(
      <LogbookContributionCell
        entry={{
          logbookEntryId: "entry-actual",
          kpiAchievedValue: 2,
          kpiTargetValue: 0,
          linkedKpi: {
            kpiId: "kpi-2",
            name: "Projects",
            unitType: "NUMBER",
          },
        }}
      />,
    );
    expect(screen.getByText("2 NUMBER / 0 NUMBER")).toBeTruthy();

    rerender(
      <LogbookContributionCell
        entry={{
          logbookEntryId: "entry-obs",
          metricObservations: [
            {
              id: "obs-1",
              metricDefinitionId: "m-1",
              value: "1",
              metricDefinition: { id: "m-1", code: "WON", name: "Proposals Won" },
            },
          ],
        }}
      />,
    );
    expect(screen.getByText("Proposals Won: 1")).toBeTruthy();
  });

  it("renders a dash only when no KPI contribution or metric exists", () => {
    render(<LogbookContributionCell entry={{ logbookEntryId: "entry-empty" }} />);
    expect(screen.getByText("—")).toBeTruthy();
  });
});
