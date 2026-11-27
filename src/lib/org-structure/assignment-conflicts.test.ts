import { describe, expect, it } from "vitest";
import {
  findDepartmentAssignmentConflicts,
  findDivisionAssignmentConflicts,
  findUnitAssignmentConflicts,
} from "./assignment-conflicts";

describe("assignment conflict detection", () => {
  it("detects department head and member conflicts including SMEAL and HR roles", () => {
    const departments = [
      {
        departmentId: "dept-smeal",
        name: "SMEAL",
        head: { employeeId: "emp-mesfin", fullName: "Mesfin" },
        employees: [],
      },
      {
        departmentId: "dept-pc",
        name: "People and Culture",
        head: { employeeId: "emp-kaleb", fullName: "Kaleb Kassahun" },
        employees: [
          { employeeId: "emp-mulu", fullName: "Mulu Bekele" },
        ],
      },
    ];
    const employees = [
      { employeeId: "emp-mesfin", fullName: "Mesfin", role: "MANAGER" },
      { employeeId: "emp-mulu", fullName: "Mulu Bekele", role: "SMEAL" },
      { employeeId: "emp-kaleb", fullName: "Kaleb Kassahun", role: "HR" },
      { employeeId: "emp-fresh", fullName: "Fresh Staff", role: "NORMAL" },
    ];

    const conflicts = findDepartmentAssignmentConflicts({
      selectedHeadId: "emp-mesfin",
      selectedMemberIds: ["emp-mulu", "emp-kaleb", "emp-fresh"],
      departments,
      employees,
    });

    expect(conflicts.map((c) => [c.id, c.fromDepartmentId, c.isDepartmentHeadConflict])).toEqual([
      ["emp-mesfin", "dept-smeal", true],
      ["emp-mulu", "dept-pc", false],
      ["emp-kaleb", "dept-pc", false],
    ]);
  });

  it("allows 1 Department + 1 Unit for same department, while flagging cross-unit and cross-department assignments", () => {
    const departments = [
      {
        departmentId: "dept-sdi",
        name: "Software Development",
        head: { employeeId: "emp-dawit", fullName: "Dawit" },
        employees: [
          { employeeId: "emp-egnuma", fullName: "Egnuma Gelana" },
        ],
      },
      {
        departmentId: "dept-finance",
        name: "Finance",
        head: { employeeId: "emp-addis", fullName: "Addis" },
        employees: [{ employeeId: "emp-other", fullName: "Other Staff" }],
      },
    ];
    const units = [
      {
        unitId: "unit-qa",
        name: "QA Unit",
        department: { departmentId: "dept-sdi", name: "Software Development" },
        unitLead: { employeeId: "emp-qa-lead", fullName: "QA Lead" },
        members: [],
      },
    ];
    const employees = [
      { employeeId: "emp-egnuma", fullName: "Egnuma Gelana" },
      { employeeId: "emp-qa-lead", fullName: "QA Lead" },
      { employeeId: "emp-other", fullName: "Other Staff" },
    ];

    // Egnuma is in Software Development -> adding him to a Unit under Software Development is NOT a conflict
    expect(
      findUnitAssignmentConflicts({
        targetDepartmentId: "dept-sdi",
        selectedLeadId: "emp-egnuma",
        selectedMemberIds: [],
        units,
        departments,
        employees,
      }),
    ).toEqual([]);

    // Adding QA Lead (already leading another unit) and Other Staff (from Finance) triggers conflicts
    const conflicts = findUnitAssignmentConflicts({
      targetDepartmentId: "dept-sdi",
      selectedLeadId: "emp-qa-lead",
      selectedMemberIds: ["emp-other"],
      units,
      departments,
      employees,
    });
    expect(conflicts.map((c) => c.id)).toEqual(["emp-qa-lead", "emp-other"]);
  });

  it("detects division director and department conflicts across divisions", () => {
    const divisions = [
      {
        divisionId: "div-1",
        name: "Digital and AI Solution",
        head: { employeeId: "dir-1", fullName: "Mekuriya Worku" },
      },
    ];
    const departments = [
      {
        departmentId: "dept-1",
        name: "Software Development",
        division: { divisionId: "div-1", name: "Digital and AI Solution" },
      },
    ];

    const conflicts = findDivisionAssignmentConflicts({
      selectedHeadId: "dir-1",
      selectedDepartmentIds: ["dept-1"],
      divisions,
      departments,
    });
    expect(conflicts).toHaveLength(2);
  });
});
