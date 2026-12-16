export interface LogbookQuarterPlanReference {
  quarterNumber: number;
  status: string;
}

export interface LogbookSubmissionBlock {
  title: string;
  description: string;
}

export function getQuarterPlanSubmissionBlock(
  linkedKpiId?: string | null,
  quarterPlan?: LogbookQuarterPlanReference | null,
): LogbookSubmissionBlock | null {
  if (!linkedKpiId) return null;
  if (!quarterPlan) {
    return {
      title: "Quarter plan required",
      description:
        "This KPI has no quarterly target plan for the logbook date. Configure and approve the quarterly breakdown before submitting the achievement.",
    };
  }

  const label = `Q${quarterPlan.quarterNumber}`;
  const status = String(quarterPlan.status || "DRAFT").toUpperCase();
  if (status === "APPROVED") return null;
  if (status === "PENDING") {
    return {
      title: `${label} target plan is awaiting approval`,
      description:
        "The achievement can be edited now, but it can only be submitted after the quarterly target plan is approved.",
    };
  }
  if (status === "REJECTED") {
    return {
      title: `${label} target plan was rejected`,
      description:
        "Revise and resubmit the KPI quarterly breakdown, then wait for approval before submitting this achievement.",
    };
  }
  if (status === "LOCKED") {
    return {
      title: `${label} is finalized`,
      description:
        "This quarter no longer accepts new achievement submissions. Contact the KPI administrator if this entry belongs to a different quarter.",
    };
  }

  return {
    title: `${label} target plan is ${status.toLowerCase()}`,
    description:
      "Submitting weekly tasks does not approve KPI targets. Submit the KPI quarterly breakdown for approval and wait for approval before submitting this achievement.",
  };
}

export function isQuarterPlanSubmissionError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "";
  const normalized = message.toLowerCase();
  return (
    normalized.includes(
      "logbook achievement cannot be submitted or approved while",
    ) ||
    normalized.includes(
      "valid quarterly plan is required before this logbook achievement",
    )
  );
}

export interface LogbookStatusBadgeMeta {
  label: string;
  className: string;
}

const STATUS_BADGE_CLASSES: Record<string, string> = {
  DRAFT: "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300",
  SUBMITTED:
    "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300",
  APPROVED:
    "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300",
  REJECTED: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300",
};

/** Returns unified status label and color classes across desktop and mobile views. */
export function getLogbookStatusBadgeMeta(
  normalizedStatus: string,
  evidencePending = false,
): LogbookStatusBadgeMeta {
  if (evidencePending) {
    return {
      label: "Evidence Review Pending",
      className:
        "bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300",
    };
  }
  const status = String(normalizedStatus || "DRAFT").toUpperCase();
  return {
    label: status === "SUBMITTED" ? "Pending Approval" : status,
    className: STATUS_BADGE_CLASSES[status] || STATUS_BADGE_CLASSES.DRAFT,
  };
}

export interface LogbookKpiResultBadgeInput {
  linkedKpiId?: string | null;
  linkedKpi?: {
    unitType?: string | null;
    name?: string | null;
  } | null;
  kpiAchievedValue?: number | null;
  kpiActualNumeratorExact?: string | null;
  kpiActualBasisExact?: string | null;
  kpiActualRateExact?: string | null;
  metricObservations?: Array<{ value?: number | string | null }> | null;
}

export interface LogbookKpiResultSummary {
  hasLinkedKpi: boolean;
  hasResult: boolean;
  label: string;
}

/** Summarizes whether a KPI-linked logbook entry already has a recorded achievement value. */
export function getLogbookKpiResultSummary(
  item: LogbookKpiResultBadgeInput,
): LogbookKpiResultSummary {
  const hasLinkedKpi = Boolean(item.linkedKpiId || item.linkedKpi);
  if (!hasLinkedKpi) {
    return { hasLinkedKpi: false, hasResult: false, label: "" };
  }

  const unitSuffix = item.linkedKpi?.unitType === "PERCENT" ? "%" : "";
  if (item.kpiActualRateExact && item.kpiActualRateExact.trim() !== "") {
    return {
      hasLinkedKpi: true,
      hasResult: true,
      label: `Result: ${item.kpiActualRateExact}${unitSuffix}`,
    };
  }
  if (
    item.kpiActualNumeratorExact &&
    item.kpiActualNumeratorExact.trim() !== ""
  ) {
    const basis = item.kpiActualBasisExact?.trim();
    return {
      hasLinkedKpi: true,
      hasResult: true,
      label: basis
        ? `Result: ${item.kpiActualNumeratorExact} / ${basis}`
        : `Result: ${item.kpiActualNumeratorExact}${unitSuffix}`,
    };
  }
  if (item.kpiAchievedValue != null) {
    return {
      hasLinkedKpi: true,
      hasResult: true,
      label: `Result: ${item.kpiAchievedValue}${unitSuffix}`,
    };
  }
  if ((item.metricObservations?.length ?? 0) > 0) {
    return {
      hasLinkedKpi: true,
      hasResult: true,
      label: "Formula observations entered",
    };
  }

  return {
    hasLinkedKpi: true,
    hasResult: false,
    label: "Needs KPI result",
  };
}

export interface PersonalLogbookFilterInput {
  activity?: string | null;
  description?: string | null;
  outcome?: string | null;
  status?: string | null;
  evidenceApprovalStatus?: string | null;
  linkedKpi?: { name?: string | null } | null;
}

/** Filters personal logbook entries by search text (including KPI name) and status. */
export function filterPersonalLogbookEntries<T extends PersonalLogbookFilterInput>(
  entries: T[],
  searchQuery: string,
  statusFilter: string,
): T[] {
  const normalizedFilter = String(statusFilter || "ALL").toUpperCase();
  const query = searchQuery.trim().toLowerCase();

  return entries.filter((item) => {
    const itemStatus = String(item.status || "DRAFT").toUpperCase();
    const isEvidencePending = item.evidenceApprovalStatus === "PENDING";
    if (normalizedFilter !== "ALL") {
      if (normalizedFilter === "SUBMITTED") {
        if (itemStatus !== "SUBMITTED" && !isEvidencePending) return false;
      } else if (itemStatus !== normalizedFilter) {
        return false;
      }
    }

    if (!query) return true;
    return Boolean(
      item.activity?.toLowerCase().includes(query) ||
        item.description?.toLowerCase().includes(query) ||
        item.outcome?.toLowerCase().includes(query) ||
        item.linkedKpi?.name?.toLowerCase().includes(query),
    );
  });
}
