/** Match the personal (non-management) objectives view, including HR. */
export function usesPersonalObjectiveScope(role?: string | null): boolean {
  return ![
    "SUPER_ADMIN",
    "ADMIN",
    "SMEAL",
    "DCEO",
    "CEO",
    "DIRECTOR",
    "MANAGER",
    "COORDINATOR",
  ].includes(role || "");
}

export function isPersonalObjectiveAssignment(
  objective: { assigneeType?: string | null; assigneeId?: string | null },
  employeeId?: string | null,
): boolean {
  // Parent objectives provide context through the separate lookup only. They
  // are not employee assignments and must not enter personal rows or weights.
  return (
    Boolean(employeeId) &&
    objective.assigneeType === "PERSONNEL" &&
    objective.assigneeId === employeeId
  );
}

export function isPersonnelObjective(objective: {
  type?: string | null;
  assigneeType?: string | null;
}): boolean {
  const type = String(objective.type || "").toUpperCase();
  const assigneeType = String(objective.assigneeType || "").toUpperCase();
  return (
    assigneeType === "PERSONNEL" ||
    assigneeType === "EMPLOYEE" ||
    type === "PERSONNEL"
  );
}

/**
 * Resolves the ancestor DEPARTMENT objective ID for a cascaded objective (supports
 * both DEPARTMENT -> PERSONNEL and DEPARTMENT -> UNIT -> PERSONNEL).
 */
export function resolveAncestorDepartmentObjective(
  objective: {
    parent?: {
      objectiveId?: string | null;
      assigneeType?: string | null;
      assigneeId?: string | null;
    } | null;
  },
  lookup: Array<{
    objectiveId: string;
    assigneeType?: string | null;
    assigneeId?: string | null;
    parent?: { objectiveId?: string | null } | null;
  }> = [],
): {
  objectiveId?: string | null;
  assigneeType?: string | null;
  assigneeId?: string | null;
} | null {
  const visited = new Set<string>();
  let current:
    | {
        objectiveId?: string | null;
        assigneeType?: string | null;
        assigneeId?: string | null;
        parent?: { objectiveId?: string | null } | null;
      }
    | null
    | undefined = objective.parent;

  while (current) {
    const resolved = current.objectiveId
      ? lookup.find((o) => o.objectiveId === current?.objectiveId) || current
      : current;
    if (resolved.assigneeType === "DEPARTMENT") {
      return resolved;
    }
    const nextParentId = resolved.parent?.objectiveId;
    if (!nextParentId || visited.has(nextParentId)) {
      return resolved.assigneeType ? resolved : null;
    }
    visited.add(nextParentId);
    current = lookup.find((o) => o.objectiveId === nextParentId) || resolved.parent;
  }

  return null;
}

/**
 * Checks whether a personnel objective's parent department matches the active
 * department scope. Returns true if unparented or cascaded from `allowedDeptIds`,
 * and false if its ancestor department belongs to another (e.g. pre-transfer) unit.
 */
export function matchesActiveDepartmentParent(
  objective: {
    parent?: {
      objectiveId?: string | null;
      assigneeType?: string | null;
      assigneeId?: string | null;
    } | null;
  },
  allowedDeptIds: string[],
  lookup: Array<{
    objectiveId: string;
    assigneeType?: string | null;
    assigneeId?: string | null;
    parent?: { objectiveId?: string | null } | null;
  }> = [],
): boolean {
  if (allowedDeptIds.length === 0) return true;
  const deptAncestor = resolveAncestorDepartmentObjective(objective, lookup);
  if (deptAncestor && deptAncestor.assigneeType === "DEPARTMENT") {
    return allowedDeptIds.includes(deptAncestor.assigneeId || "");
  }
  return true;
}
