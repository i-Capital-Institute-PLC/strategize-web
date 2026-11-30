import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ObjectiveTable from "./index";
import type { Kpi, Objective } from "@/types/graphql";

vi.mock("@/stores", () => ({
  useAuthStore: (selector: (s: { user: { role: string } }) => unknown) =>
    selector({ user: { role: "MANAGER" } }),
}));

vi.mock("@/hooks/objectives/useObjectivesOrder", () => ({
  useObjectivesOrder: () => ({
    saveOrder: vi.fn(),
    isSaving: false,
  }),
}));

vi.mock("./ObjectiveTableRow", () => ({
  default: ({ objective }: { objective: Objective }) => (
    <tr data-testid={`objective-row-${objective.objectiveId}`}>
      <td>{objective.title}</td>
    </tr>
  ),
}));

vi.mock("./ExpandedKPIs", () => ({
  default: () => <tr data-testid="expanded-kpis" />,
}));

const sampleObjectives = [
  {
    objectiveId: "obj-1",
    title: "Objective One",
    type: "PERSONNEL",
    assigneeType: "PERSONNEL",
    assigneeId: "emp-1",
    status: "APPROVED",
    createdAt: "2026-07-01T00:00:00.000Z",
    kpis: [],
  },
  {
    objectiveId: "obj-2",
    title: "Objective Two",
    type: "PERSONNEL",
    assigneeType: "PERSONNEL",
    assigneeId: "emp-2",
    status: "APPROVED",
    createdAt: "2026-07-02T00:00:00.000Z",
    kpis: [],
  },
] as unknown as Objective[];

const sampleKpis = [
  {
    kpiId: "kpi-1",
    name: "KPI 1",
    weight: 40,
    status: "APPROVED",
    objective: { objectiveId: "obj-1" },
  },
  {
    kpiId: "kpi-2",
    name: "KPI 2",
    weight: 60,
    status: "APPROVED",
    objective: { objectiveId: "obj-2" },
  },
] as unknown as Kpi[];

afterEach(() => {
  cleanup();
});

describe("ObjectiveTable", () => {
  it("preserves hook order when transitioning between loading, empty, error, and populated states", () => {
    const baseProps = {
      kpis: sampleKpis,
      selected: [],
      expanded: null,
      onSelect: vi.fn(),
      onExpand: vi.fn(),
      onObjectiveClick: vi.fn(),
      groupBy: "personnel" as const,
      unitNames: { "emp-1": "Alice", "emp-2": "Bob" },
    };

    const { rerender } = render(
      <ObjectiveTable {...baseProps} objectives={[]} loading={true} />,
    );
    expect(screen.getByText("Loading objectives...")).toBeTruthy();

    rerender(
      <ObjectiveTable
        {...baseProps}
        objectives={sampleObjectives}
        loading={false}
      />,
    );
    expect(screen.getByTestId("objective-row-obj-1")).toBeTruthy();
    expect(screen.getByText("Max Employee KPI Weight")).toBeTruthy();
    expect(screen.getByText("60.00%")).toBeTruthy();

    rerender(
      <ObjectiveTable {...baseProps} objectives={[]} loading={false} />,
    );
    expect(screen.getByText("No objectives found.")).toBeTruthy();

    rerender(
      <ObjectiveTable
        {...baseProps}
        objectives={[]}
        loading={false}
        error="Temporary failure"
      />,
    );
    expect(screen.getByText("Error loading objectives: Temporary failure")).toBeTruthy();

    rerender(
      <ObjectiveTable
        {...baseProps}
        objectives={sampleObjectives}
        loading={false}
      />,
    );
    expect(screen.getByTestId("objective-row-obj-2")).toBeTruthy();
  });
});
