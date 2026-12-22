import type {
  KpiActualBasisSource,
  KpiResultInputMode,
} from "@/types/graphql";

export type LogbookKpiCalculationType =
  | "MANUAL_VALUE"
  | "RATIO_FORMULA"
  | "SCALAR_FORMULA"
  | "WEIGHTED_INDEX";

export type LogbookFormulaCalculationType = Exclude<
  LogbookKpiCalculationType,
  "MANUAL_VALUE"
>;

export type LogbookFormulaSourceType = "METRIC" | "KPI" | "CONSTANT";
export type LogbookFormulaExpressionSide =
  | "NUMERATOR"
  | "DENOMINATOR"
  | "SCALAR";
export type LogbookFormulaTermOperator = "ADD" | "SUBTRACT";

export interface LogbookFormulaMetricDefinition {
  id: string;
  organizationId?: string;
  code: string;
  name: string;
  description?: string | null;
  unitType?: string | null;
  measurementUnit?: string | null;
  temporalRollupMethod?: string | null;
  isActive?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface LogbookFormulaKpiSource {
  kpiId: string;
  name: string;
  description?: string | null;
  unitType?: string | null;
  measurementUnit?: string | null;
  isActive?: boolean;
}

export interface LogbookFormulaComponent {
  id: string;
  organizationId: string;
  formulaDefinitionId: string;
  position: number;
  sourceType: Exclude<LogbookFormulaSourceType, "CONSTANT">;
  metricDefinitionId?: string | null;
  metricDefinition?: LogbookFormulaMetricDefinition | null;
  sourceKpiId?: string | null;
  sourceKpi?: LogbookFormulaKpiSource | null;
  /** Exact decimal string returned by the API. */
  weight: string;
  createdAt: string;
}

export interface LogbookFormulaExpressionTerm {
  id: string;
  position: number;
  side: LogbookFormulaExpressionSide;
  operator: LogbookFormulaTermOperator;
  sourceType: LogbookFormulaSourceType;
  metricDefinitionId?: string | null;
  metricDefinition?: LogbookFormulaMetricDefinition | null;
  sourceKpiId?: string | null;
  sourceKpi?: LogbookFormulaKpiSource | null;
  constantValueExact?: string | null;
  factorExact: string;
}

export interface LogbookFormulaDefinition {
  id: string;
  organizationId: string;
  kpiId: string;
  kpi?: LogbookFormulaKpiSource;
  calculationType: LogbookFormulaCalculationType;
  components: LogbookFormulaComponent[];
  expressionTerms?: LogbookFormulaExpressionTerm[] | null;
  numeratorSourceType?: LogbookFormulaSourceType | null;
  numeratorMetricDefinitionId?: string | null;
  numeratorMetricDefinition?: LogbookFormulaMetricDefinition | null;
  numeratorKpiId?: string | null;
  numeratorKpi?: LogbookFormulaKpiSource | null;
  denominatorSourceType?: LogbookFormulaSourceType | null;
  denominatorMetricDefinitionId?: string | null;
  denominatorMetricDefinition?: LogbookFormulaMetricDefinition | null;
  denominatorKpiId?: string | null;
  denominatorKpi?: LogbookFormulaKpiSource | null;
  multiplier: number;
  temporalRollupMethod: string;
  zeroDenominatorPolicy: string;
  resultDirection: string;
  status: "DRAFT" | "APPROVED" | "ARCHIVED";
  version: number;
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
  createdById: string;
  approvedById?: string | null;
  approvedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LogbookFormulaForContextQueryData {
  logbookFormulaForContext?: LogbookFormulaDefinition | null;
}

export interface LogbookFormulaForContextQueryVariables {
  strategicPeriodId?: string;
  organizationId: string;
  kpiId: string;
  entryDate: string;
}

export interface LogbookKpiOption {
  kpiId: string;
  name: string;
  status?: string | null;
  targetStatus?: string | null;
  targetValue?: number | null;
  unitType?: string | null;
  measurementUnit?: string | null;
  quarterlyAggregationMethod?: string | null;
  kpiMode?: string | null;
  assigneeType?: string | null;
  managerRetentionPercent?: number | null;
  isSupervisoryMode?: boolean | null;
  calculationType?: LogbookKpiCalculationType | null;
  zeroDenominatorPolicy?: "NOT_CALCULABLE" | "ZERO" | "BLOCK" | null;
  calculationBasisSource?: "NONE" | "DIRECT_VALUE" | "LINKED_KPI" | null;
  actualBasisSource?: KpiActualBasisSource | null;
  directBasisValue?: string | null;
  directBasisTargets?: Array<{
    timeline: string;
    value: string;
  }> | null;
  targets?: Array<{
    timeline: string;
    target: number;
  }> | null;
  numeratorLabel?: string | null;
  denominatorLabel?: string | null;
  basisUnitType?: string | null;
  quarterPlans?: Array<{
    quarterNumber: number;
    timeline?: string | null;
    effectiveTarget?: number | null;
    directBasisTarget?: string | null;
    status?: string | null;
  }>;
  objective?: {
    type?: string | null;
  } | null;
}

export interface LogbookKpisQueryData {
  myKpis: {
    items: LogbookKpiOption[];
  };
}

export interface LogbookKpisQueryVariables {
  page?: number;
  limit?: number;
  strategicPeriodId?: string;
}

export interface KpiResultEntryContext {
  quarterPlanId?: string | null;
  quarterNumber?: number | null;
  actualBasisSource: KpiActualBasisSource;
  numeratorLabel?: string | null;
  denominatorLabel?: string | null;
  basisUnitType?: string | null;
  approvedBasisExact?: string | null;
  linkedBasisKpiId?: string | null;
  linkedBasisKpiName?: string | null;
  linkedActualBasisExact?: string | null;
  resolvedBasisExact?: string | null;
  basisAvailable: boolean;
  message?: string | null;
  isRetiredForQuarter?: boolean;
  lockedFormulaDenominatorMetricId?: string | null;
  lockedFormulaDenominatorExact?: string | null;
}

export interface KpiResultEntryContextQueryData {
  kpiResultEntryContext?: KpiResultEntryContext | null;
}

export interface KpiResultEntryContextQueryVariables {
  strategicPeriodId?: string;
  kpiId: string;
  entryDate: string;
}

interface LogbookFormulaSourceBase {
  key: string;
  position: number;
  label: string;
  side?: LogbookFormulaExpressionSide;
  operator?: LogbookFormulaTermOperator;
  factorExact?: string;
  /** Present only for weighted-index components and kept as an exact string. */
  weight?: string;
}

export interface LogbookMetricFormulaSource
  extends LogbookFormulaSourceBase {
  sourceType: "METRIC";
  metricDefinitionId: string;
  metricDefinition?: LogbookFormulaMetricDefinition | null;
}

export interface LogbookKpiFormulaSource extends LogbookFormulaSourceBase {
  sourceType: "KPI";
  sourceKpiId: string;
  sourceKpi?: LogbookFormulaKpiSource | null;
}

export interface LogbookConstantFormulaSource extends LogbookFormulaSourceBase {
  sourceType: "CONSTANT";
  constantValueExact: string;
}

export type LogbookFormulaSource =
  | LogbookMetricFormulaSource
  | LogbookKpiFormulaSource
  | LogbookConstantFormulaSource;

export function logbookFormulaSourceName(source: LogbookFormulaSource): string {
  if (source.sourceType === "METRIC") {
    return source.metricDefinition?.name || source.metricDefinitionId;
  }
  if (source.sourceType === "KPI") {
    return source.sourceKpi?.name || source.sourceKpiId;
  }
  return `Constant ${source.constantValueExact}`;
}

export const isLogbookFormulaCalculationType = (
  calculationType?: string | null,
): calculationType is LogbookFormulaCalculationType =>
  calculationType === "RATIO_FORMULA" ||
  calculationType === "SCALAR_FORMULA" ||
  calculationType === "WEIGHTED_INDEX";

export const getOrderedLogbookFormulaSources = (
  formula?: LogbookFormulaDefinition | null,
): LogbookFormulaSource[] => {
  if (!formula) return [];

  if (formula.expressionTerms?.length) {
    const seenSources = new Set<string>();
    return [...formula.expressionTerms]
      .sort((left, right) => {
        const sideOrder = { NUMERATOR: 0, DENOMINATOR: 1, SCALAR: 2 };
        return sideOrder[left.side] - sideOrder[right.side] || left.position - right.position;
      })
      .flatMap((term): LogbookFormulaSource[] => {
        const sideLabel =
          term.side === "SCALAR"
            ? "Scalar"
            : term.side === "NUMERATOR"
              ? "Numerator"
              : "Denominator";
        const base = {
          key: term.id || `${term.side}-${term.position}`,
          position: term.position,
          label: `${sideLabel} term ${term.position}`,
          side: term.side,
          operator: term.operator,
          factorExact: term.factorExact,
        };

        if (term.sourceType === "METRIC" && term.metricDefinitionId) {
          const sourceKey = `METRIC:${term.metricDefinitionId}`;
          if (seenSources.has(sourceKey)) return [];
          seenSources.add(sourceKey);
          return [{
            ...base,
            sourceType: "METRIC",
            metricDefinitionId: term.metricDefinitionId,
            metricDefinition: term.metricDefinition,
          }];
        }
        if (term.sourceType === "KPI" && term.sourceKpiId) {
          const sourceKey = `KPI:${term.sourceKpiId}`;
          if (seenSources.has(sourceKey)) return [];
          seenSources.add(sourceKey);
          return [{
            ...base,
            sourceType: "KPI",
            sourceKpiId: term.sourceKpiId,
            sourceKpi: term.sourceKpi,
          }];
        }
        if (term.sourceType === "CONSTANT" && term.constantValueExact) {
          return [{
            ...base,
            sourceType: "CONSTANT",
            constantValueExact: term.constantValueExact,
          }];
        }
        return [];
      });
  }

  if (formula.calculationType === "WEIGHTED_INDEX") {
    return [...(formula.components || [])]
      .sort((left, right) => left.position - right.position)
      .flatMap((component): LogbookFormulaSource[] => {
        const base = {
          key: component.id,
          position: component.position,
          label: `Component ${component.position}`,
          weight: component.weight,
        };

        if (component.sourceType === "METRIC" && component.metricDefinitionId) {
          return [
            {
              ...base,
              sourceType: "METRIC",
              metricDefinitionId: component.metricDefinitionId,
              metricDefinition: component.metricDefinition,
            },
          ];
        }

        if (component.sourceType === "KPI" && component.sourceKpiId) {
          return [
            {
              ...base,
              sourceType: "KPI",
              sourceKpiId: component.sourceKpiId,
              sourceKpi: component.sourceKpi,
            },
          ];
        }

        return [];
      });
  }

  const sources: LogbookFormulaSource[] = [];
  if (
    formula.numeratorSourceType === "METRIC" &&
    formula.numeratorMetricDefinitionId
  ) {
    sources.push({
      key: `numerator-metric-${formula.numeratorMetricDefinitionId}`,
      position: 1,
      label: "Numerator",
      sourceType: "METRIC",
      metricDefinitionId: formula.numeratorMetricDefinitionId,
      metricDefinition: formula.numeratorMetricDefinition,
    });
  } else if (
    formula.numeratorSourceType === "KPI" &&
    formula.numeratorKpiId
  ) {
    sources.push({
      key: `numerator-kpi-${formula.numeratorKpiId}`,
      position: 1,
      label: "Numerator",
      sourceType: "KPI",
      sourceKpiId: formula.numeratorKpiId,
      sourceKpi: formula.numeratorKpi,
    });
  }

  if (
    formula.denominatorSourceType === "METRIC" &&
    formula.denominatorMetricDefinitionId
  ) {
    sources.push({
      key: `denominator-metric-${formula.denominatorMetricDefinitionId}`,
      position: 2,
      label: "Denominator",
      sourceType: "METRIC",
      metricDefinitionId: formula.denominatorMetricDefinitionId,
      metricDefinition: formula.denominatorMetricDefinition,
    });
  } else if (
    formula.denominatorSourceType === "KPI" &&
    formula.denominatorKpiId
  ) {
    sources.push({
      key: `denominator-kpi-${formula.denominatorKpiId}`,
      position: 2,
      label: "Denominator",
      sourceType: "KPI",
      sourceKpiId: formula.denominatorKpiId,
      sourceKpi: formula.denominatorKpi,
    });
  }

  const seenSources = new Set<string>();
  return sources.filter((source) => {
    if (source.sourceType === "CONSTANT") return true;
    const sourceId =
      source.sourceType === "METRIC"
        ? source.metricDefinitionId
        : source.sourceKpiId;
    const key = `${source.sourceType}:${sourceId}`;
    if (seenSources.has(key)) return false;
    seenSources.add(key);
    return true;
  });
};

export interface LogbookMetricObservation {
  id: string;
  metricDefinitionId: string;
  value: string;
  observedAt: string;
  metricDefinition: {
    id: string;
    code: string;
    name: string;
    unitType: string;
    measurementUnit: string;
    temporalRollupMethod: string;
  };
}

export type LogbookEvidenceType =
  | "FILE"
  | "IMAGE"
  | "LINK"
  | "EMAIL"
  | "CERTIFICATE";

export interface LogbookEvidence {
  type: LogbookEvidenceType;
  value: string;
  name?: string | null;
  mimeType?: string | null;
  size?: number | null;
}

/**
 * Achievement fields shown to a hierarchy approver before a logbook decision.
 * This intentionally mirrors the fields returned by GET_LOGBOOK_ENTRIES so the
 * review UI never recalculates or invents an achievement in the browser.
 */
export interface LogbookApprovalAchievementEntry {
  logbookEntryId: string;
  entryDate?: string | null;
  activityDescription?: string | null;
  evidenceDescription?: string | null;
  kpiAchievedValue?: number | null;
  kpiTargetValue?: number | null;
  kpiCompletionPercent?: number | null;
  contributionUnit?: string | null;
  kpiResultInputMode?: string | null;
  kpiActualDenominator?: number | null;
  kpiActualNumeratorExact?: string | null;
  kpiActualRateExact?: string | null;
  kpiActualBasisExact?: string | null;
  evidenceUrl?: string | null;
  evidenceItems?: LogbookEvidence[] | null;
  evidenceApprovalRequired?: boolean | null;
  evidenceApprovalStatus?: string | null;
  evidenceApproverId?: string | null;
  evidenceCurrentStage?: number | null;
  evidenceTotalStages?: number | null;
  evidenceApprover?: {
    employeeId?: string | null;
    fullName?: string | null;
    title?: string | null;
  } | null;
  metricObservations?: LogbookMetricObservation[] | null;
  linkedKpi?: {
    kpiId?: string | null;
    name?: string | null;
    targetValue?: number | null;
    unitType?: string | null;
    measurementUnit?: string | null;
    quarterlyAggregationMethod?: string | null;
    calculationType?: LogbookKpiCalculationType | null;
    kpiMode?: string | null;
    isSupervisoryMode?: boolean | null;
    managerRetentionPercent?: number | null;
    numeratorLabel?: string | null;
    denominatorLabel?: string | null;
    basisUnitType?: string | null;
  } | null;
  quarterPlan?: {
    quarterNumber?: number | null;
    timeline?: string | null;
    status?: string | null;
  } | null;
  owner?: {
    employeeId?: string | null;
    fullName?: string | null;
    title?: string | null;
  } | null;
}

export interface FrontendLogbookItem {
  id: string;
  activity: string;
  description: string;
  outcome: string;
  entryDate: string;
  attachmentUrl?: string | null;
  evidenceItems?: LogbookEvidence[];
  status?: string;
  rejectionReason?: string;
  evidenceApprovalRequired?: boolean;
  evidenceApprovalStatus?: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED" | null;
  evidenceApproverId?: string | null;
  evidenceApprover?: {
    employeeId: string;
    fullName: string;
    title?: string | null;
  } | null;
  evidenceApprovalRevision?: number;
  evidenceCurrentStage?: number | null;
  evidenceTotalStages?: number | null;
  evidenceReviewedAt?: string | null;
  evidenceRejectionReason?: string | null;
  isHistoricalReadOnly?: boolean;
  createdAt: string;
  updatedAt: string;
  employee?: {
    employeeId?: string;
    fullName?: string;
    email?: string;
    title?: string;
  } | null;
  linkedKpiId?: string;
  linkedKpi?: {
    kpiId: string;
    name: string;
    targetValue?: number | null;
    unitType?: string | null;
    measurementUnit?: string | null;
    quarterlyAggregationMethod?: string | null;
    calculationType?: LogbookKpiCalculationType | null;
    kpiMode?: string | null;
    isSupervisoryMode?: boolean | null;
    managerRetentionPercent?: number | null;
    zeroDenominatorPolicy?: "NOT_CALCULABLE" | "ZERO" | "BLOCK" | null;
    calculationBasisSource?: "NONE" | "DIRECT_VALUE" | "LINKED_KPI" | null;
    actualBasisSource?: KpiActualBasisSource | null;
    directBasisValue?: string | null;
    numeratorLabel?: string | null;
    denominatorLabel?: string | null;
    basisUnitType?: string | null;
    quarterPlans?: Array<{
      quarterNumber: number;
      directBasisTarget?: string | null;
    }>;
  } | null;
  quarterPlan?: {
    kpiQuarterPlanId: string;
    quarterNumber: number;
    timeline: string;
    status: string;
  } | null;
  metricObservations?: LogbookMetricObservation[];
  kpiTargetValue?: number | null;
  kpiAchievedValue?: number | null;
  kpiActualDenominator?: number | null;
  kpiResultInputMode?: KpiResultInputMode | null;
  kpiActualNumeratorExact?: string | null;
  kpiActualRateExact?: string | null;
  kpiActualBasisExact?: string | null;
  kpiCompletionPercent?: number | null;
  contributionUnit?: string;
  strategicPeriodId?: string;
}

export type EvidenceStageSelectionMode = "FIXED" | "MULTI_SELECT";

export interface LogbookEvidenceVerifierCandidate {
  employeeId: string;
  fullName: string;
  title?: string | null;
  unitLabel: string;
}

export interface LogbookEvidenceStagePlan {
  stageOrder: number;
  stageLabel: string;
  selectionMode: EvidenceStageSelectionMode;
  minSelections: number;
  fixedApprovers: LogbookEvidenceVerifierCandidate[];
  selectableApprovers: LogbookEvidenceVerifierCandidate[];
}

export interface LogbookEvidencePlan {
  governedByMatrix: boolean;
  matchedRuleName?: string | null;
  ownerUnitLabel?: string | null;
  stages: LogbookEvidenceStagePlan[];
}
