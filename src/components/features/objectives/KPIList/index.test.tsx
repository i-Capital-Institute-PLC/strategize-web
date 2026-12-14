import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import KPIList from "./index";
import type { Kpi } from "@/types/graphql";

vi.mock("@/hooks/objectives/useKPIsOrder", () => ({
  useKPIsOrder: () => ({
    saveOrder: vi.fn(),
  }),
}));

vi.mock("@/hooks/permissions/usePermissions", () => ({
  usePermissions: () => ({
    can: () => true,
    guards: {
      isSuperAdmin: false,
      isAdmin: false,
      isSMEAL: false,
      isDirector: true,
      isManager: false,
    },
  }),
}));

vi.mock("./KPIActions", () => ({
  default: ({ kpi }: { kpi: Kpi }) => (
    <button type="button">Menu {kpi.kpiId}</button>
  ),
}));

afterEach(() => {
  cleanup();
});

const sampleKpi = {
  kpiId: "kpi-1",
  name: "DAS Client Satisfaction Score",
  baseline: 100,
  unitType: "PERCENT",
  weight: 5,
  kpiMode: "HYBRID",
  managerRetentionPercent: 20,
  status: "APPROVED",
  objective: {
    objectiveId: "obj-1",
    type: "DEPARTMENT",
  },
  parent: {
    kpiId: "parent-1",
    name: "Client Support",
  },
  targets: [],
} as unknown as Kpi;

describe("KPIList horizontal layout and scroll controls", () => {
  it("uses a single table scroll container and renders compact wrapped KPI columns", () => {
    const { container } = render(
      <KPIList
        kpis={[sampleKpi]}
        onEdit={vi.fn()}
        onRefresh={vi.fn()}
      />,
    );

    const scrollContainers = container.querySelectorAll('[data-slot="table-container"]');
    expect(scrollContainers).toHaveLength(1);
    expect(container.firstElementChild?.className).not.toContain("overflow-x-auto");
    expect(screen.getByText("Client Support")).toBeTruthy();
    expect(screen.getByText("DAS Client Satisfaction Score")).toBeTruthy();
    expect(screen.getByText("Menu kpi-1")).toBeTruthy();
  });

  it("shows top horizontal scroll buttons when table overflows and scrolls smoothly", () => {
    const { container } = render(
      <KPIList
        kpis={[sampleKpi]}
        onEdit={vi.fn()}
        onRefresh={vi.fn()}
      />,
    );

    const tableContainer = container.querySelector(
      '[data-slot="table-container"]',
    ) as HTMLDivElement;
    const scrollByMock = vi.fn();
    tableContainer.scrollBy = scrollByMock;

    Object.defineProperty(tableContainer, "scrollWidth", {
      configurable: true,
      value: 1200,
    });
    Object.defineProperty(tableContainer, "clientWidth", {
      configurable: true,
      value: 800,
    });
    Object.defineProperty(tableContainer, "scrollLeft", {
      configurable: true,
      writable: true,
      value: 0,
    });

    fireEvent.scroll(tableContainer);

    const rightBtn = screen.getByRole("button", { name: "Scroll KPI table right" });
    const leftBtn = screen.getByRole("button", { name: "Scroll KPI table left" });
    expect((leftBtn as HTMLButtonElement).disabled).toBe(true);
    expect((rightBtn as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(rightBtn);
    expect(scrollByMock).toHaveBeenCalledWith({ left: 260, behavior: "smooth" });
  });
});
