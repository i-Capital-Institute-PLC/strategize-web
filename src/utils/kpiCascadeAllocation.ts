import { hybridTargets, isShareablePercentageTarget } from "@/utils/hybrid-targets";
import type {
  Assignment,
  ExistingAllocation,
  ExistingKpiAllocations,
} from "@/context/AssignmentContext";
import type { Kpi } from "@/types/graphql";
import { getTargetAssignmentStrategy } from "@/lib/objectives/targetAssignmentStrategy";
import { multiplyBasisByPercent } from "@/utils/basisCalculation";
import { resolveAnnualKpiTarget } from "@/utils/quarterTargetAllocation";

export const roundCascadeValue = (value: number): number =>
  Math.round(value * 100) / 100;

function matchesRecipient(
  allocation: ExistingAllocation,
  assigneeId: string,
  assigneeType?: string,
): boolean {
  if (allocation.assigneeId !== assigneeId) return false;
  if (allocation.assigneeType && assigneeType) {
    return allocation.assigneeType === assigneeType;
  }
  return true;
}

type ChildKpiCandidate = Kpi & {
  isDeleted?: boolean;
  createdBy?: { fullName?: string | null } | null;
};

export function buildExistingKpiAllocationsMap(
  parentKpis: Kpi[],
  candidateChildren: Kpi[],
): Record<string, ExistingKpiAllocations> {
  const map: Record<string, ExistingKpiAllocations> = {};

  for (const parentKpi of parentKpis) {
    const children = (candidateChildren as ChildKpiCandidate[]).filter(
      (item) =>
        item.parent?.kpiId === parentKpi.kpiId &&
        !item.isDeleted,
    );

    const allocations: ExistingAllocation[] = children.map((child) => {
      const targetValue = roundCascadeValue(resolveAnnualKpiTarget(child));
      return {
        assigneeId: child.assigneeId || "",
        assigneeType: child.assigneeType || undefined,
        assigneeName:
          child.objective?.title ||
          child.name ||
          child.createdBy?.fullName ||
          "Assigned",
        targetValue,
        directBasisValue: child.directBasisValue || undefined,
        targets: child.targets?.map(({ timeline, target }) => ({ timeline, target: Number(target) })),
      };
    });

    map[parentKpi.kpiId] = {
      totalTarget: roundCascadeValue(
        allocations.reduce((sum, item) => sum + item.targetValue, 0),
      ),
      totalBasis: roundCascadeValue(
        allocations.reduce(
          (sum, item) => sum + (Number(item.directBasisValue) || 0),
          0,
        ),
      ),
      allocations,
    };
  }

  return map;
}

export interface KpiCascadeQuota {
  assignmentStrategy: ReturnType<typeof getTargetAssignmentStrategy>;
  isDirectBasis: boolean;
  isAdditive: boolean;
  isHybrid: boolean;
  isSupervisoryMode: boolean;
  managerRetentionPercent: number;
  fullParentTarget: number;
  managerTarget: number;
  cascadeTarget: number;
  cascadeBasisString: string;
  cascadeBasis: number;
  existingCount: number;
  existingTotalTarget: number;
  existingTotalBasis: number;
  remainingBeforeStagingTarget: number;
  remainingBeforeStagingBasis: number;
  otherAllocatedTarget: number;
  otherAllocatedBasis: number;
  availableToAssignTarget: number;
  availableToAssignBasis: number;
  stagedTarget: number;
  stagedBasis: number;
  totalOverallTarget: number;
  totalOverallBasis: number;
  remainingTargetQuota: number;
  remainingBasisQuota: number;
  isTargetOverAllocated: boolean;
  isBasisOverAllocated: boolean;
}

