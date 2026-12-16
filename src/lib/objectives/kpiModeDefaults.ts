import type {
  KpiAggregationMethod,
  KpiCalculationBasisSource,
} from "@/types/graphql";

interface ObjectiveTypeLike {
  type?: string | null;
  assigneeType?: string | null;
}

interface KpiScopeLike {
  assigneeType?: string | null;
  objective?: ObjectiveTypeLike | null;
}

export function isPersonnelObjective(
  objective?: ObjectiveTypeLike | null,
): boolean {
  const effectiveType = (
    objective?.assigneeType || objective?.type
  )?.toUpperCase();
  return effectiveType === "PERSONNEL";
}

export function isPersonnelKpi(
  kpi?: KpiScopeLike | null,
  objectiveOverride?: ObjectiveTypeLike | null,
): boolean {
  return (
    kpi?.assigneeType?.toUpperCase() === "PERSONNEL" ||
    isPersonnelObjective(objectiveOverride) ||
    isPersonnelObjective(kpi?.objective)
  );
}

export function getDefaultKpiMode({
  isSupport = false,
  isPersonnel = false,
}: {
  isSupport?: boolean;
  isPersonnel?: boolean;
}): "AGGREGATED" | "DIRECT" {
  return isSupport || isPersonnel ? "DIRECT" : "AGGREGATED";
}

export function resolveEffectiveKpiMode({
  kpiMode,
  isSupport = false,
  isPersonnel = false,
}: {
  kpiMode?: string | null;
  isSupport?: boolean;
  isPersonnel?: boolean;
}): string {
  if (isPersonnel) return "DIRECT";
  return kpiMode || getDefaultKpiMode({ isSupport, isPersonnel });
}

export function normalizeAggregationMethodForMode({
  method,
  kpiMode,
  calculationBasisSource = "NONE",
  calculationType,
  hasWeightingBasisKpi = false,
}: {
  method: KpiAggregationMethod;
  kpiMode: string;
  calculationBasisSource?: KpiCalculationBasisSource;
  calculationType?: string | null;
  hasWeightingBasisKpi?: boolean;
}): KpiAggregationMethod {
  if (kpiMode !== "AGGREGATED" && method === "SIMPLE_AVERAGE") {
    return calculationBasisSource !== "NONE"
      ? "DENOMINATOR_WEIGHTED_AVERAGE"
      : "SUM";
  }
  if (
    kpiMode === "DIRECT" &&
    method === "DENOMINATOR_WEIGHTED_AVERAGE" &&
    calculationBasisSource === "NONE" &&
    calculationType !== "RATIO_FORMULA" &&
    !hasWeightingBasisKpi
  ) {
    return "SUM";
  }
  return method;
}
