"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  PencilIcon,
  ChevronDownIcon,
  ChevronUpIcon,
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { SubmitApprovalDialog } from "./SubmitApprovalDialog";
import { format } from "date-fns";
import type { FrontendLogbookItem } from "@/types/logbook";
import type { KpiUnitType } from "@/types/graphql";
import { calculateKpiResultPreview } from "@/utils/basisCalculation";
import { AttachmentList } from "@/components/files/AttachmentTrigger";
import { useAuthStore } from "@/stores";
import { getLogbookEntryPermissions } from "./logbookPermissions";
import {
  getLogbookKpiResultSummary,
  getLogbookStatusBadgeMeta,
} from "./logbook-submission-readiness";

interface LogbookTableRowProps {
  item: FrontendLogbookItem;
  isSelected: boolean;
  onSelect: (checked: boolean) => void;
  onRefetch: () => void;
  onEditEntry?: (entry: FrontendLogbookItem) => void;
  latestTransferAt?: string | null;
}

export function LogbookTableRow({
  item,
  isSelected,
  onSelect,
  onRefetch,
  onEditEntry,
  latestTransferAt,
}: LogbookTableRowProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isSubmitDialogOpen, setIsSubmitDialogOpen] = useState(false);
  const handleEdit = () => {
    if (onEditEntry) {
      onEditEntry(item);
    }
  };

  const user = useAuthStore((state) => state.user);
  const isOffboarded = user?.status === "DISABLED";
  const {
    normalizedStatus,
    isRejected,
    evidencePending,
    isHistoricalReadOnly,
    canSubmit,
    canEdit,
    canSelect,
  } = getLogbookEntryPermissions(item, { isOffboarded, latestTransferAt });
  const isBasisDriven =
    item.linkedKpi?.calculationBasisSource === "DIRECT_VALUE" ||
    item.linkedKpi?.calculationBasisSource === "LINKED_KPI";
  const resultPreview = isBasisDriven
    ? calculateKpiResultPreview({
        inputMode: item.kpiResultInputMode || "NUMERATOR",
        numeratorExact:
          item.kpiActualNumeratorExact ||
          (item.kpiAchievedValue != null ? String(item.kpiAchievedValue) : ""),
        rateExact: item.kpiActualRateExact || "",
        basisExact:
          item.kpiActualBasisExact ||
          (item.kpiActualDenominator != null
            ? String(item.kpiActualDenominator)
            : ""),
        unitType: (item.linkedKpi?.unitType || "PERCENT") as KpiUnitType,
      })
    : null;

  const statusBadge = getLogbookStatusBadgeMeta(
    normalizedStatus,
    evidencePending,
  );
  const kpiResultSummary = getLogbookKpiResultSummary(item);

  return (
    <>
      <tr className="hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
        {/* Checkbox */}
        <td className="px-4 py-4">
          <Checkbox
            checked={isSelected}
            disabled={!canSelect}
            onCheckedChange={onSelect}
            aria-label={`Select ${item.activity}`}
          />
        </td>

        {/* Date & Time */}
        <td className="px-4 py-4 cursor-pointer" onClick={() => setIsExpanded(!isExpanded)}>
          <div className="text-sm text-gray-900 dark:text-white">
            {format(new Date(item.entryDate), "MMM d, yyyy")}
          </div>
          <div className="text-xs text-gray-500 dark:text-gray-400">
            {format(new Date(item.entryDate), "h:mm a")}
          </div>
        </td>

        {/* Activity */}
        <td className="px-4 py-4 cursor-pointer" onClick={() => setIsExpanded(!isExpanded)}>
          <div className="space-y-1">
            <span className="text-sm font-medium text-gray-900 dark:text-white">
              {item.activity}
            </span>
            {item.linkedKpi && (
              <div className="flex items-center gap-1.5 text-xs text-blue-600 dark:text-blue-400">
                <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 dark:bg-blue-900/20 px-2 py-0.5">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-3 w-3" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 00.293.707l2.828 2.829a1 1 0 101.415-1.415L11 9.586V6z" clipRule="evenodd" />
                  </svg>
                  KPI: {item.linkedKpi.name}
                </span>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge className={statusBadge.className}>{statusBadge.label}</Badge>
              {evidencePending && (item.evidenceTotalStages ?? 1) > 1 && (
                <Badge
                  variant="outline"
                  className="border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-700/60 dark:bg-indigo-950/40 dark:text-indigo-300"
                >
                  Stage {item.evidenceCurrentStage ?? 1} of{" "}
                  {item.evidenceTotalStages}
                </Badge>
              )}
              {kpiResultSummary.hasLinkedKpi && (
                <Badge
                  variant="outline"
                  className={
                    kpiResultSummary.hasResult
                      ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-700/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                      : "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200"
                  }
                >
                  {kpiResultSummary.label}
                </Badge>
              )}
              {isHistoricalReadOnly && (
                <Badge
                  variant="outline"
                  className="border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200"
                >
                  Previous Dept · Read-only
                </Badge>
              )}
            </div>
          </div>
        </td>

        {/* Description */}
        <td className="px-4 py-4 max-w-xs cursor-pointer" onClick={() => setIsExpanded(!isExpanded)}>
          <p className="text-sm text-gray-600 dark:text-gray-400 truncate">
            {item.description || "-"}
          </p>
        </td>

        {/* Outcome */}
        <td className="px-4 py-4 max-w-xs cursor-pointer" onClick={() => setIsExpanded(!isExpanded)}>
          <p className="text-sm text-gray-600 dark:text-gray-400 truncate">
            {item.outcome || "-"}
          </p>
        </td>

        {/* Attachment */}
        <td className="px-4 py-4">
          <AttachmentList
            items={
              item.evidenceItems?.length
                ? item.evidenceItems.map((evidence) => ({
                    url: evidence.value,
                    name: evidence.name,
                    mimeType: evidence.mimeType,
                    evidenceType: evidence.type,
                  }))
                : item.attachmentUrl
                  ? [{ url: item.attachmentUrl }]
                  : []
            }
          />
        </td>

        {/* Actions */}
        <td className="px-4 py-4">
          <div className="flex items-center gap-2 whitespace-nowrap [&_button]:min-h-9 [&_button]:touch-manipulation">
            {canSubmit && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsSubmitDialogOpen(true)}
                className="min-h-9 text-green-600 border-green-600 hover:bg-green-50"
              >
                Submit
              </Button>
            )}
            {canEdit && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleEdit}
                className="min-h-9 text-[#3838EC] border-[#3838EC] hover:bg-[#ECECFF]"
              >
                <PencilIcon className="w-4 h-4 mr-2" />
                Edit
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setIsExpanded(!isExpanded)}
              className="h-9 w-9 min-h-9 min-w-9 touch-manipulation text-gray-600 hover:text-gray-700"
              title={isExpanded ? "Collapse" : "Expand"}
              aria-label={isExpanded ? "Collapse details" : "Expand details"}
            >
              {isExpanded ? (
                <ChevronUpIcon className="w-4 h-4" />
              ) : (
                <ChevronDownIcon className="w-4 h-4" />
              )}
            </Button>
          </div>
        </td>
      </tr>

      {/* Expanded Row */}
      {isExpanded && (
        <tr className="bg-gray-50 dark:bg-gray-900/50">
          <td colSpan={7} className="px-4 py-4">
            <div className="space-y-3 text-sm">
              {item.linkedKpi && (
                <div>
                  <span className="font-medium text-gray-700 dark:text-gray-300">
                    Linked KPI:
                  </span>
                  <p className="mt-1 text-blue-600 dark:text-blue-400 font-medium">
                    {item.linkedKpi.name}
                  </p>
                </div>
              )}
              {item.description && (
                <div>
                  <span className="font-medium text-gray-700 dark:text-gray-300">
                    Description:
                  </span>
                  <p className="mt-1 text-gray-600 dark:text-gray-400">
                    {item.description}
                  </p>
                </div>
              )}
              {item.rejectionReason && (
                <div>
                  <span className="font-medium text-red-700 dark:text-red-300">
                    Rejection Reason:
                  </span>
                  <p className="mt-1 text-red-600 dark:text-red-300">
                    {item.rejectionReason}
                  </p>
                </div>
              )}
              {isBasisDriven && resultPreview && (
                <div className="rounded-md border border-blue-200 bg-blue-50 p-3">
                  <span className="font-medium text-blue-950">KPI result:</span>
                  <div className="mt-2 grid gap-2 text-xs sm:grid-cols-4">
                    <span>
                      Numerator: <strong>{resultPreview.numeratorExact || "—"}</strong>
                    </span>
                    <span>
                      Denominator: <strong>{resultPreview.basisExact || "—"}</strong>
                    </span>
                    <span>
                      Result:{" "}
                      <strong>
                        {resultPreview.rateExact || "—"}
                        {resultPreview.rateExact
                          ? item.linkedKpi?.unitType === "PERCENT"
                            ? "%"
                            : ":1"
                          : ""}
                      </strong>
                    </span>
                    <span>
                      Source:{" "}
                      <strong>
                        {item.linkedKpi?.actualBasisSource === "ENTER_ACTUAL_BASIS"
                          ? "Entered actual denominator"
                          : item.linkedKpi?.actualBasisSource ===
                              "LINKED_KPI_ACTUAL"
                            ? "Linked KPI actual"
                            : "Approved denominator"}
                      </strong>
                    </span>
                  </div>
                </div>
              )}
              {item.outcome && (
                <div>
                  <span className="font-medium text-gray-700 dark:text-gray-300">
                    Outcome:
                  </span>
                  <p className="mt-1 text-gray-600 dark:text-gray-400">
                    {item.outcome}
                  </p>
                </div>
              )}
              <div className="grid grid-cols-1 gap-3 border-t border-gray-200 pt-2 dark:border-gray-700 sm:grid-cols-2 sm:gap-4">
                <div>
                  <span className="font-medium text-gray-700 dark:text-gray-300">
                    Created:{" "}
                  </span>
                  <span className="text-gray-600 dark:text-gray-400">
                    {format(new Date(item.createdAt), "MMM d, yyyy h:mm a")}
                  </span>
                </div>
                <div>
                  <span className="font-medium text-gray-700 dark:text-gray-300">
                    Last Updated:{" "}
                  </span>
                  <span className="text-gray-600 dark:text-gray-400">
                    {format(new Date(item.updatedAt), "MMM d, yyyy h:mm a")}
                  </span>
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-2 pt-3 border-t border-gray-200 dark:border-gray-700 [&_button]:min-h-9 [&_button]:touch-manipulation">
                {canSubmit && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setIsSubmitDialogOpen(true)}
                    className="min-h-9 text-green-600 border-green-600 hover:bg-green-50"
                  >
                    Submit
                  </Button>
                )}
                {canEdit && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleEdit}
                    className="min-h-9 text-[#3838EC] border-[#3838EC] hover:bg-[#ECECFF]"
                  >
                    <PencilIcon className="w-4 h-4 mr-2" />
                    Edit
                  </Button>
                )}
              </div>
            </div>
          </td>
        </tr>
      )}
      <SubmitApprovalDialog
        open={isSubmitDialogOpen}
        onOpenChange={setIsSubmitDialogOpen}
        item={item}
        onEditAchievement={() => {
          setIsSubmitDialogOpen(false);
          setTimeout(() => {
            handleEdit();
          }, 100);
        }}
        onSuccess={() => {
          setIsSubmitDialogOpen(false);
          onRefetch();
        }}
      />
    </>
  );
}
