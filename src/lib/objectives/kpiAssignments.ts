import type { Kpi, Objective } from "@/types/graphql";

export interface KpiAssigneeEntry {
  key: string;
  assigneeId: string;
  assigneeTypeLabel: string;
  assigneeName: string;
  assignmentType: "TARGET_OWNER" | "SUPPORT";
  targetValue?: number | null;
  weight?: number | null;
}

export interface UnlinkedChildObjectiveEntry {
  objectiveId: string;
  assigneeId?: string | null;
  assigneeTypeLabel: string;
  assigneeName: string;
}

export interface ObjectiveKpiAssignmentsSummary {
  byKpiId: Record<string, KpiAssigneeEntry[]>;
  labelsByKpiId: Record<string, string[]>;
  unlinkedChildObjectives: UnlinkedChildObjectiveEntry[];
}

export interface AssignmentLookups {
  divisions: Array<{ divisionId: string; name: string }>;
  departments: Array<{ departmentId: string; name: string }>;
  employees: Array<{ employeeId: string; fullName: string }>;
  parentObjectiveType?: string;
}

function resolveAssigneeTypeLabel(
  assigneeType?: string | null,
  parentObjectiveType?: string,
): string {
  const normalized = String(assigneeType || "").toUpperCase();
  if (normalized === "DIVISION") return "Division";
  if (normalized === "DEPARTMENT") return "Department";
  if (normalized === "PERSONNEL" || normalized === "EMPLOYEE") return "Employee";

  const parentNormalized = String(parentObjectiveType || "").toUpperCase();
  if (parentNormalized === "CORPORATE") return "Division";
  if (parentNormalized === "DIVISION") return "Department";
  if (parentNormalized === "DEPARTMENT") return "Employee";
  return "Assignee";
}

function resolveAssigneeName(
  assigneeType: string | null | undefined,
  assigneeId: string | null | undefined,
  lookups: AssignmentLookups,
  fallbackName?: string | null,
): string {
  if (!assigneeId) {
    return fallbackName || "Unassigned";
  }

  const normalized = String(assigneeType || "").toUpperCase();
  if (normalized === "DIVISION") {
    const division = lookups.divisions.find((d) => d.divisionId === assigneeId);
    return division?.name || fallbackName || `Division ID: ${assigneeId}`;
  }
  if (normalized === "DEPARTMENT") {
    const department = lookups.departments.find(
      (d) => d.departmentId === assigneeId,
    );
    return department?.name || fallbackName || `Department ID: ${assigneeId}`;
  }
  if (normalized === "PERSONNEL" || normalized === "EMPLOYEE") {
    const employee = lookups.employees.find((e) => e.employeeId === assigneeId);
    return employee?.fullName || fallbackName || `Employee ID: ${assigneeId}`;
  }

  return fallbackName || assigneeId;
}

type KpiWithMeta = Kpi & {
  isDeleted?: boolean;
  createdBy?: { fullName?: string | null } | null;
};

