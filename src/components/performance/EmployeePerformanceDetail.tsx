"use client";

import React from 'react';
import { useQuery } from '@apollo/client';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import {
  Target,
  Users as UsersIcon,
  Activity,
  Award,
  Loader2,
  Info,
} from 'lucide-react';
import UserAvatar from '@/components/UserAvatar';
import { GET_REALTIME_INDIVIDUAL_SCORECARD } from '@/lib/graphql/queries/kpi-scorecard';
import ActivityMetricsView from './ActivityMetricsView';

interface ComponentBreakdownItem {
  rawScore: number;
  maxScore: number;
  percentageAchieved: number;
  weight: number;
  weightedScore: number;
  source?: string;
  isAvailable?: boolean;
  status?: string;
  scope?: string;
}

interface KpiBreakdownRow {
  aggregatedKpiScoreId?: string;
  kpi?: { kpiId?: string; name?: string };
  actualValue?: number;
  targetValue?: number;
  weight?: number;
  achievementRate?: number;
  score?: number;
}

interface EmployeePerformanceDetailProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  periodId?: string;
  periodName?: string;
  employee: {
    employeeId: string;
    fullName: string;
    title?: string;
    department?: string;
    departments?: Array<{ departmentId: string; name: string }>;
    picture?: string;
    role?: string;
  };
  performance: {
    overallPercentage: number;
    totalScore?: number;
    maxPossibleScore?: number;
    configuredMaxPossibleScore?: number;
    componentCoverage?: number;
    isProvisional?: boolean;
    hasLoggedKpis?: boolean;
    isAnnualPeriod?: boolean;
    elapsedQuartersCount?: number;
    totalQuartersCount?: number;
    dueQuarterPacePercentage?: number;
    rating: string;
    breakdown: {
      kpiScore: ComponentBreakdownItem;
      competencyScore: ComponentBreakdownItem;
      activityScore: ComponentBreakdownItem;
    };
  };
}

