"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  PencilIcon,
  CalendarIcon,
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { SubmitApprovalDialog } from "./SubmitApprovalDialog";
import { format } from "date-fns";
import type { FrontendLogbookItem } from "@/types/logbook";
import { AttachmentList } from "@/components/files/AttachmentTrigger";
import { useAuthStore } from "@/stores";
import { getLogbookEntryPermissions } from "./logbookPermissions";
import {
  getLogbookKpiResultSummary,
  getLogbookStatusBadgeMeta,
} from "./logbook-submission-readiness";

interface LogbookTableCardProps {
  item: FrontendLogbookItem;
  isSelected: boolean;
  onSelect: (checked: boolean) => void;
  onRefetch: () => void;
  onEditEntry?: (entry: FrontendLogbookItem) => void;
  latestTransferAt?: string | null;
}

export function LogbookTableCard({
  item,
  isSelected,
  onSelect,
  onRefetch,
  onEditEntry,
  latestTransferAt,
}: LogbookTableCardProps) {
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
  const statusBadge = getLogbookStatusBadgeMeta(
    normalizedStatus,
    evidencePending,
  );
  const kpiResultSummary = getLogbookKpiResultSummary(item);

  return (
    <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
      {/* Card Header */}
      <div className="p-4">
        <div className="flex items-start justify-between mb-3">
          <div className="flex items-start gap-3 flex-1">
            <Checkbox
              checked={isSelected}
              disabled={!canSelect}
              onCheckedChange={onSelect}
              aria-label={`Select ${item.activity}`}
              className="mt-1"
            />
            <div className="flex-1">
              <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-2">
                {item.activity}
              </h3>
              {item.linkedKpi && (
                <div className="mb-2 flex items-center gap-1.5 text-xs text-blue-600 dark:text-blue-400">
                  <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 dark:bg-blue-900/20 px-2 py-1">
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-3 w-3" viewBox="0 0 20 20" fill="currentColor">
                      <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 00.293.707l2.828 2.829a1 1 0 101.415-1.415L11 9.586V6z" clipRule="evenodd" />
                    </svg>
                    <span className="font-medium">KPI:</span> {item.linkedKpi.name}
                  </span>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-1.5 mb-2">
                <Badge className={statusBadge.className}>{statusBadge.label}</Badge>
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
                  <span className="inline-flex rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
                    Previous Dept · Read-only
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400">
                <CalendarIcon className="w-4 h-4" />
                <span>{format(new Date(item.entryDate), "MMM d, yyyy")}</span>
                <span>•</span>
                <span>{format(new Date(item.entryDate), "h:mm a")}</span>
              </div>
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setIsExpanded(!isExpanded)}
            aria-label={isExpanded ? "Collapse details" : "Expand details"}
            className="ml-2 h-9 w-9 min-h-9 min-w-9 shrink-0 touch-manipulation"
          >
            {isExpanded ? (
              <ChevronUpIcon className="w-5 h-5" />
            ) : (
              <ChevronDownIcon className="w-5 h-5" />
            )}
          </Button>
        </div>

        {/* Key Info */}
        {item.description && (
          <div className="text-sm text-gray-600 dark:text-gray-400 line-clamp-2">
            {item.description}
          </div>
        )}

        {(item.attachmentUrl || item.evidenceItems?.length) && (
          <div className="mt-2">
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
          </div>
        )}
      </div>

      {/* Expanded Details */}
      {isExpanded && (
        <div className="border-t border-gray-200 dark:border-gray-700 p-4 space-y-3 bg-gray-50 dark:bg-gray-900/50">
          {item.linkedKpi && (
            <div>
              <label className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">
                Linked KPI
              </label>
              <p className="text-sm text-blue-600 dark:text-blue-400 font-medium mt-1">
                {item.linkedKpi.name}
              </p>
            </div>
          )}
          
          {item.description && (
            <div>
              <label className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">
                Description
              </label>
              <p className="text-sm text-gray-900 dark:text-white mt-1">
                {item.description}
              </p>
            </div>
          )}

          {item.rejectionReason && (
            <div>
              <label className="text-xs font-medium text-red-700 dark:text-red-300 uppercase">
                Rejection Reason
              </label>
              <p className="text-sm text-red-600 dark:text-red-300 mt-1">
                {item.rejectionReason}
              </p>
            </div>
          )}

          {item.evidenceApprovalStatus === "REJECTED" && item.evidenceRejectionReason && (
            <div className="rounded-md border border-red-200 bg-red-50 p-3">
              <label className="text-xs font-medium uppercase text-red-700">
                Evidence correction requested
              </label>
              <p className="mt-1 text-sm text-red-700">
                {item.evidenceRejectionReason}
              </p>
            </div>
          )}

          {(item.kpiActualNumeratorExact ||
            item.kpiActualBasisExact ||
            item.kpiActualRateExact) && (
            <div className="rounded-md border border-blue-200 bg-blue-50 p-3">
              <label className="text-xs font-medium uppercase text-blue-800">
                KPI result components
              </label>
              <div className="mt-2 grid gap-2 text-xs">
                <span>Numerator: {item.kpiActualNumeratorExact || "Derived"}</span>
                <span>Denominator: {item.kpiActualBasisExact || "Resolved"}</span>
                <span>Result: {item.kpiActualRateExact || "Derived"}</span>
              </div>
            </div>
          )}

          {item.outcome && (
            <div>
              <label className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">
                Outcome
              </label>
              <p className="text-sm text-gray-900 dark:text-white mt-1">
                {item.outcome}
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-gray-200 dark:border-gray-700">
            <div>
              <label className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">
                Created
              </label>
              <p className="text-xs text-gray-900 dark:text-white mt-1">
                {format(new Date(item.createdAt), "MMM d, yyyy")}
              </p>
            </div>
            <div>
              <label className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">
                Updated
              </label>
              <p className="text-xs text-gray-900 dark:text-white mt-1">
                {format(new Date(item.updatedAt), "MMM d, yyyy")}
              </p>
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2 pt-2 [&_button]:min-h-9 [&_button]:touch-manipulation">
            {canSubmit && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsSubmitDialogOpen(true)}
                className="min-h-9 flex-1 text-green-600 border-green-600 hover:bg-green-50"
              >
                Submit
              </Button>
            )}
            {canEdit && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleEdit}
                className="min-h-9 flex-1 text-[#3838EC] border-[#3838EC] hover:bg-[#ECECFF]"
              >
                <PencilIcon className="w-4 h-4 mr-2" />
                Edit
              </Button>
            )}
          </div>
        </div>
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
    </div>
  );
}
