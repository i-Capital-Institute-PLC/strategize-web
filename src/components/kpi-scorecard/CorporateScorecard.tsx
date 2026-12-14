"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useIsCorporateViewer } from "@/hooks/auth/useViewerRole";
import { usePermissions } from "@/hooks/permissions/usePermissions";
import { useOrganizationId } from "@/hooks/useOrganizationId";
import {
  Building2,
  TrendingUp,
  Target,
  Award,
  AlertCircle,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@apollo/client";
import { GET_REALTIME_CORPORATE_SCORECARD } from "@/lib/graphql/queries/kpi-scorecard";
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
    description?: string;
    quarterPlans?: KpiQuarterPlan[];
    quarterResults?: KpiQuarterResult[];
  };
  actualValue: number;
  actualAvailable?: boolean;
  resultAvailable?: boolean;
  isNotDue?: boolean;
  reportingBasis?: string;
  targetValue: number;
  weight: number;
  cap: number;
  achievementRate: number;
  score: number;
  calculatedAt: string;
}

interface ScorecardData {
  totalScore: number;
  uncappedTotalScore: number;
  maxPossibleScore: number;
  finalScoreCapApplied: boolean;
  percentageAchieved: number;
  kpiScores: KpiScore[];
}

interface StrategicPeriod {
  strategicPeriodId: string;
  name: string;
  status?: string;
  isActive?: boolean;
}

export default function CorporateScorecard({
  capFinalScore = false,
}: {
  capFinalScore?: boolean;
}) {
  const { can } = usePermissions();
  const isCorporateViewer = useIsCorporateViewer();
  const canReadAll = isCorporateViewer || can("evaluations:read_all");
  const organizationId = useOrganizationId();
  
  // Use the global strategic period store instead of local state
  const globalSelectedPeriod = useStrategicPeriodStore((state) => state.selectedPeriod);
  
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>("");

  const { data: periodsData } = useQuery(GET_STRATEGIC_PERIODS, {
    variables: { page: 1, limit: 50 },
  });

  const periods: StrategicPeriod[] = periodsData?.strategicPeriods?.items || [];
  const activePeriod =
    periods.find(
      (period) =>
        Boolean(period.isActive) ||
        String(period.status || "").toUpperCase() === "ACTIVE",
    ) || periods[0];

  // Set period from global store, then fall back to active period
  useEffect(() => {
    // Use the global store's selected period (same as Dashboard)
    if (globalSelectedPeriod && globalSelectedPeriod.strategicPeriodId !== selectedPeriodId) {
      setSelectedPeriodId(globalSelectedPeriod.strategicPeriodId);
      return;
    }

    if (activePeriod && !selectedPeriodId) {
      setSelectedPeriodId(activePeriod.strategicPeriodId);
    }
  }, [activePeriod, selectedPeriodId, globalSelectedPeriod]);

  const {
    data: scorecardData,
    loading: scorecardLoading,
    error: scorecardError,
  } = useQuery(GET_REALTIME_CORPORATE_SCORECARD, {
      variables: {
        organizationId,
        periodId: selectedPeriodId,
        capFinalScore,
      },
      skip: !organizationId || !selectedPeriodId,
      fetchPolicy: "cache-and-network",
      nextFetchPolicy: "cache-first",
  });

  const scorecard: ScorecardData | undefined =
    scorecardData?.realtimeCorporateScorecard;

  const scorecardColumns = useMemo(
    () => [
      { id: "name", accessor: (row: KpiScore) => row.kpi.name },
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

  if (!canReadAll) {
    return (
      <Card>
        <CardContent className="p-6">
          <AlertCircle className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-muted-foreground text-center">
            You do not have permission to view corporate scorecards.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (!organizationId) {
    return (
      <Card>
        <CardContent className="p-6">
          <AlertCircle className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-muted-foreground text-center">
            No organization is available for the current user.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-xl font-bold tracking-tight sm:text-2xl">
            Corporate KPI Scorecard
          </h2>
          <p className="text-sm text-muted-foreground">
            Track corporate-level KPI performance aggregated from mapped
            divisions.
          </p>
        </div>
        <Building2 className="hidden h-8 w-8 shrink-0 text-primary sm:block" />
      </div>

      <Card>
        <CardContent className="p-6">
          <div className="max-w-md">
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
                {periods.map((period) => (
                  <SelectItem
                    key={period.strategicPeriodId}
                    value={period.strategicPeriodId}
                  >
                    {period.name}{" "}
                    {Boolean(period.isActive) ||
                    String(period.status || "").toUpperCase() === "ACTIVE"
                      ? "(Active)"
                      : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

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
            <p className="font-medium">Corporate scorecard is unavailable.</p>
            <p className="text-sm text-muted-foreground mt-2">
              {scorecardError.message}
            </p>
          </CardContent>
        </Card>
      )}

      {!scorecardLoading && !scorecardError && !scorecard && selectedPeriodId && (
        <Card>
          <CardContent className="p-12 text-center">
            <AlertCircle className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
            <p className="text-muted-foreground">
              No KPI scorecard data found for corporate and this period.
            </p>
            <p className="text-sm text-muted-foreground mt-2">
              Make sure corporate KPIs are assigned, division-to-corporate
              mappings are created, and scores have been calculated.
            </p>
          </CardContent>
        </Card>
      )}

      {!scorecardLoading && scorecard && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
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
                  out of {formatNumber(scorecard.maxPossibleScore)}% assigned
                  weight
                </p>
                <Progress
                  value={Math.min(
                    (scorecard.totalScore / scorecard.maxPossibleScore) * 100,
                    100,
                  )}
                  className="mt-2"
                />
                {scorecard.finalScoreCapApplied && (
                  <p className="text-xs text-muted-foreground mt-2">
                    Uncapped total: {formatNumber(scorecard.uncappedTotalScore)}
                    %
                  </p>
                )}
              </CardContent>
            </Card>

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

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  Corporate KPIs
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

          <Card>
            <CardHeader>
              <CardTitle>Corporate KPI Performance Details</CardTitle>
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
                      <th className="text-center p-3 font-medium min-w-[220px]">
                        Quarterly Performance
                      </th>
                      <th className="text-right p-3 font-medium">
                        <SortableFilterableHeader
                          label="Actual"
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
                    </tr>
                  </thead>
                  <tbody>
                    {kpiScoreRows.map((kpiScore) => (
                      <tr
                        key={kpiScore.aggregatedKpiScoreId}
                        className="border-b hover:bg-muted/50"
                      >
                        <td className="p-3">
                          <p className="font-medium">{kpiScore.kpi.name}</p>
                          {kpiScore.kpi.description && (
                            <p className="text-xs text-muted-foreground">
                              {kpiScore.kpi.description}
                            </p>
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
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-6 p-4 bg-muted rounded-lg">
                <h4 className="text-sm font-semibold mb-2">
                  How Corporate Scores are Calculated
                </h4>
                <p className="text-xs text-muted-foreground">
                  <strong>Formula:</strong> Score = Weight × min(Actual /
                  Target, Cap)
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  • <strong>Actual:</strong> Sum of mapped lower-level actual
                  values, usually division actuals, not scores
                </p>
                <p className="text-xs text-muted-foreground">
                  • <strong>Target:</strong> Corporate assigned target value
                </p>
                <p className="text-xs text-muted-foreground">
                  • <strong>Weight:</strong> Percentage contribution to
                  corporate total score
                </p>
                <p className="text-xs text-muted-foreground">
                  • <strong>Cap:</strong> Maximum achievement rate, e.g. 150%
                  means max 1.5x of weight
                </p>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