export function computeKpiCascadeQuota(params: {
  kpi: Kpi;
  existing?: ExistingKpiAllocations;
  stagedAssignments?: Assignment[];
  stagedTargets?: Record<string, number | null>;
  stagedDirectBasis?: Record<string, string>;
}): KpiCascadeQuota {
  const {
    kpi,
    existing,
    stagedAssignments = [],
    stagedTargets = {},
    stagedDirectBasis = {},
  } = params;

  const assignmentStrategy = getTargetAssignmentStrategy(kpi);
  const isDirectBasis = assignmentStrategy === "DIRECT_BASIS_RATE";
  const isAdditive = assignmentStrategy === "ADDITIVE_SUM";
  const isHybrid = (kpi.kpiMode || "AGGREGATED") === "HYBRID";
  const isSupervisoryMode = isHybrid && Boolean(kpi.isSupervisoryMode);
  const managerRetentionPercent = Number(kpi.managerRetentionPercent || 0);
  const cascadePercent =
    isHybrid && !isSupervisoryMode
      ? Math.max(0, 100 - managerRetentionPercent)
      : 100;

  const resolvedTarget = resolveAnnualKpiTarget(kpi);
  const fullParentTarget = resolvedTarget;
  const split = isHybrid
    ? hybridTargets(fullParentTarget, managerRetentionPercent, kpi)
    : null;
  const managerTarget = split?.managerTarget ?? 0;
  const cascadeTarget =
    isSupervisoryMode || !(split && isAdditive)
      ? fullParentTarget
      : split.teamTarget;

  const cascadeBasisString =
    isHybrid && !isSupervisoryMode
      ? multiplyBasisByPercent(kpi.directBasisValue || "0", cascadePercent) || "0"
      : kpi.directBasisValue || "0";
  const cascadeBasis = Number(cascadeBasisString);

  const precision = isShareablePercentageTarget(kpi) ? 10000 : 100;
  const roundTarget = (value: number) => Math.round(value * precision) / precision;
  const allocations = existing?.allocations || [];
  const existingCount = allocations.length;
  const existingTotalTarget = roundTarget(
    allocations.reduce((sum, item) => sum + (Number(item.targetValue) || 0), 0),
  );
  const existingTotalBasis = roundCascadeValue(
    allocations.reduce(
      (sum, item) => sum + (Number(item.directBasisValue) || 0),
      0,
    ),
  );

  const remainingBeforeStagingTarget = roundTarget(
    cascadeTarget - existingTotalTarget,
  );
  const remainingBeforeStagingBasis = roundCascadeValue(
    cascadeBasis - existingTotalBasis,
  );

  const otherAllocations = allocations.filter(
    (allocation) =>
      !stagedAssignments.some((staged) =>
        matchesRecipient(
          allocation,
          staged.assigneeId,
          staged.assigneeType,
        ),
      ),
  );

  const otherAllocatedTarget = roundTarget(
    otherAllocations.reduce(
      (sum, item) => sum + (Number(item.targetValue) || 0),
      0,
    ),
  );
  const otherAllocatedBasis = roundCascadeValue(
    otherAllocations.reduce(
      (sum, item) => sum + (Number(item.directBasisValue) || 0),
      0,
    ),
  );

  const availableToAssignTarget = roundTarget(
    cascadeTarget - otherAllocatedTarget,
  );
  const availableToAssignBasis = roundCascadeValue(
    cascadeBasis - otherAllocatedBasis,
  );

  const stagedTarget = roundTarget(
    stagedAssignments.reduce(
      (sum, assignment) => sum + (Number(stagedTargets[assignment.assigneeId]) || 0),
      0,
    ),
  );
  const stagedBasis = roundCascadeValue(
    stagedAssignments.reduce(
      (sum, assignment) =>
        sum + (Number(stagedDirectBasis[assignment.assigneeId]) || 0),
      0,
    ),
  );

  const totalOverallTarget = roundTarget(otherAllocatedTarget + stagedTarget);
  const totalOverallBasis = roundCascadeValue(otherAllocatedBasis + stagedBasis);
  const remainingTargetQuota = roundTarget(cascadeTarget - totalOverallTarget);
  const remainingBasisQuota = roundCascadeValue(cascadeBasis - totalOverallBasis);

  return {
    assignmentStrategy,
    isDirectBasis,
    isAdditive,
    isHybrid,
    isSupervisoryMode,
    managerRetentionPercent,
    fullParentTarget,
    managerTarget,
    cascadeTarget,
    cascadeBasisString,
    cascadeBasis,
    existingCount,
    existingTotalTarget,
    existingTotalBasis,
    remainingBeforeStagingTarget,
    remainingBeforeStagingBasis,
    otherAllocatedTarget,
    otherAllocatedBasis,
    availableToAssignTarget,
    availableToAssignBasis,
    stagedTarget,
    stagedBasis,
    totalOverallTarget,
    totalOverallBasis,
    remainingTargetQuota,
    remainingBasisQuota,
    isTargetOverAllocated: totalOverallTarget > cascadeTarget + (precision === 10000 ? 1e-8 : 0.01),
    isBasisOverAllocated: totalOverallBasis > cascadeBasis + 0.01,
  };
}
