"use client";

import React, { useMemo } from "react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from "@/components/ui/dialog";
import { Handshake, Target, Users } from "lucide-react";
import { useQuery } from "@apollo/client";
import { GET_KPIS } from "@/lib/graphql/queries/kpis";
import {
    AssignmentProvider,
} from "@/context/AssignmentContext";
import { useRatioFormulaCascadePlans } from "@/hooks/objectives/useRatioFormulaCascadePlans";
import type { Objective, Kpi } from "@/types/graphql";
import {
    buildExistingKpiAllocationsMap,
    computeKpiCascadeQuota,
} from "@/utils/kpiCascadeAllocation";
import { AssignObjectiveContent } from "./assign-dialog";
import { SupportAssignmentForm } from "./support-assignment";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

interface AssignKPIDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    kpi: Kpi;
    targetOwnerAvailable?: boolean;
    onSuccess?: () => void;
}

export default function AssignKPIDialog({
    open,
    onOpenChange,
    kpi,
    targetOwnerAvailable = true,
    onSuccess,
}: AssignKPIDialogProps) {
    const [contributionType, setContributionType] = React.useState<"TARGET_OWNER" | "SUPPORT">(
        targetOwnerAvailable ? "TARGET_OWNER" : "SUPPORT",
    );

    // We need the objective because children are created under it
    const objective = kpi?.objective as Objective | undefined;
    const organizationId = kpi?.organizationId || (objective as any)?.organizationId;
    const parentKpiId = kpi?.kpiId;

    const { data: allKpisData } = useQuery(GET_KPIS, {
        variables: {
            ...(organizationId ? { organizationId } : {}),
            parentIds: parentKpiId ? [parentKpiId] : [],
            limit: 1000,
        },
        skip: !open || !parentKpiId,
        fetchPolicy: "network-only",
    });

    const existingAllocations = useMemo(() => {
        if (!open || !kpi) return {};
        const items = allKpisData?.kpis?.items || [];
        return buildExistingKpiAllocationsMap([kpi], items);
    }, [allKpisData, kpi, open]);

    const kpiList = useMemo(() => (kpi ? [kpi] : []), [kpi]);
    const { parentFormulaPlans, existingChildFormulaPlans } =
        useRatioFormulaCascadePlans({
            open,
            organizationId,
            annualPeriodId: (objective as any)?.strategicPeriod?.strategicPeriodId,
            kpis: kpiList,
            childKpiItems: allKpisData?.kpis?.items,
        });

    const liveQuota = useMemo(
        () =>
            kpi
                ? computeKpiCascadeQuota({
                      kpi,
                      existing: existingAllocations[kpi.kpiId],
                  })
                : null,
        [kpi, existingAllocations],
    );

    const liveTargetOwnerAvailable = useMemo(() => {
        if (!targetOwnerAvailable) return false;
        if (!allKpisData || !liveQuota) return targetOwnerAvailable;
        if (liveQuota.isDirectBasis) {
            return liveQuota.remainingBeforeStagingBasis > 0.01;
        }
        if (liveQuota.isAdditive) {
            return liveQuota.remainingBeforeStagingTarget > 0.01;
        }
        return targetOwnerAvailable;
    }, [allKpisData, liveQuota, targetOwnerAvailable]);

    const effectiveContributionType = liveTargetOwnerAvailable
        ? contributionType
        : "SUPPORT";

    // If dialog is not open, don't render content
    if (!open) return null;

    if (!objective) {
        console.error("KPI has no associated objective for assignment", kpi);
        return null;
    }

    const isTopLevelCorporate = objective.type === "CORPORATE" && !objective.parent;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <Users className="w-5 h-5 text-purple-600" />
                        Assign KPI
                    </DialogTitle>
                    <DialogDescription>
                        Assign KPI &quot;{kpi.name}&quot; from &quot;{objective.title || objective.name}&quot; to a{" "}
                        {(() => {
                            const effectiveLevel = objective.assigneeType === "DIVISION" ? "DIVISION"
                                : objective.assigneeType === "DEPARTMENT" ? "DEPARTMENT"
                                : objective.type;
                            if (effectiveLevel === "CORPORATE") return "division or department";
                            if (effectiveLevel === "DIVISION") return "department or employee";
                            return "employee";
                        })()}.
                    </DialogDescription>
                </DialogHeader>

                {isTopLevelCorporate && (
                    <div className="space-y-3">
                        <Label>Contribution type</Label>
                        <RadioGroup
                            value={effectiveContributionType}
                            onValueChange={(value) => {
                                if (value === "SUPPORT" || liveTargetOwnerAvailable) {
                                    setContributionType(value as "TARGET_OWNER" | "SUPPORT");
                                }
                            }}
                            className="grid gap-3 sm:grid-cols-2"
                        >
                            <Label
                                htmlFor="target-owner"
                                className={`flex items-start gap-3 rounded-lg border p-4 has-[[data-state=checked]]:border-purple-500 has-[[data-state=checked]]:bg-purple-50 ${liveTargetOwnerAvailable ? "cursor-pointer hover:bg-muted/50" : "cursor-not-allowed opacity-60"}`}
                            >
                                <RadioGroupItem id="target-owner" value="TARGET_OWNER" disabled={!liveTargetOwnerAvailable} className="mt-1" />
                                <Target className="mt-0.5 h-5 w-5 text-purple-600" />
                                <span>
                                    <span className="block font-semibold">Target owner</span>
                                    <span className="text-sm font-normal text-muted-foreground">
                                        {liveTargetOwnerAvailable
                                            ? "Allocate a target and weight through the normal assignment flow."
                                            : "Unavailable because the allocatable target is exhausted or this KPI uses DIRECT mode."}
                                    </span>
                                </span>
                            </Label>

                            <Label
                                htmlFor="support"
                                className="flex items-start gap-3 rounded-lg border p-4 has-[[data-state=checked]]:border-amber-500 has-[[data-state=checked]]:bg-amber-50 cursor-pointer hover:bg-muted/50"
                            >
                                <RadioGroupItem id="support" value="SUPPORT" className="mt-1" />
                                <Handshake className="mt-0.5 h-5 w-5 text-amber-600" />
                                <span>
                                    <span className="block font-semibold">Support</span>
                                    <span className="text-sm font-normal text-muted-foreground">Request contribution without allocating the corporate target or weight.</span>
                                </span>
                            </Label>
                        </RadioGroup>
                    </div>
                )}

                {isTopLevelCorporate && effectiveContributionType === "SUPPORT" ? (
                    <SupportAssignmentForm
                        objective={objective}
                        kpi={kpi}
                        onSuccess={onSuccess}
                        onClose={() => onOpenChange(false)}
                    />
                ) : (
                    /* We pass ONLY this KPI to the provider so it's the only one selectable */
                    <AssignmentProvider
                        objective={objective}
                        kpis={[kpi]}
                        existingAllocations={existingAllocations}
                        parentFormulaPlans={parentFormulaPlans}
                        existingChildFormulaPlans={existingChildFormulaPlans}
                    >
                        <AssignObjectiveContent onSuccess={onSuccess} onClose={() => onOpenChange(false)} />
                    </AssignmentProvider>
                )}
            </DialogContent>
        </Dialog>
    );
}
