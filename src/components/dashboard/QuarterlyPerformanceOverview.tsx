"use client";

import { useMemo } from "react";
import { useQuery } from "@apollo/client";
import { AlertTriangle } from "lucide-react";
import ExecutivePerformanceDashboard from "@/components/dashboard/ExecutivePerformanceDashboard";
import { Card, CardContent } from "@/components/ui/card";
import { useActiveStrategicPlanPeriods } from "@/hooks/strategic-periods/useActiveStrategicPlanPeriods";
import { GET_KPI_QUARTER_PERFORMANCE_REPORT } from "@/lib/graphql/queries/quarterly-performance";
import { GET_SUPPORT_PERFORMANCE_REPORT } from "@/lib/graphql/queries/support-performance";
import {
  findEnclosingAnnualPeriod,
  findReportingQuarterForAnnual,
  getQuarterLabelForPeriod,
  isQuarterlyPeriod,
} from "@/lib/strategic-periods/periodDates";
import {
  useAuthStore,
  useStrategicPeriodStore,
  useTransferViewStore,
} from "@/stores";
import type {
  KpiQuarterPerformanceReport,
  ScorecardLevel,
} from "@/types/graphql";
import type { SupportPerformanceReportData } from "@/types/support-performance";

const scopeLabels = {
  SELF: "My performance",
  DEPARTMENT: "Department performance",
  DIVISION: "Division performance",
  ORGANIZATION: "Organization performance",
} as const;

function primaryLevelForRole(role?: string): ScorecardLevel {
  if (["SUPER_ADMIN", "ADMIN", "SMEAL", "HR", "CEO", "DCEO"].includes(role || "")) {
    return "CORPORATE";
  }
  if (role === "DIRECTOR") return "DIVISION";
  if (role === "MANAGER") return "DEPARTMENT";
  return "INDIVIDUAL";
}

