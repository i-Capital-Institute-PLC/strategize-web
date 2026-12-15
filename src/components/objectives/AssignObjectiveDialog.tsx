"use client";

import React, { useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Users } from "lucide-react";
import { useQuery } from "@apollo/client";
import { GET_KPIS } from "@/lib/graphql/queries/kpis";
import { AssignmentProvider } from "@/context/AssignmentContext";
import { useRatioFormulaCascadePlans } from "@/hooks/objectives/useRatioFormulaCascadePlans";
import type { Objective, Kpi } from "@/types/graphql";
import { buildExistingKpiAllocationsMap } from "@/utils/kpiCascadeAllocation";
import { AssignObjectiveContent } from "./assign-dialog";

interface AssignObjectiveDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  objective: Objective;
  kpis: Kpi[];
  onSuccess?: () => void;
}

export default function AssignObjectiveDialog({
  open,
  onOpenChange,
  objective,
  kpis,
  onSuccess,
}: AssignObjectiveDialogProps) {
  const organizationId =
    (objective as any)?.organizationId || kpis[0]?.organizationId;
  const parentKpiIds = useMemo(
    () => (kpis || []).map((k) => k.kpiId).filter(Boolean),
    [kpis],
  );

  const { data: allKpisData } = useQuery(GET_KPIS, {
    variables: {
      ...(organizationId ? { organizationId } : {}),
      parentIds: parentKpiIds,
      limit: 1000,
    },
    skip: !open || parentKpiIds.length === 0,
    fetchPolicy: "network-only",
  });

  const existingAllocations = useMemo(() => {
    if (!open || !kpis) return {};
    const items = allKpisData?.kpis?.items || [];
    return buildExistingKpiAllocationsMap(kpis, items);
  }, [allKpisData, kpis, open]);

  const { parentFormulaPlans, existingChildFormulaPlans } =
    useRatioFormulaCascadePlans({
      open,
      organizationId,
      annualPeriodId: (objective as any)?.strategicPeriod?.strategicPeriodId,
      kpis,
      childKpiItems: allKpisData?.kpis?.items,
    });

  // If dialog is not open, don't render content to avoid unnecessary mounts
  if (!open) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="w-5 h-5" />
            Assign Objective
          </DialogTitle>
          <DialogDescription>
            Assign &quot;{objective.title || objective.name}&quot; to a{" "}
            {(() => {
              // Determine effective level from assigneeType (for cascaded objectives)
              const effectiveLevel = objective.assigneeType === "DIVISION" ? "DIVISION"
                : objective.assigneeType === "DEPARTMENT" ? "DEPARTMENT"
                : objective.type;
              if (effectiveLevel === "CORPORATE") return "division or department";
              if (effectiveLevel === "DIVISION") return "department, unit, or employee";
              if (effectiveLevel === "DEPARTMENT") return "unit or employee";
              return "employee";
            })()}{" "}
            with selected KPIs.
          </DialogDescription>
        </DialogHeader>

        <AssignmentProvider
          objective={objective}
          kpis={kpis}
          existingAllocations={existingAllocations}
          parentFormulaPlans={parentFormulaPlans}
          existingChildFormulaPlans={existingChildFormulaPlans}
        >
          <AssignObjectiveContent onSuccess={onSuccess} onClose={() => onOpenChange(false)} />
        </AssignmentProvider>
      </DialogContent>
    </Dialog>
  );
}
