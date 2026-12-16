import { buildAssignedQuarterTargets } from "@/utils/quarterTargetAllocation";
import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/auth/useAuth";
import { isCascadedBasisLockedFor } from "@/lib/objectives/cascadedBasisLock";
import { useApolloClient } from "@apollo/client";
import { useKPI } from "@/hooks/objectives/useKPIs";
import { useKPIMutations } from "@/hooks/objectives/useKPIMutations";
import { kpiLogger } from "@/lib/logger";
import { resolveStrategicTimeline } from "@/components/objectives/YearSelector";
import type {
  Kpi,
  KpiWeightType,
  KpiStatus,
  KpiUnitType,
  UpdateKpiInput,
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
  getCompatibleAggregationMethod,
  isAggregationMethodAllowed,
  percentagePointKpiSettings,
  resolveKpiUnitType,
} from "@/lib/objectives/kpiAggregationOptions";
import {
  basisQuartersEqualAnnual,
  weightedQuarterTarget,
  buildDirectBasisTargets,
  directBasisTargetsToQuarters,
  EMPTY_BASIS_QUARTERS,
  type BasisQuarterValues,
} from "@/utils/basisCalculation";

import { measurementUnitForKpiUnitType } from "@/lib/objectives/kpi-enum-normalization";
import { useStrategicPeriodStore } from "@/stores";
import { invalidateLogbookScorecardCaches } from "@/lib/graphql/cache-invalidation";
import { validateTargetsForUnit } from "@/lib/objectives/kpiUnitChange";
import {
  getWeightAllocationForObjective,
  usesAnnualOnlyKpiTargetsForKpi,
} from "@/lib/objectives/kpiWeightScope";
import {
  isPersonnelKpi,
  normalizeAggregationMethodForMode,
  resolveEffectiveKpiMode,
} from "@/lib/objectives/kpiModeDefaults";

