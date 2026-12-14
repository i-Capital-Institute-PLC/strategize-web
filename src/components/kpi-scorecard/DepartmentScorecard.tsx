"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useIsCorporateViewer } from "@/hooks/auth/useViewerRole";
import { usePermissions } from "@/hooks/permissions/usePermissions";
import {
  Building2,
  TrendingUp,
  Target,
  Award,
  AlertCircle,
  Info,
  User,
  Users,
} from "lucide-react";
import { useState, useEffect, useMemo } from "react";
import { useQuery } from "@apollo/client";
import { GET_REALTIME_DEPARTMENT_SCORECARD } from "@/lib/graphql/queries/kpi-scorecard";
import { GET_DEPARTMENTS } from "@/lib/graphql/queries/departments";
import { GET_STRATEGIC_PERIODS } from "@/lib/graphql/queries/strategicPeriods";
import { useStrategicPeriodStore } from "@/stores";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { KpiModeBadge } from "@/components/kpis/KpiModeBadge";
import { QuarterPerformanceCell } from "./QuarterPerformanceCell";
import { stickyFirstColumnTableClassName } from "@/components/ui/table";
import type { KpiQuarterPlan, KpiQuarterResult } from "@/types/graphql";
import { SortableFilterableHeader } from "@/components/ui/sortable-filterable-header";
import { useTableColumnControls } from "@/hooks/table/useTableColumnControls";

interface KpiScore {
  aggregatedKpiScoreId: string;
  kpi: {
    kpiId: string;
    name: string;
    description: string;
    kpiMode?: string;
    managerRetentionPercent?: number;
    quarterPlans?: KpiQuarterPlan[];
    quarterResults?: KpiQuarterResult[];
  };
  level: string;
  actualValue: number;
  actualAvailable?: boolean;
  resultAvailable?: boolean;
  isNotDue?: boolean;
  reportingBasis?: string;
  targetValue: number;
  weight: number;
  cap: number;
  achievementRate: number;
  cappedRate: number;
  score: number;
  calculatedAt: string;
  managerActual?: number;
  managerTarget?: number;
  teamActual?: number;
  teamTarget?: number;
  managerAchievementRate?: number;
  teamAchievementRate?: number;
}

interface ScorecardData {
  totalScore: number;
  maxPossibleScore: number;
  percentageAchieved: number;
  kpiScores: KpiScore[];
}

