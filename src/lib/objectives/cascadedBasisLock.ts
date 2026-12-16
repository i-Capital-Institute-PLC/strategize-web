/**
 * A cascaded numerator/denominator ("basis") KPI gets its target, numerator
 * and denominator from whoever cascaded it. Its assignee must see them as
 * read-only. Mirrors the API rule in cascaded-basis-lock.ts (the API remains
 * the source of truth; this only keeps the UI honest).
 */
interface ParentBasisLockMeta {
  kpiId?: string | null;
  calculationBasisSource?: string | null;
  calculationType?: string | null;
}

interface LockableKpi {
  parent?: ParentBasisLockMeta | null;
  calculationBasisSource?: string | null;
  calculationType?: string | null;
  assigneeType?: string | null;
  assigneeId?: string | null;
  assignerId?: string | null;
  createdBy?: { employeeId?: string | null } | null;
}

interface LockUser {
  employeeId?: string | null;
  role?: string | null;
}

const isBasisOrFormulaDriven = (item?: {
  calculationBasisSource?: string | null;
  calculationType?: string | null;
} | null): boolean => {
  const basisDriven =
    Boolean(item?.calculationBasisSource) && item?.calculationBasisSource !== "NONE";
  const formulaDriven =
    Boolean(item?.calculationType) && item?.calculationType !== "MANUAL_VALUE";
  return basisDriven || formulaDriven;
};

export function isCascadedBasisLockedFor(
  kpi: LockableKpi | null | undefined,
  user: LockUser | null | undefined,
  parentOverride?: ParentBasisLockMeta | null,
): boolean {
  if (!kpi || !user?.employeeId) return false;
  if (!kpi.parent?.kpiId) return false;
  if (!isBasisOrFormulaDriven(kpi)) return false;

  const effectiveParent =
    parentOverride &&
    (parentOverride.calculationBasisSource !== undefined ||
      parentOverride.calculationType !== undefined)
      ? parentOverride
      : kpi.parent;
  if (
    effectiveParent &&
    (effectiveParent.calculationBasisSource !== undefined ||
      effectiveParent.calculationType !== undefined) &&
    !isBasisOrFormulaDriven(effectiveParent)
  ) {
    return false;
  }

  if (user.role === "SUPER_ADMIN") return false;
  if (kpi.assignerId === user.employeeId) return false;
  if (kpi.createdBy?.employeeId === user.employeeId) return false;
  // Cascaded to a department or division: the unit receives it, so anyone but
  // whoever cascaded it is on the receiving side (mirrors the API rule).
  if (kpi.assigneeType === "DEPARTMENT" || kpi.assigneeType === "DIVISION") {
    return true;
  }
  return kpi.assigneeId === user.employeeId;
}
