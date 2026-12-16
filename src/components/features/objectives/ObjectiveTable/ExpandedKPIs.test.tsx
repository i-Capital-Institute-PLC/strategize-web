import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ExpandedKPIs from "./ExpandedKPIs";
import type { Kpi, Objective } from "@/types/graphql";

vi.mock("../KPIList", () => ({
  default: ({
    kpis,
    onEdit,
  }: {
    kpis: Kpi[];
    onEdit: (kpiId: string) => void;
  }) => (
    <div>
      {kpis.map((kpi) => (
        <button
          key={kpi.kpiId}
          type="button"
          onClick={() => onEdit(kpi.kpiId)}
        >
          Edit {kpi.name}
        </button>
      ))}
    </div>
  ),
}));

vi.mock("@/components/objectives/UpdateKPIForm", () => ({
  default: ({
    kpiId,
    existingKPIs,
    onSuccess,
    onCancel,
  }: {
    kpiId: string;
    existingKPIs?: Kpi[];
    onSuccess?: () => void;
    onCancel: () => void;
  }) => (
    <div data-testid="mock-update-kpi-form">
      <span>Editing:{kpiId}</span>
      <span>ExistingCount:{existingKPIs?.length ?? 0}</span>
      <button type="button" onClick={() => onSuccess?.()}>
        Save KPI
      </button>
      <button type="button" onClick={onCancel}>
        Close Form
      </button>
    </div>
  ),
}));

afterEach(() => {
  cleanup();
});

const sampleObjective = {
  objectiveId: "obj-1",
  title: "Research & Advisory Objective",
  type: "PERSONNEL",
  status: "NOT_SUBMITTED",
} as unknown as Objective;

const sampleKpis = [
  {
    kpiId: "kpi-rejected-1",
    name: "Percentage of prepared technical proposals qualifying for financial opening",
    status: "REJECTED",
    weight: 8,
  },
  {
    kpiId: "kpi-approved-1",
    name: "Existing Approved KPI",
    status: "APPROVED",
    weight: 10,
  },
] as unknown as Kpi[];

describe("ExpandedKPIs", () => {
  it("opens UpdateKPIForm in a dialog when editing a KPI from expanded rows", async () => {
    const onRefresh = vi.fn().mockResolvedValue(undefined);

    render(
      <table>
        <tbody>
          <ExpandedKPIs
            objective={sampleObjective}
            objectiveKPIs={sampleKpis}
            totalColumnCount={8}
            showReasonColumn={true}
            allKpis={sampleKpis}
            onRefresh={onRefresh}
          />
        </tbody>
      </table>,
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Edit Percentage of prepared technical proposals qualifying for financial opening",
      }),
    );

    const form = await screen.findByTestId("mock-update-kpi-form");
    expect(form.textContent).toContain("Editing:kpi-rejected-1");
    expect(form.textContent).toContain("ExistingCount:1");

    fireEvent.click(screen.getByRole("button", { name: "Save KPI" }));

    await waitFor(() => {
      expect(onRefresh).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByTestId("mock-update-kpi-form")).toBeNull();
  });

  it("does not open UpdateKPIForm when readOnly is true", () => {
    render(
      <table>
        <tbody>
          <ExpandedKPIs
            objective={sampleObjective}
            objectiveKPIs={sampleKpis}
            totalColumnCount={8}
            showReasonColumn={true}
            allKpis={sampleKpis}
            readOnly={true}
          />
        </tbody>
      </table>,
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Edit Percentage of prepared technical proposals qualifying for financial opening",
      }),
    );

    expect(screen.queryByTestId("mock-update-kpi-form")).toBeNull();
  });
});
