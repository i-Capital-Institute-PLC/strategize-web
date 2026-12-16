import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import KPIActions from "./KPIActions";
import type { Kpi } from "@/types/graphql";

const { roleRef, userRef } = vi.hoisted(() => ({
  roleRef: { current: "SUPER_ADMIN" as string },
  userRef: { current: { employeeId: "super-admin-1", role: "SUPER_ADMIN" } },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/hooks/permissions/usePermissions", () => ({
  default: () => ({
    role: roleRef.current,
    scope: {
      managedDivisionIds: [],
      divisionIds: [],
      managedDepartmentIds: [],
      departmentIds: [],
    },
  }),
}));

vi.mock("@/stores", () => ({
  useAuthStore: (selector: (s: { user: typeof userRef.current }) => unknown) =>
    selector({ user: userRef.current }),
}));

vi.mock("@/components/objectives/DeleteKpiDialog", () => ({
  default: () => null,
}));
vi.mock("@/components/submissions/SubmitDialog", () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/objectives/AssignKPIDialog", () => ({
  default: () => null,
}));

vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuSeparator: () => <hr />,
  DropdownMenuItem: ({
    children,
    disabled,
    onClick,
  }: {
    children: React.ReactNode;
    disabled?: boolean;
    onClick?: () => void;
  }) => (
    <button type="button" disabled={disabled} onClick={onClick}>
      {children}
    </button>
  ),
}));

afterEach(() => {
  cleanup();
});

const cascadedDivisionKpi = {
  kpiId: "kpi-amare",
  name: "Proposal Win Rate",
  status: "NOT_SUBMITTED",
  kpiMode: "HYBRID",
  assigneeType: "DIVISION",
  assigneeId: "div-institute",
  assignerId: "super-admin-1",
  parent: { kpiId: "kpi-corp" },
  objective: {
    objectiveId: "obj-inst",
    type: "DIVISION",
    status: "draft",
    assigneeType: "DIVISION",
    assigneeId: "div-institute",
  },
  targets: [],
} as unknown as Kpi;

describe("KPIActions Edit KPI permissions for cascaded KPIs", () => {
  beforeEach(() => {
    roleRef.current = "SUPER_ADMIN";
    userRef.current = { employeeId: "super-admin-1", role: "SUPER_ADMIN" };
  });

  it("allows SUPER_ADMIN to click Edit KPI on an assigned non-approved cascaded KPI", () => {
    const onEdit = vi.fn();
    render(
      <KPIActions
        kpi={cascadedDivisionKpi}
        allKpis={[cascadedDivisionKpi]}
        onEdit={onEdit}
        onRefresh={vi.fn()}
      />,
    );

    const btn = screen.getByRole("button", { name: /Edit KPI \(Super Admin\)/i });
    fireEvent.click(btn);
    expect(onEdit).toHaveBeenCalledWith("kpi-amare");
  });

  it("allows the assigner to click Edit KPI on a non-approved cascaded lower-level KPI", () => {
    roleRef.current = "DIRECTOR";
    userRef.current = { employeeId: "amare-id", role: "DIRECTOR" };
    const deptKpi = {
      ...cascadedDivisionKpi,
      kpiId: "kpi-cds",
      assigneeType: "DEPARTMENT",
      assigneeId: "dept-cds",
      assignerId: "amare-id",
      objective: {
        objectiveId: "obj-cds",
        type: "DEPARTMENT",
        status: "draft",
        assigneeType: "DEPARTMENT",
        assigneeId: "dept-cds",
      },
    } as unknown as Kpi;
    const onEdit = vi.fn();

    render(
      <KPIActions
        kpi={deptKpi}
        allKpis={[deptKpi]}
        onEdit={onEdit}
        onRefresh={vi.fn()}
      />,
    );

    const btn = screen.getByRole("button", { name: /^Edit KPI$/i });
    fireEvent.click(btn);
    expect(onEdit).toHaveBeenCalledWith("kpi-cds");
  });

  it("still disables Edit KPI for unrelated higher-level non-superadmin users", () => {
    roleRef.current = "SMEAL";
    userRef.current = { employeeId: "smeal-1", role: "SMEAL" };
    render(
      <KPIActions
        kpi={cascadedDivisionKpi}
        allKpis={[cascadedDivisionKpi]}
        onEdit={vi.fn()}
        onRefresh={vi.fn()}
      />,
    );

    expect(screen.getByText("Edit disabled (Cascaded)")).toBeTruthy();
  });
});
