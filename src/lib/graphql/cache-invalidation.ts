import type { ApolloCache, StoreObject } from "@apollo/client";

export const LOGBOOK_SCORECARD_INVALIDATION_FIELDS = [
  "logbookEntries",
  "logbookEntry",
  "evidenceApprovalInbox",
  "kpiResultEntryContext",
  "kpiQuarterPerformanceReport",
  "supportPerformanceReport",
  "ceoMonthlyPerformanceReport",
  "realtimeIndividualScorecard",
  "realtimeDepartmentScorecard",
  "realtimeDivisionScorecard",
  "realtimeCorporateScorecard",
  "totalScorecardScore",
  "kpiScoresByEntity",
  "unifiedEmployeePerformance",
  "unifiedTeamPerformance",
  "individualKpiWeightAchievement",
  "teamKpiWeightAchievement",
  "corporateKpiWithDivisionContributions",
  "divisionKpiWithDepartmentContributions",
  "departmentKpiWithEmployeeContributions",
  "kpis",
  "kpi",
  "kpisByObjective",
  "myKpis",
  "kpiUpdates",
  "kpiFormulaAnnualActual",
  "objectives",
  "objective",
] as const;

/** Evict every argument variant of the named ROOT_QUERY fields. */
export function evictRootFields(
  cache: ApolloCache<object>,
  fieldNames: readonly string[],
): void {
  for (const fieldName of new Set(fieldNames)) {
    cache.evict({ id: "ROOT_QUERY", fieldName });
  }
}

/** Evict cached logbook, KPI, scorecard, and dashboard report fields so cache-first views refetch fresh results. */
export function invalidateLogbookScorecardCaches(
  cache: ApolloCache<object>,
): void {
  evictRootFields(cache, LOGBOOK_SCORECARD_INVALIDATION_FIELDS);
  cache.gc();
}

/** Remove list variants and the deleted normalized entity, then reclaim orphans. */
export function evictDeletedEntity(
  cache: ApolloCache<object>,
  fieldNames: readonly string[],
  entity: StoreObject,
): void {
  evictRootFields(cache, fieldNames);
  const id = cache.identify(entity);
  if (id) cache.evict({ id });
  cache.gc();
}
