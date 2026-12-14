export interface ReportTeamResultItem {
  employeeId?: string;
  employee?: {
    status?: string | null;
  } | null;
  overallPercentage?: number | null;
  rating?: string | null;
  breakdown?: {
    kpiScore?: {
      percentageAchieved?: number | null;
      isAvailable?: boolean | null;
      scope?: string | null;
    } | null;
    competencyScore?: {
      percentageAchieved?: number | null;
      isAvailable?: boolean | null;
    } | null;
    activityScore?: {
      percentageAchieved?: number | null;
      isAvailable?: boolean | null;
    } | null;
  } | null;
}

export interface ReportsTeamSummaryMetrics {
  activeEmployeesCount: number;
  evaluatedEmployeesCount: number;
  rankableTeamResults: ReportTeamResultItem[];
  ratingDistribution: Record<string, number>;
  avgKPI: number;
  avgCompetency: number;
  avgActivity: number;
}

/**
 * Splits active organization headcount from the rankable individual-KPI cohort
 * so the Total Employees card reflects active employees while averages and
 * rating tiers remain scoped to evaluated individual contributors.
 */
export function summarizeReportsTeamPerformance(
  results: ReportTeamResultItem[] = [],
): ReportsTeamSummaryMetrics {
  const activeResults = results.filter(
    (result) => !result.employee?.status || result.employee.status === "ACTIVE",
  );
  const rankableTeamResults = activeResults.filter(
    (result) =>
      result.breakdown?.kpiScore?.scope === "INDIVIDUAL" &&
      Boolean(result.breakdown?.kpiScore?.isAvailable),
  );

  const ratingDistribution = rankableTeamResults.reduce<Record<string, number>>(
    (acc, r) => {
      const rating = r.rating || "Unknown";
      acc[rating] = (acc[rating] || 0) + 1;
      return acc;
    },
    {},
  );

  const componentAverages = rankableTeamResults.reduce(
    (acc, r) => {
      const competency = r.breakdown?.competencyScore;
      const activity = r.breakdown?.activityScore;

      return {
        kpi: acc.kpi + (r.breakdown?.kpiScore?.percentageAchieved || 0),
        competency:
          acc.competency +
          (competency?.isAvailable ? competency.percentageAchieved || 0 : 0),
        activity:
          acc.activity +
          (activity?.isAvailable ? activity.percentageAchieved || 0 : 0),
        kpiCount: acc.kpiCount + 1,
        competencyCount:
          acc.competencyCount + (competency?.isAvailable ? 1 : 0),
        activityCount: acc.activityCount + (activity?.isAvailable ? 1 : 0),
      };
    },
    {
      kpi: 0,
      competency: 0,
      activity: 0,
      kpiCount: 0,
      competencyCount: 0,
      activityCount: 0,
    },
  );

  return {
    activeEmployeesCount: activeResults.length,
    evaluatedEmployeesCount: rankableTeamResults.length,
    rankableTeamResults,
    ratingDistribution,
    avgKPI: componentAverages.kpiCount
      ? componentAverages.kpi / componentAverages.kpiCount
      : 0,
    avgCompetency: componentAverages.competencyCount
      ? componentAverages.competency / componentAverages.competencyCount
      : 0,
    avgActivity: componentAverages.activityCount
      ? componentAverages.activity / componentAverages.activityCount
      : 0,
  };
}
