"use client";

import type { ReactNode } from "react";
import { BarChart2, Building2, Flag, Target, Users } from "lucide-react";
import AnalyticsCard from "./AnalyticsCard";
import { useAnalytics } from "@/hooks/objectives/useAnalytics";
import {
  useAuthStore,
  useOrgUnitStore,
  useStrategicPeriodStore,
  useTransferViewStore,
} from "@/stores";
import { isDashboardAnalyticsContextReady } from "@/lib/dashboard/dashboardAnalytics";
import { resolvePrimaryDepartmentId } from "@/lib/rbac/scopes";
import { isSmealManagerPortalSession } from "@/lib/auth-utils";

interface PortfolioMetric {
  title: string;
  value: number;
  icon: ReactNode;
  href: string;
  loading?: boolean;
}

interface DashboardDepartment {
  departmentId: string;
  division?: {
    divisionId: string;
  } | null;
}

export default function AnalyticsSummary({
  viewMode = "organization",
  corporateView = false,
}: {
  viewMode?: "organization" | "personal";
  /** Organization-wide read-only view for the Corporate Performance menu. */
  corporateView?: boolean;
}) {
  const selectedUnit = useOrgUnitStore((state) => state.selectedUnit);
  const selectedHistoryTransfer = useTransferViewStore(
    (state) => state.selectedHistoryTransfer,
  );
  const user = useAuthStore((state) => state.user);
  const authLoading = useAuthStore((state) => state.isLoading);
  const { annualTimeline, selectedPeriod, selectionValidated } =
    useStrategicPeriodStore();
  const isHistoryView = !corporateView && Boolean(selectedHistoryTransfer);
  const isDepartmentHistory =
    isHistoryView && selectedHistoryTransfer?.historyScope === "DEPARTMENT";
  const isPersonalHistory = isHistoryView && !isDepartmentHistory;
  const useSmealManagerScope = !isHistoryView && isSmealManagerPortalSession();
  const effectiveRole = isDepartmentHistory
    ? "MANAGER"
    : isPersonalHistory
      ? "NORMAL"
      : viewMode === "personal"
        ? "NORMAL"
        : corporateView
          ? "ADMIN"
          : user?.role;

  const primaryDepartment = user?.departments?.[0] as
    | DashboardDepartment
    | undefined;
  const fallbackDepartmentId = resolvePrimaryDepartmentId(user, null);
  const fallbackUnit =
    effectiveRole === "DIRECTOR" && primaryDepartment?.division?.divisionId
      ? {
          id: primaryDepartment.division.divisionId,
          type: "division" as const,
        }
      : (effectiveRole === "MANAGER" || effectiveRole === "COORDINATOR") &&
          fallbackDepartmentId
        ? {
            id: fallbackDepartmentId,
            type: "department" as const,
          }
        : null;
  const effectiveUnit =
    isDepartmentHistory && selectedHistoryTransfer
      ? {
          id: selectedHistoryTransfer.fromDepartmentId,
          type: "department" as const,
        }
      : isPersonalHistory
        ? null
        : selectedUnit || fallbackUnit;
  // The API resolves a SMEAL Manager's portal scope even for leads with no department.
  const roleSelectedUnit =
    !useSmealManagerScope &&
    (isDepartmentHistory ||
      effectiveRole === "MANAGER" ||
      effectiveRole === "COORDINATOR" ||
      effectiveRole === "DIRECTOR") &&
    effectiveUnit
      ? { id: effectiveUnit.id, type: effectiveUnit.type }
      : null;
  const requiresOrgUnit =
    !useSmealManagerScope &&
    (isDepartmentHistory ||
      effectiveRole === "MANAGER" ||
      effectiveRole === "COORDINATOR" ||
      effectiveRole === "DIRECTOR");
  const missingPeriod =
    !authLoading && !!user && selectionValidated &&
    (!selectedPeriod?.strategicPeriodId || !annualTimeline);
  const contextReady = isDashboardAnalyticsContextReady({
    authLoading,
    hasUser: !!user,
    hasSelectedPeriod: !!selectedPeriod?.strategicPeriodId,
    hasAnnualTimeline: !!annualTimeline,
    selectionValidated,
    requiresOrgUnit,
    hasOrgUnit: !!roleSelectedUnit,
  });

  const analytics = useAnalytics({
    selectedUnit: roleSelectedUnit,
    userRole: effectiveRole,
    userId: user?.employeeId,
    organizationId: user?.organizationId,
    annualTimeline,
    selectedPeriodId: selectedPeriod?.strategicPeriodId,
    contextReady,
    useSmealManagerScope,
    corporateView,
    includeHistorical: isHistoryView,
    historicalDepartmentId: isPersonalHistory
      ? selectedHistoryTransfer?.fromDepartmentId
      : undefined,
  });

  const metrics: PortfolioMetric[] = [
    {
      title: "Objectives",
      value: analytics.objectivesCount,
      icon: <Target size={19} />,
      href: "/dashboard/objectives",
      loading: analytics.objectivesLoading,
    },
    {
      title: "KPIs",
      value: analytics.kpisCount,
      icon: <BarChart2 size={19} />,
      href: "/dashboard/kpis",
      loading: analytics.kpisLoading,
    },
  ];

  if (!isHistoryView && effectiveRole === "DIRECTOR") {
    metrics.push({
      title: "Departments",
      value: analytics.departmentsCount,
      icon: <Building2 size={19} />,
      href: "/dashboard/departments",
      loading: analytics.departmentsLoading,
    });
  }

  if (!isHistoryView && (effectiveRole === "MANAGER" || effectiveRole === "DIRECTOR")) {
    metrics.push({
      title: "Employees",
      value: analytics.employeesCount,
      icon: <Users size={19} />,
      href: "/dashboard/employees",
      loading: analytics.employeesLoading,
    });
  }

  if (
    effectiveRole === "ADMIN" ||
    effectiveRole === "SUPER_ADMIN" ||
    effectiveRole === "SMEAL" ||
    effectiveRole === "HR"
  ) {
    metrics.push(
      {
        title: "Initiatives",
        value: analytics.initiativesCount,
        icon: <Flag size={19} />,
        href: "/dashboard/initiatives",
        loading: analytics.loading,
      },
      {
        title: "Divisions",
        value: analytics.divisionsCount,
        icon: <Building2 size={19} />,
        href: "/dashboard/divisions",
        loading: analytics.divisionsLoading,
      },
      {
        title: "Departments",
        value: analytics.departmentsCount,
        icon: <Building2 size={19} />,
        href: "/dashboard/departments",
        loading: analytics.departmentsLoading,
      },
      {
        title: "Employees",
        value: analytics.employeesCount,
        icon: <Users size={19} />,
        href: "/dashboard/employees",
        loading: analytics.employeesLoading,
      },
    );
  }

  return (
    <section className="space-y-3.5" aria-labelledby="portfolio-overview-heading">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 id="portfolio-overview-heading" className="text-xl font-bold tracking-tight text-slate-900 dark:text-zinc-100 sm:text-2xl">
            Portfolio overview
          </h1>
          <p className="text-xs text-slate-500 dark:text-zinc-400 sm:text-sm">
            Real records in your authorized scope for the selected planning period.
          </p>
        </div>
      </div>

      {missingPeriod ? (
        <p className="text-sm text-muted-foreground">
          Portfolio metrics will appear once a planning period is available.
        </p>
      ) : analytics.error ? (
        <div role="alert" className="rounded-2xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive shadow-sm">
          Portfolio metrics could not be loaded. Performance data below remains available.
        </div>
      ) : (
        <div
          aria-busy={metrics.some((metric) => metric.loading)}
          className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-6"
        >
          {metrics.map((metric) => (
            <AnalyticsCard key={metric.title} {...metric} />
          ))}
          {useSmealManagerScope && !analytics.objectivesLoading && analytics.objectivesCount === 0 && (
            <p className="col-span-full text-sm text-muted-foreground">
              No objectives with KPI targets are available in your managed scope for this planning period.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