export function buildObjectiveKpiAssignments(params: {
  parentKpis: Kpi[];
  childKpis: Kpi[];
  childObjectives: Objective[];
  lookups: AssignmentLookups;
}): ObjectiveKpiAssignmentsSummary {
  const { parentKpis, childKpis, childObjectives, lookups } = params;

  // Combine explicitly queried child KPIs with KPIs embedded on child objectives
  // so assignments render immediately even before parentIds query finishes.
  const childKpisById = new Map<string, KpiWithMeta>();
  for (const childObj of childObjectives) {
    for (const embeddedKpi of (childObj.kpis ?? []) as unknown as KpiWithMeta[]) {
      if (!embeddedKpi?.kpiId || embeddedKpi.isDeleted) {
        continue;
      }
      childKpisById.set(embeddedKpi.kpiId, {
        ...embeddedKpi,
        assigneeId: embeddedKpi.assigneeId ?? childObj.assigneeId ?? undefined,
        assigneeType:
          embeddedKpi.assigneeType ?? childObj.assigneeType ?? undefined,
        objective: embeddedKpi.objective ?? childObj,
      });
    }
  }
  for (const child of childKpis as KpiWithMeta[]) {
    if (!child?.kpiId || child.isDeleted) {
      continue;
    }
    childKpisById.set(child.kpiId, child);
  }
  const candidateChildKpis = Array.from(childKpisById.values());

  const byKpiId: Record<string, KpiAssigneeEntry[]> = {};
  const labelsByKpiId: Record<string, string[]> = {};
  const linkedChildObjectiveIds = new Set<string>();

  for (const parentKpi of parentKpis) {
    const entries: KpiAssigneeEntry[] = [];
    const seenKeys = new Set<string>();

    // 1. Target-allocated child KPIs whose parent points to this KPI
    const matchingChildKpis = candidateChildKpis.filter(
      (child) => child.parent?.kpiId === parentKpi.kpiId,
    );

    for (const child of matchingChildKpis) {
      const childObjectiveId = child.objective?.objectiveId;
      if (childObjectiveId) {
        linkedChildObjectiveIds.add(childObjectiveId);
      }

      const assigneeType = child.assigneeType || child.objective?.assigneeType;
      const assigneeId = child.assigneeId || child.objective?.assigneeId || "";
      const typeLabel = resolveAssigneeTypeLabel(
        assigneeType,
        lookups.parentObjectiveType,
      );
      const assigneeName = resolveAssigneeName(
        assigneeType,
        assigneeId,
        lookups,
        child.createdBy?.fullName,
      );
      const dedupeKey = `TARGET_OWNER:${typeLabel}:${assigneeId || child.kpiId}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);

      entries.push({
        key: dedupeKey,
        assigneeId,
        assigneeTypeLabel: typeLabel,
        assigneeName,
        assignmentType: "TARGET_OWNER",
        targetValue: child.targetValue,
        weight: child.weight,
      });
    }

    // 2. Support child objectives referencing this Corporate KPI
    for (const childObj of childObjectives) {
      if (childObj.cascadeType !== "SUPPORT") continue;
      const supportsThisKpi = (childObj.supportSources ?? []).some(
        (source) => source.sourceCorporateKpi?.kpiId === parentKpi.kpiId,
      );
      if (!supportsThisKpi) continue;

      if (childObj.objectiveId) {
        linkedChildObjectiveIds.add(childObj.objectiveId);
      }

      const assigneeId = childObj.assigneeId || "";
      const typeLabel = resolveAssigneeTypeLabel(
        childObj.assigneeType,
        lookups.parentObjectiveType,
      );
      const assigneeName = resolveAssigneeName(
        childObj.assigneeType,
        assigneeId,
        lookups,
        childObj.ownerUser?.fullName,
      );
      const dedupeKey = `SUPPORT:${typeLabel}:${assigneeId || childObj.objectiveId}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);

      entries.push({
        key: dedupeKey,
        assigneeId,
        assigneeTypeLabel: typeLabel,
        assigneeName,
        assignmentType: "SUPPORT",
      });
    }

    byKpiId[parentKpi.kpiId] = entries;
    labelsByKpiId[parentKpi.kpiId] = entries.map((entry) =>
      entry.assignmentType === "SUPPORT"
        ? `${entry.assigneeTypeLabel}: ${entry.assigneeName} (Support)`
        : `${entry.assigneeTypeLabel}: ${entry.assigneeName}`,
    );
  }

  const unlinkedChildObjectives: UnlinkedChildObjectiveEntry[] = [];
  for (const childObj of childObjectives) {
    if (!childObj.objectiveId || linkedChildObjectiveIds.has(childObj.objectiveId)) {
      continue;
    }
    const typeLabel = resolveAssigneeTypeLabel(
      childObj.assigneeType,
      lookups.parentObjectiveType,
    );
    const assigneeName = resolveAssigneeName(
      childObj.assigneeType,
      childObj.assigneeId,
      lookups,
      childObj.ownerUser?.fullName,
    );
    unlinkedChildObjectives.push({
      objectiveId: childObj.objectiveId,
      assigneeId: childObj.assigneeId,
      assigneeTypeLabel: typeLabel,
      assigneeName,
    });
  }

  return {
    byKpiId,
    labelsByKpiId,
    unlinkedChildObjectives,
  };
}
