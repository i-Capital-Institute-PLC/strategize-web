import { useState, useCallback } from "react";
import { useMutation } from "@apollo/client";
import { useKPIMutations } from "@/hooks/objectives/useKPIMutations";
import { CREATE_SUPPORT_KPI } from "@/lib/graphql/mutations/supportRelationships";
import { GET_KPIS } from "@/lib/graphql/queries/kpis";
import { GET_OBJECTIVES } from "@/lib/graphql/queries/objectives";
import { invalidateAfterMutation } from "@/stores/cacheStore";
import { useStrategicPlansQuery } from "@/hooks/strategic-plans/useStrategicPlans";
import type {
  KpiWeightType,
  KpiStatus,
  KpiUnitType,
  CreateKpiInput,
  CreateSupportKpiInput,
  KpiTargetInput,
  KpiAggregationMethod,
  KpiAggregationWeightSource,
  KpiCarryPolicy,
  KpiCalculationBasisSource,
  KpiActualBasisSource,
  KpiZeroDenominatorPolicy,
  KpiQuarterlyAggregationMethod,
} from "@/types/graphql";
import {
  getCarryForwardRestriction,
  isAggregationMethodAllowed,
  percentagePointKpiSettings,
} from "@/lib/objectives/kpiAggregationOptions";
import {
  getDefaultKpiMode,
  normalizeAggregationMethodForMode,
  resolveEffectiveKpiMode,
} from "@/lib/objectives/kpiModeDefaults";
import {
  measurementUnitForKpiUnitType,
  normalizeKpiCreationEnums,
} from "@/lib/objectives/kpi-enum-normalization";
import {
  basisQuartersEqualAnnual,
  weightedQuarterTarget,
  buildDirectBasisTargets,
  EMPTY_BASIS_QUARTERS,
  type BasisQuarterValues,
} from "@/utils/basisCalculation";

export interface CreateKPIFormData {
  name: string;
  baseline: string;
  weight: string;
  weightType: KpiWeightType;
  status: KpiStatus;
  unitType: KpiUnitType;
  quarterlyAggregationMethod: KpiQuarterlyAggregationMethod;
  kpiMode?: string;
  managerRetentionPercent?: string;
  isSupervisoryMode: boolean;
  aggregationMethod: KpiAggregationMethod;
  weightingBasisKpiId: string;
  aggregationWeightSource: KpiAggregationWeightSource;
  carryPolicy: KpiCarryPolicy;
  calculationBasisSource: KpiCalculationBasisSource;
  zeroDenominatorPolicy: KpiZeroDenominatorPolicy;
  actualBasisSource: KpiActualBasisSource;
  directBasisValue: string;
  numeratorLabel: string;
  denominatorLabel: string;
  basisUnitType: KpiUnitType;
}

export interface YearlyQuarters {
  q1: string;
  q2: string;
  q3: string;
  q4: string;
  notApplicable?: {
    q1?: boolean;
    q2?: boolean;
    q3?: boolean;
    q4?: boolean;
  };
}

interface UseCreateKPIFormProps {
  objectiveId: string;
  organizationId?: string;
  isCorporate?: boolean;
  isSupport?: boolean;
  isPersonnel?: boolean;
  supportSourceIds?: string[];
}

