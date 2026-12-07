import { describe, it, expect } from "vitest";
import type { Kpi, Objective } from "@/types/graphql";
import { buildObjectiveKpiAssignments } from "./kpiAssignments";

const makeKpi = (overrides: Partial<Kpi>): Kpi =>
  ({
    kpiId: "kpi-1",
    name: "KPI 1",
    baseline: 0,
    weight: 25,
    status: "APPROVED",
    ...overrides,
  }) as Kpi;

const makeObjective = (overrides: Partial<Objective>): Objective =>
  ({
    objectiveId: "obj-1",
    type: "DIVISION",
    status: "APPROVED",
    createdAt: "2026-01-01",
    ...overrides,
  }) as Objective;

describe("buildObjectiveKpiAssignments", () => {
  const lookups = {
    divisions: [
      { divisionId: "div-1", name: "Digital and AI Solution" },
      { divisionId: "div-2", name: "i-Capital Institute" },
    ],
    departments: [
      { departmentId: "dept-1", name: "People and Strategy" },
      { departmentId: "dept-2", name: "SMEAL" },
    ],
    employees: [{ employeeId: "emp-1", fullName: "Dawit Solomon" }],
    parentObjectiveType: "CORPORATE",
  };

  it("maps each KPI to only the units assigned to that specific KPI", () => {
    const parentKpis = [
      makeKpi({ kpiId: "corp-kpi-1", name: "Revenue Growth" }),
      makeKpi({ kpiId: "corp-kpi-2", name: "Delivery Excellence" }),
      makeKpi({ kpiId: "corp-kpi-3", name: "Unassigned KPI" }),
    ];

    const childKpis = [
      makeKpi({
        kpiId: "child-1",
        parent: { kpiId: "corp-kpi-1", name: "Revenue Growth" } as Kpi,
        assigneeType: "DIVISION",
        assigneeId: "div-1",
        objective: makeObjective({
          objectiveId: "child-obj-1",
          assigneeType: "DIVISION",
          assigneeId: "div-1",
        }),
      }),
      makeKpi({
        kpiId: "child-2",
        parent: { kpiId: "corp-kpi-1", name: "Revenue Growth" } as Kpi,
        assigneeType: "DEPARTMENT",
        assigneeId: "dept-1",
        objective: makeObjective({
          objectiveId: "child-obj-2",
          assigneeType: "DEPARTMENT",
          assigneeId: "dept-1",
        }),
      }),
      makeKpi({
        kpiId: "child-3",
        parent: { kpiId: "corp-kpi-2", name: "Delivery Excellence" } as Kpi,
        assigneeType: "DIVISION",
        assigneeId: "div-2",
        objective: makeObjective({
          objectiveId: "child-obj-3",
          assigneeType: "DIVISION",
          assigneeId: "div-2",
        }),
      }),
    ];

    const childObjectives = [
      makeObjective({
        objectiveId: "child-obj-1",
        assigneeType: "DIVISION",
        assigneeId: "div-1",
      }),
      makeObjective({
        objectiveId: "child-obj-2",
        assigneeType: "DEPARTMENT",
        assigneeId: "dept-1",
      }),
      makeObjective({
        objectiveId: "child-obj-3",
        assigneeType: "DIVISION",
        assigneeId: "div-2",
      }),
    ];

    const summary = buildObjectiveKpiAssignments({
      parentKpis,
      childKpis,
      childObjectives,
      lookups,
    });

    expect(summary.labelsByKpiId["corp-kpi-1"]).toEqual([
      "Division: Digital and AI Solution",
      "Department: People and Strategy",
    ]);
    expect(summary.labelsByKpiId["corp-kpi-2"]).toEqual([
      "Division: i-Capital Institute",
    ]);
    expect(summary.labelsByKpiId["corp-kpi-3"]).toEqual([]);
    expect(summary.unlinkedChildObjectives).toEqual([]);
  });

  it("includes SUPPORT cascade assignments by sourceCorporateKpi and keeps unlinked children as fallback", () => {
    const parentKpis = [makeKpi({ kpiId: "corp-kpi-1", name: "Revenue Growth" })];

    const supportChild = makeObjective({
      objectiveId: "support-obj",
      cascadeType: "SUPPORT",
      assigneeType: "DEPARTMENT",
      assigneeId: "dept-2",
      supportSources: [
        {
          objectiveSupportSourceId: "src-1",
          sourceCorporateKpi: {
            kpiId: "corp-kpi-1",
            name: "Revenue Growth",
          },
        },
      ],
    });

    const unlinkedChild = makeObjective({
      objectiveId: "empty-child",
      assigneeType: "EMPLOYEE",
      assigneeId: "emp-1",
    });

    const summary = buildObjectiveKpiAssignments({
      parentKpis,
      childKpis: [],
      childObjectives: [supportChild, unlinkedChild],
      lookups,
    });

    expect(summary.labelsByKpiId["corp-kpi-1"]).toEqual([
      "Department: SMEAL (Support)",
    ]);
    expect(summary.unlinkedChildObjectives).toEqual([
      {
        objectiveId: "empty-child",
        assigneeId: "emp-1",
        assigneeTypeLabel: "Employee",
        assigneeName: "Dawit Solomon",
      },
    ]);
  });
});
