import type {
  KpiAggregationMethod,
  KpiCalculationBasisSource,
  KpiCalculationType,
  KpiCarryPolicy,
  KpiQuarterlyAggregationMethod,
  KpiUnitType,
} from "@/types/graphql";
import { isRateTargetUnit } from "@/utils/hybrid-targets";

export const percentagePointKpiSettings = {
  quarterlyAggregationMethod: "SUM",
  aggregationMethod: "SUM",
  calculationBasisSource: "NONE",
  actualBasisSource: "USE_APPROVED_BASIS",
  weightingBasisKpiId: "",
} as const;

interface CarryForwardConfiguration {
  unitType?: KpiUnitType;
  quarterlyAggregationMethod?: KpiQuarterlyAggregationMethod;
  method: KpiAggregationMethod;
  calculationBasisSource?: KpiCalculationBasisSource;
  calculationType?: KpiCalculationType;
}

export function getCarryForwardRestriction(config: CarryForwardConfiguration): string | null {
  if (config.method === "SIMPLE_AVERAGE") {
    return "Score Average uses the mean of child results. The next quarter keeps its original target.";
  }
  if (config.method === "DENOMINATOR_WEIGHTED_AVERAGE" ||
      config.calculationType === "RATIO_FORMULA" ||
      (config.calculationBasisSource && config.calculationBasisSource !== "NONE")) {
    return "This rate is calculated from a numerator and denominator. Each quarter keeps its own target.";
  }
  if (isRateTargetUnit({ ...config, aggregationMethod: config.method })) {
    return "Percent and ratio rates have separate quarterly targets. Carry-forward applies to additive targets.";
  }
  if (config.quarterlyAggregationMethod === "AVERAGE") {
    return "Quarterly averages keep separate targets. Carry-forward requires quarterly targets that are summed.";
  }
  return null;
}

export function resolveKpiUnitType({
  unitType,
  parentUnitType,
  measurementUnit,
}: {
  unitType?: KpiUnitType | null;
  parentUnitType?: KpiUnitType | null;
  measurementUnit?: string | null;
}): KpiUnitType {
  if (parentUnitType) return parentUnitType;
  if (unitType) return unitType;

  switch (measurementUnit?.toUpperCase()) {
    case "PERCENTAGE":
      return "PERCENT";
    case "CURRENCY":
      return "CURRENCY";
    case "HOUR":
      return "HOUR";
    case "NUMBER":
      return "NUMBER";
    default:
      return "NUMBER";
  }
}

export function getCompatibleAggregationMethod({
  method,
  unitType,
  calculationBasisSource = "NONE",
  calculationType,
}: {
  method: KpiAggregationMethod;
  unitType?: KpiUnitType;
  calculationBasisSource?: KpiCalculationBasisSource;
  calculationType?: KpiCalculationType;
}): KpiAggregationMethod {
  const isRate = unitType === "PERCENT" || unitType === "RATIO";
  if (
    isRate &&
    (calculationType === "RATIO_FORMULA" ||
      calculationBasisSource !== "NONE")
  ) {
    return "DENOMINATOR_WEIGHTED_AVERAGE";
  }
  return method;
}

const additiveUnits = new Set<KpiUnitType>([
  "NUMBER",
  "CURRENCY",
  "COUNT",
  "HOUR",
]);

export function allowsScoreAverage(
  unitType?: KpiUnitType,
  calculationBasisSource: KpiCalculationBasisSource = "NONE",
): boolean {
  return (
    calculationBasisSource === "NONE" &&
    (unitType === "PERCENT" || unitType === "NUMBER")
  );
}

export function isComponentRatioKpi(
  unitType?: KpiUnitType,
  calculationBasisSource: KpiCalculationBasisSource = "NONE",
): boolean {
  return (
    unitType === "RATIO" ||
    (unitType === "PERCENT" && calculationBasisSource !== "NONE")
  );
}

export function resolveBasisSourceUpdate({
  source,
  actualBasisSource,
  aggregationMethod,
  weightingBasisKpiId,
}: {
  source: KpiCalculationBasisSource;
  actualBasisSource?: string | null;
  aggregationMethod: KpiAggregationMethod;
  weightingBasisKpiId?: string | null;
}): {
  calculationBasisSource: KpiCalculationBasisSource;
  actualBasisSource?: "USE_APPROVED_BASIS";
  aggregationMethod?: KpiAggregationMethod;
  carryPolicy?: KpiCarryPolicy;
  weightingBasisKpiId?: string;
} {
  const patch: {
    calculationBasisSource: KpiCalculationBasisSource;
    actualBasisSource?: "USE_APPROVED_BASIS";
    aggregationMethod?: KpiAggregationMethod;
    carryPolicy?: KpiCarryPolicy;
    weightingBasisKpiId?: string;
  } = {
    calculationBasisSource: source,
  };

  if (source !== "LINKED_KPI" && actualBasisSource === "LINKED_KPI_ACTUAL") {
    patch.actualBasisSource = "USE_APPROVED_BASIS";
  }

  if (source === "DIRECT_VALUE" || source === "LINKED_KPI") {
    patch.aggregationMethod = "DENOMINATOR_WEIGHTED_AVERAGE";
    patch.carryPolicy = "NONE";
    if (source === "DIRECT_VALUE") {
      patch.weightingBasisKpiId = "";
    }
  } else if (source === "NONE") {
    if (aggregationMethod === "DENOMINATOR_WEIGHTED_AVERAGE") {
      patch.aggregationMethod = "SUM";
    }
    if (weightingBasisKpiId) {
      patch.weightingBasisKpiId = "";
    }
  }

  return patch;
}

export function isAggregationMethodAllowed({
  method,
  unitType,
  calculationBasisSource = "NONE",
  calculationType = "MANUAL_VALUE",
}: {
  method: KpiAggregationMethod;
  unitType?: KpiUnitType;
  calculationBasisSource?: KpiCalculationBasisSource;
  calculationType?: KpiCalculationType;
}): boolean {
  if (unitType === "PERCENTAGE_POINTS") {
    return method === "SUM" && calculationBasisSource === "NONE" && calculationType === "MANUAL_VALUE";
  }
  if (method === "SIMPLE_AVERAGE") {
    return allowsScoreAverage(unitType, calculationBasisSource);
  }
  if (method === "DENOMINATOR_WEIGHTED_AVERAGE") {
    return unitType === "PERCENT" || unitType === "RATIO";
  }
  if (
    method === "SUM" &&
    unitType === "PERCENT" &&
    calculationBasisSource === "NONE" &&
    calculationType === "MANUAL_VALUE"
  ) {
    return true;
  }
  return Boolean(unitType && additiveUnits.has(unitType));
}
