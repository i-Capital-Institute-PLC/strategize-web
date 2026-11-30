export interface AssignmentConflict {
  key: string;
  id: string;
  name: string;
  roleLabel: string;
  currentAssignment: string;
  fromDepartmentId?: string;
  fromDepartmentName?: string;
  fromDivisionId?: string;
  fromUnitId?: string;
  isEmployee: boolean;
  isDepartmentHeadConflict?: boolean;
}

export interface ConflictEmployeeRef {
  employeeId: string;
  fullName: string;
  role?: string | null;
  status?: string | null;
  departments?: Array<{
    departmentId: string;
    name: string;
    division?: { divisionId: string; name: string } | null;
  }> | null;
}

export interface ConflictDepartmentRef {
  departmentId: string;
  name: string;
  isDeleted?: boolean | null;
  head?: { employeeId: string; fullName: string } | null;
  division?: { divisionId: string; name: string } | null;
  divisionId?: string | null;
  employees?: Array<{ employeeId: string; fullName: string }> | null;
}

export interface ConflictDivisionRef {
  divisionId: string;
  name: string;
  isDeleted?: boolean | null;
  head?: { employeeId: string; fullName: string } | null;
}

export interface ConflictUnitRef {
  unitId: string;
  name: string;
  isDeleted?: boolean | null;
  division?: { divisionId: string; name: string } | null;
  department?: { departmentId: string; name: string } | null;
  unitLead?: { employeeId: string; fullName: string } | null;
  members?: Array<{ employeeId: string; fullName: string }> | null;
}

export function findDepartmentAssignmentConflicts(params: {
  targetDepartmentId?: string | null;
  selectedHeadId?: string | null;
  selectedMemberIds?: string[];
  departments: ConflictDepartmentRef[];
  employees?: ConflictEmployeeRef[];
}): AssignmentConflict[] {
  const {
    targetDepartmentId,
    selectedHeadId,
    selectedMemberIds = [],
    departments,
    employees = [],
  } = params;
  const conflicts: AssignmentConflict[] = [];
  const activeDepts = departments.filter((d) => !d.isDeleted);

  const findEmployeeDepts = (empId: string) => {
    const matches: Array<{
      departmentId: string;
      name: string;
      isHead: boolean;
    }> = [];
    for (const dept of activeDepts) {
      if (targetDepartmentId && dept.departmentId === targetDepartmentId) continue;
      const isHead = dept.head?.employeeId === empId;
      const isMember = Boolean(
        dept.employees?.some((member) => member.employeeId === empId),
      );
      if (isHead || isMember) {
        matches.push({ departmentId: dept.departmentId, name: dept.name, isHead });
      }
    }
    if (matches.length === 0) {
      const emp = employees.find((e) => e.employeeId === empId);
      for (const d of emp?.departments ?? []) {
        if (targetDepartmentId && d.departmentId === targetDepartmentId) continue;
        matches.push({ departmentId: d.departmentId, name: d.name, isHead: false });
      }
    }
    return matches;
  };

  const resolveName = (empId: string) => {
    const emp = employees.find((e) => e.employeeId === empId);
    if (emp?.fullName) return emp.fullName;
    for (const d of activeDepts) {
      if (d.head?.employeeId === empId) return d.head.fullName;
      const m = d.employees?.find((x) => x.employeeId === empId);
      if (m?.fullName) return m.fullName;
    }
    return empId;
  };

  if (selectedHeadId) {
    const existing = findEmployeeDepts(selectedHeadId);
    if (existing.length > 0) {
      const primary = existing.find((e) => e.isHead) ?? existing[0];
      conflicts.push({
        key: `dept-head-${selectedHeadId}`,
        id: selectedHeadId,
        name: resolveName(selectedHeadId),
        roleLabel: "Department Manager",
        currentAssignment: primary.isHead
          ? `Head of ${primary.name}`
          : `Member of ${primary.name}`,
        fromDepartmentId: primary.departmentId,
        fromDepartmentName: primary.name,
        isEmployee: true,
        isDepartmentHeadConflict: true,
      });
    }
  }

  for (const memberId of selectedMemberIds) {
    if (!memberId || memberId === selectedHeadId) continue;
    const existing = findEmployeeDepts(memberId);
    if (existing.length > 0) {
      const primary = existing.find((e) => e.isHead) ?? existing[0];
      conflicts.push({
        key: `dept-member-${memberId}`,
        id: memberId,
        name: resolveName(memberId),
        roleLabel: "Department Member",
        currentAssignment: primary.isHead
          ? `Head of ${primary.name}`
          : `Member of ${primary.name}`,
        fromDepartmentId: primary.departmentId,
        fromDepartmentName: primary.name,
        isEmployee: true,
        isDepartmentHeadConflict: false,
      });
    }
  }

  return conflicts;
}

