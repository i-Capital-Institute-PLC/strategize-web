import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Edit, Trash2, MoreHorizontal, Send, Eye, Users } from "lucide-react";
import DeleteKpiDialog from "@/components/objectives/DeleteKpiDialog";
import SubmitDialog from "@/components/submissions/SubmitDialog";
import AssignKPIDialog from "@/components/objectives/AssignKPIDialog";
import { Kpi } from "@/types/graphql";
import usePermissions from "@/hooks/permissions/usePermissions";
import { useAuthStore } from "@/stores";
import { isTopLevelCorporateObjective } from "@/lib/objectives/kpiWeightScope";
import { isKpiSubmittable } from "@/lib/objectives/submissionLevel";
import {
  buildExistingKpiAllocationsMap,
  computeKpiCascadeQuota,
} from "@/utils/kpiCascadeAllocation";

interface KPIActionsProps {
  kpi: Kpi;
  allKpis: Kpi[]; // Added to track assignment
  onEdit: (id: string) => void;
  onRefresh: () => void;
  currentObjectiveType?: string; // Fallback for objective type
}

const KPIActions: React.FC<KPIActionsProps> = ({
  kpi,
  allKpis,
  onEdit,
  onRefresh,
  currentObjectiveType,
}) => {
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showAssignDialog, setShowAssignDialog] = useState(false);
  const router = useRouter();

  const { role, scope } = usePermissions();
  const currentUser = useAuthStore((state) => state.user);
  const isKpiApproved = kpi.status === "APPROVED";
  const isObjectiveApproved =
    kpi.objective?.status === "APPROVED" ||
    (kpi.objective as any)?.cascadeStatus === "approved" ||
    Boolean((kpi.objective as any)?.approvedAt);



  const objectiveContext = kpi.objective
    ? {
        ...kpi.objective,
        parentId: kpi.objective.parent?.objectiveId ?? null,
      }
    : null;

  const isCorporate = objectiveContext
    ? isTopLevelCorporateObjective(objectiveContext)
    : false;

  // Check if this is an unassigned KPI
  const isUnassignedKpi = !(kpi as any).assigneeId;

  // SUPER_ADMIN can edit unassigned KPIs even if approved, and can always edit
  // non-approved cascaded KPIs (mirrors backend cascaded-basis-lock.ts).
  const isSuperAdmin = role === "SUPER_ADMIN";
  const canSuperAdminEdit = isSuperAdmin && isUnassignedKpi;
  const isAssigner = Boolean(
    currentUser?.employeeId &&
      (kpi as { assignerId?: string | null }).assignerId ===
        currentUser.employeeId,
  );

  // Approved KPIs/objectives are locked, except for SUPER_ADMIN on unassigned KPIs
  const isReadOnly = (isKpiApproved || isObjectiveApproved) && !canSuperAdminEdit;
  const canEditCascaded = !isReadOnly && (isSuperAdmin || isAssigner);

  // Owners of the objective (personnel assignee, or manager of the assigned
  // division/department) may always edit its KPIs — mirrors ObjectiveActions.
  const isAssignedToCurrentUser = React.useMemo(() => {
    const objective = kpi.objective;
    if (!objective?.assigneeId) return false;
    const assigneeType = objective.assigneeType?.toUpperCase();

    if (assigneeType === "PERSONNEL" || !assigneeType) {
      return objective.assigneeId === currentUser?.employeeId;
    }
    if (!scope) return false;
    if (assigneeType === "DIVISION") {
      return (
        scope.managedDivisionIds.includes(objective.assigneeId) ||
        scope.divisionIds.includes(objective.assigneeId)
      );
    }
    if (assigneeType === "DEPARTMENT") {
      return (
        scope.managedDepartmentIds.includes(objective.assigneeId) ||
        scope.departmentIds.includes(objective.assigneeId)
      );
    }
    return false;
  }, [currentUser?.employeeId, kpi.objective, scope]);

  // Higher-level users viewing lower-level KPIs they cascaded: no edit (unless assignee)
  const objectiveType = kpi.objective?.type || currentObjectiveType;
  const isCascaded = React.useMemo(() => {
    if (!role || isAssignedToCurrentUser) return false;
    const roleOrder: Record<string, number> = {
      SUPER_ADMIN: 4,
      ADMIN: 4,
      SMEAL: 4,
      DIRECTOR: 3,
      MANAGER: 2,
      NORMAL: 1,
    };
    const typeOrder: Record<string, number> = {
      CORPORATE: 4,
      DIVISION: 3,
      DEPARTMENT: 2,
      PERSONNEL: 1,
    };
    const userLevel = roleOrder[role as string] || 0;
    const objectiveLevel = typeOrder[objectiveType as string];
    // Unknown objective type (e.g. partial cache data) must not lock editing.
    if (!objectiveLevel) return false;
    return userLevel > objectiveLevel;
  }, [role, objectiveType, isAssignedToCurrentUser]);

  const childKpis = React.useMemo(
    () =>
      allKpis.filter(
        (other) =>
          other.parent?.kpiId === kpi.kpiId &&
          !(other as Kpi & { isDeleted?: boolean }).isDeleted,
      ),
    [allKpis, kpi.kpiId],
  );
  const hasBeenAssigned = childKpis.length > 0;
  const targetOwnerAvailable = React.useMemo(() => {
    const mode = kpi.kpiMode || "AGGREGATED";
    if (mode === "DIRECT") return false;

    const existingMap = buildExistingKpiAllocationsMap([kpi], childKpis);
    const quota = computeKpiCascadeQuota({
      kpi,
      existing: existingMap[kpi.kpiId],
    });
    if (quota.isDirectBasis) {
      return quota.remainingBeforeStagingBasis > 0.01;
    }
    if (quota.isAdditive) {
      return quota.remainingBeforeStagingTarget > 0.01;
    }
    return true;
  }, [childKpis, kpi]);

  const isEmployeeOrPersonnelKpi =
    role === "NORMAL" ||
    kpi.assigneeType?.toUpperCase() === "PERSONNEL" ||
    kpi.objective?.assigneeType?.toUpperCase() === "PERSONNEL" ||
    kpi.objective?.type?.toUpperCase() === "PERSONNEL";

  // Determine if "Assign KPI" option should be shown
  const canAssignKpi = React.useMemo(() => {
    if (isEmployeeOrPersonnelKpi) return false;

    // Must be approved
    if (kpi.status !== "APPROVED") return false;

    const objectiveType = kpi.objective?.type;
    if (!objectiveType) return false;

    // Corporate KPIs remain assignable for SUPPORT relationships even when
    // their target-owner allocation is exhausted or their mode is DIRECT.
    if (isCorporate) return true;

    if ((kpi.kpiMode || "AGGREGATED") === "DIRECT") return false;
    if (!targetOwnerAvailable) return false;

    return objectiveType === "DIVISION" || objectiveType === "DEPARTMENT";
  }, [isCorporate, isEmployeeOrPersonnelKpi, kpi.kpiMode, kpi.objective?.type, kpi.status, targetOwnerAvailable]);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" className="h-8 w-8 p-0 hover:bg-gray-100">
            <MoreHorizontal className="h-4 w-4 text-gray-400" />
            <span className="sr-only">Open menu</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem
            onClick={() => router.push(`/dashboard/kpis/${kpi.kpiId}`)}
            className="cursor-pointer"
          >
            <Eye className="mr-2 h-4 w-4 text-gray-500" />
            <span>View KPI</span>
          </DropdownMenuItem>

          {/* Assign KPI - Show for approved, unassigned KPIs that can cascade */}
          {canAssignKpi && (
            <DropdownMenuItem
              onSelect={(event) => {
                event.preventDefault();
                setShowAssignDialog(true);
              }}
              className="cursor-pointer"
            >
              <Users className="mr-2 h-4 w-4 text-blue-500" />
              <span>Assign KPI</span>
            </DropdownMenuItem>
          )}

          {/* DEBUG: Show why Assign KPI is not available */}
          {!canAssignKpi && !isEmployeeOrPersonnelKpi && kpi.status === "APPROVED" && (
            <DropdownMenuItem
              disabled
              className="text-xs text-gray-400 italic px-2 py-1.5"
            >
              <Users className="mr-2 h-4 w-4 text-gray-400" />
              <span>
                Assign disabled:{" "}
                {hasBeenAssigned
                  ? "Already assigned"
                  : (kpi as any).kpiMode === "DIRECT"
                    ? "DIRECT mode"
                    : !kpi.objective?.type
                      ? "No obj type"
                      : `Type: ${kpi.objective?.type}`}
              </span>
            </DropdownMenuItem>
          )}

          {!isReadOnly && !isCascaded ? (
            <DropdownMenuItem
              onClick={() => onEdit(kpi.kpiId)}
              className="cursor-pointer"
            >
              <Edit className="mr-2 h-4 w-4 text-blue-500" />
              <span>Edit KPI</span>
            </DropdownMenuItem>
          ) : (canSuperAdminEdit || canEditCascaded) && isCascaded ? (
            <DropdownMenuItem
              onClick={() => onEdit(kpi.kpiId)}
              className="cursor-pointer"
            >
              <Edit className="mr-2 h-4 w-4 text-blue-500" />
              <span>
                {isSuperAdmin ? "Edit KPI (Super Admin)" : "Edit KPI"}
              </span>
            </DropdownMenuItem>
          ) : (
            <div className="px-2 py-1.5 text-xs text-gray-400 italic">
              {isReadOnly && !canSuperAdminEdit ? "Read-only (Approved)" : "Edit disabled (Cascaded)"}
            </div>
          )}

          {/* Submit for Approval Rule: Only if not already approved or pending */}
          {isKpiSubmittable(kpi.status) && (
            <SubmitDialog
              itemId={kpi.kpiId}
              itemName={kpi.name}
              objectiveType={
                (kpi.objective?.type ||
                  currentObjectiveType ||
                  "PERSONNEL") as any
              }
              assigneeType={kpi.objective?.assigneeType}
              parentId={kpi.objective?.parent?.objectiveId}
              itemType="kpi"
              knownKpiStatus={kpi.status}
              onSubmitSuccess={onRefresh}
            >
              <DropdownMenuItem
                onSelect={(e) => e.preventDefault()}
                className="cursor-pointer text-blue-600"
              >
                <Send className="mr-2 h-4 w-4" />
                <span>Submit for Approval</span>
              </DropdownMenuItem>
            </SubmitDialog>
          )}

          <DropdownMenuSeparator />
          {!isReadOnly || canSuperAdminEdit ? (
            <DropdownMenuItem
              onClick={() => setShowDeleteDialog(true)}
              className="cursor-pointer text-red-600 focus:text-red-700 focus:bg-red-50"
            >
              <Trash2 className="mr-2 h-4 w-4" />
              <span>Delete KPI</span>
            </DropdownMenuItem>
          ) : (
            <div className="px-2 py-1.5 text-xs text-red-400 italic">
              Delete disabled (Approved)
            </div>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <DeleteKpiDialog
        open={showDeleteDialog}
        onOpenChange={setShowDeleteDialog}
        kpiId={kpi.kpiId}
        kpiName={kpi.name}
        onDeleteSuccess={onRefresh}
      />
      <AssignKPIDialog
        open={showAssignDialog}
        onOpenChange={setShowAssignDialog}
        kpi={kpi}
        targetOwnerAvailable={targetOwnerAvailable}
        onSuccess={onRefresh}
      />
    </>
  );
};

export default KPIActions;
