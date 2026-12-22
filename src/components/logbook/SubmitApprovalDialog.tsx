"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@apollo/client";
import { invalidateLogbookScorecardCaches } from "@/lib/graphql/cache-invalidation";
import { UPDATE_LOGBOOK_ENTRY } from "@/lib/graphql/mutations/logbook";
import {
  GET_LOGBOOK_ENTRY,
  GET_LOGBOOK_FORMULA_FOR_CONTEXT,
  GET_ELIGIBLE_EVIDENCE_APPROVERS,
  RESOLVE_LOGBOOK_EVIDENCE_PLAN,
} from "@/lib/graphql/queries/logbook";
import {
  isDriveEvidenceValue,
  uploadLogbookEvidence,
} from "@/utils/logbookEvidenceUpload";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  AlertCircle,
  Loader2,
  XIcon,
  PlusIcon,
  TrashIcon,
  UploadIcon,
} from "lucide-react";
import { AttachmentTrigger } from "@/components/files/AttachmentTrigger";
import {
  getOrderedLogbookFormulaSources,
  isLogbookFormulaCalculationType,
  logbookFormulaSourceName,
  type FrontendLogbookItem,
  type LogbookEvidencePlan,
  type LogbookEvidenceType,
  type LogbookFormulaForContextQueryData,
  type LogbookFormulaForContextQueryVariables,
} from "@/types/logbook";
import { useUser } from "@/stores";
import {
  getQuarterPlanSubmissionBlock,
  isQuarterPlanSubmissionError,
} from "./logbook-submission-readiness";

type EvidenceItemType =
  | "file"
  | "image"
  | "link"
  | "email"
  | "certificate";

interface EvidenceItem {
  id: string;
  type: EvidenceItemType;
  value: string;
  file?: File;
  name?: string;
  mimeType?: string;
  size?: number;
}

const API_EVIDENCE_TYPE: Record<EvidenceItemType, LogbookEvidenceType> = {
  file: "FILE",
  image: "IMAGE",
  link: "LINK",
  email: "EMAIL",
  certificate: "CERTIFICATE",
};

const UI_EVIDENCE_TYPE: Record<LogbookEvidenceType, EvidenceItemType> = {
  FILE: "file",
  IMAGE: "image",
  LINK: "link",
  EMAIL: "email",
  CERTIFICATE: "certificate",
};

const createEmptyEvidenceItem = (id = "initial"): EvidenceItem => ({
  id,
  type: "file",
  value: "",
});

const isHttpUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
};

const isStoredEvidenceValue = (value: string): boolean =>
  isHttpUrl(value) || isDriveEvidenceValue(value);

interface SubmitApprovalDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: FrontendLogbookItem;
  onSuccess: () => void;
  onEditAchievement?: () => void;
}