export function findDivisionAssignmentConflicts(params: {
  targetDivisionId?: string | null;
  selectedHeadId?: string | null;
  selectedDepartmentIds?: string[];
  divisions: ConflictDivisionRef[];
  departments: ConflictDepartmentRef[];
  managers?: Array<{ id: string; name: string }>;
}): AssignmentConflict[] {
  const {
    targetDivisionId,
    selectedHeadId,
    selectedDepartmentIds = [],
    divisions,
    departments,
    managers = [],
  } = params;
  const conflicts: AssignmentConflict[] = [];
  const activeDivisions = divisions.filter((d) => !d.isDeleted);

  if (selectedHeadId) {
    const otherDiv = activeDivisions.find(
      (d) =>
        d.head?.employeeId === selectedHeadId &&
        (!targetDivisionId || d.divisionId !== targetDivisionId),
    );
    if (otherDiv) {
      const managerName =
        managers.find((m) => m.id === selectedHeadId)?.name ||
        otherDiv.head?.fullName ||
        selectedHeadId;
      conflicts.push({
        key: `div-head-${selectedHeadId}`,
        id: selectedHeadId,
        name: managerName,
        roleLabel: "Division Director",
        currentAssignment: `Director of ${otherDiv.name}`,
        fromDivisionId: otherDiv.divisionId,
        isEmployee: true,
      });
    }
  }

  for (const deptId of selectedDepartmentIds) {
    const dept = departments.find((d) => d.departmentId === deptId);
    const currentDivId = dept?.division?.divisionId ?? dept?.divisionId;
    if (
      dept &&
      currentDivId &&
      (!targetDivisionId || currentDivId !== targetDivisionId)
    ) {
      conflicts.push({
        key: `div-dept-${deptId}`,
        id: deptId,
        name: dept.name,
        roleLabel: "Department",
        currentAssignment: `Belongs to ${dept.division?.name || "another division"}`,
        fromDivisionId: currentDivId,
        isEmployee: false,
      });
    }
  }

  return conflicts;
}

export function findUnitAssignmentConflicts(params: {
  targetUnitId?: string | null;
  targetDepartmentId?: string | null;
  selectedLeadId?: string | null;
  selectedMemberIds?: string[];
  units: ConflictUnitRef[];
  departments: ConflictDepartmentRef[];
  employees?: ConflictEmployeeRef[];
}): AssignmentConflict[] {
  const {
    targetUnitId,
    targetDepartmentId,
    selectedLeadId,
    selectedMemberIds = [],
    units,
    departments,
    employees = [],
  } = params;
  const conflicts: AssignmentConflict[] = [];
  const activeUnits = units.filter((u) => !u.isDeleted);

  const checkEmployee = (empId: string, roleLabel: string) => {
    const emp = employees.find((e) => e.employeeId === empId);
    const name = emp?.fullName || empId;

    const otherUnit = activeUnits.find(
      (u) =>
        (!targetUnitId || u.unitId !== targetUnitId) &&
        (u.unitLead?.employeeId === empId ||
          Boolean(u.members?.some((m) => m.employeeId === empId))),
    );
    if (otherUnit) {
      conflicts.push({
        key: `unit-${roleLabel}-${empId}`,
        id: empId,
        name,
        roleLabel,
        currentAssignment:
          otherUnit.unitLead?.employeeId === empId
            ? `Lead of unit "${otherUnit.name}"`
            : `Member of unit "${otherUnit.name}"`,
        fromUnitId: otherUnit.unitId,
        isEmployee: true,
      });
      return;
    }

    // Department + Unit is valid when inside the same department; warn only if
    // placing an employee from Department A into a Unit belonging to Department B.
    if (targetDepartmentId && targetDepartmentId !== "none") {
      const otherDept = departments.find(
        (d) =>
          !d.isDeleted &&
          d.departmentId !== targetDepartmentId &&
          (d.head?.employeeId === empId ||
            Boolean(d.employees?.some((m) => m.employeeId === empId))),
      );
      if (otherDept) {
        conflicts.push({
          key: `unit-dept-${roleLabel}-${empId}`,
          id: empId,
          name,
          roleLabel,
          currentAssignment:
            otherDept.head?.employeeId === empId
              ? `Head of department "${otherDept.name}"`
              : `Member of department "${otherDept.name}"`,
          fromDepartmentId: otherDept.departmentId,
          fromDepartmentName: otherDept.name,
          isEmployee: true,
        });
      }
    }
  };

  if (selectedLeadId && selectedLeadId !== "none") {
    checkEmployee(selectedLeadId, "Unit Lead");
  }
  for (const memberId of selectedMemberIds) {
    if (!memberId || memberId === selectedLeadId) continue;
    checkEmployee(memberId, "Unit Member");
  }

  return conflicts;
}