export function useCreateKPIForm({
  objectiveId,
  organizationId: propOrganizationId,
  isCorporate = false,
  isSupport = false,
  isPersonnel = false,
  supportSourceIds = [],
}: UseCreateKPIFormProps) {
  const { createKpi } = useKPIMutations();
  const [createSupportKpi] = useMutation(CREATE_SUPPORT_KPI, {
    errorPolicy: "none",
    onCompleted: (data) => {
      console.log('✅ Support KPI created:', data);
      invalidateAfterMutation.kpi();
    },
    // NOTE: Do NOT add onError here. When onError is defined, Apollo swallows
    // the error instead of throwing from the await, which prevents the caller
    // from catching it and showing the appropriate error toast.
    refetchQueries: [
      { query: GET_KPIS, variables: { page: 1, limit: 1000 } },
      { query: GET_OBJECTIVES, variables: { page: 1, limit: 1000 } },
      "GetObjectives",
    ],
    awaitRefetchQueries: true,
  });
  const [selectedSupportSourceIds, setSelectedSupportSourceIds] = useState<
    string[]
  >(() => (supportSourceIds.length === 1 ? supportSourceIds : []));

  // Fetch strategic plans to get organizationId as fallback
  const { strategicPlans } = useStrategicPlansQuery();
  const activeStrategicPlan = strategicPlans.find((plan) => plan.isActive);
  const organizationId =
    propOrganizationId ||
    activeStrategicPlan?.organization?.organizationId ||
    (activeStrategicPlan as any)?.organizationId ||
    "";

  const [formData, setFormData] = useState<CreateKPIFormData>({
    name: "",
    baseline: "",
    weight: "",
    weightType: "PERCENT",
    status: "NOT_SUBMITTED",
    unitType: "NUMBER",
    quarterlyAggregationMethod: "SUM",
    kpiMode: getDefaultKpiMode({ isSupport, isPersonnel }),
    managerRetentionPercent: "30",
    isSupervisoryMode: false,
    aggregationMethod: "SUM",
    weightingBasisKpiId: "",
    aggregationWeightSource: "PLANNED_TARGET",
    carryPolicy: "ADDITIVE",
    calculationBasisSource: "NONE",
    zeroDenominatorPolicy: "NOT_CALCULABLE",
    actualBasisSource: "USE_APPROVED_BASIS",
    directBasisValue: "",
    numeratorLabel: "",
    denominatorLabel: "",
    basisUnitType: "NUMBER",
  });

  // Annual Goals - Only for strategic period (single year)
  const [annualTargets, setAnnualTargets] = useState<Record<string, string>>(
    {},
  );

  // Quarterly breakdown - Only for strategic period (single year)
  const [yearlyQuarters, setYearlyQuarters] = useState<
    Record<string, YearlyQuarters>
  >({});
  const [basisQuarters, setBasisQuarters] = useState<BasisQuarterValues>({
    ...EMPTY_BASIS_QUARTERS,
  });

  // Loading/Submitting states
  const [isSubmitting, setIsSubmitting] = useState(false);

  const updateField = useCallback(
    <K extends keyof CreateKPIFormData>(
      field: K,
      value: CreateKPIFormData[K],
    ) => {
      setFormData((prev) => ({
        ...prev,
        [field]: value,
        ...(field === "unitType" && value === "PERCENTAGE_POINTS" ? percentagePointKpiSettings : {}),
      }));
    },
    [],
  );

  const handleSubmit = useCallback(async () => {
    setIsSubmitting(true);
    try {
      const targets: KpiTargetInput[] = [];

      // Strategic period is a single year-range (we treat the first available entry as the strategic year).
      // The UI stores the annual target in `annualTargets[strategicYear]`.
      const strategicYear =
        Object.keys(annualTargets)[0] || Object.keys(yearlyQuarters)[0];
      const annualValue =
        parseFloat((strategicYear && annualTargets[strategicYear]) || "0") || 0;

      // Annual target is required for both corporate and non-corporate in strategic period.
      if (!strategicYear || annualValue <= 0) {
        throw new Error("Annual target is required for the strategic period");
      }

      if (isCorporate) {
        // Corporate: Submit only the annual target (no quarterly planning required)
        targets.push({
          timeline: strategicYear,
          target: annualValue,
        });
      } else {
        // Non-Corporate: Requires quarterly breakdown for the strategic year.
        // IMPORTANT: We submit ONLY quarterly targets to avoid creating an extra yearly target record.
        const quarters = yearlyQuarters[strategicYear];
        if (!quarters) {
          throw new Error(
            "Quarterly breakdown is required for non-corporate KPIs",
          );
        }

        const quarterKeys = ["q1", "q2", "q3", "q4"] as const;
        const parsedEntries = quarterKeys.map((qKey) => {
          const notApplicable = Boolean(quarters.notApplicable?.[qKey]);
          const value = notApplicable
            ? 0
            : parseFloat(quarters[qKey] || "0") || 0;
          return { qKey, notApplicable, value };
        });
        const values = parsedEntries.map((entry) => entry.value);
        const applicableEntries = parsedEntries.filter(
          (entry) => !entry.notApplicable,
        );
        if (applicableEntries.length === 0) {
          throw new Error("At least one quarter must remain applicable");
        }

        const isRateLike =
          formData.unitType === "PERCENT" || formData.unitType === "RATIO";
        if (values.some((value) => !Number.isFinite(value) || value < 0)) {
          throw new Error("Quarterly values cannot be negative");
        }
        if (applicableEntries.every((entry) => entry.value === 0)) {
          throw new Error(
            "At least one applicable quarter must have a target value greater than zero",
          );
        }

        const sum = applicableEntries.reduce(
          (acc, entry) => acc + entry.value,
          0,
        );

        const TOLERANCE = 0.01;
        const shouldAverage =
          formData.quarterlyAggregationMethod === "AVERAGE" ||
          (!formData.quarterlyAggregationMethod && isRateLike);
        const activeCount = applicableEntries.filter(
          (entry) => entry.value > 0,
        ).length;
        const divisor =
          activeCount > 0 ? activeCount : applicableEntries.length || 1;
        const source = isRateLike ? formData.calculationBasisSource : "NONE";
        const plannedVal = source === "DIRECT_VALUE"
          ? weightedQuarterTarget(applicableEntries, basisQuarters)
          : shouldAverage ? sum / divisor : sum;
        if (source !== "LINKED_KPI" &&
            (plannedVal === null || Math.abs(plannedVal - annualValue) > TOLERANCE)) {
          throw new Error(
            `Quarterly ${source === "DIRECT_VALUE" ? "basis-weighted rate" : shouldAverage ? "average" : "sum"} (${plannedVal?.toFixed(2) ?? "missing basis"}) must equal the annual target (${annualValue})`,
          );
        }

        parsedEntries.forEach(({ qKey, notApplicable, value }) => {
          const quarterNum = qKey.replace("q", "");
          targets.push({
            timeline: `${strategicYear}-Q${quarterNum}`,
            target: value,
            ...(notApplicable ? { isApplicable: false } : {}),
          });
        });
      }

      const isRateLike =
        formData.unitType === "PERCENT" || formData.unitType === "RATIO";
      const basisSource = isRateLike
        ? formData.calculationBasisSource
        : "NONE";
      if (basisSource !== "NONE" && (!formData.numeratorLabel.trim() || !formData.denominatorLabel.trim())) {
        throw new Error("Numerator and denominator labels are required");
      }
      if (basisSource === "DIRECT_VALUE") {
        const annualBasis = Number(formData.directBasisValue);
        if (!Number.isFinite(annualBasis) || annualBasis <= 0) {
          throw new Error("Annual direct basis must be greater than zero");
        }
        if (!isCorporate && !basisQuartersEqualAnnual(formData.directBasisValue, basisQuarters)) {
          throw new Error("Q1–Q4 basis values must sum exactly to the annual basis");
        }
      }
      if (basisSource === "LINKED_KPI" && !formData.weightingBasisKpiId) {
        throw new Error("Select an additive linked basis KPI");
      }
      if (
        formData.actualBasisSource === "LINKED_KPI_ACTUAL" &&
        basisSource !== "LINKED_KPI"
      ) {
        throw new Error(
          "Linked KPI actual requires a linked approved denominator KPI",
        );
      }
      if (
        !isAggregationMethodAllowed({
          method: formData.aggregationMethod,
          unitType: formData.unitType,
          calculationBasisSource: basisSource,
        })
      ) {
        throw new Error(
          "Choose an aggregation method compatible with this KPI unit and calculation basis",
        );
      }
      const effectiveKpiMode = resolveEffectiveKpiMode({
        kpiMode: formData.kpiMode,
        isSupport,
        isPersonnel,
      });
      const effectiveAggregationMethod = normalizeAggregationMethodForMode({
        method: formData.aggregationMethod,
        kpiMode: effectiveKpiMode,
        calculationBasisSource: basisSource,
        hasWeightingBasisKpi: Boolean(formData.weightingBasisKpiId),
      });

      if (
        effectiveAggregationMethod === "SIMPLE_AVERAGE" &&
        effectiveKpiMode !== "AGGREGATED"
      ) {
        throw new Error("Score average requires Aggregated KPI mode");
      }
      if (
        effectiveAggregationMethod === "DENOMINATOR_WEIGHTED_AVERAGE" &&
        basisSource === "NONE" &&
        !formData.weightingBasisKpiId
      ) {
        throw new Error(
          "Select a weighting-basis KPI for denominator-weighted aggregation",
        );
      }

      const input: CreateKpiInput = normalizeKpiCreationEnums({
        name: formData.name,
        baseline:
          formData.baseline !== "" ? parseFloat(formData.baseline) : undefined,
        weight: parseFloat(formData.weight) || 0,
        unitType: formData.unitType,
        quarterlyAggregationMethod: formData.quarterlyAggregationMethod,
        strategicObjectiveId: objectiveId, // Backend uses strategicObjectiveId
        frequency: "QUARTERLY",
        measurementUnit: measurementUnitForKpiUnitType(formData.unitType),
        organizationId: organizationId, // Required by backend
        targetValue: annualValue, // Use the annual target value directly
        targets: targets,
        kpiMode: effectiveKpiMode,
        managerRetentionPercent:
          effectiveKpiMode === "HYBRID" && formData.managerRetentionPercent
            ? parseFloat(formData.managerRetentionPercent)
            : undefined,
        isSupervisoryMode:
          effectiveKpiMode === "HYBRID" &&
          (!isRateLike || basisSource !== "NONE")
            ? Boolean(formData.isSupervisoryMode)
            : false,
        aggregationMethod: effectiveAggregationMethod,
        weightingBasisKpiId:
          effectiveAggregationMethod === "DENOMINATOR_WEIGHTED_AVERAGE" &&
          basisSource !== "DIRECT_VALUE"
            ? formData.weightingBasisKpiId || undefined
            : undefined,
        aggregationWeightSource: formData.aggregationWeightSource,
        carryPolicy: getCarryForwardRestriction({
          method: effectiveAggregationMethod,
          unitType: formData.unitType,
          quarterlyAggregationMethod: formData.quarterlyAggregationMethod,
          calculationBasisSource: basisSource,
        }) ? "NONE" : formData.carryPolicy,
        calculationBasisSource: basisSource,
        zeroDenominatorPolicy:
          basisSource !== "NONE" ? formData.zeroDenominatorPolicy : undefined,
        actualBasisSource:
          basisSource !== "NONE" ? formData.actualBasisSource : undefined,
        directBasisValue:
          basisSource === "DIRECT_VALUE" ? formData.directBasisValue : undefined,
        directBasisTargets:
          basisSource === "DIRECT_VALUE" && !isCorporate
            ? buildDirectBasisTargets(strategicYear, basisQuarters)
            : undefined,
        numeratorLabel:
          basisSource !== "NONE" ? formData.numeratorLabel.trim() : undefined,
        denominatorLabel:
          basisSource !== "NONE" ? formData.denominatorLabel.trim() : undefined,
        basisUnitType:
          basisSource === "DIRECT_VALUE" ? formData.basisUnitType : undefined,
      });

      if (isSupport) {
        if (supportSourceIds.length === 0) {
          throw new Error(
            "This support objective has no Corporate KPI sources. KPI creation is unavailable.",
          );
        }
        if (selectedSupportSourceIds.length === 0) {
          throw new Error("Select at least one Corporate KPI to support.");
        }

        const supportInput: CreateSupportKpiInput = normalizeKpiCreationEnums({
          objectiveId,
          name: input.name,
          baseline: input.baseline,
          weight: input.weight ?? 0,
          unitType: input.unitType,
          quarterlyAggregationMethod: input.quarterlyAggregationMethod,
          frequency: input.frequency,
          measurementUnit: input.measurementUnit,
          targetValue: input.targetValue,
          targets: input.targets ?? [],
          kpiMode: input.kpiMode,
          managerRetentionPercent: input.managerRetentionPercent,
          isSupervisoryMode: input.isSupervisoryMode,
          aggregationMethod: input.aggregationMethod,
          weightingBasisKpiId: input.weightingBasisKpiId,
          aggregationWeightSource: input.aggregationWeightSource,
          carryPolicy: input.carryPolicy,
          calculationBasisSource: input.calculationBasisSource,
          actualBasisSource: input.actualBasisSource,
          zeroDenominatorPolicy: input.zeroDenominatorPolicy,
          directBasisValue: input.directBasisValue,
          directBasisTargets: input.directBasisTargets,
          numeratorLabel: input.numeratorLabel,
          denominatorLabel: input.denominatorLabel,
          basisUnitType: input.basisUnitType,
          sourceCorporateKpiIds: selectedSupportSourceIds,
        });
        console.log("🚀 [useCreateKPIForm] Submitting Support KPI:", supportInput);
        const result = await createSupportKpi({
          variables: { input: supportInput },
        });
        if (!result.data?.createSupportKpi) {
          throw new Error(
            "Support KPI creation failed because the server returned no created KPI.",
          );
        }
        console.log("✅ [useCreateKPIForm] Support KPI creation result:", result);
      } else {
        console.log("🚀 [useCreateKPIForm] Submitting standard KPI:", input);
        const createdKpi = await createKpi({ input });
        if (!createdKpi?.kpiId) {
          throw new Error(
            "KPI creation failed because the server returned no created KPI.",
          );
        }
        console.log("✅ [useCreateKPIForm] Standard KPI creation result:", createdKpi);
      }

      // Success - let the caller handle success feedback
      // No onSuccess callback here anymore
    } catch (error) {
      console.error(error);
      // Re-throw the error so the form can catch it and show appropriate error message
      throw error;
    } finally {
      setIsSubmitting(false);
    }
  }, [
    formData,
    yearlyQuarters,
    annualTargets,
    objectiveId,
    createKpi,
    createSupportKpi,
    isSupport,
    supportSourceIds,
    selectedSupportSourceIds,
    isCorporate,
    organizationId,
    basisQuarters,
  ]);

  return {
    formData,
    annualTargets,
    setAnnualTargets,
    yearlyQuarters,
    setYearlyQuarters,
    basisQuarters,
    setBasisQuarters,
    isSubmitting,
    updateField,
    selectedSupportSourceIds,
    setSelectedSupportSourceIds,
    handleSubmit,
  };
}