export function SubmitApprovalDialog({
  open,
  onOpenChange,
  item,
  onSuccess,
  onEditAchievement,
}: SubmitApprovalDialogProps) {
  const currentUser = useUser();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [description, setDescription] = useState(
    item.description || item.activity || "",
  );
  const [remark, setRemark] = useState(item.outcome || "");
  const [evidenceApproverId, setEvidenceApproverId] = useState("");
  const [selectedStageApproverIds, setSelectedStageApproverIds] = useState<
    string[]
  >([]);
  const { data: approverData, loading: approversLoading } = useQuery(
    GET_ELIGIBLE_EVIDENCE_APPROVERS,
    { skip: !open, fetchPolicy: "cache-and-network" },
  );
  const eligibleApprovers = (
    approverData?.eligibleEvidenceApprovers || []
  ).filter(
    (authorization: { employee?: { employeeId?: string } }) =>
      authorization.employee?.employeeId &&
      authorization.employee.employeeId !== currentUser?.employeeId,
  );
  const {
    data: currentEntryData,
    loading: currentEntryLoading,
    error: currentEntryError,
    refetch: refreshCurrentEntry,
  } = useQuery(
    GET_LOGBOOK_ENTRY,
    {
      variables: { logbookEntryId: item.id },
      skip: !open || !item.id,
      // Submission readiness must reflect the server's current plan link, not
      // a possibly stale entry cached before a KPI plan was approved.
      fetchPolicy: "cache-first",
      notifyOnNetworkStatusChange: true,
    },
  );
  const currentEntry = currentEntryData?.logbookEntry;
  const readinessUnavailable = Boolean(currentEntryError) || !currentEntry;
  const recordedEntry: Partial<FrontendLogbookItem> = currentEntry ?? item;
  const isFormulaKpi = isLogbookFormulaCalculationType(
    recordedEntry.linkedKpi?.calculationType,
  );
  const contextKpiId =
    recordedEntry.linkedKpiId ??
    recordedEntry.linkedKpi?.kpiId ??
    "";
  const {
    data: evidencePlanData,
    loading: evidencePlanLoading,
    error: evidencePlanError,
    refetch: refreshEvidencePlan,
  } = useQuery<{ resolveLogbookEvidencePlan: LogbookEvidencePlan }>(
    RESOLVE_LOGBOOK_EVIDENCE_PLAN,
    {
      variables: { kpiId: contextKpiId },
      skip: !open || !contextKpiId,
      fetchPolicy: "cache-and-network",
    },
  );
  const evidencePlan = contextKpiId
    ? evidencePlanData?.resolveLogbookEvidencePlan
    : undefined;
  const firstMatrixStage = evidencePlan?.governedByMatrix
    ? evidencePlan.stages[0]
    : undefined;
  const needsMatrixMultiSelect = Boolean(
    evidencePlan?.governedByMatrix &&
      firstMatrixStage?.selectionMode === "MULTI_SELECT",
  );
  const missingMatrixSelection = Boolean(
    needsMatrixMultiSelect &&
      selectedStageApproverIds.length < (firstMatrixStage?.minSelections ?? 1),
  );
  const quarterPlanSubmissionBlock = getQuarterPlanSubmissionBlock(
    contextKpiId,
    currentEntryLoading || readinessUnavailable ? null : currentEntry.quarterPlan,
  );
  const {
    data: formulaData,
    loading: formulaLoading,
    error: formulaError,
    refetch: refreshFormula,
  } = useQuery<
    LogbookFormulaForContextQueryData,
    LogbookFormulaForContextQueryVariables
  >(GET_LOGBOOK_FORMULA_FOR_CONTEXT, {
    variables: {
      organizationId: currentUser?.organizationId ?? "",
      kpiId: contextKpiId,
      entryDate: (currentEntry?.entryDate ?? item.entryDate).slice(0, 10),
      strategicPeriodId:
        currentEntry?.strategicPeriod?.strategicPeriodId ??
        item.strategicPeriodId ??
        undefined,
    },
    skip:
      !open ||
      currentEntryLoading ||
      readinessUnavailable ||
      !isFormulaKpi ||
      !contextKpiId ||
      !currentUser?.organizationId,
    fetchPolicy: "cache-first",
  });
  const formulaSources = getOrderedLogbookFormulaSources(
    formulaData?.logbookFormulaForContext,
  );
  const hasMetricSources = formulaSources.some(
    (source) => source.sourceType === "METRIC",
  );

  const [evidenceItems, setEvidenceItems] = useState<EvidenceItem[]>([
    createEmptyEvidenceItem(),
  ]);

  useEffect(() => {
    if (!open) return;
    const existingEvidence: EvidenceItem[] = (item.evidenceItems || []).map((evidence) => ({
      id: crypto.randomUUID(),
      type: UI_EVIDENCE_TYPE[evidence.type],
      value: evidence.value,
      name: evidence.name || undefined,
      mimeType: evidence.mimeType || undefined,
      size: evidence.size || undefined,
    }));
    // Dialog-local form state intentionally mirrors the selected draft.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEvidenceItems(
      existingEvidence.length > 0
        ? existingEvidence
        : [createEmptyEvidenceItem()],
    );
    setEvidenceApproverId("");
    setSelectedStageApproverIds([]);
  }, [
    item.evidenceItems,
    item.id,
    open,
  ]);

  const addEvidenceItem = () => {
    setEvidenceItems((items) => [
      ...items,
      createEmptyEvidenceItem(crypto.randomUUID()),
    ]);
  };

  const removeEvidenceItem = (id: string) => {
    setEvidenceItems(evidenceItems.filter((item) => item.id !== id));
  };

  const updateEvidenceItem = <Field extends keyof EvidenceItem>(
    id: string,
    field: Field,
    value: EvidenceItem[Field],
  ) => {
    setEvidenceItems((items) =>
      items.map((item) =>
        item.id === id ? { ...item, [field]: value } : item,
      ),
    );
  };

  const changeEvidenceType = (id: string, type: EvidenceItemType) => {
    setEvidenceItems((items) =>
      items.map((item) =>
        item.id === id
          ? { id: item.id, type, value: "" }
          : item,
      ),
    );
  };

  const formulaMetricSources = formulaSources.filter(
    (source) => source.sourceType === "METRIC",
  );
  const hasRecordedKpiResult = !contextKpiId
    ? true
    : isFormulaKpi
      ? !formulaLoading &&
        !formulaError &&
        Boolean(formulaData?.logbookFormulaForContext) &&
        (formulaMetricSources.length === 0 ||
          formulaMetricSources.every((source) =>
            (recordedEntry.metricObservations || []).some(
              (observation) =>
                observation.metricDefinitionId === source.metricDefinitionId &&
                String(observation.value).trim() !== "",
            ),
          ))
      : recordedEntry.kpiAchievedValue != null ||
        Boolean(
          recordedEntry.kpiActualNumeratorExact || recordedEntry.kpiActualRateExact,
        );

  const [updateLogbookEntry] = useMutation(UPDATE_LOGBOOK_ENTRY, {
    refetchQueries: ["GetLogbookEntries", "GetLogbookPendingBadge"],
    update: (cache, { data }) => {
      if (data?.updateLogbookEntry) {
        invalidateLogbookScorecardCaches(cache);
      }
    },
  });

  const handleSubmit = async () => {
    if (readinessUnavailable) {
      toast.error(
        "Unable to verify this entry's quarter plan. Retry loading before submitting.",
      );
      return;
    }
    if (currentEntryLoading) {
      toast.info("Checking current KPI quarter-plan approval…");
      return;
    }

    if (quarterPlanSubmissionBlock) {
      toast.warning(quarterPlanSubmissionBlock.title, {
        description: quarterPlanSubmissionBlock.description,
        duration: 8000,
      });
      return;
    }

    if (!hasRecordedKpiResult) {
      toast.error(
        "Enter the KPI achievement value or formula observations before submitting.",
      );
      return;
    }

    if (evidenceItems.length === 0) {
      toast.error("Add at least one evidence item before submitting.");
      return;
    }

    if (!contextKpiId) {
      toast.error("Link this logbook entry to a KPI before uploading evidence.");
      return;
    }

    if (evidencePlanLoading) {
      toast.info("Loading automatic evidence verification rules…");
      return;
    }

    if (evidencePlanError) {
      toast.error(
        "Unable to verify KPI evidence rules. Retry before submitting.",
      );
      return;
    }

    if (missingMatrixSelection) {
      toast.error(
        `Select at least ${firstMatrixStage?.minSelections ?? 1} ${firstMatrixStage?.stageLabel || "verifier"} leader(s) before submitting.`,
      );
      return;
    }

    const invalidEvidenceIndex = evidenceItems.findIndex(
      (evidence) =>
        !evidence.file && !isStoredEvidenceValue(evidence.value.trim()),
    );
    if (invalidEvidenceIndex >= 0) {
      toast.error(
        `Choose a file for evidence item ${invalidEvidenceIndex + 1}. Links and email notes are no longer accepted.`,
      );
      return;
    }

    setIsSubmitting(true);

    try {
      const uploadedEvidence: EvidenceItem[] = [];
      for (const evidence of evidenceItems) {
        if (evidence.file) {
          const uploaded = await uploadLogbookEvidence(
            evidence.file,
            contextKpiId,
          );
          const stored: EvidenceItem = {
            id: evidence.id,
            type: evidence.type,
            value: uploaded.url,
            name: uploaded.name,
            mimeType: uploaded.mimeType || evidence.file.type,
            size: uploaded.size,
          };
          uploadedEvidence.push(stored);
          // Keep the stored file so a retry after a later failure reuses it
          // instead of re-uploading the same file name.
          setEvidenceItems((items) =>
            items.map((candidate) =>
              candidate.id === evidence.id ? stored : candidate,
            ),
          );
        } else {
          uploadedEvidence.push(evidence);
        }
      }

      const structuredEvidence = uploadedEvidence.map((evidence) => ({
        type: API_EVIDENCE_TYPE[evidence.type],
        value: evidence.value.trim(),
        name: evidence.name || evidence.file?.name || undefined,
        mimeType: evidence.mimeType || evidence.file?.type || undefined,
        size: evidence.size || evidence.file?.size || undefined,
      }));

      const isMatrixGoverned = Boolean(evidencePlan?.governedByMatrix);
      const input: Record<string, unknown> = {
        logbookEntryId: item.id,
        entryStatus: "SUBMITTED",
        evidenceDescription: description.trim() || null,
        evidenceItems: structuredEvidence,
        decisionsMade: remark.trim() || null,
        evidenceApproverId: isMatrixGoverned ? null : evidenceApproverId || null,
        evidenceStageApproverIds: needsMatrixMultiSelect
          ? selectedStageApproverIds
          : null,
      };

      const result = await updateLogbookEntry({
        variables: { input },
        errorPolicy: "none",
      });
      if (!result.data?.updateLogbookEntry) {
        throw new Error("The server did not confirm the logbook submission.");
      }

      const requiresEvidenceReview = isMatrixGoverned || Boolean(evidenceApproverId);
      toast.success(
        requiresEvidenceReview
          ? "Evidence submitted for verification"
          : "Logbook submitted for approval",
        {
          description: isMatrixGoverned
            ? evidencePlan && evidencePlan.stages.length > 1
              ? `Sent to Stage 1 (${firstMatrixStage?.stageLabel}) of ${evidencePlan.stages.length}. After all verification stages approve, it moves to final approval.`
              : `Sent to ${firstMatrixStage?.stageLabel || "designated verifier"} for evidence verification before final approval.`
            : evidenceApproverId
              ? "After the evidence reviewer approves it, the entry will automatically move to final approval."
              : "No evidence reviewer was selected, so the entry was sent directly to the normal hierarchy approver.",
        },
      );
      onSuccess();
      onOpenChange(false);
    } catch (error: unknown) {
      if (isQuarterPlanSubmissionError(error)) {
        toast.warning("Quarter plan approval required", {
          description:
            "The KPI quarterly target plan changed or is not approved. Refresh the logbook and confirm that the reporting quarter is approved before submitting.",
          duration: 8000,
        });
        return;
      }
      toast.error(
        error instanceof Error
          ? error.message
          : "Failed to submit for approval",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderEvidenceInput = (evidence: EvidenceItem) => {
    switch (evidence.type) {
      case "file":
      case "image":
        return (
          <div className="space-y-2">
            <label className="border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-lg p-4 text-center cursor-pointer hover:border-[#3838EC] transition-colors">
              <UploadIcon className="w-6 h-6 text-gray-400 mx-auto mb-2" />
              <p className="text-sm text-blue-600">
                Click to upload {evidence.type === "image" ? "an image" : "a file"}
              </p>
              <p className="text-xs text-gray-500">
                Maximum size 10 MB
              </p>
              <input
                type="file"
                accept={
                  evidence.type === "image"
                    ? "image/jpeg,image/png,image/webp"
                    : ".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp,image/*,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                }
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    updateEvidenceItem(evidence.id, "file", file);
                    updateEvidenceItem(evidence.id, "value", file.name);
                  }
                }}
              />
            </label>
            {evidence.file ? (
              <div className="flex items-center gap-2 p-2 bg-gray-50 dark:bg-gray-800 rounded">
                <span className="text-sm text-gray-700 dark:text-gray-300 flex-1">
                  {evidence.type === "image" ? "🖼️" : "📄"} {evidence.file.name}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    updateEvidenceItem(evidence.id, "file", undefined);
                    updateEvidenceItem(evidence.id, "value", "");
                  }}
                  className="text-red-500 hover:text-red-700"
                >
                  <TrashIcon className="w-4 h-4" />
                </button>
              </div>
            ) : isStoredEvidenceValue(evidence.value) ? (
              <AttachmentTrigger
                url={evidence.value}
                name={evidence.name || evidence.value}
                mimeType={evidence.mimeType}
                evidenceType={evidence.type}
                variant="link"
              />
            ) : null}
          </div>
        );

      case "email":
      case "link":
        // Legacy items only: new links and email notes are not accepted.
        return (
          <p className="text-sm text-gray-600 dark:text-gray-400 break-all">
            {evidence.value}{" "}
            <span className="text-xs text-amber-600">
              (legacy {evidence.type} — upload a file instead)
            </span>
          </p>
        );

      case "certificate":
        return (
          <div className="space-y-2">
            <Input
              type="file"
              accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  updateEvidenceItem(evidence.id, "file", file);
                  updateEvidenceItem(evidence.id, "value", file.name);
                }
              }}
            />
            {evidence.file ? (
              <p className="text-xs text-gray-500">
                Selected: {evidence.file.name}
              </p>
            ) : isStoredEvidenceValue(evidence.value) ? (
              <AttachmentTrigger
                url={evidence.value}
                name={evidence.name || evidence.value}
                evidenceType={evidence.type}
                variant="link"
                className="text-xs"
              />
            ) : null}
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[95vw] sm:max-w-[90vw] lg:max-w-[800px] xl:max-w-[900px] p-0 gap-0">
        <DialogHeader className="px-6 pt-6 pb-4 border-b border-gray-200 dark:border-gray-700 flex flex-row items-center justify-between">
          <DialogTitle className="text-xl font-semibold">
            Submit for Approval
          </DialogTitle>
          <button
            onClick={() => onOpenChange(false)}
            className="rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none"
          >
            <XIcon className="h-4 w-4" />
            <span className="sr-only">Close</span>
          </button>
        </DialogHeader>

        <div className="px-6 py-6 space-y-6 max-h-[70vh] overflow-y-auto">
          {/* Top Row - Description and Remark */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Description of Performance */}
            <div className="space-y-2">
              <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                Description of performance
              </Label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="min-h-[120px] resize-none"
              />
            </div>

            {/* Remark */}
            <div className="space-y-2">
              <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                Remark
              </Label>
              <Textarea
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                className="min-h-[120px] resize-none"
              />
            </div>
          </div>

          {evidencePlanLoading && contextKpiId ? (
            <div className="flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-900">
              <Loader2 className="h-4 w-4 animate-spin" />
              Checking automatic KPI evidence verification rules…
            </div>
          ) : evidencePlanError && contextKpiId ? (
            <div
              role="alert"
              className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900"
            >
              <p className="font-medium">
                Unable to load KPI evidence verification rules.
              </p>
              <p className="mt-1 text-xs">{evidencePlanError.message}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2"
                onClick={() => void refreshEvidencePlan().catch(() => undefined)}
              >
                Retry
              </Button>
            </div>
          ) : evidencePlan?.governedByMatrix ? (
            <div className="space-y-3 rounded-lg border border-indigo-200 bg-indigo-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className="text-sm font-semibold text-indigo-950">
                  Automatic Evidence Verification ({evidencePlan.stages.length}{" "}
                  {evidencePlan.stages.length === 1 ? "stage" : "stages"})
                </Label>
                {evidencePlan.ownerUnitLabel && (
                  <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-medium text-indigo-800">
                    {evidencePlan.ownerUnitLabel}
                  </span>
                )}
              </div>
              <p className="text-xs text-indigo-800">
                Verification stages are locked by the KPI Reviewer Matrix. Each
                stage must approve in sequence before final logbook approval;
                any rejection returns this entry to Draft and restarts Stage 1.
              </p>
              <div className="space-y-2.5">
                {evidencePlan.stages.map((stage) => (
                  <div
                    key={stage.stageOrder}
                    className="rounded-md border border-indigo-200 bg-white p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
                        Stage {stage.stageOrder} of {evidencePlan.stages.length} ·{" "}
                        {stage.stageLabel}
                      </span>
                      <span className="text-[11px] font-medium text-gray-500">
                        {stage.selectionMode === "FIXED"
                          ? "Auto-assigned"
                          : "Select 1 or more (all selected must approve)"}
                      </span>
                    </div>
                    {stage.selectionMode === "FIXED" ? (
                      <div className="mt-1.5 flex flex-wrap gap-2">
                        {stage.fixedApprovers.map((approver) => (
                          <span
                            key={approver.employeeId}
                            className="inline-flex items-center gap-1.5 rounded-md bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-950"
                          >
                            {approver.fullName}
                            <span className="text-indigo-600">
                              ({approver.unitLabel})
                            </span>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        {stage.selectableApprovers.map((candidate) => {
                          const checked = selectedStageApproverIds.includes(
                            candidate.employeeId,
                          );
                          return (
                            <label
                              key={candidate.employeeId}
                              className={`flex cursor-pointer items-center gap-2.5 rounded-md border p-2 text-xs transition-colors ${
                                checked
                                  ? "border-indigo-500 bg-indigo-50 text-indigo-950"
                                  : "border-gray-200 bg-white text-gray-800 hover:bg-gray-50"
                              }`}
                            >
                              <Checkbox
                                checked={checked}
                                onCheckedChange={(isChecked) => {
                                  setSelectedStageApproverIds((prev) =>
                                    isChecked
                                      ? Array.from(
                                          new Set([
                                            ...prev,
                                            candidate.employeeId,
                                          ]),
                                        )
                                      : prev.filter(
                                          (id) => id !== candidate.employeeId,
                                        ),
                                  );
                                }}
                              />
                              <span className="flex flex-col">
                                <span className="font-medium">
                                  {candidate.fullName}
                                </span>
                                <span className="text-[11px] text-gray-500">
                                  {candidate.unitLabel}
                                </span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
              {missingMatrixSelection && (
                <p className="text-xs font-medium text-amber-800">
                  Select at least {firstMatrixStage?.minSelections ?? 1}{" "}
                  {firstMatrixStage?.stageLabel || "verifier"} leader(s) to
                  continue.
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-2 rounded-lg border border-indigo-200 bg-indigo-50 p-4">
              <Label
                htmlFor="evidence-approver"
                className="text-sm font-semibold text-indigo-950"
              >
                Evidence approval person (optional)
              </Label>
              <p className="text-xs text-indigo-700">
                Select a reviewer when this evidence needs verification. Choose
                None to send the logbook directly to its normal hierarchy
                approver.
              </p>
              <select
                id="evidence-approver"
                value={evidenceApproverId}
                onChange={(event) => setEvidenceApproverId(event.target.value)}
                disabled={approversLoading}
                className="h-10 w-full rounded-md border border-gray-300 bg-white px-3 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200 disabled:opacity-60"
              >
                <option value="">
                  None — continue directly to normal approval
                </option>
                {eligibleApprovers.map(
                  (authorization: {
                    evidenceApproverAuthorizationId: string;
                    employee: {
                      employeeId: string;
                      fullName: string;
                      title?: string;
                      email?: string;
                    };
                  }) => (
                    <option
                      key={authorization.evidenceApproverAuthorizationId}
                      value={authorization.employee.employeeId}
                    >
                      {authorization.employee.fullName}
                      {authorization.employee.title
                        ? ` — ${authorization.employee.title}`
                        : ""}
                    </option>
                  ),
                )}
              </select>
              {approversLoading && (
                <p className="text-xs text-indigo-700">
                  Loading authorized evidence reviewers…
                </p>
              )}
              {!approversLoading && eligibleApprovers.length === 0 && (
                <p className="text-xs text-indigo-700">
                  No optional evidence reviewers are configured. None remains
                  available.
                </p>
              )}
            </div>
          )}

          {!currentEntryLoading && readinessUnavailable && (
            <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-red-900">
              <p>Unable to verify this entry’s quarter plan.</p>
              <p className="mt-1 text-sm">{currentEntryError?.message || "The entry could not be loaded."}</p>
              <Button variant="outline" className="mt-2" onClick={() => void refreshCurrentEntry().catch(() => undefined)}>Retry</Button>
            </div>
          )}
          {!currentEntryLoading && !readinessUnavailable && isFormulaKpi && formulaError && (
            <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-red-900">
              <p>Unable to load the formula for this entry’s quarter.</p>
              <p className="mt-1 text-sm">{formulaError.message}</p>
              <Button variant="outline" className="mt-2" onClick={() => void refreshFormula().catch(() => undefined)}>Retry formula</Button>
            </div>
          )}
          {!currentEntryLoading && !readinessUnavailable && quarterPlanSubmissionBlock && (
            <div className="flex gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <p className="text-sm font-semibold">
                  {quarterPlanSubmissionBlock.title}
                </p>
                <p className="mt-1 text-sm text-amber-800">
                  {quarterPlanSubmissionBlock.description}
                </p>
                <p className="mt-2 text-xs text-amber-700">
                  This check does not change your weekly task’s submission status.
                  This KPI achievement is waiting for the quarterly plan.
                </p>
              </div>
            </div>
          )}

          {/* Bottom Row - Evidence and Quantity */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Evidence of Performance */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                  Evidence of Performance
                </Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addEvidenceItem}
                  className="flex items-center gap-1 text-[#3838EC] border-[#3838EC] hover:bg-[#3838EC] hover:text-white"
                >
                  <PlusIcon className="w-4 h-4" />
                  Add
                </Button>
              </div>

              {/* Evidence Items */}
              <div className="space-y-4">
                {evidenceItems.map((evidence) => (
                  <div
                    key={evidence.id}
                    className="space-y-3 p-4 border border-gray-200 dark:border-gray-700 rounded-lg"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                        Evidence of Performance
                      </span>
                      {evidenceItems.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => removeEvidenceItem(evidence.id)}
                          className="text-red-500 hover:text-red-700 hover:bg-red-50"
                        >
                          <TrashIcon className="w-4 h-4" />
                        </Button>
                      )}
                    </div>

                    {/* Evidence type */}
                    <div className="flex flex-wrap gap-4">
                      {(
                        [
                          ["file", "File"],
                          ["image", "Image"],
                          ["certificate", "Certificate"],
                        ] as Array<[EvidenceItemType, string]>
                      ).map(([type, label]) => (
                        <label
                          key={type}
                          className="flex items-center gap-2 cursor-pointer"
                        >
                          <input
                            type="radio"
                            name={`evidence-${evidence.id}`}
                            value={type}
                            checked={evidence.type === type}
                            onChange={() => changeEvidenceType(evidence.id, type)}
                            className="w-4 h-4 text-[#3838EC] border-gray-300 focus:ring-[#3838EC]"
                          />
                          <span className="text-sm text-gray-700 dark:text-gray-300">
                            {label}
                          </span>
                        </label>
                      ))}
                    </div>

                    {/* Dynamic input based on type */}
                    {renderEvidenceInput(evidence)}
                  </div>
                ))}
              </div>
            </div>

            {/* KPI Achievement Value */}
            {isFormulaKpi ? (
              <div className="space-y-3 rounded-lg border border-indigo-200 bg-indigo-50 p-4">
                <div>
                  <Label className="text-sm font-medium text-indigo-950">
                    {recordedEntry.linkedKpi?.calculationType === "WEIGHTED_INDEX"
                      ? "Weighted-index sources"
                      : "Formula sources"}
                  </Label>
                  <p className="mt-1 text-xs text-indigo-700">
                    Metric observations remain exact decimal strings. KPI-backed
                    values are automatically resolved after approval and are
                    read-only.
                  </p>
                </div>

                {formulaLoading ? (
                  <p className="text-sm text-gray-500">
                    Loading formula sources…
                  </p>
                ) : formulaSources.length > 0 ? (
                  <div className="space-y-2">
                    {formulaSources.map((source) => {
                      const observation =
                        source.sourceType === "METRIC"
                          ? (recordedEntry.metricObservations || []).find(
                              (candidate) =>
                                candidate.metricDefinitionId ===
                                source.metricDefinitionId,
                            )
                          : undefined;

                      return (
                        <div
                          key={source.key}
                          className="rounded border bg-white px-3 py-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <p className="text-xs font-medium text-indigo-700">
                                {source.label}
                              </p>
                              <p className="text-sm font-medium text-gray-900">
                                {logbookFormulaSourceName(source)}
                              </p>
                              {source.sourceType === "METRIC" ? (
                                <p className="text-xs text-gray-500">
                                  {source.metricDefinition?.code}
                                  {source.metricDefinition?.unitType
                                    ? ` · ${source.metricDefinition.unitType}`
                                    : ""}
                                </p>
                              ) : source.sourceType === "KPI" ? (
                                <p className="mt-1 text-xs text-gray-500">
                                  Automatically resolved from the approved
                                  source KPI result · Read-only
                                </p>
                              ) : (
                                <p className="mt-1 text-xs text-gray-500">
                                  Preview-only exact constant · No observation required
                                </p>
                              )}
                            </div>
                            <div className="text-right">
                              {source.factorExact !== undefined && (
                                <p className="font-mono text-xs text-indigo-900">
                                  Factor: {source.factorExact}
                                </p>
                              )}
                              {source.weight !== undefined && (
                                <p className="font-mono text-xs text-indigo-900">
                                  Weight: {source.weight}%
                                </p>
                              )}
                              {source.sourceType === "METRIC" && (
                                <p
                                  className={`mt-1 font-mono text-sm ${
                                    observation
                                      ? "text-gray-900"
                                      : "text-red-600"
                                  }`}
                                >
                                  {observation?.value ?? "Missing observation"}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {(recordedEntry.metricObservations || []).map((observation) => (
                      <div
                        key={observation.id}
                        className="flex items-center justify-between gap-4 rounded border bg-white px-3 py-2"
                      >
                        <span className="text-sm font-medium">
                          {observation.metricDefinition.name}
                        </span>
                        <span className="font-mono text-sm">
                          {observation.value}
                        </span>
                      </div>
                    ))}
                    <p className="text-sm text-gray-600">
                      Approved formula metadata is unavailable.
                    </p>
                  </div>
                )}

                {!formulaLoading &&
                  formulaSources.length > 0 &&
                  !hasMetricSources && (
                    <p className="text-sm text-indigo-800">
                      All sources are KPI-backed; no metric observation is
                      required for submission.
                    </p>
                  )}
                {!hasRecordedKpiResult && (
                  <div className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3">
                    <p className="text-sm font-medium text-amber-900">
                      Formula observations are missing.
                    </p>
                    <p className="text-xs text-amber-800">
                      Edit this draft and enter every required metric observation
                      before submission.
                    </p>
                    {onEditAchievement && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={onEditAchievement}
                      >
                        Enter KPI achievement
                      </Button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3 rounded-lg border bg-gray-50 p-4">
                <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                  KPI result submitted with this entry
                </Label>
                {recordedEntry.kpiActualNumeratorExact || recordedEntry.kpiActualBasisExact ? (
                  <div className="grid gap-3 text-sm sm:grid-cols-3">
                    <div>
                      <p className="text-xs text-gray-500">Numerator</p>
                      <p className="font-mono font-medium">
                        {recordedEntry.kpiActualNumeratorExact ?? "Derived by server"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-500">Denominator</p>
                      <p className="font-mono font-medium">
                        {recordedEntry.kpiActualBasisExact ?? "Resolved by server"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-500">Result</p>
                      <p className="font-mono font-medium">
                        {recordedEntry.kpiActualRateExact ?? "Derived by server"}
                      </p>
                    </div>
                  </div>
                ) : hasRecordedKpiResult ? (
                  <p className="font-medium text-gray-900">
                    {recordedEntry.kpiAchievedValue}
                  </p>
                ) : (
                  <div className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3">
                    <p className="font-medium text-amber-900">
                      No KPI achievement has been recorded.
                    </p>
                    <p className="text-xs text-amber-800">
                      Edit this draft and enter the achieved value, or the numerator
                      and actual denominator required by this KPI.
                    </p>
                    {onEditAchievement && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={onEditAchievement}
                      >
                        Enter KPI achievement
                      </Button>
                    )}
                  </div>
                )}
                <p className="text-xs text-gray-500">
                  Submission preserves the KPI result components recorded in the
                  logbook editor; evidence submission never replaces them.
                </p>
              </div>
            )}
          </div>

          <div className="flex gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-amber-950">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <p className="text-xs leading-relaxed text-amber-900">
              Uploaded evidence files are stored permanently in Google Drive and
              locked after submission — nobody (including you, your supervisor,
              and any evidence verifier) can edit or delete them afterwards.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-col-reverse gap-2 border-t border-gray-200 px-6 py-4 dark:border-gray-700 sm:flex-row sm:items-center sm:justify-end sm:gap-3">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={
              isSubmitting ||
              currentEntryLoading ||
              readinessUnavailable ||
              Boolean(contextKpiId && evidencePlanLoading) ||
              Boolean(contextKpiId && evidencePlanError) ||
              missingMatrixSelection ||
              !hasRecordedKpiResult ||
              Boolean(quarterPlanSubmissionBlock)
            }
            title={
              (currentEntryLoading
                ? "Checking KPI quarter-plan approval"
                : evidencePlanLoading
                  ? "Checking automatic evidence verification rules"
                  : missingMatrixSelection
                    ? `Select at least ${firstMatrixStage?.minSelections ?? 1} ${firstMatrixStage?.stageLabel || "verifier"} leader(s)`
                    : quarterPlanSubmissionBlock?.title) ||
              (hasRecordedKpiResult
                ? undefined
                : "Enter the KPI achievement before submitting")
            }
            className="bg-[#3838EC] hover:bg-[#2d2dbd] text-white px-8"
          >
            {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {isSubmitting ? "Uploading evidence and submitting..." : "Submit"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
