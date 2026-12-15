"use client";

import { computeKpiCascadeQuota } from "@/utils/kpiCascadeAllocation";
import {
  buildEmptyRatioQuarters,
  buildFullSupervisoryRatioQuarters,
  validateRatioFormulaAllocations,
} from "@/lib/objectives/ratioFormulaCascade";
import { isShareablePercentageTarget, isWholeTargetUnit } from "@/utils/hybrid-targets";
import { useApolloClient, useMutation } from "@apollo/client";
import { useState } from "react";
import { toast } from "sonner";
import {
  useAssignmentContext,
  type AssigneeType,
} from "@/context/AssignmentContext";
import { CASCADE_OBJECTIVE_V2 } from "@/lib/graphql/mutations/objectives";
import { GET_OBJECTIVES } from "@/lib/graphql/queries/objectives";
import { GET_KPIS } from "@/lib/graphql/queries/kpis";
import { GET_ME } from "@/lib/graphql/queries/auth";
import { appLogger } from "@/lib/logger";
import {
  buildAssignedQuarterTargets,
  resolveAnnualKpiTarget,
} from "@/utils/quarterTargetAllocation";
import {
  allocateBasisQuarters,
  buildDirectBasisTargets,
  decimalValuesEqualTotal,
  multiplyBasisByPercent,
  splitBasisEvenly,
} from "@/utils/basisCalculation";
import type { CascadeObjectiveV2MutationVariables } from "@/types/graphql";

interface CascadeObjectiveV2Data {
  cascadeObjectiveV2: {
    parentObjective: {
      objectiveId: string;
      cascadeStatus: string;
    };
    children: Array<{
      objectiveId: string;
      assigneeType: AssigneeType;
      assigneeId: string;
    }>;
    createdCount: number;
    updatedCount: number;
  };
}

interface StagedRecipient {
  assigneeType: AssigneeType;
  assigneeId: string;
  kpiIds: Set<string>;
}

function recipientKey(assigneeType: AssigneeType, assigneeId: string): string {
  return `${assigneeType}:${assigneeId}`;
}