function LoadingDashboard() {
  return (
    <div className="space-y-4">
      <div className="h-32 animate-pulse rounded-2xl bg-muted" />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
        {[1, 2, 3, 4, 5].map((item) => (
          <div key={item} className="h-28 animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
      <div className="h-80 animate-pulse rounded-2xl bg-muted" />
    </div>
  );
}

export default function QuarterlyPerformanceOverview({
  viewMode = "organization",
  corporateView = false,
}: {
  viewMode?: "organization" | "personal";
  /** Organization-wide read-only view for the Corporate Performance menu. */
  corporateView?: boolean;
}) {
  const authUser = useAuthStore((state) => state.user);
  // The grant is read-only: the report is scoped organization-wide as an admin
  // view would be, while the API still authorizes by the real account.
  const user = authUser && corporateView ? { ...authUser, role: "ADMIN" as typeof authUser.role } : authUser;
  const selectedHistoryTransfer = useTransferViewStore(
    (state) => state.selectedHistoryTransfer,
  );
  const selectedPeriod = useStrategicPeriodStore((state) => state.selectedPeriod);
  const selectionValidated = useStrategicPeriodStore(
    (state) => state.selectionValidated,
  );
  const { strategicPeriods, loading: periodsLoading } =
    useActiveStrategicPlanPeriods();

  const context = useMemo(() => {
    if (!selectedPeriod) return null;

    const annualPeriod = findEnclosingAnnualPeriod(selectedPeriod, strategicPeriods);
    if (!annualPeriod) return null;

    const reportingPeriod = isQuarterlyPeriod(selectedPeriod)
      ? selectedPeriod
      : findReportingQuarterForAnnual(annualPeriod, strategicPeriods);

    const parsedQuarter = reportingPeriod
      ? Number(
          getQuarterLabelForPeriod(reportingPeriod, strategicPeriods).replace(
            "Q",
            "",
          ),
        )
      : undefined;

    return {
      annualPeriod,
      reportingPeriod,
      quarterNumber:
        parsedQuarter && parsedQuarter >= 1 && parsedQuarter <= 4
          ? parsedQuarter
          : undefined,
    };
  }, [selectedPeriod, strategicPeriods]);

  const annualStrategicPeriodId = context?.annualPeriod.strategicPeriodId;
  const isHistoryMode = !corporateView && Boolean(selectedHistoryTransfer);
  const isDepartmentHistoryMode =
    isHistoryMode && selectedHistoryTransfer?.historyScope === "DEPARTMENT";
  const isPersonalHistoryMode = isHistoryMode && !isDepartmentHistoryMode;
  const isPersonalMode =
    !isHistoryMode && viewMode === "personal" && Boolean(user?.employeeId);
  // A support KPI is still an owned, scored KPI for the assigned department
  // or division. Corporate monitoring keeps TARGET_ALLOCATION isolated to
  // avoid counting the same support contribution twice at enterprise level.
  const includeOwnedSupportKpis =
    isHistoryMode ||
    isPersonalMode ||
    ["MANAGER", "DIRECTOR"].includes(user?.role || "");
  const sharedDirectFilters = {
    annualStrategicPeriodId,
    quarterNumber: context?.quarterNumber,
    ...(isDepartmentHistoryMode && selectedHistoryTransfer
      ? {
          departmentId: selectedHistoryTransfer.fromDepartmentId,
          includeHistorical: true,
        }
      : isPersonalHistoryMode && selectedHistoryTransfer
        ? {
            employeeId: user?.employeeId,
            departmentId: selectedHistoryTransfer.fromDepartmentId,
            includeHistorical: true,
          }
        : isPersonalMode
          ? { employeeId: user?.employeeId }
          : {}),
    ...(includeOwnedSupportKpis
      ? {}
      : { cascadeType: "TARGET_ALLOCATION" }),
    page: 1,
    limit: 1,
  };
  const skip =
    !selectionValidated ||
    !annualStrategicPeriodId ||
    (isPersonalHistoryMode && !user?.employeeId);

  const {
    data: primaryData,
    loading: primaryLoading,
    error: primaryError,
  } = useQuery<{
    kpiQuarterPerformanceReport: KpiQuarterPerformanceReport;
  }>(GET_KPI_QUARTER_PERFORMANCE_REPORT, {
    variables: {
      filters: {
        ...sharedDirectFilters,
        level: user?.smealManagedUnitIds?.length && !isHistoryMode
          ? undefined
          : isDepartmentHistoryMode
          ? "DEPARTMENT"
          : isPersonalHistoryMode || isPersonalMode
            ? "INDIVIDUAL"
            : primaryLevelForRole(user?.role),
      },
    },
    skip,
    // Corporate results stay out of the shared cache; history views always
    // revalidate against the network so persisted localStorage cache cannot
    // serve stale pre-transfer/post-transfer aggregates.
    fetchPolicy: corporateView
      ? "no-cache"
      : isHistoryMode
        ? "network-only"
        : "cache-first",
    nextFetchPolicy: corporateView
      ? "no-cache"
      : isHistoryMode
        ? "network-only"
        : "cache-first",
    notifyOnNetworkStatusChange: true,
  });

  const {
    data: hierarchyData,
    loading: hierarchyLoading,
    error: hierarchyError,
  } = useQuery<{
    kpiQuarterPerformanceReport: KpiQuarterPerformanceReport;
  }>(GET_KPI_QUARTER_PERFORMANCE_REPORT, {
    variables: { filters: sharedDirectFilters },
    skip,
    fetchPolicy: corporateView
      ? "no-cache"
      : isHistoryMode
        ? "network-only"
        : "cache-first",
    nextFetchPolicy: corporateView
      ? "no-cache"
      : isHistoryMode
        ? "network-only"
        : "cache-first",
    notifyOnNetworkStatusChange: true,
  });

  const { data: supportData, error: supportError } = useQuery<{
    supportPerformanceReport: SupportPerformanceReportData;
  }>(GET_SUPPORT_PERFORMANCE_REPORT, {
    variables: {
      filters: {
        annualStrategicPeriodId,
        quarterNumber: context?.quarterNumber,
        ...(isDepartmentHistoryMode && selectedHistoryTransfer
          ? {
              departmentId: selectedHistoryTransfer.fromDepartmentId,
              includeHistorical: true,
            }
          : {}),
        page: 1,
        limit: 200,
      },
    },
    skip: skip || isPersonalMode || isPersonalHistoryMode,
    fetchPolicy: "cache-first",
    nextFetchPolicy: "cache-first",
    notifyOnNetworkStatusChange: true,
  });

  if (
    !selectionValidated ||
    !selectedPeriod ||
    periodsLoading ||
    primaryLoading ||
    hierarchyLoading
  ) {
    return <LoadingDashboard />;
  }

  if (!context) return null;

  if (primaryError || hierarchyError) {
    return (
      <Card className="border-amber-200 bg-amber-50/50 dark:bg-amber-950/10">
        <CardContent className="flex items-start gap-3 p-4 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <p className="font-medium">Performance dashboard is unavailable</p>
            <p className="text-muted-foreground">
              KPI data could not be loaded. The Portfolio Overview above is
              unaffected.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const primaryReport = primaryData?.kpiQuarterPerformanceReport;
  const hierarchyReport = hierarchyData?.kpiQuarterPerformanceReport;
  if (!primaryReport || !hierarchyReport) return null;

  return (
    <div className="space-y-3">
      {supportError && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3 text-xs text-amber-900 dark:bg-amber-950/20 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          Support network details are temporarily unavailable. The owned KPI
          achievement above remains unaffected.
        </div>
      )}
      <ExecutivePerformanceDashboard
        primaryReport={primaryReport}
        hierarchyReport={hierarchyReport}
        supportReport={
          isPersonalMode || isPersonalHistoryMode
            ? undefined
            : supportData?.supportPerformanceReport
        }
        selectedQuarter={context.quarterNumber}
        selectedQuarterPeriod={context.reportingPeriod}
        scopeLabel={
          isDepartmentHistoryMode
            ? scopeLabels.DEPARTMENT
            : isPersonalHistoryMode || isPersonalMode
              ? scopeLabels.SELF
              : scopeLabels[primaryReport.scope] || "Performance"
        }
      />
    </div>
  );
}
