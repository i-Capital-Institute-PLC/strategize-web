/**
 * A cascaded numerator/denominator ("basis") KPI gets its target, numerator
 * and denominator from whoever cascaded it. Its assignee must see them as
 * read-only. Mirrors the API rule in cascaded-basis-lock.ts (the API remains
 * the source of truth; this only keeps the UI honest).
 */
interface LockableKpi {
  parent?: { kpiId?: string | null } | null;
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

export function isCascadedBasisLockedFor(
  kpi: LockableKpi | null | undefined,
  user: LockUser | null | undefined,
): boolean {
  if (!kpi || !user?.employeeId) return false;
  if (!kpi.parent?.kpiId) return false;
  const basisDriven =
    Boolean(kpi.calculationBasisSource) && kpi.calculationBasisSource !== "NONE";
  const formulaDriven =
    Boolean(kpi.calculationType) && kpi.calculationType !== "MANUAL_VALUE";
  if (!basisDriven && !formulaDriven) return false;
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