export function EmployeePerformanceDetail({
  open,
  onOpenChange,
  periodId,
  periodName,
  employee,
  performance,
}: EmployeePerformanceDetailProps) {
  const kpiScope = performance.breakdown.kpiScore.scope || 'INDIVIDUAL';
  const shouldFetchIndividualKpis =
    open && Boolean(periodId) && kpiScope === 'INDIVIDUAL';

  const { data: scorecardData, loading: scorecardLoading } = useQuery(
    GET_REALTIME_INDIVIDUAL_SCORECARD,
    {
      variables: {
        employeeId: employee.employeeId,
        periodId: periodId || '',
      },
      skip: !shouldFetchIndividualKpis,
    },
  );

  const kpiItems: KpiBreakdownRow[] =
    scorecardData?.realtimeIndividualScorecard?.kpiScores || [];

  const isComponentAvailable = (component: ComponentBreakdownItem) =>
    component.isAvailable !== undefined
      ? component.isAvailable
      : component.maxScore > 0;

  const getComponentUnavailableLabel = (component: ComponentBreakdownItem) =>
    component.status === 'NOT_APPLICABLE' ? 'N/A (KPI-Only View)' : 'Pending';

  const departmentLabel =
    employee.department || employee.departments?.[0]?.name;
  const getScoreColor = (score: number) => {
    if (score >= 90) return "text-emerald-600 dark:text-emerald-400";
    if (score >= 80) return "text-blue-600 dark:text-blue-400";
    if (score >= 70) return "text-green-600 dark:text-green-400";
    if (score >= 60) return "text-yellow-600 dark:text-yellow-400";
    return "text-red-600 dark:text-red-400";
  };

  const getScoreBadge = (percentage: number) => {
    if (percentage >= 90)
      return "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300";
    if (percentage >= 80)
      return "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300";
    if (percentage >= 70)
      return "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300";
    if (percentage >= 60)
      return "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300";
    return "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300";
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-4">
            <UserAvatar
              src={employee.picture}
              alt={employee.fullName}
              fallbackText={employee.fullName}
              size="lg"
            />
            <div className="flex-1">
              <DialogTitle className="text-2xl">{employee.fullName}</DialogTitle>
              <DialogDescription className="text-base">
                {employee.title || 'No title'}
                {departmentLabel && ` • ${departmentLabel}`}
                {periodName && ` • ${periodName}`}
              </DialogDescription>
            </div>
            <Badge className={getScoreBadge(performance.overallPercentage)} variant="secondary">
              <Award className="h-4 w-4 mr-1" />
              {performance.rating}
            </Badge>
          </div>
        </DialogHeader>

        <Tabs defaultValue="overview" className="w-full mt-4">
          <TabsList className="w-full">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="kpi">KPI Performance</TabsTrigger>
            <TabsTrigger value="competency">360° Evaluation</TabsTrigger>
            <TabsTrigger value="activity">Activity Metrics</TabsTrigger>
          </TabsList>

          {/* Overview Tab */}
          <TabsContent value="overview" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Overall Performance Score</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-center py-4 space-y-2">
                  <div className={`text-5xl font-bold ${getScoreColor(Number(performance.overallPercentage ?? 0))}`}>
                    {Number(performance.overallPercentage ?? 0).toFixed(1)}%
                  </div>
                  <p className="text-lg text-muted-foreground">{performance.rating}</p>
                  {typeof performance.maxPossibleScore === "number" && (
                    <p className="text-xs text-muted-foreground">
                      {Number(performance.totalScore ?? 0).toFixed(2)} of {performance.maxPossibleScore.toFixed(2)} active weight points
                    </p>
                  )}
                  {Boolean(performance.isProvisional) && typeof performance.componentCoverage === "number" && (
                    <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
                      Provisional · {performance.componentCoverage.toFixed(0)}% of configured weights available
                    </p>
                  )}
                  {Boolean(performance.isAnnualPeriod) &&
                    typeof performance.elapsedQuartersCount === "number" &&
                    typeof performance.totalQuartersCount === "number" &&
                    performance.elapsedQuartersCount < performance.totalQuartersCount && (
                      <p className="text-xs text-blue-700 dark:text-blue-300">
                        Year-to-Date ({performance.elapsedQuartersCount} of {performance.totalQuartersCount} quarters started)
                        {typeof performance.dueQuarterPacePercentage === "number" &&
                          ` • Pace on due quarters: ${performance.dueQuarterPacePercentage.toFixed(1)}%`}
                      </p>
                    )}
                </div>
              </CardContent>
            </Card>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* KPI Card */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-medium flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2">
                      <Target className="h-4 w-4" />
                      KPI Performance
                    </span>
                    <Badge variant="outline" className="text-[10px]">
                      {kpiScope}
                    </Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {isComponentAvailable(performance.breakdown.kpiScore) ? (
                    <>
                      <div className={`text-3xl font-bold ${getScoreColor(performance.breakdown.kpiScore.percentageAchieved)}`}>
                        {performance.breakdown.kpiScore.percentageAchieved.toFixed(1)}%
                      </div>
                      <Progress
                        value={Math.min(100, performance.breakdown.kpiScore.percentageAchieved)}
                        className="mt-3"
                      />
                      <p className="text-xs text-muted-foreground mt-2">
                        Raw: {performance.breakdown.kpiScore.rawScore.toFixed(2)} / {performance.breakdown.kpiScore.maxScore.toFixed(2)} • Weight: {performance.breakdown.kpiScore.weight}%
                      </p>
                      {performance.hasLoggedKpis === false && (
                        <Badge variant="secondary" className="mt-2 text-[10px]">
                          No KPI logs submitted yet
                        </Badge>
                      )}
                    </>
                  ) : (
                    <div className="py-2 space-y-1">
                      <Badge variant="secondary">No KPIs Assigned</Badge>
                      <p className="text-xs text-muted-foreground">
                        Not included in KPI rankings for this period.
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* 360° Card */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-medium flex items-center gap-2">
                    <UsersIcon className="h-4 w-4" />
                    360° Evaluation
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {isComponentAvailable(performance.breakdown.competencyScore) ? (
                    <>
                      <div className={`text-3xl font-bold ${getScoreColor(performance.breakdown.competencyScore.percentageAchieved)}`}>
                        {performance.breakdown.competencyScore.percentageAchieved.toFixed(1)}%
                      </div>
                      <Progress
                        value={Math.min(100, performance.breakdown.competencyScore.percentageAchieved)}
                        className="mt-3"
                      />
                      <p className="text-xs text-muted-foreground mt-2">
                        Weighted: {performance.breakdown.competencyScore.weightedScore.toFixed(1)} of {performance.breakdown.competencyScore.weight}%
                      </p>
                    </>
                  ) : (
                    <div className="py-2 space-y-1">
                      <Badge variant="secondary">
                        {getComponentUnavailableLabel(performance.breakdown.competencyScore)}
                      </Badge>
                      <p className="text-xs text-muted-foreground">
                        {performance.breakdown.competencyScore.status === 'NOT_APPLICABLE'
                          ? '360° scores are restricted to HR/Admin/Executive views.'
                          : 'Excluded from the live score until 360° evaluations are submitted.'}
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Activity Card */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-medium flex items-center gap-2">
                    <Activity className="h-4 w-4" />
                    Activity Metrics
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {isComponentAvailable(performance.breakdown.activityScore) ? (
                    <>
                      <div className={`text-3xl font-bold ${getScoreColor(performance.breakdown.activityScore.percentageAchieved)}`}>
                        {performance.breakdown.activityScore.percentageAchieved.toFixed(1)}%
                      </div>
                      <Progress
                        value={Math.min(100, performance.breakdown.activityScore.percentageAchieved)}
                        className="mt-3"
                      />
                      <p className="text-xs text-muted-foreground mt-2">
                        Weighted: {performance.breakdown.activityScore.weightedScore.toFixed(1)} of {performance.breakdown.activityScore.weight}%
                      </p>
                    </>
                  ) : (
                    <div className="py-2 space-y-1">
                      <Badge variant="secondary">
                        {getComponentUnavailableLabel(performance.breakdown.activityScore)}
                      </Badge>
                      <p className="text-xs text-muted-foreground">
                        {performance.breakdown.activityScore.status === 'NOT_APPLICABLE'
                          ? 'Activity scores are restricted to HR/Admin/Executive views.'
                          : 'No check-in tasks or objectives logged for this period yet.'}
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* KPI Performance Tab */}
          <TabsContent value="kpi" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>KPI Performance Details</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-medium">Achievement Score ({kpiScope})</span>
                      <span className={`text-sm font-bold ${getScoreColor(performance.breakdown.kpiScore.percentageAchieved)}`}>
                        {isComponentAvailable(performance.breakdown.kpiScore)
                          ? `${performance.breakdown.kpiScore.percentageAchieved.toFixed(1)}%`
                          : 'No KPIs Assigned'}
                      </span>
                    </div>
                    <Progress
                      value={Math.min(100, performance.breakdown.kpiScore.percentageAchieved)}
                      className="h-2"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4 p-4 rounded-lg bg-muted">
                    <div>
                      <p className="text-xs text-muted-foreground">KPI Points Earned</p>
                      <p className="text-lg font-semibold">
                        {performance.breakdown.kpiScore.rawScore.toFixed(2)} / {performance.breakdown.kpiScore.maxScore.toFixed(2)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Weighted Contribution</p>
                      <p className="text-lg font-semibold">
                        {performance.breakdown.kpiScore.weightedScore.toFixed(2)} of {performance.breakdown.kpiScore.weight}%
                      </p>
                    </div>
                  </div>

                  {kpiScope !== 'INDIVIDUAL' ? (
                    <div className="flex items-start gap-2 rounded-lg border p-3 text-sm text-muted-foreground">
                      <Info className="h-4 w-4 mt-0.5 flex-shrink-0" />
                      <span>
                        This leader’s KPI score reflects the aggregate {kpiScope.toLowerCase()} scorecard for their unit. Open the organizational scorecard module to inspect unit KPI line items.
                      </span>
                    </div>
                  ) : scorecardLoading ? (
                    <div className="flex items-center justify-center py-6 gap-2 text-sm text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Loading KPI breakdown...
                    </div>
                  ) : kpiItems.length > 0 ? (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Individual KPI Breakdown ({kpiItems.length})
                      </p>
                      <div className="divide-y rounded-lg border">
                        {kpiItems.map((item) => {
                          const pct = Number(item.achievementRate || 0) * 100;
                          return (
                            <div
                              key={item.aggregatedKpiScoreId || item.kpi?.kpiId}
                              className="flex items-center justify-between gap-4 p-3 text-sm"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="font-medium truncate">
                                  {item.kpi?.name || 'KPI'}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  Actual: {Number(item.actualValue || 0).toFixed(2)} / Target: {Number(item.targetValue || 0).toFixed(2)} • Weight: {Number(item.weight || 0).toFixed(1)}%
                                </p>
                              </div>
                              <div className="text-right">
                                <p className={`font-semibold ${getScoreColor(pct)}`}>
                                  {pct.toFixed(1)}%
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {Number(item.score || 0).toFixed(2)} pts
                                </p>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="text-center py-6 text-sm text-muted-foreground">
                      No individual KPI line items found for the selected period.
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* 360° Evaluation Tab */}
          <TabsContent value="competency" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>360° Evaluation Details</CardTitle>
              </CardHeader>
              <CardContent>
                {isComponentAvailable(performance.breakdown.competencyScore) ? (
                  <div className="space-y-4">
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm font-medium">Competency Score</span>
                        <span className={`text-sm font-bold ${getScoreColor(performance.breakdown.competencyScore.percentageAchieved)}`}>
                          {performance.breakdown.competencyScore.percentageAchieved.toFixed(1)}%
                        </span>
                      </div>
                      <Progress
                        value={Math.min(100, performance.breakdown.competencyScore.percentageAchieved)}
                        className="h-2"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-4 p-4 rounded-lg bg-muted">
                      <div>
                        <p className="text-xs text-muted-foreground">Achievement</p>
                        <p className="text-lg font-semibold">
                          {performance.breakdown.competencyScore.percentageAchieved.toFixed(1)}%
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Weighted Contribution</p>
                        <p className="text-lg font-semibold">
                          {performance.breakdown.competencyScore.weightedScore.toFixed(2)} of {performance.breakdown.competencyScore.weight}%
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-8 text-muted-foreground space-y-2">
                    <UsersIcon className="h-10 w-10 mx-auto opacity-50" />
                    <p className="font-medium text-foreground">
                      {getComponentUnavailableLabel(performance.breakdown.competencyScore)}
                    </p>
                    <p className="text-sm">
                      {performance.breakdown.competencyScore.status === 'NOT_APPLICABLE'
                        ? 'Your current role only views KPI scorecards for team members.'
                        : 'No submitted 360° evaluation responses exist for this period yet.'}
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* Activity Metrics Tab */}
          <TabsContent value="activity" className="space-y-4">
            {performance.breakdown.activityScore.status === 'NOT_APPLICABLE' ? (
              <Card>
                <CardContent className="py-8 text-center text-muted-foreground space-y-2">
                  <Activity className="h-10 w-10 mx-auto opacity-50" />
                  <p className="font-medium text-foreground">N/A (KPI-Only View)</p>
                  <p className="text-sm">
                    Activity check-in details are only scored in Admin, HR, or Executive views.
                  </p>
                </CardContent>
              </Card>
            ) : (
              <ActivityMetricsView
                employeeId={employee.employeeId}
                periodId={periodId}
              />
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
