import type { FrontendLogbookItem } from "@/types/logbook";

export interface LogbookEntryPermissionOptions {
  isOffboarded?: boolean;
  latestTransferAt?: string | null;
}

export interface LogbookEntryPermissions {
  normalizedStatus: string;
  isRejected: boolean;
  evidencePending: boolean;
  isHistoricalReadOnly: boolean;
  isLocked: boolean;
  canSubmit: boolean;
  canEdit: boolean;
  canSelect: boolean;
}

/**
 * Determines whether a logbook entry was created prior to an employee's
 * latest department transfer and must remain read-only.
 */
export function isPreTransferLogbookEntry(
  item: Pick<FrontendLogbookItem, "createdAt" | "isHistoricalReadOnly">,
  latestTransferAt?: string | null,
): boolean {
  if (item.isHistoricalReadOnly) return true;
  if (!latestTransferAt || !item.createdAt) return false;
  const transferMs = new Date(latestTransferAt).getTime();
  const createdMs = new Date(item.createdAt).getTime();
  if (Number.isNaN(transferMs) || Number.isNaN(createdMs)) return false;
  return createdMs < transferMs;
}

/**
 * Resolves unified read-only, submit, edit, and selection permissions
 * for a personal logbook entry row or card.
 */
export function getLogbookEntryPermissions(
  item: Pick<
    FrontendLogbookItem,
    "status" | "evidenceApprovalStatus" | "createdAt" | "isHistoricalReadOnly"
  >,
  options: LogbookEntryPermissionOptions = {},
): LogbookEntryPermissions {
  const { isOffboarded = false, latestTransferAt } = options;
  const normalizedStatus = String(item.status || "DRAFT").toUpperCase();
  const isRejected = normalizedStatus === "REJECTED";
  const evidencePending = item.evidenceApprovalStatus === "PENDING";
  const isHistoricalReadOnly = isPreTransferLogbookEntry(item, latestTransferAt);
  const isEditableStatus =
    ["DRAFT", "REJECTED"].includes(normalizedStatus) || !item.status;
  const isLocked =
    isHistoricalReadOnly ||
    evidencePending ||
    ["SUBMITTED", "APPROVED"].includes(normalizedStatus);
  const canSubmit =
    !isOffboarded && !isHistoricalReadOnly && !evidencePending && isEditableStatus;
  const canEdit = !isOffboarded && !isLocked && isEditableStatus;
  const canSelect = !isOffboarded && !isHistoricalReadOnly;

  return {
    normalizedStatus,
    isRejected,
    evidencePending,
    isHistoricalReadOnly,
    isLocked,
    canSubmit,
    canEdit,
    canSelect,
  };
}