export function useAssignmentActions({
  onSuccess,
  onClose,
}: {
  onSuccess?: () => void;
  onClose: () => void;
}) {
  const client = useApolloClient();
  const {
    assignments,
    sourceObjective,
    availableKPIs,
    targets,
    directBasisAllocations,
    existingAllocationsByKpiId,
    ratioFormulaPools,
    existingChildFormulaPlans,
    formulaQuarterAllocations,
    clearAssignments,
    clearSelectedAssignees,
  } = useAssignmentContext();
  const [cascadeObjectiveV2] = useMutation<
    CascadeObjectiveV2Data,
    CascadeObjectiveV2MutationVariables
  >(CASCADE_OBJECTIVE_V2);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (assignments.length === 0 || !sourceObjective) return;
    setIsSubmitting(true);

    try {
      const recipientsByKey = new Map<string, StagedRecipient>();
      for (const assignment of assignments) {
        const key = recipientKey(assignment.assigneeType, assignment.assigneeId);
        const recipient = recipientsByKey.get(key) ?? {
          assigneeType: assignment.assigneeType,
          assigneeId: assignment.assigneeId,
          kpiIds: new Set<string>(),
        };
        assignment.kpis.forEach((kpiId) => recipient.kpiIds.add(kpiId));
        recipientsByKey.set(key, recipient);
      }
      const recipients = [...recipientsByKey.values()];

      for (const sourceKpi of availableKPIs) {
        if (sourceKpi.calculationBasisSource !== "LINKED_KPI") continue;
        const linkedBasisKpiId = sourceKpi.weightingBasisKpiId;
        if (!linkedBasisKpiId) {
          throw new Error(
            `"${sourceKpi.name}" has no linked approved denominator KPI configured.`,
          );
        }
        for (const recipient of recipients.filter((candidate) =>
          candidate.kpiIds.has(sourceKpi.kpiId),
        )) {
          if (!recipient.kpiIds.has(linkedBasisKpiId)) {
            const linkedName = availableKPIs.find(
              (candidate) => candidate.kpiId === linkedBasisKpiId,
            )?.name;
            throw new Error(
              `Cascade "${linkedName || "the linked denominator KPI"}" with "${sourceKpi.name}" for every assignee.`,
            );
          }
        }
      }

      // Multi-session Quota Validation: Direct-basis deliverables
      for (const sourceKpi of availableKPIs) {
        if (sourceKpi.calculationBasisSource !== "DIRECT_VALUE") continue;
        const kpiRecipients = recipients.filter((recipient) =>
          recipient.kpiIds.has(sourceKpi.kpiId),
        );
        if (kpiRecipients.length === 0) continue;
        const retention =
          sourceKpi.kpiMode === "HYBRID" && !sourceKpi.isSupervisoryMode
            ? Number(sourceKpi.managerRetentionPercent || 0)
            : 0;
        const cascadeBasis =
          multiplyBasisByPercent(
            sourceKpi.directBasisValue || "0",
            100 - retention,
          ) || "0";
        const maxBasis = Number(cascadeBasis);

        const otherAllocations = (
          existingAllocationsByKpiId?.[sourceKpi.kpiId]?.allocations || []
        ).filter(
          (a) =>
            !kpiRecipients.some(
              (r) =>
                r.assigneeId === a.assigneeId &&
                (!a.assigneeType || a.assigneeType === r.assigneeType),
            ),
        );
        const previouslyAllocatedBasis = otherAllocations.reduce(
          (sum, a) => sum + (Number(a.directBasisValue) || 0),
          0,
        );
        const stagedBasis = kpiRecipients.reduce(
          (sum, { assigneeId }) =>
            sum + (Number(directBasisAllocations[sourceKpi.kpiId]?.[assigneeId]) || 0),
          0,
        );
        const totalOverallBasis = Math.round((previouslyAllocatedBasis + stagedBasis) * 100) / 100;

        if (totalOverallBasis > maxBasis + 0.01) {
          throw new Error(
            `Total deliverables allocated across all sessions (${totalOverallBasis.toLocaleString()}) cannot exceed the parent quota (${maxBasis.toLocaleString()}) for "${sourceKpi.name}".`,
          );
        }
      }

      // Multi-session Quota Validation: Additive KPIs
      for (const sourceKpi of availableKPIs) {
        const { isAdditive, cascadeTarget } = computeKpiCascadeQuota({ kpi: sourceKpi });
        if (!isAdditive) continue;

        const kpiRecipients = recipients.filter((recipient) =>
          recipient.kpiIds.has(sourceKpi.kpiId),
        );
        if (kpiRecipients.length === 0) continue;

        if (isWholeTargetUnit(sourceKpi) && Number.isSafeInteger(resolveAnnualKpiTarget(sourceKpi)) &&
            kpiRecipients.some(({ assigneeId }) => {
              const target = targets[sourceKpi.kpiId]?.[assigneeId];
              return target != null && (!Number.isSafeInteger(target) || target < 0);
            })) {
          throw new Error("Enter whole-number targets for " + sourceKpi.name + ".");
        }

        const otherAllocations = (
          existingAllocationsByKpiId?.[sourceKpi.kpiId]?.allocations || []
        ).filter(
          (a) =>
            !kpiRecipients.some(
              (r) =>
                r.assigneeId === a.assigneeId &&
                (!a.assigneeType || a.assigneeType === r.assigneeType),
            ),
        );
        const previouslyAllocatedTarget = otherAllocations.reduce(
          (sum, a) => sum + (Number(a.targetValue) || 0),
          0,
        );
        const stagedTarget = kpiRecipients.reduce(
          (sum, { assigneeId }) =>
            sum + (Number(targets[sourceKpi.kpiId]?.[assigneeId]) || 0),
          0,
        );
        const totalOverallTarget = previouslyAllocatedTarget + stagedTarget;
        const tolerance = isShareablePercentageTarget(sourceKpi) ? 1e-8 : 0.01;
        if (totalOverallTarget > cascadeTarget + tolerance) {
          throw new Error(
            `Total target allocated across all sessions (${totalOverallTarget.toLocaleString()}) cannot exceed the parent goal target (${cascadeTarget.toLocaleString()}) for "${sourceKpi.name}".`,
          );
        }
      }

      // Ratio Formula Q1-Q4 Numerator/Denominator Allocation Validation
      for (const sourceKpi of availableKPIs) {
        const ratioPool = ratioFormulaPools[sourceKpi.kpiId];
        if (!ratioPool) continue;
        const kpiRecipients = recipients.filter((recipient) =>
          recipient.kpiIds.has(sourceKpi.kpiId),
        );
        if (kpiRecipients.length === 0) continue;

        const otherChildPlans = Object.entries(
          existingChildFormulaPlans[sourceKpi.kpiId] || {},
        )
          .filter(
            ([assigneeId]) =>
              !kpiRecipients.some((r) => r.assigneeId === assigneeId),
          )
          .map(([, plans]) => plans);
        const stagedRows = kpiRecipients.map(
          (r) =>
            formulaQuarterAllocations[sourceKpi.kpiId]?.[r.assigneeId] ??
            buildEmptyRatioQuarters(),
        );
        const validation = validateRatioFormulaAllocations(
          ratioPool,
          stagedRows,
          otherChildPlans,
        );
        if (!validation.valid) {
          throw new Error(
            `Finish allocating Q1–Q4 ${ratioPool.numeratorLabel} and ${ratioPool.denominatorLabel} for "${sourceKpi.name}" (${validation.firstIssue || "totals do not match"}).`,
          );
        }
      }

      const { data } = await client.query({ query: GET_ME });
      const assignerId = data?.me?.employeeId;
      if (!assignerId) throw new Error("Could not identify current user ID");

      const basisTargetsByAllocation = new Map<
        string,
        Array<{ timeline: string; value: string }>
      >();
      for (const sourceKpi of availableKPIs) {
        if (sourceKpi.calculationBasisSource !== "DIRECT_VALUE") continue;
        const kpiRecipients = recipients.filter((recipient) =>
          recipient.kpiIds.has(sourceKpi.kpiId),
        );
        if (kpiRecipients.length === 0) continue;

        const parentQuarterTargets = (sourceKpi.directBasisTargets || [])
          .filter((target) => /-Q[1-4]$/i.test(target.timeline))
          .sort((left, right) => left.timeline.localeCompare(right.timeline));
        if (parentQuarterTargets.length !== 4) continue;

        const cascadePercent =
          sourceKpi.kpiMode === "HYBRID" && !sourceKpi.isSupervisoryMode
            ? 100 - Number(sourceKpi.managerRetentionPercent || 0)
            : 100;
        const quarterAllocations = allocateBasisQuarters(
          kpiRecipients.map(
            ({ assigneeId }) =>
              directBasisAllocations[sourceKpi.kpiId]?.[assigneeId] || "",
          ),
          parentQuarterTargets.map(
            (target) =>
              multiplyBasisByPercent(target.value, cascadePercent) || "",
          ),
        );
        if (quarterAllocations) {
          kpiRecipients.forEach((recipient, index) => {
            const quarters = quarterAllocations[index];
            basisTargetsByAllocation.set(
              `${recipientKey(recipient.assigneeType, recipient.assigneeId)}:${sourceKpi.kpiId}`,
              parentQuarterTargets.map((target, quarterIndex) => ({
                timeline: target.timeline,
                value: quarters[`q${quarterIndex + 1}` as keyof typeof quarters],
              })),
            );
          });
        }
      }

      const remainingQuartersByKpi = new Map<string, ReturnType<typeof buildAssignedQuarterTargets>>();
      const recipientInputs = recipients.map((recipient) => ({
        assigneeType: recipient.assigneeType,
        assigneeId: recipient.assigneeId,
        kpiAllocations: [...recipient.kpiIds].map((kpiId) => {
          const sourceKpi = availableKPIs.find((kpi) => kpi.kpiId === kpiId);
          if (!sourceKpi) {
            throw new Error(`KPI ${kpiId} is no longer available`);
          }
          const isDirectBasis =
            sourceKpi.calculationBasisSource === "DIRECT_VALUE";
          const targetValue = isDirectBasis
            ? resolveAnnualKpiTarget(sourceKpi)
            : targets[kpiId]?.[recipient.assigneeId];
          if (targetValue == null) {
            throw new Error(`Enter a target for "${sourceKpi.name}"`);
          }
          const directBasisValue = isDirectBasis
            ? directBasisAllocations[kpiId]?.[recipient.assigneeId] || ""
            : undefined;
          const timeline =
            sourceKpi.targets?.find((target) => !target.timeline.includes("-Q"))
              ?.timeline ||
            sourceKpi.directBasisTargets?.find(
              (target) => !target.timeline.includes("-Q"),
            )?.timeline ||
            sourceObjective.strategicPeriod?.startDate?.slice(0, 4) ||
            "2026";
          let quarterlyTargets = buildAssignedQuarterTargets(sourceKpi, targetValue, timeline);
          const { isAdditive, cascadeTarget } = computeKpiCascadeQuota({ kpi: sourceKpi });
          const isPoints = isShareablePercentageTarget(sourceKpi);
          if (isAdditive &&
              (isPoints || (isWholeTargetUnit(sourceKpi) && Number.isSafeInteger(cascadeTarget))) &&
              sourceKpi.targets?.filter(({ timeline }) => /-Q[1-4]$/i.test(timeline)).length === 4) {
            let remaining = remainingQuartersByKpi.get(kpiId);
            if (!remaining) {
              const assigned = existingAllocationsByKpiId?.[kpiId]?.allocations ?? [];
              remaining = buildAssignedQuarterTargets(sourceKpi, cascadeTarget, timeline).map((quarter) => {
                const used = assigned
                  .filter((child) => !recipients.some((candidate) =>
                    candidate.kpiIds.has(kpiId) && candidate.assigneeId === child.assigneeId &&
                    (!child.assigneeType || candidate.assigneeType === child.assigneeType)))
                  .reduce((sum, child) => sum + Number(child.targets?.find((item) => item.timeline === quarter.timeline)?.target ?? 0), 0);
                const scale = isPoints ? 10000 : 1;
                return { ...quarter, target: Math.max(0, Math.floor((quarter.target - used) * scale + 1e-8) / scale) };
              });
            }
            if (targetValue > remaining.reduce((sum, quarter) => sum + quarter.target, 0) + 1e-8)
              throw new Error("The remaining quarter quotas cannot cover the requested target for " + sourceKpi.name + ".");
            quarterlyTargets = buildAssignedQuarterTargets(
              { ...sourceKpi, kpiMode: "AGGREGATED", targets: remaining },
              targetValue,
              timeline,
            );
            const next = remaining.map((quarter, index) => ({ ...quarter, target: quarter.target - quarterlyTargets[index].target }));
            remainingQuartersByKpi.set(kpiId, next);
          }
          const ratioPool = ratioFormulaPools[kpiId];
          const formulaQuarterInputs = ratioPool
            ? (
                formulaQuarterAllocations[kpiId]?.[recipient.assigneeId] ??
                (ratioPool.isSupervisoryMode
                  ? buildFullSupervisoryRatioQuarters(ratioPool)
                  : buildEmptyRatioQuarters())
              ).map((q) => ({
                quarterNumber: q.quarterNumber,
                numeratorPlannedValue: q.numeratorPlannedValue,
                denominatorPlannedValue: q.denominatorPlannedValue,
              }))
            : undefined;
          return {
            kpiId,
            targetValue,
            targets: quarterlyTargets,
            directBasisValue,
            directBasisTargets:
              isDirectBasis && directBasisValue
                ? (basisTargetsByAllocation.get(
                    `${recipientKey(recipient.assigneeType, recipient.assigneeId)}:${kpiId}`,
                  ) ??
                  buildDirectBasisTargets(
                    timeline,
                    splitBasisEvenly(directBasisValue),
                  ))
                : undefined,
            formulaQuarterInputs,
          };
        }),
      }));

      const { data: cascadeData } = await cascadeObjectiveV2({
        variables: {
          input: {
            objectiveId: sourceObjective.objectiveId,
            assignerId,
            recipients: recipientInputs,
          },
        },
        refetchQueries: [
          { query: GET_OBJECTIVES, variables: { page: 1, limit: 1000 } },
          { query: GET_KPIS, variables: { page: 1, limit: 1000 } },
        ],
        awaitRefetchQueries: true,
      });

      const result = cascadeData?.cascadeObjectiveV2;
      if (!result) {
        throw new Error("The server did not return a cascade result.");
      }
      const confirmedCount = result.createdCount + result.updatedCount;
      if (
        confirmedCount !== recipients.length ||
        result.children.length !== recipients.length
      ) {
        throw new Error(
          `The server confirmed ${confirmedCount} of ${recipients.length} cascades. No partial cascade was committed; refresh and try again.`,
        );
      }

      const counts = recipients.reduce<Record<AssigneeType, number>>(
        (totals, recipient) => {
          totals[recipient.assigneeType] = (totals[recipient.assigneeType] || 0) + 1;
          return totals;
        },
        { DIVISION: 0, DEPARTMENT: 0, UNIT: 0, PERSONNEL: 0 },
      );
      const cascadeSummary = (
        [
          ["DIVISION", "division"],
          ["DEPARTMENT", "department"],
          ["UNIT", "unit"],
          ["PERSONNEL", "employee"],
        ] as const
      )
        .filter(([type]) => counts[type] > 0)
        .map(([type, label]) =>
          `${counts[type]} ${label}${counts[type] === 1 ? "" : "s"}`,
        )
        .join(", ");

      toast.success(`Cascaded successfully to ${confirmedCount} assignees`, {
        description: `${cascadeSummary} created or updated atomically.`,
      });
      clearAssignments();
      clearSelectedAssignees();
      onSuccess?.();
      onClose();
    } catch (error: unknown) {
      appLogger.error("Assignment failed", error);
      toast.error("Assignment failed", {
        description: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return { handleSubmit, isSubmitting };
}