export interface UpdateKPIFormData {
  name: string;
  baseline: string;
  weight: string;
  weightType: KpiWeightType;
  status?: KpiStatus;
  unitType?: KpiUnitType;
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

interface UseUpdateKPIStateProps {
  kpiId: string;
  onSuccess?: () => void;
  existingKPIs?: Kpi[];
  /** Full objective from detail page — supplies strategic period dates when KPI query is sparse */
  objectiveOverride?: {
    strategicPeriod?: { startDate?: string; endDate?: string } | null;
    type?: string | null;
    assigneeType?: string | null;
    assigneeId?: string | null;
    parentId?: string | null;
    cascadeType?: string | null;
  };
}

export function useUpdateKPIState({
  kpiId,
  onSuccess,
  existingKPIs = [],
  objectiveOverride,
}: UseUpdateKPIStateProps) {
  const { kpi, loading, error, refetch } = useKPI({ kpiId });
  const { updateKpi } = useKPIMutations();
  const client = useApolloClient();
  const selectedPeriod = useStrategicPeriodStore(
    (state) => state.selectedPeriod,
  );
  const annualTimeline = useStrategicPeriodStore(
    (state) => state.annualTimeline,
  );

  // Fetch parent KPI if it exists
  const { kpi: parentKpi } = useKPI(
    kpi?.parent?.kpiId ? { kpiId: kpi.parent.kpiId } : { kpiId: "" },
  );

  const { user } = useAuth();
  const isCorporate = usesAnnualOnlyKpiTargetsForKpi(kpi);
  // The assignee of a cascaded numerator/denominator KPI cannot edit its
  // target, numerator or denominator (enforced again by the API).
  const isCascadedBasisLocked = isCascadedBasisLockedFor(kpi, user, parentKpi);
  const isSupport =
    objectiveOverride?.cascadeType === "SUPPORT" ||
    (kpi?.objective as any)?.cascadeType === "SUPPORT" ||
    (kpi as any)?.cascadeType === "SUPPORT";
  const isPersonnel = isPersonnelKpi(kpi, objectiveOverride);

  // Form state
  const [formData, setFormData] = useState<UpdateKPIFormData>({
    name: "",
    baseline: "",
    weight: "",
    weightType: "PERCENT" as KpiWeightType,
    unitType: "NUMBER" as KpiUnitType,
    quarterlyAggregationMethod: "SUM",
    kpiMode: "AGGREGATED",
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

  // Annual target state (single value for strategic period)
  const [annualTarget, setAnnualTarget] = useState<string>("0");

  // Strategic period timeline (single year from objective's strategic period)
  const strategicTimeline = useMemo(() => {
    const rawPeriod =
      objectiveOverride?.strategicPeriod ||
      kpi?.objective?.strategicPeriod ||
      selectedPeriod;

    const period =
      rawPeriod?.startDate && rawPeriod?.endDate
        ? { startDate: rawPeriod.startDate, endDate: rawPeriod.endDate }
        : null;

    return resolveStrategicTimeline(period, kpi?.targets, annualTimeline);
  }, [
    kpi?.objective?.strategicPeriod,
    kpi?.targets,
    selectedPeriod,
    annualTimeline,
    objectiveOverride?.strategicPeriod,
  ]);

  // Yearly quarters state for non-corporate breakdown
  const [yearlyQuarters, setYearlyQuarters] = useState<
    Record<
      string,
      {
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
    >
  >({});
  const [basisQuarters, setBasisQuarters] = useState<BasisQuarterValues>({
    ...EMPTY_BASIS_QUARTERS,
  });

  // Form submission state
  const [isSubmitting, setIsSubmitting] = useState(false);

  // The unit the KPI was saved with. While formData.unitType differs from it,
  // the targets in the form belong to the NEW unit and the old ones are stale.
  const [originalUnitType, setOriginalUnitType] = useState<KpiUnitType | null>(
    null,
  );
  // Values captured when the unit first leaves the saved one, restored if the
  // user switches back before saving (number -> percentage -> number).
  const preUnitChangeSnapshot = useRef<{
    annualTarget: string;
    yearlyQuarters: typeof yearlyQuarters;
    basisQuarters: BasisQuarterValues;
    formData: Partial<UpdateKPIFormData>;
  } | null>(null);
  const unitChanged =
    originalUnitType !== null && formData.unitType !== originalUnitType;

  // Track if we've already auto-populated from parent to avoid overwriting user edits
  const [hasAutoPopulated, setHasAutoPopulated] = useState(false);

  // Load KPI data on mount or when kpiId changes
  useEffect(() => {
    if (kpi) {
      const { name, baseline, weight, status, unitType, targets } = kpi;
      const resolvedUnitType = resolveKpiUnitType({
        unitType,
        parentUnitType: kpi.parent?.unitType,
        measurementUnit: kpi.measurementUnit,
      });

      const loadedKpiMode = resolveEffectiveKpiMode({
        kpiMode: (kpi as any).kpiMode,
        isSupport,
        isPersonnel: isPersonnelKpi(kpi, objectiveOverride),
      });
      const loadedBasisSource = kpi.calculationBasisSource || "NONE";
      const loadedAggregationMethod = normalizeAggregationMethodForMode({
        method: getCompatibleAggregationMethod({
          method: kpi.aggregationMethod || "SUM",
          unitType: resolvedUnitType,
          calculationBasisSource: loadedBasisSource,
          calculationType: kpi.calculationType,
        }),
        kpiMode: loadedKpiMode,
        calculationBasisSource: loadedBasisSource,
        calculationType: kpi.calculationType,
        hasWeightingBasisKpi: Boolean(kpi.weightingBasisKpiId),
      });

      // A (re)loaded KPI is the new source of truth: drop any unsaved unit-change state.
      setOriginalUnitType(resolvedUnitType);
      preUnitChangeSnapshot.current = null;

      // Initialize form data from current KPI
      setFormData((prev) => ({
        ...prev,
        name: name || "",
        baseline:
          baseline !== null && baseline !== undefined
            ? baseline.toString()
            : "",
        weight: weight?.toString() || "0",
        weightType: prev.weightType || ("PERCENT" as KpiWeightType),
        status,
        unitType: resolvedUnitType,
        quarterlyAggregationMethod:
          kpi.quarterlyAggregationMethod ||
          (resolvedUnitType === "PERCENT" || resolvedUnitType === "RATIO"
            ? "AVERAGE"
            : "SUM"),
        kpiMode: loadedKpiMode,
        managerRetentionPercent:
          (kpi as any).managerRetentionPercent?.toString() || "30",
        isSupervisoryMode: loadedKpiMode === "HYBRID" && Boolean(kpi.isSupervisoryMode),
        aggregationMethod: loadedAggregationMethod,
        weightingBasisKpiId: kpi.weightingBasisKpiId || "",
        aggregationWeightSource:
          kpi.aggregationWeightSource || "PLANNED_TARGET",
        carryPolicy: getCarryForwardRestriction({
          method: loadedAggregationMethod,
          unitType: resolvedUnitType,
          quarterlyAggregationMethod: kpi.quarterlyAggregationMethod,
          calculationBasisSource: loadedBasisSource,
          calculationType: kpi.calculationType,
        }) ? "NONE" : kpi.carryPolicy ?? "ADDITIVE",
        calculationBasisSource: kpi.calculationBasisSource || "NONE",
        zeroDenominatorPolicy:
          kpi.zeroDenominatorPolicy || "NOT_CALCULABLE",
        actualBasisSource:
          kpi.actualBasisSource || "USE_APPROVED_BASIS",
        directBasisValue: kpi.directBasisValue || "",
        numeratorLabel: kpi.numeratorLabel || "",
        denominatorLabel: kpi.denominatorLabel || "",
        basisUnitType: kpi.basisUnitType || "NUMBER",
      }));
      setBasisQuarters(directBasisTargetsToQuarters(kpi.directBasisTargets));

      // Initialize annual target from existing targets
      if (targets && targets.length > 0 && strategicTimeline) {
        // PRIORITY 1: Use KPI's own assignedTargetValue if available (respects cascading)
        if (kpi.assignedTargetValue != null && kpi.assignedTargetValue >= 0) {
          setAnnualTarget(kpi.assignedTargetValue.toString());
        } else {
          // PRIORITY 2: Try to find an annual target (non-quarterly) for the strategic period
          // Handle both exact match and prefix match (e.g. "2025" matching "2025/26")
          const annualTargetEntry = targets.find((t) => {
            const tLine = t.timeline;
            const sLine = strategicTimeline;
            const tPrefix = tLine.split("/")[0];
            const sPrefix = sLine.split("/")[0];

            return (
              !tLine.includes("-Q") &&
              (tLine === sLine ||
                tPrefix === sPrefix ||
                tLine.startsWith(sLine) ||
                sLine.startsWith(tLine))
            );
          });

          if (annualTargetEntry) {
            setAnnualTarget(annualTargetEntry.target.toString());
          } else {
            // If no annual target found, sum up quarterly targets for the strategic period
            const yearPrefix = strategicTimeline.split("/")[0];
            const quarterlyTargets = targets.filter(
              (t) =>
                (t.timeline.startsWith(yearPrefix) ||
                  t.timeline.startsWith(strategicTimeline)) &&
                t.timeline.includes("-Q"),
            );

            if (quarterlyTargets.length > 0) {
              const applicableTargets = quarterlyTargets.filter(
                (t) => t.isApplicable !== false,
              );
              const sum = applicableTargets.reduce(
                (acc, t) => acc + t.target,
                0,
              );
              const shouldAverage = kpi.quarterlyAggregationMethod
                ? kpi.quarterlyAggregationMethod === "AVERAGE"
                : kpi.unitType === "PERCENT" || kpi.unitType === "RATIO";
              const activeTargets = applicableTargets.filter(
                (t) => Number(t.target) > 0,
              );
              const divisor =
                activeTargets.length > 0
                  ? activeTargets.length
                  : applicableTargets.length || 1;
              const derived = shouldAverage ? sum / divisor : sum;
              setAnnualTarget(derived.toString());
            } else {
              // Fallback: use first target value if it matches strategic period year prefix
              const firstTarget = targets.find((t) =>
                t.timeline.startsWith(yearPrefix),
              );
              if (firstTarget) {
                setAnnualTarget(firstTarget.target.toString());
              }
            }
          }
        }

        // Initialize yearlyQuarters from targets + quarterPlans applicability
        const newYearlyQuarters: Record<
          string,
          {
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
        > = {};

        const initialNotApplicable = {
          q1:
            kpi.quarterPlans?.find((p) => p.quarterNumber === 1)
              ?.isApplicable === false,
          q2:
            kpi.quarterPlans?.find((p) => p.quarterNumber === 2)
              ?.isApplicable === false,
          q3:
            kpi.quarterPlans?.find((p) => p.quarterNumber === 3)
              ?.isApplicable === false,
          q4:
            kpi.quarterPlans?.find((p) => p.quarterNumber === 4)
              ?.isApplicable === false,
        };

        // Pre-initialize with 0s for the strategic year to ensure fields are controlled
        // CRITICAL FIX: Always use strategicTimeline as the key to prevent duplicates like "2025" vs "2025/26"
        newYearlyQuarters[strategicTimeline] = {
          q1: "0",
          q2: "0",
          q3: "0",
          q4: "0",
          notApplicable: { ...initialNotApplicable },
        };

        const strategicYearPrefix = strategicTimeline.split("/")[0];

        targets.forEach((t) => {
          if (t.timeline.includes("-Q")) {
            const parts = t.timeline.split("-");
            if (parts.length === 2) {
              const [year, quarter] = parts;
              const cleanYear = year.trim();

              // Normalize: if the year matches the strategic prefix or full timeline, use strategicTimeline key
              const isMatch =
                cleanYear === strategicYearPrefix ||
                cleanYear === strategicTimeline;
              const targetKey = isMatch ? strategicTimeline : cleanYear;

              if (!newYearlyQuarters[targetKey]) {
                newYearlyQuarters[targetKey] = {
                  q1: "0",
                  q2: "0",
                  q3: "0",
                  q4: "0",
                  notApplicable: {},
                };
              }

              const qKey = quarter.toLowerCase() as "q1" | "q2" | "q3" | "q4";
              if (["q1", "q2", "q3", "q4"].includes(qKey)) {
                newYearlyQuarters[targetKey][qKey] = t.target.toString();
                if (t.isApplicable === false) {
                  newYearlyQuarters[targetKey].notApplicable = {
                    ...(newYearlyQuarters[targetKey].notApplicable ?? {}),
                    [qKey]: true,
                  };
                }
              }
            }
          }
        });
        setYearlyQuarters(newYearlyQuarters);
      } else if (strategicTimeline) {
        // If no targets exist yet, initialize the strategic year with 0s
        setYearlyQuarters({
          [strategicTimeline]: { q1: "0", q2: "0", q3: "0", q4: "0" },
        });
      }

      // Reset auto-population flag when KPI changes
      setHasAutoPopulated(false);
    }
  }, [kpi, strategicTimeline]);

  // Ensure yearlyQuarters is initialized for the strategic period
  useEffect(() => {
    if (strategicTimeline && !isCorporate) {
      setYearlyQuarters((prev) => {
        if (!prev[strategicTimeline]) {
          return {
            ...prev,
            [strategicTimeline]: { q1: "0", q2: "0", q3: "0", q4: "0" },
          };
        }
        return prev;
      });
    }
  }, [strategicTimeline, isCorporate]);

  // Weight allocation scoped to this objective only (not parent/sibling corporate KPIs)
  const weightAllocation = useMemo(() => {
    const objectiveIdForScope =
      kpi?.objective?.objectiveId || existingKPIs[0]?.objective?.objectiveId;

    if (!objectiveIdForScope) {
      return { used: 0, approved: 0, remaining: 100, total: 0, isOver: false };
    }

    const kpisPool: Kpi[] =
      existingKPIs.length > 0
        ? existingKPIs
        : ((kpi?.objective?.kpis || []).map((item) => ({
            ...item,
            objective: { objectiveId: objectiveIdForScope },
          })) as unknown as Kpi[]);

    const currentWeight = parseFloat(formData.weight) || 0;
    return getWeightAllocationForObjective(
      objectiveIdForScope,
      kpisPool,
      currentWeight,
      kpiId,
    );
  }, [kpi, kpiId, formData.weight, existingKPIs]);

  // Auto-populate from parent KPI for non-corporate levels
  useEffect(() => {
    if (kpi && parentKpi && !hasAutoPopulated) {
      // Auto-populate from parent KPI for all non-corporate levels
      if (!isCorporate && kpi.parent?.kpiId) {
        kpiLogger.debug("Auto-populating from parent KPI:", parentKpi.name);

        // Auto-populate name only when the KPI has no saved name yet
        const savedName = (kpi.name || "").trim();
        if (!savedName && parentKpi.name) {
          updateField("name", parentKpi.name);
        }

        // Auto-populate baseline if empty
        if (!formData.baseline && parentKpi.baseline) {
          updateField("baseline", parentKpi.baseline.toString());
        }

        // Auto-populate weight if empty
        if (!formData.weight && parentKpi.weight) {
          updateField("weight", parentKpi.weight.toString());
        }

        // Inherited unit data repairs legacy cascaded KPIs that did not persist
        // their own unit type.
        const resolvedUnitType = resolveKpiUnitType({
          unitType: kpi.unitType,
          parentUnitType: parentKpi.unitType,
          measurementUnit: kpi.measurementUnit,
        });
        setFormData((prev) => ({
          ...prev,
          weightType:
            prev.weightType ||
            ((parentKpi.unitType || "PERCENT") as KpiWeightType),
          unitType: resolvedUnitType,
          aggregationMethod: getCompatibleAggregationMethod({
            method: prev.aggregationMethod,
            unitType: resolvedUnitType,
            calculationBasisSource: prev.calculationBasisSource,
            calculationType: kpi.calculationType,
          }),
        }));

        // Auto-populate annual target from parent if current KPI has no target
        if (strategicTimeline) {
          // Check if we already have any targets (annual or quarterly) for this KPI in the current strategic timeline
          const hasExistingTarget = kpi.targets?.some((t) => {
            const tLine = t.timeline;
            const sLine = strategicTimeline;
            const tPrefix = tLine.split("/")[0].split("-")[0];
            const sPrefix = sLine.split("/")[0].split("-")[0];

            return (
              tPrefix === sPrefix ||
              tLine.startsWith(sLine) ||
              sLine.startsWith(tLine)
            );
          });

          if (!hasExistingTarget) {
            // PRIORITY 1: Use the current KPI's own assignedTargetValue
            // This is the value assigned to THIS KPI during cascading
            if (kpi.assignedTargetValue != null && kpi.assignedTargetValue >= 0) {
              const assignedValue = kpi.assignedTargetValue;
              setAnnualTarget(assignedValue.toString());

              const [q1, q2, q3, q4] = buildAssignedQuarterTargets({ ...kpi, unitType: resolvedUnitType, targets: [] }, assignedValue, strategicTimeline)
                .map(({ target }) => String(target));
              setYearlyQuarters((prev) => ({
                ...prev,
                [strategicTimeline]: { q1, q2, q3, q4 },
              }));
            } else if (parentKpi.targets?.length > 0) {
              // PRIORITY 2: Fall back to parent's targets only if no assignedTargetValue
              // Try to get the parent's annual target for the strategic period
              const parentAnnualTarget = parentKpi.targets.find((t) => {
                const tLine = t.timeline;
                const sLine = strategicTimeline;
                const tPrefix = tLine.split("/")[0];
                const sPrefix = sLine.split("/")[0];

                return (
                  !tLine.includes("-Q") &&
                  (tLine === sLine ||
                    tPrefix === sPrefix ||
                    tLine.startsWith(sLine) ||
                    sLine.startsWith(tLine))
                );
              });

              if (parentAnnualTarget) {
                // Use the parent's annual target
                setAnnualTarget(parentAnnualTarget.target.toString());

                const [q1, q2, q3, q4] = buildAssignedQuarterTargets(parentKpi, parentAnnualTarget.target, strategicTimeline)
                  .map(({ target }) => String(target));
                setYearlyQuarters((prev) => ({
                  ...prev,
                  [strategicTimeline]: { q1, q2, q3, q4 },
                }));
              } else {
                // If no annual target, try to get quarterly targets
                const parentQuarterlyTargets = parentKpi.targets.filter(
                  (t) =>
                    t.timeline.startsWith(strategicTimeline.split("/")[0]) &&
                    t.timeline.includes("-Q"),
                );

                if (parentQuarterlyTargets.length > 0) {
                  const shouldAverage = parentKpi.quarterlyAggregationMethod
                    ? parentKpi.quarterlyAggregationMethod === "AVERAGE"
                    : parentKpi.unitType === "PERCENT" ||
                      parentKpi.unitType === "RATIO";
                  const total = parentQuarterlyTargets.reduce(
                    (sum, t) => sum + t.target,
                    0,
                  );
                  const derivedAnnual = shouldAverage
                    ? total / parentQuarterlyTargets.length
                    : total;

                  setAnnualTarget(derivedAnnual.toString());

                  // Populate quarterly breakdown from parent's quarters (keyed by strategicTimeline)
                  const strategicYearPrefix = strategicTimeline.split("/")[0];
                  const newQuarters: Record<
                    string,
                    {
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
                  > = {
                    [strategicTimeline]: {
                      q1: "0",
                      q2: "0",
                      q3: "0",
                      q4: "0",
                      notApplicable: {},
                    },
                  };

                  parentQuarterlyTargets.forEach((t) => {
                    const [year, quarter] = t.timeline.split("-");
                    if (year && quarter) {
                      const cleanYear = year.trim();
                      const isMatch =
                        cleanYear === strategicYearPrefix ||
                        cleanYear === strategicTimeline;
                      const targetKey = isMatch ? strategicTimeline : cleanYear;
                      const qKey = quarter.toLowerCase() as
                        | "q1"
                        | "q2"
                        | "q3"
                        | "q4";
                      if (!newQuarters[targetKey]) {
                        newQuarters[targetKey] = {
                          q1: "0",
                          q2: "0",
                          q3: "0",
                          q4: "0",
                          notApplicable: {},
                        };
                      }
                      if (["q1", "q2", "q3", "q4"].includes(qKey)) {
                        newQuarters[targetKey][qKey] = t.target.toString();
                        if (t.isApplicable === false) {
                          newQuarters[targetKey].notApplicable = {
                            ...(newQuarters[targetKey].notApplicable ?? {}),
                            [qKey]: true,
                          };
                        }
                      }
                    }
                  });

                  setYearlyQuarters(newQuarters);
                }
              }
            }
          }
        }

        setHasAutoPopulated(true);
      }
    }
  }, [
    kpi,
    parentKpi,
    hasAutoPopulated,
    strategicTimeline,
    isCorporate,
    yearlyQuarters,
  ]);

  // Switch the unit: reset the target inputs (they were typed in the old unit),
  // re-derive unit-dependent settings, and restore the saved values if the user
  // returns to the original unit before saving.
  const applyUnitChange = (nextUnit: KpiUnitType) => {
      if (nextUnit === formData.unitType) return;

      if (nextUnit === originalUnitType && preUnitChangeSnapshot.current) {
        const snapshot = preUnitChangeSnapshot.current;
        preUnitChangeSnapshot.current = null;
        setAnnualTarget(snapshot.annualTarget);
        setYearlyQuarters(snapshot.yearlyQuarters);
        setBasisQuarters(snapshot.basisQuarters);
        setFormData((prev) => ({ ...prev, ...snapshot.formData, unitType: nextUnit }));
        return;
      }

      if (!preUnitChangeSnapshot.current && formData.unitType === originalUnitType) {
        preUnitChangeSnapshot.current = {
          annualTarget,
          yearlyQuarters,
          basisQuarters,
          formData: {
            quarterlyAggregationMethod: formData.quarterlyAggregationMethod,
            aggregationMethod: formData.aggregationMethod,
            carryPolicy: formData.carryPolicy,
            calculationBasisSource: formData.calculationBasisSource,
            actualBasisSource: formData.actualBasisSource,
            weightingBasisKpiId: formData.weightingBasisKpiId,
            directBasisValue: formData.directBasisValue,
          },
        };
      }

      const isRate = nextUnit === "PERCENT" || nextUnit === "RATIO";
      const isManual = !kpi?.calculationType || kpi.calculationType === "MANUAL_VALUE";
      const nextBasis: KpiCalculationBasisSource = isRate
        ? formData.calculationBasisSource
        : "NONE";
      const nextAggregation = getCompatibleAggregationMethod({
        method: formData.aggregationMethod || "SUM",
        unitType: nextUnit,
        calculationBasisSource: nextBasis,
        calculationType: kpi?.calculationType,
      });
      const nextQuarterlyMethod: KpiQuarterlyAggregationMethod = isManual
        ? isRate
          ? "AVERAGE"
          : "SUM"
        : formData.quarterlyAggregationMethod;
      const carryRestricted = getCarryForwardRestriction({
        method: nextAggregation,
        unitType: nextUnit,
        quarterlyAggregationMethod: nextQuarterlyMethod,
        calculationBasisSource: nextBasis,
        calculationType: kpi?.calculationType,
      });

      // Targets typed in the old unit must not survive the change.
      setAnnualTarget("0");
      if (strategicTimeline) {
        setYearlyQuarters((prev) => ({
          ...prev,
          [strategicTimeline]: {
            q1: "0",
            q2: "0",
            q3: "0",
            q4: "0",
            notApplicable: prev[strategicTimeline]?.notApplicable,
          },
        }));
      }
      if (!isRate) setBasisQuarters({ ...EMPTY_BASIS_QUARTERS });

      setFormData((prev) => ({
        ...prev,
        unitType: nextUnit,
        quarterlyAggregationMethod: nextQuarterlyMethod,
        aggregationMethod: nextAggregation,
        calculationBasisSource: nextBasis,
        carryPolicy: carryRestricted ? "NONE" : prev.carryPolicy,
        ...(isRate ? {} : { directBasisValue: "", actualBasisSource: "USE_APPROVED_BASIS" as KpiActualBasisSource }),
        ...(nextUnit === "PERCENTAGE_POINTS" ? percentagePointKpiSettings : {}),
      }));
  };

  // Update form field
  const updateField = useCallback(
    (
      field: keyof UpdateKPIFormData,
      value: UpdateKPIFormData[keyof UpdateKPIFormData],
    ) => {
      if (kpi?.status === "APPROVED" && !isCorporate) return;

      if (field === "unitType") {
        applyUnitChange(value as KpiUnitType);
        return;
      }

      setFormData((prev) => ({
        ...prev,
        [field]: value,
      }));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kpi?.status, isCorporate, formData, originalUnitType, annualTarget, yearlyQuarters, basisQuarters, strategicTimeline],
  );

  const assignedAnnualTarget = useMemo(() => {
    // After a unit change the assigned/parent target is expressed in the old
    // unit: it must not lock or override the new target.
    if (!strategicTimeline || isSupport || unitChanged) return null;

    // 1. PRIMARY: Use the current KPI's own assignedTargetValue
    // This is the value specifically assigned to THIS KPI during cascading (e.g., 168M for division)
    // NOT the parent's assignedTargetValue (which is what was assigned to the parent, e.g., 264M)
    if (kpi?.assignedTargetValue != null && kpi.assignedTargetValue >= 0) {
      console.log(
        "🎯 Using KPI own assignedTargetValue:",
        kpi.assignedTargetValue,
      );
      return kpi.assignedTargetValue;
    }

    // 2. SECONDARY: If KPI is cascaded from a parent, try the parent's targets as a fallback
    // Only use this when the current KPI has NO assignedTargetValue of its own
    if (parentKpi && kpi?.parent?.kpiId) {
      // Fallback to parent's targets array
      if (parentKpi.targets?.length) {
        const parentAnnual = parentKpi.targets.find((t) => {
          const tLine = t.timeline;
          const sLine = strategicTimeline;
          const tPrefix = tLine.split("/")[0].split("-")[0];
          const sPrefix = sLine.split("/")[0].split("-")[0];

          return (
            !tLine.includes("-Q") &&
            (tLine === sLine ||
              tPrefix === sPrefix ||
              tLine.startsWith(sLine) ||
              sLine.startsWith(tLine))
          );
        });

        if (parentAnnual) {
          console.log(
            "🎯 Fallback: Using parent annual target from targets array:",
            parentAnnual.target,
          );
          return parentAnnual.target;
        }

        // For non-corporate parents (like Division parents of Department KPIs),
        // they might only have quarterly targets
        const parentQuarterlies = parentKpi.targets.filter((t) => {
          const tLine = t.timeline.toUpperCase();
          const sPrefix = strategicTimeline.split("/")[0].split("-")[0];

          return tLine.includes("-Q") && tLine.startsWith(sPrefix);
        });

        if (parentQuarterlies.length > 0) {
          const sum = parentQuarterlies.reduce((acc, t) => acc + t.target, 0);
          const shouldAverage = parentKpi.quarterlyAggregationMethod
            ? parentKpi.quarterlyAggregationMethod === "AVERAGE"
            : parentKpi.unitType === "PERCENT" ||
              parentKpi.unitType === "RATIO";
          const result = shouldAverage
            ? sum / parentQuarterlies.length
            : sum;
          console.log("🎯 Fallback: Using parent quarterly sum/avg:", result);
          return result;
        }
      }
    }

    // 3. TERTIARY: Use the KPI's own annual target from the targets array (for standalone KPIs)
    if (kpi?.targets?.length) {
      const annualTargetEntry = kpi.targets.find((t) => {
        const tLine = t.timeline;
        const sLine = strategicTimeline;
        const tPrefix = tLine.split("/")[0].split("-")[0];
        const sPrefix = sLine.split("/")[0].split("-")[0];

        return (
          !tLine.includes("-Q") &&
          (tLine === sLine ||
            tPrefix === sPrefix ||
            tLine.startsWith(sLine) ||
            sLine.startsWith(tLine)) &&
          t.target > 0
        );
      });
      if (annualTargetEntry) {
        console.log(
          "🎯 Using KPI own annual target from targets array:",
          annualTargetEntry.target,
        );
        return annualTargetEntry.target;
      }
    }

    console.log("🎯 No assigned target found, returning null");
    return null;
  }, [kpi, parentKpi, strategicTimeline, annualTarget, isSupport, unitChanged]);

  // Handle form submission
  const handleSubmit = useCallback(async (afterKpiUpdate?: () => Promise<void>) => {
    if (kpi?.status === "APPROVED" && !isCorporate) return;

    if (!kpi) {
      // toast.error("KPI not found");
      return;
    }

    if (unitChanged && !isCascadedBasisLocked) {
      // Targets were reset on the unit change: a NEW target in the NEW unit is required.
      const typed =
        isCorporate || isSupport
          ? [Number(annualTarget)]
          : (["q1", "q2", "q3", "q4"] as const)
              .filter((qKey) => !yearlyQuarters[strategicTimeline]?.notApplicable?.[qKey])
              .map((qKey) => Number(yearlyQuarters[strategicTimeline]?.[qKey] ?? 0));
      const unitError = validateTargetsForUnit(formData.unitType ?? "NUMBER", typed);
      if (unitError) throw new Error(unitError);
    }

    if (!isCorporate && !isCascadedBasisLocked) {
      const quarterSet = yearlyQuarters[strategicTimeline];
      if (!quarterSet) {
        throw new Error("Quarterly breakdown is required");
      }
      const quarterKeys = ["q1", "q2", "q3", "q4"] as const;
      const entries = quarterKeys.map((qKey) => {
        const notApplicable = Boolean(quarterSet.notApplicable?.[qKey]);
        return {
          qKey,
          notApplicable,
          value: notApplicable ? 0 : Number(quarterSet[qKey]),
        };
      });
      const values = entries.map((entry) => entry.value);
      const applicableEntries = entries.filter((entry) => !entry.notApplicable);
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
      const hasParent = !isSupport && Boolean(kpi.parent?.kpiId);
      const isFormulaKpi =
        kpi.calculationType === "RATIO_FORMULA" ||
        kpi.calculationType === "SCALAR_FORMULA" ||
        kpi.calculationType === "WEIGHTED_INDEX";
      const useLockedAssignedTarget =
        hasParent && !isFormulaKpi && !unitChanged;
      const annualValueBase =
        useLockedAssignedTarget &&
        kpi.assignedTargetValue != null &&
        kpi.assignedTargetValue >= 0
          ? kpi.assignedTargetValue
          : useLockedAssignedTarget &&
              assignedAnnualTarget &&
              assignedAnnualTarget > 0
            ? assignedAnnualTarget
            : Number(annualTarget);
      const total = applicableEntries.reduce(
        (sum, entry) => sum + entry.value,
        0,
      );
      const averageBased =
        formData.quarterlyAggregationMethod === "AVERAGE" ||
        (!formData.quarterlyAggregationMethod && isRateLike);
      const activeCount = applicableEntries.filter(
        (entry) => entry.value > 0,
      ).length;
      const divisor =
        activeCount > 0 ? activeCount : applicableEntries.length || 1;
      const source = isRateLike ? formData.calculationBasisSource : "NONE";
      const plannedAnnual = source === "DIRECT_VALUE"
        ? weightedQuarterTarget(applicableEntries, basisQuarters)
        : averageBased ? total / divisor : total;
      // After a unit change the old assigned target is stale: the annual target
      // is whatever the newly entered quarters add up to.
      const annualValue =
        unitChanged && plannedAnnual !== null ? plannedAnnual : annualValueBase;
      if (
        !Number.isFinite(annualValue) ||
        annualValue <= 0 ||
        (!isFormulaKpi && source !== "LINKED_KPI" &&
          (plannedAnnual === null || Math.abs(plannedAnnual - annualValue) > 0.01))
      ) {
        throw new Error(
          `Quarterly ${source === "DIRECT_VALUE" ? "basis-weighted rate" : averageBased ? "average" : "sum"} (${plannedAnnual?.toFixed(2) ?? "missing basis"}) must match the annual target (${annualValue})`,
        );
      }
    }

    setIsSubmitting(true);

    try {
      // Prepare targets for submission
      const targets: KpiTargetInput[] = [];

      if (isCorporate) {
        // Corporate: Submit annual target
        if (strategicTimeline && annualTarget) {
          const targetValue = parseFloat(annualTarget) || 0;
          if (targetValue > 0) {
            targets.push({
              timeline: strategicTimeline,
              target: targetValue,
            });
          }
        }
      } else {
        // Non-Corporate: Submit quarterly breakdown.
        // DO NOT add an explicit annual target record if quarterly ones exist for the strategic period,
        // as this leads to double-counting in some parts of the system.

        Object.entries(yearlyQuarters).forEach(([year, quarters]) => {
          (["q1", "q2", "q3", "q4"] as const).forEach((qKey) => {
            const notApplicable = Boolean(quarters.notApplicable?.[qKey]);
            const val = notApplicable
              ? 0
              : parseFloat(quarters[qKey] || "0") || 0;
            // Always push even if 0 to ensure records are overwritten if cleared
            targets.push({
              timeline: `${year}-${qKey.toUpperCase()}`,
              target: val,
              ...(notApplicable ? { isApplicable: false } : {}),
            });
          });
        });

        // Optional: If there are other years without quarterly breakdown but with annual targets,
        // they can be handled here, but for now we focus on the strategic period.
      }

      // Calculate targetValue from targets or annual target
      // CRITICAL: For cascaded KPIs (non-corporate with parent), preserve the original
      // assignedTargetValue as the targetValue. The backend's assignedTargetValue resolver
      // falls through to kpi.targetValue for DIVISION/DEPARTMENT/PERSONNEL KPIs, so overwriting
      // it with a quarterly value (e.g., 24) would corrupt the assigned target (e.g., 96).
      const hasParent = !isSupport && Boolean(kpi.parent?.kpiId);
      let calculatedTargetValue: number;
      if (isCorporate || isSupport) {
        calculatedTargetValue = parseFloat(annualTarget) || 0;
      } else if (
        kpi.calculationType === "RATIO_FORMULA" ||
        kpi.calculationType === "SCALAR_FORMULA" ||
        kpi.calculationType === "WEIGHTED_INDEX"
      ) {
        // Formula results are not additive allocations; each child unit plans
        // its own result and reconciles it from exact source components.
        calculatedTargetValue = Number(annualTarget);
      } else if (
        hasParent &&
        !unitChanged &&
        kpi.assignedTargetValue != null &&
        kpi.assignedTargetValue >= 0
      ) {
        // Preserve the original assigned target value for cascaded child KPIs
        calculatedTargetValue = kpi.assignedTargetValue;
      } else if (
        hasParent &&
        !unitChanged &&
        assignedAnnualTarget &&
        assignedAnnualTarget > 0
      ) {
        // Preserve any resolved assigned target from parent/cascading
        calculatedTargetValue = assignedAnnualTarget;
      } else if (Number.isFinite(Number(annualTarget)) && Number(annualTarget) > 0) {
        calculatedTargetValue = Number(annualTarget);
      } else {
        const applicableTargets = targets.filter((target) => target.isApplicable !== false);
        const total = applicableTargets.reduce((sum, target) => sum + target.target, 0);
        const averageBased =
          formData.quarterlyAggregationMethod === "AVERAGE";
        calculatedTargetValue =
          applicableTargets.length > 0
            ? averageBased
              ? total / applicableTargets.length
              : total
            : 0;
      }

      const effectiveUnitType = resolveKpiUnitType({
        unitType: formData.unitType,
        parentUnitType: parentKpi?.unitType || kpi.parent?.unitType,
        measurementUnit: kpi.measurementUnit,
      });
      const basisSource =
        effectiveUnitType === "PERCENT" || effectiveUnitType === "RATIO"
          ? formData.calculationBasisSource
          : "NONE";
      const formulaSuppliesDenominator =
        kpi.calculationType === "RATIO_FORMULA";
      const effectiveKpiMode = resolveEffectiveKpiMode({
        kpiMode: formData.kpiMode,
        isSupport,
        isPersonnel,
      });
      const aggregationMethod = normalizeAggregationMethodForMode({
        method: getCompatibleAggregationMethod({
          method: formData.aggregationMethod || "SUM",
          unitType: effectiveUnitType,
          calculationBasisSource: basisSource,
          calculationType: kpi.calculationType,
        }),
        kpiMode: effectiveKpiMode,
        calculationBasisSource: basisSource,
        calculationType: kpi.calculationType,
        hasWeightingBasisKpi: Boolean(formData.weightingBasisKpiId),
      });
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
      if (
        effectiveKpiMode !== "DIRECT" &&
        !isAggregationMethodAllowed({
          method: aggregationMethod,
          unitType: effectiveUnitType,
          calculationBasisSource: basisSource,
          calculationType: kpi.calculationType,
        })
      ) {
        throw new Error(
          `Choose an aggregation method compatible with this KPI unit and calculation basis (unit: ${effectiveUnitType}, method: ${aggregationMethod}, basis: ${basisSource}, calculation: ${kpi.calculationType || "MANUAL_VALUE"}, mode: ${effectiveKpiMode})`,
        );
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
        aggregationMethod === "DENOMINATOR_WEIGHTED_AVERAGE" &&
        basisSource !== "DIRECT_VALUE" &&
        !formData.weightingBasisKpiId &&
        !formulaSuppliesDenominator
      ) {
        throw new Error(
          "Select a weighting-basis KPI for denominator-weighted aggregation",
        );
      }

      // Create the update input with only the fields that are allowed by UpdateKpiInput
      const updateInput: UpdateKpiInput = {
        kpiId: kpi.kpiId,
        name: formData.name,
        baseline:
          formData.baseline !== "" ? parseFloat(formData.baseline) : undefined,
        weight: parseFloat(formData.weight) || 0,
        targetValue: calculatedTargetValue, // Add targetValue
        kpiMode: effectiveKpiMode,
        managerRetentionPercent:
          effectiveKpiMode === "HYBRID" && formData.managerRetentionPercent
            ? parseFloat(formData.managerRetentionPercent)
            : undefined,
        isSupervisoryMode:
          effectiveKpiMode === "HYBRID"
            ? Boolean(formData.isSupervisoryMode)
            : false,
        aggregationMethod,
        weightingBasisKpiId:
          aggregationMethod === "DENOMINATOR_WEIGHTED_AVERAGE" &&
          basisSource !== "DIRECT_VALUE" &&
          !formulaSuppliesDenominator
            ? formData.weightingBasisKpiId || null
            : null,
        aggregationWeightSource: formData.aggregationWeightSource || "PLANNED_TARGET",
        carryPolicy: getCarryForwardRestriction({
          method: aggregationMethod,
          unitType: effectiveUnitType,
          quarterlyAggregationMethod: formData.quarterlyAggregationMethod,
          calculationBasisSource: basisSource,
          calculationType: kpi.calculationType,
        }) ? "NONE" : formData.carryPolicy,
        calculationBasisSource: basisSource,
        zeroDenominatorPolicy:
          basisSource !== "NONE" ? formData.zeroDenominatorPolicy : undefined,
        actualBasisSource:
          basisSource !== "NONE" ? formData.actualBasisSource : "USE_APPROVED_BASIS",
        directBasisValue:
          basisSource === "DIRECT_VALUE" ? formData.directBasisValue : null,
        directBasisTargets:
          basisSource === "DIRECT_VALUE" && !isCorporate
            ? buildDirectBasisTargets(strategicTimeline, basisQuarters)
            : [],
        numeratorLabel:
          basisSource !== "NONE" ? formData.numeratorLabel.trim() : null,
        denominatorLabel:
          basisSource !== "NONE" ? formData.denominatorLabel.trim() : null,
        basisUnitType:
          basisSource === "DIRECT_VALUE" ? formData.basisUnitType : null,
        // Workflow status is controlled by submission approval.
        unitType: effectiveUnitType,
        ...(kpi.unitType && effectiveUnitType !== kpi.unitType
          ? { measurementUnit: measurementUnitForKpiUnitType(effectiveUnitType) }
          : {}),
        quarterlyAggregationMethod: formData.quarterlyAggregationMethod,
        // Only include targets if we have any
        ...(targets.length > 0 && { targets }),
      };

      if (isCascadedBasisLocked) {
        // Read-only for the assignee: never send target/numerator/denominator.
        delete updateInput.targetValue;
        delete updateInput.targets;
        delete updateInput.directBasisValue;
        delete updateInput.directBasisTargets;
      }

      console.log("🎯 Updating KPI with input:", {
        kpiId: updateInput.kpiId,
        name: updateInput.name,
        targetValue: updateInput.targetValue,
        baseline: updateInput.baseline,
        weight: updateInput.weight,
        targetsCount: targets.length,
      });

      // The KPI update transaction creates/synchronizes quarter plans first.
      const updatedKpi = await updateKpi({ input: updateInput });
      let persistedMode = updatedKpi?.kpiMode;
      if (!persistedMode) {
        const verificationResult = await refetch();
        persistedMode = verificationResult.data?.kpi?.kpiMode;
      }
      if (persistedMode !== updateInput.kpiMode) {
        throw new Error(
          `KPI mode update was not persisted (requested: ${updateInput.kpiMode}, returned: ${persistedMode || "missing"})`,
        );
      }
      await afterKpiUpdate?.();

      // Drop every cached KPI/scorecard read so reopening the form shows the
      // saved unit and target, then refetch the active ones.
      invalidateLogbookScorecardCaches(client.cache);
      await client.refetchQueries({
        include: ["GetKpi", "GetKpis"],
      });
      preUnitChangeSnapshot.current = null;
      if (unitChanged && (updatedKpi?.cascadedChildCount ?? 0) > 0) {
        toast.warning(
          `${updatedKpi?.cascadedChildCount} cascaded child KPI(s) still use targets in the old unit. Re-assign their targets.`,
        );
      }

      onSuccess?.();
    } catch (error) {
      kpiLogger.error("Error updating KPI:", error);
      throw error;
    } finally {
      setIsSubmitting(false);
    }
  }, [
    formData,
    kpi,
    parentKpi,
    updateKpi,
    refetch,
    client,
    onSuccess,
    strategicTimeline,
    annualTarget,
    assignedAnnualTarget,
    yearlyQuarters,
    isCorporate,
    isSupport,
    unitChanged,
    isCascadedBasisLocked,
    basisQuarters,
  ]);

  // Handle annual target change
  const handleAnnualTargetChange = useCallback((value: string) => {
    setAnnualTarget(value);
    if (
      strategicTimeline &&
      !isCorporate &&
      (formData.unitType === "PERCENT" || formData.unitType === "RATIO")
    ) {
      const numericValue = Number(value);
      const quarterValue =
        formData.quarterlyAggregationMethod === "SUM" &&
        Number.isFinite(numericValue)
          ? String(numericValue / 4)
          : value;
      setYearlyQuarters((prev) => ({
        ...prev,
        [strategicTimeline]: {
          q1: quarterValue,
          q2: quarterValue,
          q3: quarterValue,
          q4: quarterValue,
        },
      }));
    }
  }, [
    strategicTimeline,
    isCorporate,
    formData.unitType,
    formData.quarterlyAggregationMethod,
  ]);

  return {
    // State
    formData,
    loading,
    error,
    isSubmitting,
    kpi,
    parentKpi,
    annualTarget,
    assignedAnnualTarget,
    strategicTimeline,
    yearlyQuarters,
    basisQuarters,
    weightAllocation,
    unitChanged,
    originalUnitType,
    isCascadedBasisLocked,
    setYearlyQuarters,
    setBasisQuarters, // Export setter for QuarterlyBreakdown

    // Actions
    updateField,
    handleSubmit,
    handleAnnualTargetChange,
  };
}
