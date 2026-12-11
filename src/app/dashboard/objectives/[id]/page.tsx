"use client";
import React, { useState, useMemo } from "react";
import { useParams, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, Handshake, Plus, Users, Send } from "lucide-react";
import { useObjective } from "@/hooks/objectives/useObjectives";
import { useKPIs } from "@/hooks/objectives/useKPIs";
import { useQuery } from "@apollo/client";
import { GET_OBJECTIVES } from "@/lib/graphql/queries/objectives";
import { GET_KPI_CONTRIBUTION_LINKS } from "@/lib/graphql/queries/supportRelationships";
import type { Kpi, KpiContributionLink } from "@/types/graphql";
import { GET_DIVISIONS } from "@/lib/graphql/queries/divisions";
import { GET_DEPARTMENTS } from "@/lib/graphql/queries/departments";
import { GET_EMPLOYEES } from "@/lib/graphql/queries/employees";
import { GET_KPI_SUBMISSIONS } from "@/lib/graphql/queries/submissions";
import { kpiSubmissionsQueryVariables } from "@/hooks/submissions/submissionQueryVariables";
import KPIList from "@/components/features/objectives/KPIList";
import YearSelector from "@/components/objectives/YearSelector";
// import KPIForm from "@/components/objectives/KPIForm"; // Removed KPIForm
import CreateKPIForm from "@/components/objectives/CreateKPIForm";
import UpdateKPIForm from "@/components/objectives/UpdateKPIForm";
import BulkSubmitDialog from "@/components/submissions/BulkSubmitDialog";
import ObjectiveWithKPIsSubmitDialog from "@/components/submissions/ObjectiveWithKPIsSubmitDialog";
import AssignObjectiveDialog from "@/components/objectives/AssignObjectiveDialog";
import { toast } from "sonner";
import {
  canAssignDownstream,
  getAssignDownstreamLabel,
  isDepartmentLevelObjective,
  isDivisionLevelObjective,
} from "@/lib/objectives/cascadeApproval";
import { isTopLevelCorporateObjective } from "@/lib/objectives/kpiWeightScope";
import { getYearlyTotals } from "@/utils/strategic/kpi-math";
import { isKpiSubmittable } from "@/lib/objectives/submissionLevel";
import { buildObjectiveKpiAssignments } from "@/lib/objectives/kpiAssignments";
import type { Objective } from "@/types/graphql";

