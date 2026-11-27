import { describe, expect, it } from "vitest";
import {
  isPersonalObjectiveAssignment,
  isPersonnelObjective,
  matchesActiveDepartmentParent,
  resolveAncestorDepartmentObjective,
  usesPersonalObjectiveScope,
} from "./personalObjectiveScope";
import { resolvePrimaryDepartmentId } from "../rbac/scopes";

describe("personal objective ownership", () => {
  it("scopes all personal-view roles and unresolved identity, without changing management views", () => {
    for (const role of ["NORMAL", "HR", undefined]) expect(usesPersonalObjectiveScope(role)).toBe(true);
    for (const role of ["ADMIN", "SUPER_ADMIN", "SMEAL", "DCEO", "CEO", "DIRECTOR", "MANAGER", "COORDINATOR"]) expect(usesPersonalObjectiveScope(role)).toBe(false);
  });
  const rows = [
    {
      objectiveId: "personal-1",
      assigneeType: "PERSONNEL",
      assigneeId: "me",
      weight: 34.37,
    },
    {
      objectiveId: "personal-2",
      assigneeType: "PERSONNEL",
      assigneeId: "me",
      weight: 5,
    },
    ...[33, 16, 14, 8, 17, 12].map((weight, index) => ({
      objectiveId: `corporate-${index}`,
      assigneeType: null,
      assigneeId: null,
      weight,
    })),
  ];
  it("excludes all six corporate roots from the employee list and its weights", () => {
    const mine = rows.filter((row) => isPersonalObjectiveAssignment(row, "me"));
    expect(mine.map((row) => row.objectiveId)).toEqual([
      "personal-1",
      "personal-2",
    ]);
    expect(mine.reduce((sum, row) => sum + row.weight, 0)).toBeCloseTo(39.37);
    expect(rows).toHaveLength(8); // Parent lookup remains intact; nothing is deleted.
  });
  it("rejects other employees, units, and unresolved identity even if IDs match", () => {
    expect(
      isPersonalObjectiveAssignment(
        { assigneeType: "PERSONNEL", assigneeId: "other" },
        "me",
      ),
    ).toBe(false);
    expect(
      isPersonalObjectiveAssignment(
        { assigneeType: "DEPARTMENT", assigneeId: "me" },
        "me",
      ),
    ).toBe(false);
    expect(
      isPersonalObjectiveAssignment({ assigneeType: "PERSONNEL" }, undefined),
    ).toBe(false);
    expect(isPersonalObjectiveAssignment({}, undefined)).toBe(false);
  });
  it("retains independently assigned personnel objectives without requiring a parent", () => {
    expect(
      isPersonalObjectiveAssignment(
        { assigneeType: "PERSONNEL", assigneeId: "me" },
        "me",
      ),
    ).toBe(true);
  });

  it("blocks old-department cascaded objectives while keeping destination and unparented objectives", () => {
    const lookup = [
      { objectiveId: "dept-obj-old", assigneeType: "DEPARTMENT", assigneeId: "dept-smeal" },
      { objectiveId: "dept-obj-new", assigneeType: "DEPARTMENT", assigneeId: "dept-ps" },
    ];
    expect(
      matchesActiveDepartmentParent(
        { parent: { objectiveId: "dept-obj-old" } },
        ["dept-ps"],
        lookup,
      ),
    ).toBe(false);
    expect(
      matchesActiveDepartmentParent(
        { parent: { objectiveId: "dept-obj-new" } },
        ["dept-ps"],
        lookup,
      ),
    ).toBe(true);
    expect(matchesActiveDepartmentParent({}, ["dept-ps"], lookup)).toBe(true);
  });

  it("resolves primary department ID from selectedUnit or managedDepartmentIds even when member departments are empty", () => {
    expect(
      resolvePrimaryDepartmentId(
        { departments: [], managedDepartmentIds: ["dept-ps"] },
        null,
      ),
    ).toBe("dept-ps");
    expect(
      resolvePrimaryDepartmentId(
        {
          departments: [{ departmentId: "dept-old", name: "Old" }],
          managedDepartmentIds: ["dept-old"],
        },
        { id: "dept-selected", type: "department" },
      ),
    ).toBe("dept-selected");
  });

  it("walks UNIT -> DEPARTMENT chains for Personnel Objectives and identifies PERSONNEL type/assigneeType", () => {
    const lookup = [
      { objectiveId: "dept-ps", assigneeType: "DEPARTMENT", assigneeId: "ps-1", parent: null },
      { objectiveId: "dept-smeal", assigneeType: "DEPARTMENT", assigneeId: "smeal-1", parent: null },
      { objectiveId: "unit-ps", assigneeType: "UNIT", assigneeId: "u-1", parent: { objectiveId: "dept-ps" } },
      { objectiveId: "unit-smeal", assigneeType: "UNIT", assigneeId: "u-2", parent: { objectiveId: "dept-smeal" } },
    ];

    expect(isPersonnelObjective({ assigneeType: "PERSONNEL" })).toBe(true);
    expect(isPersonnelObjective({ type: "PERSONNEL" })).toBe(true);
    expect(isPersonnelObjective({ assigneeType: "DEPARTMENT", type: "DEPARTMENT" })).toBe(false);

    expect(
      resolveAncestorDepartmentObjective({ parent: { objectiveId: "unit-ps" } }, lookup),
    ).toMatchObject({ objectiveId: "dept-ps", assigneeId: "ps-1" });

    expect(
      matchesActiveDepartmentParent({ parent: { objectiveId: "unit-ps" } }, ["ps-1"], lookup),
    ).toBe(true);
    expect(
      matchesActiveDepartmentParent({ parent: { objectiveId: "unit-smeal" } }, ["ps-1"], lookup),
    ).toBe(false);
  });
});