export default function DepartmentScorecard({
  capFinalScore = false,
  scopeDepartmentId,
  scopeDepartmentName,
  strategicPeriodId,
}: {
  capFinalScore?: boolean;
  scopeDepartmentId?: string;
  scopeDepartmentName?: string;
  strategicPeriodId?: string;
}) {
  const { can } = usePermissions();
  const isCorporateViewer = useIsCorporateViewer();
  const canReadAll = isCorporateViewer || can("evaluations:read_all");
  const canViewScorecard = canReadAll || Boolean(scopeDepartmentId);

  // Use the global strategic period store instead of local state
  const globalSelectedPeriod = useStrategicPeriodStore((state) => state.selectedPeriod);

  const [selectedDepartmentId, setSelectedDepartmentId] = useState<string>("");
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>("");

  // Fetch strategic periods
  const { data: periodsData } = useQuery(GET_STRATEGIC_PERIODS, {
    variables: { page: 1, limit: 50 },
  });

  const periods = periodsData?.strategicPeriods?.items || [];
  const todayIso = new Date().toISOString().slice(0, 10);
  const activePeriod =
    periods.find(
      (p: any) =>
        String(p.periodType || "").toLowerCase() === "quarterly" &&
        String(p.startDate || "").slice(0, 10) <= todayIso &&
        String(p.endDate || "").slice(0, 10) >= todayIso,
    ) ||
    periods.find(
      (p: any) =>
        Boolean(p.isActive) || String(p.status || "").toLowerCase() === "active",
    ) ||
    periods[0];

  // Prefer the parent-selected period, then global store, otherwise fall back to the active period.
  useEffect(() => {
    if (strategicPeriodId && strategicPeriodId !== selectedPeriodId) {
      setSelectedPeriodId(strategicPeriodId);
      return;
    }

    // Use the global store's selected period (same as Dashboard)
    if (globalSelectedPeriod && globalSelectedPeriod.strategicPeriodId !== selectedPeriodId) {
      setSelectedPeriodId(globalSelectedPeriod.strategicPeriodId);
      return;
    }

    if (activePeriod && !selectedPeriodId) {
      setSelectedPeriodId(activePeriod.strategicPeriodId);
    }
  }, [activePeriod, selectedPeriodId, strategicPeriodId, globalSelectedPeriod]);

  // Fetch departments
  const { data: departmentsData } = useQuery(GET_DEPARTMENTS, {
    variables: { page: 1, limit: 1000 },
  });

  const departments = departmentsData?.departments?.items || [];

  // Administrators retain the existing ability to switch departments. A
  // manager uses the selected authenticated unit directly rather
  // than copying it into local state.
  useEffect(() => {
    if (!scopeDepartmentId && departments.length > 0 && !selectedDepartmentId) {
      setSelectedDepartmentId(departments[0].departmentId);
    }
  }, [departments, selectedDepartmentId, scopeDepartmentId]);

  const effectiveDepartmentId = scopeDepartmentId || selectedDepartmentId;

  // Fetch scorecard data
  const {
    data: scorecardData,
    loading: scorecardLoading,
    error: scorecardError,
  } = useQuery(GET_REALTIME_DEPARTMENT_SCORECARD, {
      variables: {
        departmentId: effectiveDepartmentId,
        periodId: selectedPeriodId,
        capFinalScore,
      },
      skip: !effectiveDepartmentId || !selectedPeriodId,
      fetchPolicy: "cache-and-network",
      nextFetchPolicy: "cache-first",
  });

  const scorecard: ScorecardData | undefined =
    scorecardData?.realtimeDepartmentScorecard;

  const scorecardColumns = useMemo(
    () => [
      { id: "name", accessor: (row: KpiScore) => row.kpi.name },
      {
        id: "mode",
        accessor: (row: KpiScore) => row.kpi.kpiMode || "AGGREGATED",
        filterFn: (row: KpiScore, value: string) =>
          (row.kpi.kpiMode || "AGGREGATED") === value,
      },
      { id: "actual", accessor: (row: KpiScore) => row.actualValue },
      { id: "target", accessor: (row: KpiScore) => row.targetValue },
      { id: "achievement", accessor: (row: KpiScore) => row.achievementRate },
      { id: "weight", accessor: (row: KpiScore) => row.weight },
      { id: "cap", accessor: (row: KpiScore) => row.cap },
      { id: "score", accessor: (row: KpiScore) => row.score },
    ],
    [],
  );

  const { processedRows: kpiScoreRows, getHeaderProps } =
    useTableColumnControls({
      rows: scorecard?.kpiScores ?? [],
      columns: scorecardColumns,
    });

  const getAchievementColor = (rate: number | null | undefined): string => {
    if (rate === null || rate === undefined || isNaN(Number(rate))) return "text-muted-foreground";
    const val = Number(rate);
    if (val >= 1.0) return "text-green-600";
    if (val >= 0.75) return "text-blue-600";
    if (val >= 0.6) return "text-yellow-600";
    return "text-red-600";
  };

  const getAchievementBadge = (
    rate: number | null | undefined,
  ): { label: string; variant: any } => {
    if (rate === null || rate === undefined || isNaN(Number(rate))) {
      return { label: "Pending", variant: "outline" };
    }
    const val = Number(rate);
    if (val >= 1.3)
      return { label: "Exceeds Expectations", variant: "default" };
    if (val >= 1.0)
      return { label: "Meets Expectations", variant: "secondary" };
    if (val >= 0.75) return { label: "Needs Improvement", variant: "outline" };
    return { label: "Below Expectations", variant: "destructive" };
  };

  const formatNumber = (num: number | null | undefined): string => {
    if (num === null || num === undefined || isNaN(Number(num))) return "0.00";
    return Number(num).toFixed(2);
  };

  const formatPercentage = (num: number | null | undefined): string => {
    if (num === null || num === undefined || isNaN(Number(num))) return "0.0%";
    return `${(Number(num) * 100).toFixed(1)}%`;
  };

  const selectedDepartment = departments.find(
    (d: any) => d.departmentId === effectiveDepartmentId,
  );

  const selectedPeriod = periods.find(
    (p: any) => p.strategicPeriodId === selectedPeriodId,
  );

  if (!canViewScorecard) {
    return (
      <Card>
        <CardContent className="p-6">
          <AlertCircle className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-muted-foreground text-center">
            You don't have permission to view department scorecards.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-xl font-bold tracking-tight sm:text-2xl">
            Department KPI Scorecard
          </h2>
          <p className="text-sm text-muted-foreground">
            Track department-level KPI performance
          </p>
        </div>
        <Building2 className="hidden h-8 w-8 shrink-0 text-primary sm:block" />
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Department Selector */}
            <div>
              <label className="text-sm font-medium mb-2 block">
                Department
              </label>
              {scopeDepartmentId ? (
                <div className="flex h-10 items-center rounded-md border bg-muted/30 px-3 text-sm">
                  {scopeDepartmentName || selectedDepartment?.name || "My department"}
                </div>
              ) : (
                <Select
                  value={selectedDepartmentId}
                  onValueChange={setSelectedDepartmentId}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select department" />
                  </SelectTrigger>
                  <SelectContent>
                    {departments.map((dept: any) => (
                      <SelectItem
                        key={dept.departmentId}
                        value={dept.departmentId}
                      >
                        {dept.name} - {dept.division?.name || "No Division"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            {/* Period Selector */}
            <div>
              <label className="text-sm font-medium mb-2 block">
                Strategic Period
              </label>
              <Select
                value={selectedPeriodId}
                onValueChange={setSelectedPeriodId}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select period" />
                </SelectTrigger>
                <SelectContent>
                  {periods.map((period: any) => (
                    <SelectItem
                      key={period.strategicPeriodId}
                      value={period.strategicPeriodId}
                    >
                      {period.name} {period.isActive ? "(Active)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Loading State */}
      {scorecardLoading && (
        <Card>
          <CardContent className="p-12 text-center">
            <p className="text-muted-foreground">Loading scorecard data...</p>
          </CardContent>
        </Card>
      )}

      {!scorecardLoading && scorecardError && (
        <Card>
          <CardContent className="p-12 text-center">
            <AlertCircle className="h-12 w-12 text-destructive mx-auto mb-4" />
            <p className="font-medium">Department scorecard is unavailable.</p>
            <p className="text-sm text-muted-foreground mt-2">
              {scorecardError.message}
            </p>
          </CardContent>
        </Card>
      )}

      {/* No Data State */}
      {!scorecardLoading && !scorecardError && !scorecard && selectedPeriodId && (
        <Card>
          <CardContent className="p-12 text-center">
            <AlertCircle className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
            <p className="text-muted-foreground">
              No KPI scorecard data found for this department and period.
            </p>
            <p className="text-sm text-muted-foreground mt-2">
              Make sure department KPIs are assigned, cascade mappings are
              created, and scores have been calculated.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Scorecard Summary */}
      {!scorecardLoading && scorecard && (
        <>
          {/* Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Total Score Card */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  Total Score
                </CardTitle>
                <Award className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {formatNumber(scorecard.totalScore)}%
                </div>
                <p className="text-xs text-muted-foreground">
                  out of {formatNumber(scorecard.maxPossibleScore)}% possible
                </p>
                <Progress
                  value={
                    (scorecard.totalScore / scorecard.maxPossibleScore) * 100
                  }
                  className="mt-2"
                />
              </CardContent>
            </Card>

            {/* Achievement Rate Card */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  Achievement Rate
                </CardTitle>
                <Target className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div
                  className={`text-2xl font-bold ${getAchievementColor(scorecard.percentageAchieved / 100)}`}
                >
                  {formatNumber(scorecard.percentageAchieved)}%
                </div>
                <p className="text-xs text-muted-foreground">
                  of weighted targets
                </p>
                <div className="mt-2">
                  <Badge
                    {...getAchievementBadge(scorecard.percentageAchieved / 100)}
                  >
                    {
                      getAchievementBadge(scorecard.percentageAchieved / 100)
                        .label
                    }
                  </Badge>
                </div>
              </CardContent>
            </Card>

            {/* Total KPIs Card */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  Active KPIs
                </CardTitle>
                <TrendingUp className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {scorecard.kpiScores.length}
                </div>
                <p className="text-xs text-muted-foreground">
                  KPIs tracked this period
                </p>
                <p className="text-xs text-muted-foreground mt-2">
                  Last calculated:{" "}
                  {scorecard.kpiScores[0]
                    ? new Date(
                        scorecard.kpiScores[0].calculatedAt,
                      ).toLocaleDateString()
                    : "N/A"}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* KPI Details Table */}
          <Card>
            <CardHeader>
              <CardTitle>Department KPI Performance Details</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto overscroll-x-contain [-webkit-overflow-scrolling:touch]">
                <table className={`w-full min-w-[900px] ${stickyFirstColumnTableClassName}`}>
                  <thead>
                    <tr className="border-b">
                      <th className="text-left p-3 font-medium min-w-[180px]">
                        <SortableFilterableHeader
                          label="KPI Name"
                          {...getHeaderProps("name")}
                        />
                      </th>
                      <th className="text-center p-3 font-medium min-w-[110px]">
                        <SortableFilterableHeader
                          label="Mode"
                          align="center"
                          filterType="select"
                          filterOptions={[
                            { value: "AGGREGATED", label: "Aggregated" },
                            { value: "DIRECT", label: "Direct" },
                            { value: "HYBRID", label: "Hybrid" },
                            { value: "SHARED", label: "Shared" },
                          ]}
                          {...getHeaderProps("mode")}
                        />
                      </th>
                      <th className="text-center p-3 font-medium min-w-[220px]">
                        Quarterly Performance
                      </th>
                      <th className="text-right p-3 font-medium">
                        <SortableFilterableHeader
                          label="Actual (Aggregated)"
                          align="right"
                          filterable={false}
                          {...getHeaderProps("actual")}
                        />
                      </th>
                      <th className="text-right p-3 font-medium">
                        <SortableFilterableHeader
                          label="Target"
                          align="right"
                          filterable={false}
                          {...getHeaderProps("target")}
                        />
                      </th>
                      <th className="text-right p-3 font-medium">
                        <SortableFilterableHeader
                          label="Achievement"
                          align="right"
                          filterable={false}
                          {...getHeaderProps("achievement")}
                        />
                      </th>
                      <th className="text-right p-3 font-medium">
                        <SortableFilterableHeader
                          label="Weight"
                          align="right"
                          filterable={false}
                          {...getHeaderProps("weight")}
                        />
                      </th>
                      <th className="text-right p-3 font-medium">
                        <SortableFilterableHeader
                          label="Cap"
                          align="right"
                          filterable={false}
                          {...getHeaderProps("cap")}
                        />
                      </th>
                      <th className="text-right p-3 font-medium">
                        <SortableFilterableHeader
                          label="Score"
                          align="right"
                          filterable={false}
                          {...getHeaderProps("score")}
                        />
                      </th>
                      <th className="text-right p-3 font-medium">Progress</th>
                    </tr>
                  </thead>
                  <tbody>
                    {kpiScoreRows.map((kpiScore) => {
                      const achievementPercent = kpiScore.achievementRate * 100;
                      const badge = getAchievementBadge(
                        kpiScore.achievementRate,
                      );
                      const kpiMode = kpiScore.kpi.kpiMode || "AGGREGATED";
                      const hasHybridBreakdown =
                        kpiMode === "HYBRID" &&
                        kpiScore.managerActual !== undefined &&
                        kpiScore.teamActual !== undefined;

                      return (
                        <tr
                          key={kpiScore.aggregatedKpiScoreId}
                          className="border-b hover:bg-muted/50"
                        >
                          <td className="p-3">
                            <div>
                              <p className="font-medium">{kpiScore.kpi.name}</p>
                              {kpiScore.kpi.description && (
                                <p className="text-xs text-muted-foreground">
                                  {kpiScore.kpi.description}
                                </p>
                              )}
                            </div>
                          </td>
                          <td className="text-center p-3">
                            <div className="flex flex-col items-center gap-2">
                              <KpiModeBadge mode={kpiMode} size="sm" />
                              {kpiMode === "AGGREGATED" && (
                                <p className="text-xs text-muted-foreground">
                                  (from subordinates)
                                </p>
                              )}
                              {kpiMode === "DIRECT" && (
                                <p className="text-xs text-muted-foreground">
                                  (Dept Head Only)
                                </p>
                              )}
                              {kpiMode === "HYBRID" &&
                                kpiScore.kpi.managerRetentionPercent && (
                                  <p className="text-xs text-muted-foreground">
                                    {kpiScore.kpi.managerRetentionPercent}% mgr
                                    /{" "}
                                    {100 - kpiScore.kpi.managerRetentionPercent}
                                    % team
                                  </p>
                                )}
                            </div>
                            {hasHybridBreakdown && (
                              <div className="mt-2 text-xs space-y-1 border-t pt-2">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="flex items-center gap-1 text-muted-foreground">
                                    <User className="w-3 h-3" />
                                    Manager:
                                  </span>
                                  <span className="font-medium">
                                    {formatNumber(kpiScore.managerActual!)} /{" "}
                                    {formatNumber(kpiScore.managerTarget!)}
                                    {kpiScore.managerAchievementRate !==
                                      undefined && (
                                      <span
                                        className={`ml-1 ${getAchievementColor(kpiScore.managerAchievementRate)}`}
                                      >
                                        (
                                        {formatPercentage(
                                          kpiScore.managerAchievementRate,
                                        )}
                                        )
                                      </span>
                                    )}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="flex items-center gap-1 text-muted-foreground">
                                    <Users className="w-3 h-3" />
                                    Team:
                                  </span>
                                  <span className="font-medium">
                                    {formatNumber(kpiScore.teamActual!)} /{" "}
                                    {formatNumber(kpiScore.teamTarget!)}
                                    {kpiScore.teamAchievementRate !==
                                      undefined && (
                                      <span
                                        className={`ml-1 ${getAchievementColor(kpiScore.teamAchievementRate)}`}
                                      >
                                        (
                                        {formatPercentage(
                                          kpiScore.teamAchievementRate,
                                        )}
                                        )
                                      </span>
                                    )}
                                  </span>
                                </div>
                              </div>
                            )}
                          </td>
                          <td className="p-3">
                            <QuarterPerformanceCell
                              kpiId={kpiScore.kpi.kpiId}
                              plans={kpiScore.kpi.quarterPlans}
                              results={kpiScore.kpi.quarterResults}
                            />
                          </td>
                          <td className="text-right p-3 font-medium">
                            {kpiScore.isNotDue
                              ? "Not due"
                              : kpiScore.actualAvailable
                                ? formatNumber(kpiScore.actualValue)
                                : "—"}
                            {!kpiScore.isNotDue && kpiScore.actualAvailable && (
                              <p className="text-xs text-muted-foreground">
                                (from individuals)
                              </p>
                            )}
                          </td>
                          <td className="text-right p-3">
                            {formatNumber(kpiScore.targetValue)}
                          </td>
                          <td
                            className={`text-right p-3 font-medium ${
                              kpiScore.resultAvailable
                                ? getAchievementColor(kpiScore.achievementRate)
                                : "text-muted-foreground"
                            }`}
                          >
                            {kpiScore.isNotDue
                              ? "Not due"
                              : kpiScore.resultAvailable
                                ? formatPercentage(kpiScore.achievementRate)
                                : "Awaiting result"}
                          </td>
                          <td className="text-right p-3">
                            {formatNumber(kpiScore.weight)}%
                          </td>
                          <td className="text-right p-3">
                            {formatPercentage(kpiScore.cap)}
                          </td>
                          <td className="text-right p-3 font-bold text-primary">
                            {kpiScore.isNotDue
                              ? "Not due"
                              : kpiScore.resultAvailable
                                ? `${formatNumber(kpiScore.score)}%`
                                : "—"}
                          </td>
                          <td className="text-right p-3">
                            {kpiScore.resultAvailable && !kpiScore.isNotDue ? (
                              <div className="flex items-center justify-end gap-2">
                              <Progress
                                value={Math.min(achievementPercent, 100)}
                                className="w-20"
                              />
                              <span className="text-xs text-muted-foreground w-12">
                                {formatNumber(achievementPercent)}%
                              </span>
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                {kpiScore.isNotDue ? "Not due" : "Awaiting result"}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="border-t-2 font-bold">
                    <tr>
                      <td className="p-3">Total</td>
                      <td className="text-right p-3" colSpan={7}></td>
                      <td className="text-right p-3 text-primary text-lg">
                        {formatNumber(scorecard.totalScore)}%
                      </td>
                      <td className="text-right p-3">
                        <Badge
                          {...getAchievementBadge(scorecard.totalScore / 100)}
                        >
                          {
                            getAchievementBadge(scorecard.totalScore / 100)
                              .label
                          }
                        </Badge>
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Formula Explanation */}
              <div className="mt-6 p-4 bg-muted rounded-lg space-y-3">
                <h4 className="text-sm font-semibold mb-2">
                  How Department Scores are Calculated
                </h4>
                <p className="text-xs text-muted-foreground">
                  <strong>Formula:</strong> Score = Weight × min(Actual /
                  Target, Cap)
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  • <strong>Actual:</strong> Sum of individual employee actual
                  values (NOT scores) mapped to this department KPI
                </p>
                <p className="text-xs text-muted-foreground">
                  • <strong>Target:</strong> Department's assigned target value
                </p>
                <p className="text-xs text-muted-foreground">
                  • <strong>Weight:</strong> Percentage contribution to
                  department total score
                </p>
                <p className="text-xs text-muted-foreground">
                  • <strong>Cap:</strong> Maximum achievement rate (e.g., 150%
                  means max 1.5x of weight)
                </p>
                <p className="text-xs text-muted-foreground mt-2 font-semibold">
                  ⚠️ Key: Department scores are calculated using
                  department-level targets, NOT individual targets!
                </p>

                {/* KPI Mode Explanation */}
                <div className="mt-4 pt-4 border-t border-border">
                  <h4 className="text-sm font-semibold mb-2 flex items-center gap-2">
                    <Info className="w-4 h-4" />
                    Understanding KPI Modes at Department Level
                  </h4>
                  <div className="space-y-2">
                    <div className="flex items-start gap-2">
                      <KpiModeBadge mode="AGGREGATED" size="sm" />
                      <p className="text-xs text-muted-foreground">
                        <strong>Aggregated:</strong> Department head's KPI
                        aggregates from all team members. All employee
                        achievements roll up to this KPI.
                      </p>
                    </div>
                    <div className="flex items-start gap-2">
                      <KpiModeBadge mode="DIRECT" size="sm" />
                      <p className="text-xs text-muted-foreground">
                        <strong>Direct:</strong> Department head's personal
                        work. Only their individual logbook entries count - not
                        cascaded to team.
                      </p>
                    </div>
                    <div className="flex items-start gap-2">
                      <KpiModeBadge mode="HYBRID" size="sm" />
                      <p className="text-xs text-muted-foreground">
                        <strong>Hybrid:</strong> Department head retains a
                        percentage for their direct work, remainder cascades
                        from team. Both portions are weighted and combined.
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 p-3 bg-blue-50 dark:bg-blue-950/20 rounded-md border border-blue-200 dark:border-blue-900">
                    <p className="text-xs text-blue-900 dark:text-blue-100">
                      <strong>Hybrid Example:</strong> If a department head
                      retains 30%, they own 30% of the target for their direct
                      work, and the remaining 70% comes from aggregating team
                      member results. The final score combines both weighted
                      portions.
                    </p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
