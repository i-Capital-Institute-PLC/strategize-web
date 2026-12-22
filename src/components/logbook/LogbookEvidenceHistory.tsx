"use client";

import { useState } from "react";
import { gql, useQuery } from "@apollo/client";
import { AttachmentTrigger } from "@/components/files/AttachmentTrigger";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { History, Loader2 } from "lucide-react";

const GET_LOGBOOK_EVIDENCE_HISTORY = gql`
  query GetLogbookEvidenceHistory($logbookEntryId: ID!) {
    logbookEvidenceHistory(logbookEntryId: $logbookEntryId) {
      logbookEvidenceApprovalId
      revision
      stageOrder
      totalStages
      stageLabel
      status
      rejectionReason
      submittedAt
      reviewedAt
      submittedBy {
        employeeId
        fullName
      }
      assignedApprover {
        employeeId
        fullName
      }
      reviewedBy {
        employeeId
        fullName
      }
      evidenceItemsSnapshot {
        type
        value
        name
        mimeType
        size
      }
    }
  }
`;

interface HistoryRevision {
  logbookEvidenceApprovalId: string;
  revision: number;
  stageOrder?: number;
  totalStages?: number;
  stageLabel?: string | null;
  status: string;
  rejectionReason?: string | null;
  submittedAt: string;
  reviewedAt?: string | null;
  submittedBy?: { fullName: string } | null;
  assignedApprover?: { fullName: string } | null;
  reviewedBy?: { fullName: string } | null;
  evidenceItemsSnapshot: Array<{
    type: string;
    value: string;
    name?: string | null;
    mimeType?: string | null;
  }>;
}

const formatDate = (value?: string | null) =>
  value ? new Date(value).toLocaleString() : "—";

function HistoryPanel({ logbookEntryId }: { logbookEntryId: string }) {
  const { data, loading, error } = useQuery<{
    logbookEvidenceHistory: HistoryRevision[];
  }>(GET_LOGBOOK_EVIDENCE_HISTORY, {
    variables: { logbookEntryId },
    fetchPolicy: "network-only",
  });
  const revisions = data?.logbookEvidenceHistory ?? [];

  return (
    <div className="space-y-3 border-l-2 border-gray-200 pl-4 dark:border-gray-700">
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {error && (
        <p className="text-sm text-red-600">Unable to load evidence history.</p>
      )}
      {!loading && !error && revisions.length === 0 && (
        <p className="text-sm text-gray-500">No evidence has been submitted yet.</p>
      )}
      {revisions.map((revision) => (
        <div key={revision.logbookEvidenceApprovalId} className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold">Revision {revision.revision}</span>
            {(revision.totalStages ?? 1) > 1 || revision.stageLabel ? (
              <Badge
                variant="outline"
                className="border-indigo-200 bg-indigo-50 text-indigo-700"
              >
                Stage {revision.stageOrder ?? 1} of {revision.totalStages ?? 1}
                {revision.stageLabel ? ` · ${revision.stageLabel}` : ""}
              </Badge>
            ) : null}
            <Badge variant="outline">{revision.status}</Badge>
            {revision.assignedApprover?.fullName && (
              <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
                Reviewer: {revision.assignedApprover.fullName}
              </span>
            )}
            <span className="text-xs text-gray-500">
              Submitted {formatDate(revision.submittedAt)}
              {revision.submittedBy ? ` by ${revision.submittedBy.fullName}` : ""}
            </span>
          </div>
          {revision.reviewedAt && (
            <p className="text-xs text-gray-500">
              Reviewed {formatDate(revision.reviewedAt)}
              {revision.reviewedBy ? ` by ${revision.reviewedBy.fullName}` : ""}
            </p>
          )}
          {revision.rejectionReason && (
            <p className="text-sm text-red-700 dark:text-red-400">
              Reason: {revision.rejectionReason}
            </p>
          )}
          <div className="flex flex-col gap-1">
            {revision.evidenceItemsSnapshot.map((item, index) => (
              <AttachmentTrigger
                key={`${item.value}-${index}`}
                url={item.value}
                name={item.name || item.value}
                mimeType={item.mimeType}
                evidenceType={item.type}
                variant="link"
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Read-only timeline of every submitted evidence revision. Files from
 * rejected revisions stay here permanently; nothing can be edited or removed.
 */
export function LogbookEvidenceHistory({
  logbookEntryId,
}: {
  logbookEntryId: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen((value) => !value)}
      >
        <History className="mr-1 h-4 w-4" />
        {open ? "Hide evidence history" : "Evidence history"}
      </Button>
      {open && <HistoryPanel logbookEntryId={logbookEntryId} />}
    </div>
  );
}
