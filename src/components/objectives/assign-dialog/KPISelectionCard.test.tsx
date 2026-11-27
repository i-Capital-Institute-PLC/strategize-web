import React, { useEffect } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  AssignmentProvider,
  useAssignmentContext,
} from "@/context/AssignmentContext";
import type { Kpi, Objective } from "@/types/graphql";
import { KPISelectionCard } from "./KPISelectionCard";
import { TargetAssignmentCard } from "./TargetAssignmentCard";

const objective = {
  objectiveId: "b31fc290-ad5c-44af-9dae-720249ef3d13",
  title: "Revenue Growth",
  type: "CORPORATE",
  level: "CORPORATE",
  status: "APPROVED",
} as unknown as Objective;

const revenueKpi = {
  kpiId: "kpi-rev",
  organizationId: "org-1",
  name: "Total Revenue Achievement",
  baseline: 0,
  weight: 50,
  unitType: "CURRENCY",
  status: "APPROVED",
  kpiMode: "AGGREGATED",
  aggregationMethod: "SUM",
  calculationBasisSource: "NONE",
  targetValue: 283695000,
  targets: [{ timeline: "2026/27", target: 283695000 }],
} as unknown as Kpi;

describe("Assign dialog remaining target visibility", () => {
  afterEach(() => {
    cleanup();
  });

  it("shows total target, already assigned target, and remaining target in KPISelectionCard before selecting assignees", () => {
    render(
      <AssignmentProvider
        objective={objective}
        kpis={[revenueKpi]}
        existingAllocations={{
          "kpi-rev": {
            totalTarget: 150000000,
            totalBasis: 0,
            allocations: [
              {
                assigneeId: "div-1",
                assigneeType: "DIVISION",
                assigneeName: "Operations",
                targetValue: 150000000,
              },
            ],
          },
        }}
      >
        <KPISelectionCard />
      </AssignmentProvider>,
    );

    expect(screen.getByText(/Remaining: 133,695,000 ETB/)).toBeTruthy();
    expect(screen.getByText(/283,695,000 ETB/)).toBeTruthy();
    expect(screen.getByText(/150,000,000 ETB/)).toBeTruthy();
  });

  it("shows already assigned and remaining target in TargetAssignmentCard and splits only the remaining amount", () => {
    render(
      <AssignmentProvider
        objective={objective}
        kpis={[revenueKpi]}
        existingAllocations={{
          "kpi-rev": {
            totalTarget: 150000000,
            totalBasis: 0,
            allocations: [
              {
                assigneeId: "div-1",
                assigneeType: "DIVISION",
                assigneeName: "Operations",
                targetValue: 150000000,
              },
            ],
          },
        }}
      >
        <StagedTargetHarness />
      </AssignmentProvider>,
    );

    expect(
      screen.getByText(/Already Assigned \(other\): 150,000,000 ETB/),
    ).toBeTruthy();
    expect(
      screen.getByText(/Remaining Available: 133,695,000 ETB/),
    ).toBeTruthy();

    fireEvent.click(screen.getByText("Auto Split Remaining"));

    const input = screen.getByPlaceholderText("0") as HTMLInputElement;
    expect(input.value).toBe("133,695,000");
    expect(
      screen.getByText(/Target allocation matches parent goal \(283,695,000 ETB\)\./),
    ).toBeTruthy();
  });
});

function StagedTargetHarness() {
  const { addAssignment, assignments } = useAssignmentContext();
  useEffect(() => {
    if (assignments.length === 0) {
      addAssignment({
        assigneeId: "div-2",
        assigneeType: "DIVISION",
        assigneeName: "Digital and AI Solution",
        kpis: ["kpi-rev"],
      });
    }
  }, [addAssignment, assignments.length]);

  return <TargetAssignmentCard />;
}
