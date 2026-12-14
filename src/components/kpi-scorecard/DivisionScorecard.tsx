"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useIsCorporateViewer } from "@/hooks/auth/useViewerRole";
import { usePermissions } from "@/hooks/permissions/usePermissions";
import {
  Network,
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
import { GET_REALTIME_DIVISION_SCORECARD } from "@/lib/graphql/queries/kpi-scorecard";
import { GET_DIVISIONS } from "@/lib/graphql/queries/divisions";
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

export default function DivisionScorecard({
  capFinalScore = false,
  scopeDivisionId,
  scopeDivisionName,
  strategicPeriodId,
}: {
  capFinalScore?: boolean;
  scopeDivisionId?: string;
  scopeDivisionName?: string;
  strategicPeriodId?: string;
}) {
  const { can } = usePermissions();
  const isCorporateViewer = useIsCorporateViewer();
  const canReadAll = isCorporateViewer || can("evaluations:read_all");
  const canViewScorecard = canReadAll || Boolean(scopeDivisionId);

  // Use the global strategic period store instead of local state
  const globalSelectedPeriod = useStrategicPeriodStore((state) => state.selectedPeriod);

  const [selectedDivisionId, setSelectedDivisionId] = useState<string>("");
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

  // Fetch divisions
  const { data: divisionsData } = useQuery(GET_DIVISIONS, {
    variables: { page: 1, limit: 1000 },
  });

  const divisions = divisionsData?.divisions?.items || [];

  // Administrators may switch divisions. A director uses the selected
  // authenticated unit directly rather than copying it into local state.
  useEffect(() => {
    if (!scopeDivisionId && divisions.length > 0 && !selectedDivisionId) {
      setSelectedDivisionId(divisions[0].divisionId);
    }
  }, [divisions, selectedDivisionId, scopeDivisionId]);

  const effectiveDivisionId = scopeDivisionId || selectedDivisionId;

  // Fetch scorecard data
  const {
    data: scorecardData,
    loading: scorecardLoading,
    error: scorecardError,
  } = useQuery(GET_REALTIME_DIVISION_SCORECARD, {
      variables: {
        divisionId: effectiveDivisionId,
        periodId: selectedPeriodId,
        capFinalScore,
      },
      skip: !effectiveDivisionId || !selectedPeriodId,
      fetchPolicy: "cache-and-network",
      nextFetchPolicy: "cache-first",
  });

  const scorecard: ScorecardData | undefined =
    scorecardData?.realtimeDivisionScorecard;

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

  const selectedDivision = divisions.find(
    (d: any) => d.divisionId === effectiveDivisionId,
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
            You don't have permission to view division scorecards.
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
            Division KPI Scorecard
          </h2>
          <p className="text-sm text-muted-foreground">
            Track division-level KPI performance
          </p>
        </div>
        <Network className="hidden h-8 w-8 shrink-0 text-primary sm:block" />
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Division Selector */}
            <div>
              <label className="text-sm font-medium mb-2 block">Division</label>
              {scopeDivisionId ? (
                <div className="flex h-10 items-center rounded-md border bg-muted/30 px-3 text-sm">
                  {scopeDivisionName || selectedDivision?.name || "My division"}
                </div>
              ) : (
                <Select
                  value={selectedDivisionId}
                  onValueChange={setSelectedDivisionId}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select division" />
                  </SelectTrigger>
                  <SelectContent>
                    {divisions.map((div: any) => (
                      <SelectItem key={div.divisionId} value={div.divisionId}>
                        {div.name} ({div.departments?.length || 0} departments)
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
            <p className="font-medium">Division scorecard is unavailable.</p>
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
              No KPI scorecard data found for this division and period.
            </p>
            <p className="text-sm text-muted-foreground mt-2">
              Make sure division KPIs are assigned, cascade mappings are created
              from departments to divisions, and scores have been calculated.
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
                    scorecard.maxPossibleScore
                      ? ((scorecard.totalScore ?? 0) / scorecard.maxPossibleScore) * 100
                      : 0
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
              <CardTitle>Division KPI Performance Details</CardTitle>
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
                      const achievementPercent = (kpiScore.achievementRate ?? 0) * 100;
                      const badge = getAchievementBadge(
                        kpiScore.achievementRate,
                      );
                      const kpiMode = kpiScore.kpi?.kpiMode || "AGGREGATED";
                      const hasHybridBreakdown =
                        kpiMode === "HYBRID" &&
                        kpiScore.managerActual != null &&
                        kpiScore.teamActual != null;

                      return (
                        <tr
                          key={kpiScore.aggregatedKpiScoreId}
                          className="border-b hover:bg-muted/50"
                        >
                          <td className="p-3">
                            <div>
                              <p className="font-medium">{kpiScore.kpi?.name}</p>
                              {kpiScore.kpi?.description && (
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
                                  (from departments)
                                </p>
                              )}
                              {kpiMode === "DIRECT" && (
                                <p className="text-xs text-muted-foreground">
                                  (Div Head Only)
                                </p>
                              )}
                              {kpiMode === "HYBRID" &&
                                kpiScore.kpi?.managerRetentionPercent != null && (
                                  <p className="text-xs text-muted-foreground">
                                    {kpiScore.kpi.managerRetentionPercent}% mgr
                                    /{" "}
                                    {100 - kpiScore.kpi.managerRetentionPercent}
                                    % depts
                                  </p>
                                )}
                            </div>
                            {hasHybridBreakdown && (
                              <div className="mt-2 text-xs space-y-1 border-t pt-2">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="flex items-center gap-1 text-muted-foreground">
                                    <User className="w-3 h-3" />
                                    Div Head:
                                  </span>
                                  <span className="font-medium">
                                    {formatNumber(kpiScore.managerActual)} /{" "}
                                    {formatNumber(kpiScore.managerTarget)}
                                    {kpiScore.managerAchievementRate != null && (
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
                                    Departments:
                                  </span>
                                  <span className="font-medium">
                                    {formatNumber(kpiScore.teamActual)} /{" "}
                                    {formatNumber(kpiScore.teamTarget)}
                                    {kpiScore.teamAchievementRate != null && (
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
                              kpiId={kpiScore.kpi?.kpiId}
                              plans={kpiScore.kpi?.quarterPlans}
                              results={kpiScore.kpi?.quarterResults}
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
                                (from departments)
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
                      <td className="text-right p-3" colSpan={6}></td>
                      <td className="text-right p-3 text-primary text-lg">
                        {formatNumber(scorecard.totalScore)}%
                      </td>
                      <td className="text-right p-3">
                        <Badge
                          {...getAchievementBadge((scorecard.totalScore ?? 0) / 100)}
                        >
                          {
                            getAchievementBadge((scorecard.totalScore ?? 0) / 100)
                              .label
                          }
                        </Badge>
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Formula Explanation */}
              <div className="mt-6 p-4 bg-muted rounded-lg">
                <h4 className="text-sm font-semibold mb-2">
                  How Division Scores are Calculated
                </h4>
                <p className="text-xs text-muted-foreground">
                  <strong>Formula:</strong> Score = Weight × min(Actual /
                  Target, Cap)
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  • <strong>Actual:</strong> Sum of department actual values
                  (NOT scores) mapped to this division KPI
                </p>
                <p className="text-xs text-muted-foreground">
                  • <strong>Target:</strong> Division's assigned target value
                </p>
                <p className="text-xs text-muted-foreground">
                  • <strong>Weight:</strong> Percentage contribution to division
                  total score
                </p>
                <p className="text-xs text-muted-foreground">
                  • <strong>Cap:</strong> Maximum achievement rate (e.g., 150%
                  means max 1.5x of weight)
                </p>
                <p className="text-xs text-muted-foreground mt-2 font-semibold">
                  ⚠️ Key: Division scores are calculated using division-level
                  targets, NOT department or individual targets!
                </p>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