export default function ObjectiveDetailPage() {
  const params = useParams();
  const router = useRouter();
  const objectiveId = params.id as string;
  const [showAddKPI, setShowAddKPI] = useState(false);
  const [editingKPI, setEditingKPI] = useState<string | null>(null);
  const [selectedKPIs, setSelectedKPIs] = useState<string[]>([]);
  const [showAssignDialog, setShowAssignDialog] = useState(false);

  // Fetch objective details
  const {
    objective,
    loading: objectiveLoading,
    error: objectiveError,
    refetch: refetchObjective,
  } = useObjective({
    objectiveId,
  });

  // Fetch KPIs for this objective
  const {
    kpis,
    loading: kpisLoading,
    error: kpisError,
    refetch,
  } = useKPIs({
    // Fetch a large page so client-side filtering by objectiveId doesn't miss items=
    page: 1,
    limit: 1000,
    strategicObjectiveId: objectiveId,
  });

  // Fetch divisions and departments to resolve assignee name
  const { data: divisionsData } = useQuery(GET_DIVISIONS, {
    variables: { page: 1, limit: 100 },
  });
  const { data: departmentsData } = useQuery(GET_DEPARTMENTS, {
    variables: { page: 1, limit: 100 },
  });
  const { data: employeesData } = useQuery(GET_EMPLOYEES, {
    variables: { page: 1, limit: 1000 },
  });
  const { data: contributionLinksData } = useQuery<{
    kpiContributionLinks: { items: KpiContributionLink[] };
  }>(GET_KPI_CONTRIBUTION_LINKS, {
    variables: { page: 1, limit: 1000 },
    skip: objective?.cascadeType !== "SUPPORT",
  });

  // Fetch all objectives to check for children (assignment status)
  const { data: allObjectivesData } = useQuery(GET_OBJECTIVES, {
    variables: { page: 1, limit: 1000 }, // Large page to get all objectives
  });

  // Fetch KPI submissions specifically to get rejection reasons
  const { data: kpiSubmissionsData1 } = useQuery(GET_KPI_SUBMISSIONS, {
    variables: kpiSubmissionsQueryVariables("DIVISION"),
  });
  const { data: kpiSubmissionsData2 } = useQuery(GET_KPI_SUBMISSIONS, {
    variables: kpiSubmissionsQueryVariables("DEPARTMENT"),
  });
  const { data: kpiSubmissionsData3 } = useQuery(GET_KPI_SUBMISSIONS, {
    variables: kpiSubmissionsQueryVariables("PERSONNEL"),
  });

  // Combine all KPI submission data
  const submissionsData = {
    submissions: {
      items: [
        ...(kpiSubmissionsData1?.submissions?.items || []),
        ...(kpiSubmissionsData2?.submissions?.items || []),
        ...(kpiSubmissionsData3?.submissions?.items || []),
      ],
    },
  };

  const divisions = divisionsData?.divisions?.items || [];
  const departments = departmentsData?.departments?.items || [];
  const employees = employeesData?.employees?.items || [];
  const allObjectives = allObjectivesData?.objectives?.items || [];
  // Build rejection reasons map for KPIs
  const kpiRejectionReasons = useMemo(() => {
    const reasonsMap: Record<string, string> = {};
    const items = submissionsData?.submissions?.items || [];

    items.forEach(
      (submission: {
        status: string;
        reason?: string;
        type: string;
        kpi?: { kpiId: string };
        objective?: { objectiveId: string; kpis?: Array<{ kpiId: string }> };
      }) => {
        if (submission.status === "REJECTED" && submission.reason) {
          if (submission.type === "KPI" && submission.kpi?.kpiId) {
            // Direct KPI submission
            reasonsMap[submission.kpi.kpiId] = submission.reason || "";
          } else if (
            submission.type === "OBJECTIVE" &&
            submission.objective?.kpis
          ) {
            // KPIs within rejected objective - inherit objective's reason
            (
              submission.objective.kpis as Array<{
                kpiId: string;
                status: string;
              }>
            ).forEach((kpi) => {
              if (kpi.status === "REJECTED") {
                reasonsMap[kpi.kpiId] = submission.reason || "";
              }
            });
          }
        }
      },
    );
    return reasonsMap;
  }, [submissionsData]);

  // Filter KPIs for this specific objective (handle null objectives, fallback to embedded objective.kpis)
  const objectiveKPIs = useMemo(() => {
    const fromGlobal = kpis.filter(
      (kpi) =>
        kpi.objective?.objectiveId === objectiveId ||
        (kpi as any).strategicObjectiveId === objectiveId,
    );
    const sourceList =
      fromGlobal.length > 0
        ? fromGlobal
        : kpis.length > 0
          ? kpis
          : ((objective?.kpis ?? []) as unknown as Kpi[]);

    // For Department/Division unit objectives, only display the parent department-level KPIs.
    // Exclude individual employee child KPIs cascaded from those parent KPIs so they don't appear as duplicates.
    const isUnitObjective =
      objective?.type === "DEPARTMENT" ||
      objective?.type === "DIVISION" ||
      objective?.assigneeType === "DEPARTMENT" ||
      objective?.assigneeType === "DIVISION";

    if (isUnitObjective) {
      const parentIdsInList = new Set(sourceList.map((k) => k.kpiId));
      return sourceList.filter((kpi) => {
        const parentKpiId = kpi.parent?.kpiId || (kpi as any).parentId;
        if (parentKpiId && parentIdsInList.has(parentKpiId)) return false;
        if (
          (kpi.assigneeType === "PERSONNEL" ||
            (kpi as any).assigneeType === "EMPLOYEE") &&
          parentKpiId
        ) {
          return false;
        }
        return true;
      });
    }

    return sourceList;
  }, [
    kpis,
    objectiveId,
    objective?.kpis,
    objective?.type,
    objective?.assigneeType,
  ]);
  const parentKpiIdsForChildren = useMemo(
    () => objectiveKPIs.map((kpi) => kpi.kpiId).filter(Boolean),
    [objectiveKPIs],
  );
  const parentKpiOrganizationId = objectiveKPIs[0]?.organizationId;
  const {
    kpis: childKpis,
    refetch: refetchChildKpis,
  } = useKPIs(
    {
      page: 1,
      limit: 1000,
      parentIds: parentKpiIdsForChildren,
      ...(parentKpiOrganizationId
        ? { organizationId: parentKpiOrganizationId }
        : {}),
    },
    { skip: parentKpiIdsForChildren.length === 0 },
  );
  const allKpisWithChildren = useMemo(() => {
    const combined = kpis.length > 0 ? [...kpis, ...childKpis] : [...objectiveKPIs, ...childKpis];
    const seen = new Set<string>();
    return combined.filter((item) => {
      if (!item?.kpiId || seen.has(item.kpiId)) return false;
      seen.add(item.kpiId);
      return true;
    });
  }, [kpis, childKpis, objectiveKPIs]);
  const objectiveLocalKPIs = ((objective?.kpis ?? []) as unknown as Kpi[]);
  const contributionLinks = contributionLinksData?.kpiContributionLinks?.items ?? [];
  const contributionLinksByKpi = useMemo(() => {
    return contributionLinks.reduce<Record<string, KpiContributionLink[]>>(
      (linksByKpi, link) => {
        const kpiId = link.supportingKpi.kpiId;
        linksByKpi[kpiId] = [...(linksByKpi[kpiId] ?? []), link];
        return linksByKpi;
      },
      {},
    );
  }, [contributionLinks]);

  // Weight allocation is per objective (100% budget on this objective only)
  const kpisForWeight = useMemo(
    () => objectiveKPIs.filter((k) => k.status !== "REJECTED"),
    [objectiveKPIs],
  );

  // Function to check if objective has been assigned (has children)
  const hasBeenAssigned = () => {
    return (allObjectives as Array<{ parent?: { objectiveId: string } }>).some(
      (obj) => obj.parent?.objectiveId === objectiveId,
    );
  };

  const kpiAssignmentsSummary = useMemo(
    () =>
      buildObjectiveKpiAssignments({
        parentKpis: objectiveKPIs,
        childKpis: allKpisWithChildren,
        childObjectives: (allObjectives as Objective[]).filter(
          (obj) => obj.parent?.objectiveId === objectiveId,
        ),
        lookups: {
          divisions: divisions as Array<{ divisionId: string; name: string }>,
          departments: departments as Array<{
            departmentId: string;
            name: string;
          }>,
          employees: employees as Array<{
            employeeId: string;
            fullName: string;
          }>,
          parentObjectiveType: objective?.type,
        },
      }),
    [
      objectiveKPIs,
      allKpisWithChildren,
      allObjectives,
      objectiveId,
      divisions,
      departments,
      employees,
      objective?.type,
    ],
  );

  const hasKpiLevelAssignments = useMemo(
    () =>
      Object.values(kpiAssignmentsSummary.byKpiId).some(
        (entries) => entries.length > 0,
      ),
    [kpiAssignmentsSummary.byKpiId],
  );

  // Removed unused getChildObjective function

  // Removed unused functions getAssigneeName and getAssigneeType

  const handleBack = () => {
    router.back();
  };

  const isApprovedObjective = (obj?: typeof objective | null) =>
    obj?.status === "APPROVED" ||
    obj?.cascadeStatus === "approved" ||
    Boolean(obj?.approvedAt);

  const handleAddKPI = () => {
    if (isApprovedObjective(objective)) {
      toast.error("Approved objectives are locked and cannot be edited.");
      return;
    }
    setShowAddKPI(true);
    setEditingKPI(null);
  };

  const handleEditKPI = (kpiId: string) => {
    if (isApprovedObjective(objective)) {
      toast.error("Approved objectives are locked and cannot be edited.");
      return;
    }
    setEditingKPI(kpiId);
    setShowAddKPI(true);
  };

  const handleKPISuccess = async () => {
    setShowAddKPI(false);
    setEditingKPI(null);
    await refetch();
    await refetchObjective();
  };

  // KPI Selection handlers
  const handleSelectKPI = (kpiId: string) => {
    setSelectedKPIs((prev) =>
      prev.includes(kpiId)
        ? prev.filter((id) => id !== kpiId)
        : [...prev, kpiId],
    );
  };

  const handleSelectAllKPIs = () => {
    const allKPIIds = objectiveKPIs.map((kpi) => kpi.kpiId);
    const allSelected = allKPIIds.every((id) => selectedKPIs.includes(id));

    if (allSelected) {
      setSelectedKPIs((prev) => prev.filter((id) => !allKPIIds.includes(id)));
    } else {
      setSelectedKPIs((prev) => [...new Set([...prev, ...allKPIIds])]);
    }
  };

  // Prepare data for bulk KPI submission
  const selectedKPIsForSubmission = useMemo(() => {
    if (!objective) return [];

    const filteredKPIs = objectiveKPIs
      .filter(
        (kpi) =>
          selectedKPIs.includes(kpi.kpiId) && isKpiSubmittable(kpi.status),
      )
      .map((kpi) => {
        return {
          itemId: kpi.kpiId,
          itemName: kpi.name,
          objectiveType: objective.type,
          assigneeType: objective.assigneeType,
          parentId: objective.parent?.objectiveId,
          itemType: "kpi" as const,
        };
      });

    return filteredKPIs;
  }, [objectiveKPIs, selectedKPIs, objective]);

  const handleBulkKPISubmitSuccess = () => {
    setSelectedKPIs([]);
    toast.success(
      `${selectedKPIsForSubmission.length} KPI(s) submitted for approval`,
    );
    refetch();
  };

  const handleAssignSuccess = () => {
    setShowAssignDialog(false);
    void refetch();
    void refetchChildKpis();
    void refetchObjective();
  };

  if (objectiveLoading) {
    return (
      <div className="flex flex-col gap-6 px-2 md:px-6 py-8">
        <div className="animate-pulse">
          <div className="h-8 bg-gray-200 rounded w-1/3 mb-4"></div>
          <div className="h-32 bg-gray-200 rounded"></div>
        </div>
      </div>
    );
  }

  if (objectiveError || !objective) {
    return (
      <div className="flex flex-col gap-6 px-2 md:px-6 py-8">
        <div className="flex items-center gap-2 mb-4">
          <Button variant="ghost" size="icon" onClick={handleBack}>
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <h1 className="text-2xl font-bold text-red-600">
            Error Loading Objective
          </h1>
        </div>
        <div className="bg-red-50 border border-red-200 rounded-lg p-6">
          <p className="text-red-800">
            {objectiveError?.message || "Failed to load objective details"}
          </p>
        </div>
      </div>
    );
  }

  const statusColors: Record<string, string> = {
    NOT_SUBMITTED: "bg-pink-100 text-pink-600",
    PENDING: "bg-yellow-100 text-yellow-600",
    APPROVED: "bg-green-100 text-green-600",
    REJECTED: "bg-red-100 text-red-600",
  };

  const typeColors: Record<string, string> = {
    CORPORATE: "bg-purple-100 text-purple-600",
    DIVISION: "bg-blue-100 text-blue-600",
    DEPARTMENT: "bg-green-100 text-green-600",
    PERSONNEL: "bg-orange-100 text-orange-600",
    UNIT: "bg-teal-100 text-teal-600",
  };

  const objectiveContext = {
    ...objective,
    parentId: objective.parent?.objectiveId ?? null,
  };

  const isObjectiveLocked =
    objective.status === "APPROVED" ||
    objective.cascadeStatus === "approved" ||
    Boolean(objective.approvedAt);
  const assignDownstream = canAssignDownstream(objectiveContext, objectiveKPIs);
  const isUnitObjective = objective.assigneeType === "UNIT" || objective.type === "UNIT";
  const supportsDownstreamAssignment =
    isUnitObjective ||
    isTopLevelCorporateObjective(objectiveContext) ||
    isDivisionLevelObjective(objectiveContext) ||
    isDepartmentLevelObjective(objectiveContext);
  const showAssignButton =
    supportsDownstreamAssignment &&
    (assignDownstream.allowed || (!isObjectiveLocked && !hasBeenAssigned()));
  const showSubmitButton =
    !isObjectiveLocked &&
    !isTopLevelCorporateObjective(objectiveContext) &&
    (objective.status === "NOT_SUBMITTED" || objective.status === "REJECTED");

  if (showAddKPI) {
    if (editingKPI) {
      return (
        <UpdateKPIForm
          kpiId={editingKPI}
          objective={objective}
          onSuccess={handleKPISuccess}
          onCancel={() => setShowAddKPI(false)}
          existingKPIs={kpisForWeight}
        />
      );
    }

    return (
      <CreateKPIForm
        objectiveId={objectiveId}
        objective={objective}
        onSuccess={handleKPISuccess}
        onCancel={() => setShowAddKPI(false)}
        existingKPIs={kpisForWeight}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6 px-2 md:px-6 py-8">
      {/* Header */}
      <div className="flex items-center gap-4 mb-6">
        <Button variant="ghost" size="icon" onClick={handleBack}>
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <div className="flex-1">
          <h1 className="text-2xl md:text-3xl font-bold text-[#3F3F46] mb-2">
            {(objective.title || objective.name || "").trim() ||
              objective.parent?.title ||
              objective.parent?.name ||
              "Unnamed Objective"}
          </h1>
          <div className="flex flex-wrap gap-2">
            <Badge className={`${typeColors[objective.type]} border-0`}>
              {objective.type}
            </Badge>
            <Badge className={`${statusColors[objective.status]} border-0`}>
              {objective.status
                ? objective.status.replace("_", " ")
                : "Unknown"}
            </Badge>
            {hasBeenAssigned() && (
              <Badge
                variant="outline"
                className="text-green-600 border-green-600 text-xs font-medium"
              >
                Assigned
              </Badge>
            )}
          </div>
        </div>

        <div className="flex gap-3">
          {/* Submit button - show for unsubmitted objectives that are not corporate and have KPIs */}
          {showSubmitButton &&
            ((objective.kpis?.length ?? 0) > 0 ? (
              <ObjectiveWithKPIsSubmitDialog
                objectiveId={objective.objectiveId}
                objectiveName={
                  objective.title || objective.name || "Unnamed Objective"
                }
                objectiveType={objective.type}
                assigneeType={objective.assigneeType}
                parentId={objective.parent?.objectiveId}
                associatedKPIs={objectiveKPIs}
                onSubmitSuccess={() => {
                  refetch();
                  refetchObjective();
                }}
              >
                <Button className="bg-blue-600 hover:bg-blue-700 text-white">
                  <Send className="w-4 h-4 mr-2" />
                  Submit for Approval
                </Button>
              </ObjectiveWithKPIsSubmitDialog>
            ) : (
              <Button
                disabled
                className="bg-gray-300 text-gray-500 cursor-not-allowed"
              >
                <Send className="w-4 h-4 mr-2" />
                Submit for Approval
                <span className="ml-2 text-xs">(Add KPI first)</span>
              </Button>
            ))}

          {/* Keep downstream assignment available after KPI approval. */}
          {showAssignButton && (
            <Button
              onClick={() => {
                if (assignDownstream.allowed) {
                  setShowAssignDialog(true);
                }
              }}
              disabled={!assignDownstream.allowed}
              className={
                assignDownstream.allowed
                  ? "bg-green-600 hover:bg-green-700 text-white"
                  : "bg-gray-300 text-gray-500 cursor-not-allowed"
              }
              title={assignDownstream.reason}
            >
              <Users className="w-4 h-4 mr-2" />
              {getAssignDownstreamLabel(objectiveContext)}
              {!assignDownstream.allowed && assignDownstream.reason && (
                <span className="ml-2 text-xs">
                  (
                  {assignDownstream.reason.includes("approval")
                    ? "Requires Approval"
                    : assignDownstream.reason}
                  )
                </span>
              )}
            </Button>
          )}
        </div>

        {/* Assignment info - display per KPI who each KPI is assigned to */}
        {(hasBeenAssigned() || hasKpiLevelAssignments) && (
          <div className="bg-green-50 border border-green-200 rounded-lg p-4">
            <h3 className="text-sm font-medium text-green-900 mb-3">
              {objective.type === "CORPORATE"
                ? "Assignments by KPI:"
                : objective.type === "DIVISION"
                  ? "Assigned Departments by KPI:"
                  : "Assigned Employees by KPI:"}
            </h3>
            <div className="space-y-3">
              {objectiveKPIs.map((kpi) => {
                const entries =
                  kpiAssignmentsSummary.byKpiId[kpi.kpiId] ?? [];
                return (
                  <div
                    key={kpi.kpiId}
                    className="rounded-md border border-green-200/80 bg-white/80 p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <span className="text-sm font-semibold text-green-950">
                        {kpi.name}
                      </span>
                      <Badge
                        variant="outline"
                        className="text-xs border-green-300 text-green-800"
                      >
                        Weight: {kpi.weight}%
                      </Badge>
                    </div>
                    {entries.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        {entries.map((entry) => (
                          <span
                            key={entry.key}
                            className="inline-flex items-center gap-1.5 rounded-full bg-green-100/80 px-2.5 py-0.5 text-xs font-medium text-green-800 border border-green-200"
                          >
                            <span className="w-1.5 h-1.5 bg-green-600 rounded-full" />
                            <span>
                              {entry.assigneeTypeLabel}: {entry.assigneeName}
                            </span>
                            {entry.assignmentType === "SUPPORT" && (
                              <span className="text-[10px] uppercase tracking-wide text-amber-700 font-semibold">
                                (Support)
                              </span>
                            )}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-green-700/70 italic">
                        Not assigned yet
                      </p>
                    )}
                  </div>
                );
              })}

              {kpiAssignmentsSummary.unlinkedChildObjectives.length > 0 && (
                <div className="rounded-md border border-green-200/80 bg-white/60 p-3">
                  <p className="text-xs font-semibold text-green-900 mb-1.5">
                    Other Objective Assignments (no linked KPI yet):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {kpiAssignmentsSummary.unlinkedChildObjectives.map(
                      (item) => (
                        <span
                          key={item.objectiveId}
                          className="inline-flex items-center gap-1.5 rounded-full bg-green-100/80 px-2.5 py-0.5 text-xs font-medium text-green-800 border border-green-200"
                        >
                          <span className="w-1.5 h-1.5 bg-green-600 rounded-full" />
                          <span>
                            {item.assigneeTypeLabel}: {item.assigneeName}
                          </span>
                        </span>
                      ),
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {objective.cascadeType === "SUPPORT" && (
        <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-6">
          <div className="mb-4 flex items-start gap-3">
            <div className="rounded-full bg-amber-100 p-2">
              <Handshake className="h-5 w-5 text-amber-700" />
            </div>
            <div>
              <h2 className="font-semibold text-amber-950">
                Support contribution assignment
              </h2>
              <p className="text-sm text-amber-800">
                This objective supports Corporate outcomes without receiving a
                share of their target or weight. Create local operational KPIs
                to describe and measure your department&apos;s impact.
              </p>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {(objective.supportSources ?? []).map((source) => (
              <div
                key={source.objectiveSupportSourceId}
                className="rounded-lg border border-amber-200 bg-white p-4"
              >
                <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">
                  Corporate KPI supported
                </p>
                <p className="mt-1 font-semibold text-slate-900">
                  {source.sourceCorporateKpi.name}
                </p>
                <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-600">
                  <span>Target: {source.sourceCorporateKpi.targetValue ?? "—"}</span>
                  <span>Weight: {source.sourceCorporateKpi.weight ?? "—"}%</span>
                </div>
                {source.instruction && (
                  <p className="mt-3 text-sm text-slate-700">
                    <span className="font-medium">Instruction:</span>{" "}
                    {source.instruction}
                  </p>
                )}
                {source.expectedImpact && (
                  <p className="mt-2 text-sm text-slate-700">
                    <span className="font-medium">Expected impact:</span>{" "}
                    {source.expectedImpact}
                  </p>
                )}
              </div>
            ))}
          </div>

          <div className="mt-5 rounded-lg border border-amber-300 bg-white p-4">
            <p className="text-sm font-semibold text-amber-950">
              Local KPI results are independent and do not change Corporate KPI achievement.
            </p>
            <p className="mt-1 text-xs text-amber-800">
              These Q1–Q4 results measure this support objective&apos;s local delivery only.
            </p>
          </div>

          <div className="mt-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Local KPI quarterly results</h3>
            {objectiveLocalKPIs.length === 0 ? (
              <p className="rounded-lg border border-dashed border-amber-300 bg-white p-4 text-sm text-slate-600">
                No local KPIs have been created for this support objective.
              </p>
            ) : (
              objectiveLocalKPIs.map((kpi) => {
                const links = contributionLinksByKpi[kpi.kpiId] ?? [];
                const supportedNames = links.map((link) => link.sourceKpi.name);
                return (
                  <div key={kpi.kpiId} className="rounded-lg border border-amber-200 bg-white p-4">
                    <div className="flex flex-col justify-between gap-1 sm:flex-row sm:items-start">
                      <p className="font-medium text-slate-900">{kpi.name}</p>
                      <p className="text-xs text-slate-600">
                        Supports: {supportedNames.length > 0 ? supportedNames.join(", ") : "—"}
                      </p>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
                      {[1, 2, 3, 4].map((quarterNumber) => {
                        const plan = kpi.quarterPlans?.find(
                          (item) => item.quarterNumber === quarterNumber,
                        );
                        const result = kpi.quarterResults?.find(
                          (item) => item.quarterPlanId === plan?.kpiQuarterPlanId,
                        );
                        const formatNumber = (value?: number | null, suffix = "") =>
                          value == null || !Number.isFinite(Number(value))
                            ? "—"
                            : `${Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 })}${suffix}`;
                        return (
                          <div key={quarterNumber} className="rounded-md border bg-slate-50 p-3 text-xs">
                            <p className="font-semibold text-slate-800">Q{quarterNumber}</p>
                            <dl className="mt-2 space-y-1 text-slate-600">
                              <div className="flex justify-between gap-2"><dt>Target</dt><dd>{formatNumber(plan?.effectiveTarget)}</dd></div>
                              <div className="flex justify-between gap-2"><dt>Actual</dt><dd>{formatNumber(result?.finalActual)}</dd></div>
                              <div className="flex justify-between gap-2"><dt>Achievement</dt><dd>{result?.finalAchievementRate == null ? "—" : formatNumber(Number(result.finalAchievementRate) * 100, "%")}</dd></div>
                              <div className="flex justify-between gap-2"><dt>Status</dt><dd>{result?.status ?? plan?.status?.replaceAll("_", " ") ?? "—"}</dd></div>
                              {result?.carryOut != null && (
                                <div className="flex justify-between gap-2"><dt>Carry</dt><dd>{formatNumber(result.carryOut)}</dd></div>
                              )}
                            </dl>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Objective Details Card */}
      <div className="bg-white rounded-lg border p-6">
        <h2 className="text-lg font-semibold mb-4">Objective Details</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <p className="text-sm text-gray-500">Type</p>
            <p className="font-medium">{objective.type}</p>
          </div>
          <div>
            <p className="text-sm text-gray-500">Status</p>
            <p className="font-medium">
              {objective.status
                ? objective.status.replace("_", " ")
                : "Unknown"}
            </p>
          </div>
          {objective.strategicPeriod && (
            <>
              <div>
                <p className="text-sm text-gray-500">Strategic Period</p>
                <p className="font-medium">
                  {new Date(
                    objective.strategicPeriod.startDate,
                  ).toLocaleDateString("en-US", {
                    month: "long",
                    year: "numeric",
                  })}{" "}
                  -{" "}
                  {new Date(
                    objective.strategicPeriod.endDate,
                  ).toLocaleDateString("en-US", {
                    month: "long",
                    year: "numeric",
                  })}
                </p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Year</p>
                <div className="mt-1">
                  <YearSelector period={objective.strategicPeriod} />
                </div>
              </div>
            </>
          )}
          <div>
            <p className="text-sm text-gray-500">Created</p>
            <p className="font-medium">
              {new Date(objective.createdAt).toLocaleDateString("en-US", {
                year: "numeric",
                month: "long",
                day: "numeric",
              })}
            </p>
          </div>
          {objective.parent && (
            <div>
              <p className="text-sm text-gray-500">Assigned From</p>
              <p className="font-medium text-blue-600">
                {objective.parent.name}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* KPIs Section */}
      <div className="bg-white rounded-lg border p-6">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-lg font-semibold">Key Performance Indicators</h2>
          <Button
            onClick={handleAddKPI}
            disabled={isObjectiveLocked}
            className={
              isObjectiveLocked
                ? "bg-gray-300 text-gray-500 cursor-not-allowed"
                : "bg-[#3838EC] hover:bg-[#2e2ed6]"
            }
          >
            <Plus className="w-4 h-4 mr-2" />
            {isObjectiveLocked ? "Adding Disabled (Approved)" : "Add KPI"}
          </Button>
        </div>

        {/* Bulk Actions for KPIs — cascaded objectives only */}
        {!isTopLevelCorporateObjective({
          type: objective.type,
          assigneeType: objective.assigneeType,
          assigneeId: objective.assigneeId,
          parentId: objective.parent?.objectiveId,
        }) &&
          objectiveKPIs.length > 0 &&
          selectedKPIsForSubmission.length > 0 && (
            <div className="mb-4 flex justify-end">
              <BulkSubmitDialog
                items={selectedKPIsForSubmission}
                itemType="kpis"
                onSubmitSuccess={handleBulkKPISubmitSuccess}
              >
                <Button className="bg-blue-600 hover:bg-blue-700 text-white">
                  Submit {selectedKPIsForSubmission.length} KPI
                  {selectedKPIsForSubmission.length !== 1 ? "s" : ""} for
                  Approval
                </Button>
              </BulkSubmitDialog>
            </div>
          )}

        {kpisLoading && objectiveKPIs.length === 0 ? (
          <div className="text-center py-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
            <p className="mt-2 text-gray-600">Loading KPIs...</p>
          </div>
        ) : kpisError && objectiveKPIs.length === 0 ? (
          <div className="text-center py-8">
            <p className="text-red-600">
              Error loading KPIs: {kpisError.message}
            </p>
          </div>
        ) : objectiveKPIs.length === 0 ? (
          <div className="text-center py-8">
            <p className="text-gray-600">
              No KPIs have been added to this objective yet.
            </p>
            <p className="text-sm text-gray-500 mt-2">
              Click &quot;Add KPI&quot; to get started.
            </p>
          </div>
        ) : (
          <KPIList
            kpis={objectiveKPIs}
            allKpis={allKpisWithChildren}
            assignedToByKpiId={kpiAssignmentsSummary.labelsByKpiId}
            onEdit={handleEditKPI}
            onRefresh={async () => {
              await refetch();
              await refetchChildKpis();
              await refetchObjective();
            }}
            selected={selectedKPIs}
            onSelect={handleSelectKPI}
            onSelectAll={handleSelectAllKPIs}
            showBulkActions={true}
            enableSorting={true}
            strategicTargetsById={(function () {
              try {
                const parentId = objective.parent?.objectiveId;

                if (!parentId) return {};

                // Build parent KPI list with targets using global kpis list
                const parentKPIs = kpis.filter(
                  (k) => k.objective?.objectiveId === parentId,
                );

                const map: Record<string, Record<string, number>> = {};

                // Use parent.kpiId matching for accurate target cascading
                objectiveKPIs.forEach((childKpi) => {
                  const parentKpiId = childKpi.parent?.kpiId;
                  const parentKpi = parentKpiId
                    ? parentKPIs.find((pk) => pk.kpiId === parentKpiId)
                    : null;

                  // Debug: Child KPI ${childKpi.name} (${childKpi.kpiId}) -> Parent KPI ${parentKpi?.name || 'None'}

                  if (!parentKpi?.targets) {
                    // Fallback to index-based if no direct parent ID is found (legacy or special case)
                    // But usually, parent.kpiId should be there
                    map[childKpi.kpiId] = {};
                    return;
                  }

                  map[childKpi.kpiId] = getYearlyTotals(
                    parentKpi.targets || [],
                    parentKpi,
                  ).totals;
                });

                return map;
              } catch (error) {
                console.error("❌ Error in strategicTargetsById:", error);
                return {} as Record<string, Record<string, number>>;
              }
            })()}
            childQuartersByParentId={(function () {
              try {
                // If this is a corporate objective, build child quarters map
                if (objective.type !== "CORPORATE") return {};

                // Find all child objectives that inherit from this corporate objective
                const childObjectives = (
                  allObjectives as Array<{
                    objectiveId: string;
                    parent?: { objectiveId: string } | null;
                  }>
                ).filter((obj) => obj.parent?.objectiveId === objectiveId);

                const map: Record<
                  string,
                  Record<
                    string,
                    { q1?: number; q2?: number; q3?: number; q4?: number }
                  >
                > = {};

                // For each corporate KPI, collect quarters from all child KPIs
                objectiveKPIs.forEach((corporateKpi, kpiIndex) => {
                  const yearQuartersMap: Record<
                    string,
                    { q1?: number; q2?: number; q3?: number; q4?: number }
                  > = {};

                  // Collect quarterly data from all child objectives for this KPI index
                  childObjectives.forEach(
                    (childObj: { objectiveId: string }) => {
                      const childKpis = kpis.filter(
                        (k) =>
                          k.objective?.objectiveId === childObj.objectiveId,
                      );
                      const childKpi = childKpis[kpiIndex]; // Match by index

                      if (childKpi?.targets) {
                        childKpi.targets.forEach(
                          (target: { timeline: string; target: number }) => {
                            const parts = target.timeline.split("-");
                            if (parts.length === 2) {
                              const [year, quarter] = parts;
                              if (quarter.startsWith("Q")) {
                                if (!yearQuartersMap[year]) {
                                  yearQuartersMap[year] = {};
                                }
                                const quarterNum = quarter.toLowerCase() as
                                  "q1" | "q2" | "q3" | "q4";
                                yearQuartersMap[year][quarterNum] =
                                  (yearQuartersMap[year][quarterNum] || 0) +
                                  Number(target.target || 0);
                              }
                            }
                          },
                        );
                      }
                    },
                  );

                  map[corporateKpi.kpiId] = yearQuartersMap;
                });

                return map;
              } catch (error) {
                console.error("Error building childQuartersByParentId:", error);
                return {};
              }
            })()}
            kpiRejectionReasons={kpiRejectionReasons}
            currentObjective={{
              type: objective.type,
              parent: objective.parent
                ? {
                    objectiveId: objective.parent.objectiveId,
                    name: objective.parent.name,
                  }
                : null,
            }}
          />
        )}
      </div>

      {/* Assign Objective Dialog */}
      <AssignObjectiveDialog
        open={showAssignDialog}
        onOpenChange={setShowAssignDialog}
        objective={objective}
        kpis={objectiveKPIs}
        onSuccess={handleAssignSuccess}
      />
    </div>
  );
}
