"use client";

import {
  type FiscalQuarterNumber,
  getFiscalQuarterNumber,
  getFiscalQuarterRangeLabel,
  getLogbookPeriodFields,
  getQuarterTargetSchedule,
  getSelectableFiscalQuarters,
  isRetiredKpiQuarterPlan,
  resolveQuarterTargetNumber,
} from "./logbook-entry-period";
import { FormulaConfigurationCard } from "./FormulaConfigurationCard";
import { RatioFormulaInputSection } from "./RatioFormulaInputSection";
import { DirectValueInputSection } from "./DirectValueInputSection";
import { KpiLiveImpactCard } from "./KpiLiveImpactCard";
import {
  computeLiveKpiImpact,
  evaluateLogbookFormulaPreview,
} from "./live-kpi-impact";
import { normalizeMetricObservationValue } from "./metric-observation-value";

import { useState, useEffect, useMemo, useRef } from "react";
import { useMutation, useQuery } from "@apollo/client";
import { invalidateLogbookScorecardCaches } from "@/lib/graphql/cache-invalidation";
import {
  CREATE_LOGBOOK_ENTRY,
  UPDATE_LOGBOOK_ENTRY,
} from "@/lib/graphql/mutations/logbook";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormattedNumberInput } from "@/components/ui/formatted-number-input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Calendar } from "@/components/ui/calendar";
import { format } from "date-fns";
import { CalendarIcon, UploadIcon, XIcon, ClockIcon, AlertCircle } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { TimePicker } from "@/components/ui/time-picker";
import { cn } from "@/lib/utils";
import { linkedKpiLabel, useLinkedKpis } from "@/hooks/kpis/useLinkedKpis";
import {
  GET_KPI_RESULT_ENTRY_CONTEXT,
  GET_LOGBOOK_ENTRIES,
  GET_LOGBOOK_FORMULA_FOR_CONTEXT,
} from "@/lib/graphql/queries/logbook";
import {
  getOrderedLogbookFormulaSources,
  isLogbookFormulaCalculationType,
  logbookFormulaSourceName,
  type FrontendLogbookItem,
  type LogbookFormulaForContextQueryData,
  type LogbookFormulaForContextQueryVariables,
  type KpiResultEntryContextQueryData,
  type KpiResultEntryContextQueryVariables,
  type LogbookKpiOption,
  type LogbookMetricFormulaSource,
} from "@/types/logbook";
import { useStrategicPeriodStore, useUser } from "@/stores";
import {
  uploadLogbookEvidence,
  type DriveEvidenceUpload,
} from "@/utils/logbookEvidenceUpload";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { KpiResultInputMode, KpiUnitType } from "@/types/graphql";
import {
  KpiResultEntryFields,
  getResultEntryResolvedBasis,
  isKpiResultEntryValid,
} from "@/components/kpis/KpiResultEntryFields";
import {
  calculateKpiResultPreview,
  exactValueToDecimal,
} from "@/utils/basisCalculation";

interface LogbookEntryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
  editingEntry?: FrontendLogbookItem | null;
}

type TimeValue = { hour: string; minute: string; period: "AM" | "PM" };

export function LogbookEntryDialog({
  open,
  onOpenChange,
  onSuccess,
  editingEntry,
}: LogbookEntryDialogProps) {
  const currentUser = useUser();
  const selectedPeriod = useStrategicPeriodStore(
    (state) => state.selectedPeriod,
  );

  const { items: assignedKpis, loading: kpisLoading, error: kpisError } = useLinkedKpis<LogbookKpiOption>({
    open,
    userId: currentUser?.employeeId,
    strategicPeriodId: selectedPeriod?.strategicPeriodId,
    purpose: "LOGBOOK",
    status: "APPROVED",
  });

  // The API applies the same ownership and mode rules when listing and saving.
  // Filter to ensure only APPROVED KPIs are selectable in logbook
  const availableKpis = useMemo(() => {
    return assignedKpis.filter(
      (kpi) => (kpi as any).status === "APPROVED" || (!(kpi as any).status && (!(kpi as any).targetStatus || (kpi as any).targetStatus === "APPROVED")),
    );
  }, [assignedKpis]);

  // Mutations
  const [createEntryMutation, { loading: creating }] = useMutation(
    CREATE_LOGBOOK_ENTRY,
    {
      refetchQueries: ["GetLogbookEntries", "GetLogbookPendingBadge"],
      update: (cache, { data }) => {
        if (data?.createLogbookEntry) {
          invalidateLogbookScorecardCaches(cache);
        }
      },
    },
  );

  const [updateEntryMutation, { loading: updating }] = useMutation(
    UPDATE_LOGBOOK_ENTRY,
    {
      refetchQueries: ["GetLogbookEntries", "GetLogbookPendingBadge"],
      update: (cache, { data }) => {
        if (data?.updateLogbookEntry) {
          invalidateLogbookScorecardCaches(cache);
        }
      },
    },
  );

  const mutationLoading = creating || updating;

  const today = new Date();

  const [entryDate, setEntryDate] = useState<Date>(today);
  const [entryTime, setEntryTime] = useState<TimeValue>({
    hour: "09",
    minute: "00",
    period: "AM",
  });
  const [activity, setActivity] = useState("");
  const [description, setDescription] = useState("");
  const [outcome, setOutcome] = useState("");
  const [attachment, setAttachment] = useState<File | null>(null);
  const uploadedAttachmentRef = useRef<{
    file: File;
    kpiId: string;
    upload: DriveEvidenceUpload;
  } | null>(null);
  const [linkedKpiId, setLinkedKpiId] = useState("");
  const [kpiAchievedValue, setKpiAchievedValue] = useState("");
  const [kpiResultInputMode, setKpiResultInputMode] =
    useState<KpiResultInputMode>("NUMERATOR");
  const [kpiActualNumeratorExact, setKpiActualNumeratorExact] = useState("");
  const [kpiActualDenominatorExact, setKpiActualDenominatorExact] = useState("");
  const [kpiActualRateExact, setKpiActualRateExact] = useState("");
  const [kpiActualBasisExact, setKpiActualBasisExact] = useState("");
  const [kpiTargetValue, setKpiTargetValue] = useState("");
  const [contributionUnit, setContributionUnit] = useState("");
  const [metricObservationValues, setMetricObservationValues] = useState<
    Record<string, string>
  >({});

  const selectedKpi =
    availableKpis.find((kpi) => kpi.kpiId === linkedKpiId) ??
    (editingEntry?.linkedKpi?.kpiId === linkedKpiId
      ? editingEntry.linkedKpi
      : null);
  const contextPeriodId = editingEntry
    ? editingEntry.strategicPeriodId || undefined
    : selectedPeriod?.strategicPeriodId;
  const isFormulaKpi = isLogbookFormulaCalculationType(
    selectedKpi?.calculationType,
  );
  const isBasisDrivenKpi =
    !isFormulaKpi &&
    (selectedKpi?.calculationBasisSource === "DIRECT_VALUE" ||
      selectedKpi?.calculationBasisSource === "LINKED_KPI");
  const { data: resultContextData, loading: resultContextLoading } = useQuery<
    KpiResultEntryContextQueryData,
    KpiResultEntryContextQueryVariables
  >(GET_KPI_RESULT_ENTRY_CONTEXT, {
    variables: {
      kpiId: linkedKpiId,
      entryDate: format(entryDate, "yyyy-MM-dd"),
      strategicPeriodId: contextPeriodId,
    },
    skip: !open || !linkedKpiId,
    fetchPolicy: "cache-first",
  });
  const resultEntryContext = resultContextData?.kpiResultEntryContext;
  const actualBasisSource =
    resultEntryContext?.actualBasisSource ||
    selectedKpi?.actualBasisSource ||
    "USE_APPROVED_BASIS";
  const resolvedBasisExact = getResultEntryResolvedBasis({
    actualBasisSource,
    actualBasisExact: kpiActualBasisExact,
    context: resultEntryContext,
  });
  const resultPreview = calculateKpiResultPreview({
    inputMode: kpiResultInputMode,
    numeratorExact: kpiActualNumeratorExact,
    rateExact: kpiActualRateExact,
    basisExact: resolvedBasisExact,
    unitType: (selectedKpi?.unitType || "PERCENT") as KpiUnitType,
  });
  const { data: formulaData, loading: formulaLoading } = useQuery<
    LogbookFormulaForContextQueryData,
    LogbookFormulaForContextQueryVariables
  >(GET_LOGBOOK_FORMULA_FOR_CONTEXT, {
    variables: {
      organizationId: currentUser?.organizationId ?? "",
      kpiId: linkedKpiId,
      entryDate: format(entryDate, "yyyy-MM-dd"),
      strategicPeriodId: contextPeriodId,
    },
    skip:
      !open || !isFormulaKpi || !linkedKpiId || !currentUser?.organizationId,
  });
  const boundFormula = formulaData?.logbookFormulaForContext;

  // Formula KPIs compute their components from MetricObservations / source KPIs,
  // never from manual directBasisTarget ("42265/4").
  const resolvedQuarterDenominator = useMemo(() => {
    if (isFormulaKpi) return null;

    // 1. If backend resolved basis is available from context, use it as authoritative
    const contextBasis =
      resultEntryContext?.resolvedBasisExact ||
      resultEntryContext?.approvedBasisExact;
    if (contextBasis != null && contextBasis !== "") {
      if (contextBasis.includes("/")) {
        const [numStr, denStr] = contextBasis.split("/");
        const num = Number(numStr);
        const den = Number(denStr);
        if (Number.isFinite(num) && Number.isFinite(den) && den !== 0) {
          const val = num / den;
          return Number.isInteger(val) ? String(val) : String(val);
        }
      }
      const parsed = parseFloat(contextBasis);
      if (!isNaN(parsed)) {
        return parsed % 1 === 0 ? String(parsed) : contextBasis.replace(/\.?0+$/, "");
      }
      return contextBasis;
    }

    if (!selectedKpi || !entryDate) return null;

    // A ratio-formula KPI's quarter target is its RESULT (e.g. 100 for a
    // percentage), never its denominator. Without a server-resolved basis the
    // denominator is simply entered by the user, so do not fall back to the
    // target below (that turned "1" into 1 / 100 x 100 and forced inputs of
    // 100+ to reach the quarter target).
    if (selectedKpi.calculationType === "RATIO_FORMULA") return null;

    // 2. Fallback to client-side quarter plan lookup
    let currentQuarter = resultEntryContext?.quarterNumber;
    if (!currentQuarter) {
      const m = entryDate.getMonth();
      // Fiscal year starts in July (month index 6):
      // Jul(6), Aug(7), Sep(8) -> Q1
      // Oct(9), Nov(10), Dec(11) -> Q2
      // Jan(0), Feb(1), Mar(2) -> Q3
      // Apr(3), May(4), Jun(5) -> Q4
      currentQuarter = m >= 6 ? Math.floor((m - 6) / 3) + 1 : Math.floor(m / 3) + 3;
    }

    const isDirectBasis = selectedKpi.calculationBasisSource === "DIRECT_VALUE";

    const quarterPlan = selectedKpi.quarterPlans?.find(
      (q: any) => q.quarterNumber === currentQuarter && (q.status === "APPROVED" || !q.status),
    );

    if (isDirectBasis) {
      if (quarterPlan?.directBasisTarget != null && quarterPlan.directBasisTarget !== "") {
        const val = parseFloat(quarterPlan.directBasisTarget);
        return isNaN(val) ? quarterPlan.directBasisTarget : String(val);
      }
      const directTarget = (selectedKpi as any)?.directBasisTargets?.find((t: any) =>
        t.timeline && (
          t.timeline.toUpperCase().endsWith("-Q" + currentQuarter) ||
          t.timeline.toUpperCase().endsWith("Q" + currentQuarter)
        ),
      );
      if (directTarget?.value) {
        const val = parseFloat(directTarget.value);
        return isNaN(val) ? directTarget.value : String(val);
      }
      if (selectedKpi.directBasisValue) {
        const val = parseFloat(selectedKpi.directBasisValue);
        return isNaN(val) ? selectedKpi.directBasisValue : String(val);
      }
    } else {
      if ((quarterPlan as any)?.effectiveTarget != null) {
        return String((quarterPlan as any).effectiveTarget);
      }
      const regularTarget = (selectedKpi as any)?.targets?.find((t: any) =>
        t.timeline && (
          t.timeline.toUpperCase().endsWith("-Q" + currentQuarter) ||
          t.timeline.toUpperCase().endsWith("Q" + currentQuarter)
        ),
      );
      if (regularTarget?.target != null) {
        return String(regularTarget.target);
      }
    }

    return null;
  }, [isFormulaKpi, resultEntryContext, selectedKpi, entryDate]);

  const formulaSources = getOrderedLogbookFormulaSources(boundFormula);
  const metricSources = formulaSources
    .filter(
      (source): source is LogbookMetricFormulaSource =>
        source.sourceType === "METRIC",
    )
    .filter(
      (source, index, sources) =>
        sources.findIndex(
          (candidate) =>
            candidate.metricDefinitionId === source.metricDefinitionId,
        ) === index,
    );

  const lockedFormulaDenominatorMetricId =
    resultEntryContext?.lockedFormulaDenominatorMetricId ?? null;
  const rawLockedFormulaDenominatorExact =
    resultEntryContext?.lockedFormulaDenominatorExact ?? null;
  const lockedFormulaDenominatorExact = rawLockedFormulaDenominatorExact
    ? (normalizeMetricObservationValue(rawLockedFormulaDenominatorExact) ??
      rawLockedFormulaDenominatorExact)
    : null;

  const effectiveMetricObservationValues = useMemo(() => {
    if (!lockedFormulaDenominatorMetricId || !lockedFormulaDenominatorExact) {
      return metricObservationValues;
    }
    return {
      ...metricObservationValues,
      [lockedFormulaDenominatorMetricId]: lockedFormulaDenominatorExact,
    };
  }, [
    metricObservationValues,
    lockedFormulaDenominatorMetricId,
    lockedFormulaDenominatorExact,
  ]);

  // Sync resolved locked quarterly denominator to state variables and metric observations
  useEffect(() => {
    if (
      lockedFormulaDenominatorMetricId &&
      lockedFormulaDenominatorExact &&
      String(editingEntry?.status || "").toUpperCase() !== "APPROVED"
    ) {
      setMetricObservationValues((prev) =>
        prev[lockedFormulaDenominatorMetricId] === lockedFormulaDenominatorExact
          ? prev
          : {
              ...prev,
              [lockedFormulaDenominatorMetricId]: lockedFormulaDenominatorExact,
            },
      );
    }
  }, [
    lockedFormulaDenominatorMetricId,
    lockedFormulaDenominatorExact,
    editingEntry?.status,
  ]);

  useEffect(() => {
    if (selectedKpi?.calculationType === "RATIO_FORMULA" && resolvedQuarterDenominator) {
      setKpiActualDenominatorExact(resolvedQuarterDenominator);

      // Pre-fill metric observation for denominator term(s)
      const denSources = metricSources.filter(
        (s) =>
          s.side === "DENOMINATOR" ||
          (!boundFormula?.expressionTerms?.length &&
            selectedKpi?.calculationType === "RATIO_FORMULA" &&
            s.position === 2),
      );
      if (denSources.length > 0) {
        setMetricObservationValues((prev) => {
          let hasChange = false;
          const next = { ...prev };
          for (const ds of denSources) {
            if (next[ds.metricDefinitionId] !== resolvedQuarterDenominator) {
              next[ds.metricDefinitionId] = resolvedQuarterDenominator;
              hasChange = true;
            }
          }
          return hasChange ? next : prev;
        });
      }

      const num = parseFloat(kpiActualNumeratorExact || "0");
      const den = parseFloat(resolvedQuarterDenominator);
      if (!isNaN(num) && !isNaN(den) && den !== 0) {
        const multiplier = boundFormula?.multiplier || 100;
        const result = (num / den) * multiplier;
        setKpiAchievedValue(result.toFixed(2));
      }
    }
  }, [
    selectedKpi?.calculationType,
    resolvedQuarterDenominator,
    metricSources,
    kpiActualNumeratorExact,
    boundFormula?.multiplier,
  ]);

  // Resolve active fiscal quarter number (reflects entryDate immediately while context loads)
  const currentQuarterNumber = useMemo(() => {
    if (!resultContextLoading && resultEntryContext?.quarterNumber) {
      return resultEntryContext.quarterNumber;
    }
    return getFiscalQuarterNumber(entryDate);
  }, [resultContextLoading, resultEntryContext?.quarterNumber, entryDate]);

  // Find quarter plan for active quarter
  const activeQuarterPlan = useMemo(() => {
    return (selectedKpi as any)?.quarterPlans?.find(
      (q: any) => q.quarterNumber === currentQuarterNumber,
    );
  }, [selectedKpi, currentQuarterNumber]);

  const quarterTargetSchedule = useMemo(
    () => getQuarterTargetSchedule(selectedKpi as any),
    [selectedKpi],
  );

  const quarterOptions = useMemo(
    () =>
      getSelectableFiscalQuarters(
        entryDate,
        new Date(),
        selectedPeriod?.startDate,
      ),
    [entryDate, selectedPeriod?.startDate],
  );

  // Only mark a 0-target quarter as retired when confirmed by the backend rebalancing ledger.
  const isRetiredKpi = useMemo(
    () =>
      isRetiredKpiQuarterPlan(
        selectedKpi,
        activeQuarterPlan,
        resultEntryContext,
      ),
    [selectedKpi, activeQuarterPlan, resultEntryContext],
  );

  // Live Quarter Target (preserves explicit 0 quarter targets instead of falling back to annual)
  const liveQuarterTarget = useMemo(
    () =>
      resolveQuarterTargetNumber(
        selectedKpi as any,
        activeQuarterPlan,
        currentQuarterNumber,
        kpiTargetValue,
      ),
    [selectedKpi, activeQuarterPlan, currentQuarterNumber, kpiTargetValue],
  );

  const resolvedSectionTarget = useMemo(() => {
    if (selectedKpi) return liveQuarterTarget;
    if (kpiTargetValue.trim() !== "") {
      const parsed = parseFloat(kpiTargetValue);
      if (!Number.isNaN(parsed)) return parsed;
    }
    return undefined;
  }, [selectedKpi, liveQuarterTarget, kpiTargetValue]);

  // Keep kpiTargetValue synced when switching quarters/entryDate on a new entry
  useEffect(() => {
    if (!open || editingEntry || !selectedKpi) return;
    setKpiTargetValue(String(liveQuarterTarget));
  }, [open, editingEntry, selectedKpi, liveQuarterTarget]);

  // Live calculation preview for formula KPIs (supports multi-term expressions like (Revenue - Cost) / Revenue)
  const formulaRatioPreview = useMemo(() => {
    if (!boundFormula || !isFormulaKpi) {
      return null;
    }
    const evaluated = evaluateLogbookFormulaPreview({
      formula: boundFormula,
      metricValues: effectiveMetricObservationValues,
      resolvedQuarterDenominator,
    });
    if (!evaluated) return null;

    const calculatedRate = evaluated.entryRate;
    const parsedTarget =
      kpiTargetValue.trim() !== "" ? parseFloat(kpiTargetValue) : NaN;
    const target = selectedKpi
      ? liveQuarterTarget
      : Number.isFinite(parsedTarget)
        ? parsedTarget
        : 100;
    const achievementPercent =
      target > 0 ? (calculatedRate / target) * 100 : null;

    let status: "success" | "warning" | "danger" = "danger";
    if (achievementPercent !== null) {
      if (achievementPercent >= 100) status = "success";
      else if (achievementPercent >= 75) status = "warning";
    }

    return {
      multiplier: evaluated.multiplier,
      calculatedRate,
      target,
      achievementPercent,
      status,
    };
  }, [
    boundFormula,
    isFormulaKpi,
    selectedKpi,
    effectiveMetricObservationValues,
    resolvedQuarterDenominator,
    liveQuarterTarget,
    kpiTargetValue,
  ]);

  // Load user's approved entries so percentage/rate KPIs preview true averages instead of summing.
  const { data: approvedEntriesData } = useQuery(GET_LOGBOOK_ENTRIES, {
    variables: {
      ownerUserId: currentUser?.employeeId,
      entryStatus: "APPROVED",
      strategicPeriodId: contextPeriodId,
      limit: 200,
      page: 1,
    },
    skip: !open || !linkedKpiId || !currentUser?.employeeId,
    fetchPolicy: "cache-and-network",
  });

  const approvedQuarterEntries = useMemo(() => {
    const items = approvedEntriesData?.logbookEntries?.items ?? [];
    return items.filter((entry: any) => {
      if (entry.linkedKpiId !== linkedKpiId) return false;
      if (editingEntry?.id && entry.logbookEntryId === editingEntry.id) {
        return false;
      }
      if (activeQuarterPlan?.kpiQuarterPlanId && entry.quarterPlan?.kpiQuarterPlanId) {
        return (
          entry.quarterPlan.kpiQuarterPlanId ===
          activeQuarterPlan.kpiQuarterPlanId
        );
      }
      if (entry.quarterPlan?.quarterNumber != null) {
        return entry.quarterPlan.quarterNumber === currentQuarterNumber;
      }
      if (entry.entryDate) {
        const d = new Date(entry.entryDate);
        if (!Number.isNaN(d.getTime())) {
          const m = d.getMonth();
          const q = m >= 6 ? Math.floor((m - 6) / 3) + 1 : Math.floor(m / 3) + 3;
          return q === currentQuarterNumber;
        }
      }
      return false;
    });
  }, [
    approvedEntriesData,
    linkedKpiId,
    editingEntry?.id,
    activeQuarterPlan?.kpiQuarterPlanId,
    currentQuarterNumber,
  ]);

  // Live Annual Target
  const liveAnnualTarget = useMemo(() => {
    if (!selectedKpi) return 0;
    if (selectedKpi.targetValue != null && Number(selectedKpi.targetValue) > 0) {
      return Number(selectedKpi.targetValue);
    }
    const isRate =
      selectedKpi.unitType === "PERCENT" ||
      selectedKpi.unitType === "RATIO" ||
      selectedKpi.measurementUnit?.toLowerCase() === "percentage";
    const isAvg =
      selectedKpi.quarterlyAggregationMethod === "AVERAGE" ||
      (!selectedKpi.quarterlyAggregationMethod && isRate);
    if (selectedKpi.quarterPlans && selectedKpi.quarterPlans.length > 0) {
      const applicable = selectedKpi.quarterPlans.filter(
        (q: any) => q.isApplicable !== false,
      );
      const source = applicable.length > 0 ? applicable : selectedKpi.quarterPlans;
      const sum = source.reduce((acc: number, q: any) => {
        return acc + (Number(q.effectiveTarget) || 0);
      }, 0);
      if (sum > 0) return isAvg ? sum / source.length : sum;
    }
    return isAvg ? liveQuarterTarget : liveQuarterTarget * 4;
  }, [selectedKpi, liveQuarterTarget]);

  // Live entered achieved value (null when input is empty so rate averages stay at baseline)
  const liveEnteredValue = useMemo<number | null>(() => {
    if (isFormulaKpi) {
      if (formulaRatioPreview?.calculatedRate != null) {
        return formulaRatioPreview.calculatedRate;
      }
      return null;
    }
    if (isBasisDrivenKpi) {
      if (resultPreview.rateExact) {
        const parsed = parseFloat(resultPreview.rateExact);
        if (!isNaN(parsed)) return parsed;
      }
      if (kpiActualNumeratorExact.trim() !== "") {
        const parsed = parseFloat(kpiActualNumeratorExact);
        if (!isNaN(parsed)) return parsed;
      }
      return null;
    }
    if (kpiAchievedValue.trim() !== "") {
      const parsed = parseFloat(kpiAchievedValue);
      if (!isNaN(parsed)) return parsed;
    }
    if (kpiActualNumeratorExact.trim() !== "") {
      const parsed = parseFloat(kpiActualNumeratorExact);
      if (!isNaN(parsed)) return parsed;
    }
    return null;
  }, [
    isFormulaKpi,
    formulaRatioPreview,
    isBasisDrivenKpi,
    resultPreview,
    kpiActualNumeratorExact,
    kpiAchievedValue,
  ]);

  const formulaCombinedQuarterPreview = useMemo(() => {
    if (!boundFormula || !isFormulaKpi) return null;
    return evaluateLogbookFormulaPreview({
      formula: boundFormula,
      metricValues: effectiveMetricObservationValues,
      resolvedQuarterDenominator,
      approvedQuarterEntries,
    });
  }, [
    boundFormula,
    isFormulaKpi,
    effectiveMetricObservationValues,
    resolvedQuarterDenominator,
    approvedQuarterEntries,
  ]);

  const liveImpact = useMemo(() => {
    const parsedNumerator =
      kpiActualNumeratorExact.trim() !== ""
        ? parseFloat(kpiActualNumeratorExact)
        : NaN;
    const parsedBasis =
      resolvedBasisExact != null && resolvedBasisExact !== ""
        ? parseFloat(resolvedBasisExact)
        : NaN;
    return computeLiveKpiImpact({
      kpi: selectedKpi as any,
      activeQuarterPlan,
      quarterNumber: currentQuarterNumber,
      quarterTarget: liveQuarterTarget,
      annualTarget: liveAnnualTarget,
      approvedQuarterEntries,
      enteredValue: liveEnteredValue,
      enteredNumerator: Number.isFinite(parsedNumerator) ? parsedNumerator : null,
      isBasisDriven: isBasisDrivenKpi,
      isFormulaKpi,
      resolvedBasis: Number.isFinite(parsedBasis) ? parsedBasis : null,
      isRateInputMode: kpiResultInputMode === "RATE_AND_BASIS",
      projectedDirectOverride:
        formulaCombinedQuarterPreview?.combinedQuarterRate ?? null,
    });
  }, [
    selectedKpi,
    activeQuarterPlan,
    currentQuarterNumber,
    liveQuarterTarget,
    liveAnnualTarget,
    approvedQuarterEntries,
    liveEnteredValue,
    kpiActualNumeratorExact,
    resolvedBasisExact,
    isBasisDrivenKpi,
    isFormulaKpi,
    kpiResultInputMode,
    formulaCombinedQuarterPreview,
  ]);

  const [dateOpen, setDateOpen] = useState(false);
  const [timeOpen, setTimeOpen] = useState(false);

  function resetForm() {
    const newToday = new Date();
    setEntryDate(newToday);
    setEntryTime({ hour: "09", minute: "00", period: "AM" });
    setActivity("");
    setDescription("");
    setOutcome("");
    setAttachment(null);
    setLinkedKpiId("");
    setKpiAchievedValue("");
    setKpiResultInputMode("NUMERATOR");
    setKpiActualNumeratorExact("");
    setKpiActualRateExact("");
    setKpiActualBasisExact("");
    setKpiTargetValue("");
    setContributionUnit("");
    setMetricObservationValues({});
  }

  // Populate form when editing
  useEffect(() => {
    if (editingEntry && open) {
      const entryDateTime = new Date(editingEntry.entryDate);
      // Dialog form state intentionally mirrors the entry selected for editing.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setEntryDate(entryDateTime);
      setEntryTime({
        hour:
          entryDateTime.getHours() > 12
            ? String(entryDateTime.getHours() - 12).padStart(2, "0")
            : String(entryDateTime.getHours() || 12).padStart(2, "0"),
        minute: String(entryDateTime.getMinutes()).padStart(2, "0"),
        period: entryDateTime.getHours() >= 12 ? "PM" : "AM",
      });
      setActivity(editingEntry.activity || "");
      setDescription(editingEntry.description || "");
      setOutcome(editingEntry.outcome || "");
      setLinkedKpiId(editingEntry.linkedKpiId || "");
      setKpiAchievedValue(
        !isLogbookFormulaCalculationType(
          editingEntry.linkedKpi?.calculationType,
        ) && editingEntry.kpiAchievedValue != null
          ? String(editingEntry.kpiAchievedValue)
          : "",
      );
      setKpiResultInputMode(editingEntry.kpiResultInputMode || "NUMERATOR");
      setKpiActualNumeratorExact(
        exactValueToDecimal(editingEntry.kpiActualNumeratorExact) ||
          (editingEntry.kpiAchievedValue != null
            ? String(editingEntry.kpiAchievedValue)
            : ""),
      );
      setKpiActualRateExact(
        exactValueToDecimal(editingEntry.kpiActualRateExact) || "",
      );
      setKpiActualBasisExact(
        exactValueToDecimal(editingEntry.kpiActualBasisExact) ||
          (editingEntry.kpiActualDenominator != null
            ? String(editingEntry.kpiActualDenominator)
            : ""),
      );
      setKpiTargetValue(
        editingEntry.kpiTargetValue != null
          ? String(editingEntry.kpiTargetValue)
          : "",
      );
      setContributionUnit(editingEntry.contributionUnit || "");
      setMetricObservationValues(
        Object.fromEntries(
          (editingEntry.metricObservations || []).map((observation) => [
            observation.metricDefinitionId,
            normalizeMetricObservationValue(String(observation.value)) ??
              String(observation.value),
          ]),
        ),
      );
    } else if (!open) {
      resetForm();
    }
  }, [editingEntry, open]);

  const buildDateTime = (date: Date, time: TimeValue): Date => {
    const dt = new Date(date);
    let hour = parseInt(time.hour);
    if (time.period === "PM" && hour !== 12) hour += 12;
    if (time.period === "AM" && hour === 12) hour = 0;
    dt.setHours(hour, parseInt(time.minute), 0, 0);
    return dt;
  };

  const handleKpiChange = (value: string) => {
    const nextKpiId = value === "none" ? "" : value;
    setLinkedKpiId(nextKpiId);
    setMetricObservationValues({});
    setKpiResultInputMode("NUMERATOR");
    setKpiActualNumeratorExact("");
    setKpiActualRateExact("");
    setKpiActualBasisExact("");

    const selectedKpi = availableKpis.find(
      (kpi) => kpi.kpiId === nextKpiId,
    );
    if (isLogbookFormulaCalculationType(selectedKpi?.calculationType)) {
      setKpiAchievedValue("");
    }
    if (selectedKpi) {
      const qPlan = (selectedKpi as any)?.quarterPlans?.find(
        (q: any) => q.quarterNumber === currentQuarterNumber,
      );
      const qTarget = resolveQuarterTargetNumber(
        selectedKpi as any,
        qPlan,
        currentQuarterNumber,
      );
      setKpiTargetValue(String(qTarget));
    } else if (!nextKpiId) {
      setKpiTargetValue("");
      setKpiAchievedValue("");
      setContributionUnit("");
    }
  };

  const handleSubmit = async () => {
    if (!activity || !entryDate) {
      toast.error("Please fill in all required fields");
      return;
    }

    if (
      !currentUser?.organizationId ||
      (!editingEntry && !selectedPeriod?.strategicPeriodId)
    ) {
      toast.error(
        "Please select a strategic period before adding a logbook entry",
      );
      return;
    }

    if (isRetiredKpi) {
      toast.error(
        `This KPI was retired for Quarter ${currentQuarterNumber} due to role promotion/transfer. Quota was rebalanced to the department holding pool. Please log achievements under your active role KPIs.`,
      );
      return;
    }

    const achieved =
      !isFormulaKpi && !isBasisDrivenKpi && kpiAchievedValue
        ? Number(kpiAchievedValue)
        : null;
    const parsedTargetInput =
      kpiTargetValue.trim() !== "" ? Number(kpiTargetValue) : null;
    const target = selectedKpi
      ? liveQuarterTarget
      : parsedTargetInput !== null && Number.isFinite(parsedTargetInput)
        ? parsedTargetInput
        : null;
    const basisAvailable =
      actualBasisSource === "ENTER_ACTUAL_BASIS"
        ? Number(kpiActualBasisExact) > 0
        : Boolean(resultEntryContext?.basisAvailable);

    if (
      linkedKpiId &&
      !isFormulaKpi &&
      !isBasisDrivenKpi &&
      (achieved == null || Number.isNaN(achieved))
    ) {
      toast.error("Please enter the KPI achieved value");
      return;
    }
    if (
      isBasisDrivenKpi &&
      !isKpiResultEntryValid({
        inputMode: kpiResultInputMode,
        numeratorExact: kpiActualNumeratorExact,
        rateExact: kpiActualRateExact,
        resolvedBasisExact,
        basisAvailable,
      })
    ) {
      toast.error(
        resultEntryContext?.message ||
          (actualBasisSource === "LINKED_KPI_ACTUAL"
            ? "The linked KPI actual is not approved or available yet"
            : `Enter a valid ${selectedKpi?.denominatorLabel || "denominator"}`),
      );
      return;
    }
    if (isFormulaKpi) {
      if (formulaLoading || !boundFormula) {
        toast.error("The quarter-bound KPI formula is still loading or unavailable");
        return;
      }
      const invalidSource = metricSources.find((source) => {
        const value =
          effectiveMetricObservationValues[source.metricDefinitionId] ?? "";
        return normalizeMetricObservationValue(value) === null;
      });
      if (invalidSource) {
        toast.error(
          `Enter an exact decimal value for ${invalidSource.metricDefinition?.name || invalidSource.label}`,
        );
        return;
      }
    }

    try {
      // Evidence is stored in the corporate Google Drive and is permanent once
      // the logbook is submitted. Links are no longer accepted.
      let newEvidenceItems: Array<Record<string, unknown>> | undefined;
      if (attachment) {
        if (!linkedKpiId) {
          toast.error("Select a KPI before attaching evidence.");
          return;
        }
        // Reuse a completed upload if saving failed, so a retry does not hit
        // the "file name already exists" rule for the same file.
        const cached = uploadedAttachmentRef.current;
        const uploaded =
          cached && cached.file === attachment && cached.kpiId === linkedKpiId
            ? cached.upload
            : await uploadLogbookEvidence(attachment, linkedKpiId);
        uploadedAttachmentRef.current = {
          file: attachment,
          kpiId: linkedKpiId,
          upload: uploaded,
        };
        newEvidenceItems = [
          ...(editingEntry?.evidenceItems ?? []).map((evidence) => ({
            type: evidence.type,
            value: evidence.value,
            name: evidence.name ?? undefined,
            mimeType: evidence.mimeType ?? undefined,
            size: evidence.size ?? undefined,
          })),
          {
            type: attachment.type.startsWith("image/") ? "IMAGE" : "FILE",
            value: uploaded.url,
            name: uploaded.name,
            mimeType: uploaded.mimeType ?? undefined,
            size: uploaded.size,
          },
        ];
      }

      const entryData: Record<string, unknown> = {
        organizationId: currentUser.organizationId,
        ...getLogbookPeriodFields(
          Boolean(editingEntry),
          selectedPeriod?.strategicPeriodId,
        ),
        activityDescription: activity.trim(),
        evidenceDescription: description.trim() || null,
        decisionsMade: outcome.trim() || null,
        entryDate: buildDateTime(entryDate, entryTime).toISOString(),
        ...(newEvidenceItems ? { evidenceItems: newEvidenceItems } : {}),
        linkedKpiId: linkedKpiId || null,
        kpiTargetValue: target,
        contributionUnit: contributionUnit.trim() || null,
        metricObservations: isFormulaKpi
          ? metricSources.map((source) => {
              const isDenominator =
                source.side === "DENOMINATOR" ||
                (selectedKpi?.calculationType === "RATIO_FORMULA" &&
                  source.position === 2);
              const val =
                isDenominator && resolvedQuarterDenominator
                  ? resolvedQuarterDenominator
                  : (effectiveMetricObservationValues[source.metricDefinitionId] ??
                    "");
              return {
                metricDefinitionId: source.metricDefinitionId,
                value: normalizeMetricObservationValue(val)!,
                observedAt: format(entryDate, "yyyy-MM-dd"),
              };
            })
          : [],
      };

      if (!isFormulaKpi) {
        const resultForProgress = isBasisDrivenKpi
          ? Number(resultPreview.rateExact)
          : achieved;
        entryData.kpiAchievedValue = isBasisDrivenKpi
          ? Number(resultPreview.numeratorExact)
          : achieved;
        // Only user-entered bases belong in the mutation. Approved and linked
        // bases are authoritative server values and are resolved again when
        // the entry is saved.
        entryData.kpiActualDenominator =
          isBasisDrivenKpi && actualBasisSource === "ENTER_ACTUAL_BASIS"
            ? Number(kpiActualBasisExact)
            : null;
        entryData.kpiResultInputMode = isBasisDrivenKpi
          ? kpiResultInputMode
          : null;

        // For ratio formula KPIs, send numerator and denominator
        if (
          selectedKpi?.calculationType === "RATIO_FORMULA" &&
          !isBasisDrivenKpi
        ) {
          entryData.kpiActualNumeratorExact = kpiActualNumeratorExact || null;
          entryData.kpiActualDenominatorExact =
            kpiActualDenominatorExact || null;
        } else if (isBasisDrivenKpi) {
          // For basis-driven KPIs
          entryData.kpiActualNumeratorExact =
            kpiResultInputMode === "NUMERATOR"
              ? kpiActualNumeratorExact
              : null;
        }

        entryData.kpiActualRateExact = isBasisDrivenKpi
          ? kpiResultInputMode === "RATE_AND_BASIS"
            ? kpiActualRateExact
            : null
          : null;
        entryData.kpiActualBasisExact =
          isBasisDrivenKpi && actualBasisSource === "ENTER_ACTUAL_BASIS"
            ? kpiActualBasisExact
            : null;
        entryData.kpiCompletionPercent =
          resultForProgress != null &&
          Number.isFinite(resultForProgress) &&
          target &&
          target > 0
            ? Number(((resultForProgress / target) * 100).toFixed(2))
            : null;
      }

      if (editingEntry) {
        // Update existing entry
        await updateEntryMutation({
          variables: {
            input: {
              logbookEntryId: editingEntry.id,
              ...entryData,
            },
          },
        });
        toast.success("Logbook entry updated successfully");
      } else {
        // Create new entry
        await createEntryMutation({
          variables: {
            input: entryData,
          },
        });
        toast.success("Logbook entry created successfully");
      }

      onSuccess();
      resetForm();
    } catch (error: unknown) {
      console.error("Logbook entry operation error:", error);
      toast.error(
        error instanceof Error
          ? error.message
          : `Failed to ${editingEntry ? "update" : "create"} entry`,
      );
    }
  };



  const isRejectedEntry =
    Boolean(editingEntry) &&
    (String(editingEntry?.status || "").toUpperCase() === "REJECTED" ||
      Boolean(editingEntry?.rejectionReason));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl p-0 gap-0">
        <DialogHeader className="px-6 pt-6 pb-4 border-b border-gray-200 dark:border-gray-700">
          <DialogTitle className="text-xl font-semibold">
            {editingEntry
              ? isRejectedEntry
                ? "Revise Rejected Logbook Entry"
                : "Edit Logbook Entry"
              : "Add Logbook Entry"}
          </DialogTitle>
        </DialogHeader>

        <div className="overflow-y-auto max-h-[70vh] px-6 py-6">
          <div className="space-y-5">
            {/* Rejection notice for rejected entries */}
            {isRejectedEntry && editingEntry?.rejectionReason && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-4 dark:border-red-900/50 dark:bg-red-950/20">
                <p className="text-xs font-semibold text-red-800 dark:text-red-300">
                  Rejection Reason from Approver:
                </p>
                <p className="mt-1 text-sm text-red-700 dark:text-red-400">
                  {editingEntry.rejectionReason}
                </p>
                <p className="mt-2 text-xs text-red-600 dark:text-red-400">
                  Task metadata (Date, Activity, and Linked KPI) is locked. You can only update your achievement value, outcome notes, and revised evidence below.
                </p>
              </div>
            )}
            {/* Entry Date & Time */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                  Entry Date & Time <span className="text-red-500">*</span>
                </Label>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
                  <span>Q{currentQuarterNumber}</span>
                  <span className="text-indigo-400 dark:text-indigo-500">·</span>
                  <span>
                    {getFiscalQuarterRangeLabel(
                      (currentQuarterNumber >= 1 && currentQuarterNumber <= 4
                        ? currentQuarterNumber
                        : 1) as FiscalQuarterNumber,
                    )}
                  </span>
                </span>
              </div>
              <div className="flex gap-2">
                {/* modal: inside a modal Dialog the portalled popover otherwise inherits pointer-events:none, so mouse clicks fall through to the form beneath (keyboard still works). */}
                <Popover modal open={isRejectedEntry ? false : dateOpen} onOpenChange={(o) => !isRejectedEntry && setDateOpen(o)}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      disabled={isRejectedEntry}
                      className={cn(
                        "flex-1 h-10 justify-start text-sm font-normal",
                        isRejectedEntry && "bg-gray-100 dark:bg-gray-800 text-gray-500 cursor-not-allowed opacity-80"
                      )}
                    >
                      <CalendarIcon className="mr-2 h-4 w-4 text-gray-500 shrink-0" />
                      <span className="truncate">
                        {format(entryDate, "MMM d, yyyy")}
                      </span>
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    className="w-auto p-0"
                    align="start"
                    style={{ zIndex: 99999 }}
                  >
                    <Calendar
                      mode="single"
                      selected={entryDate}
                      onSelect={(d) => {
                        if (d) {
                          setEntryDate(d);
                          setDateOpen(false);
                        }
                      }}
                      disabled={(d) =>
                        d > new Date() || d < new Date("1900-01-01")
                      }
                    />
                  </PopoverContent>
                </Popover>

                <Popover modal open={isRejectedEntry ? false : timeOpen} onOpenChange={(o) => !isRejectedEntry && setTimeOpen(o)}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      disabled={isRejectedEntry}
                      className={cn(
                        "w-32 h-10 justify-start text-sm font-normal shrink-0",
                        isRejectedEntry && "bg-gray-100 dark:bg-gray-800 text-gray-500 cursor-not-allowed opacity-80"
                      )}
                    >
                      <ClockIcon className="mr-1.5 h-4 w-4 text-gray-500 shrink-0" />
                      <span className="tabular-nums text-xs">
                        {entryTime.hour}:{entryTime.minute} {entryTime.period}
                      </span>
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    className="w-auto p-0"
                    align="start"
                    style={{ zIndex: 99999 }}
                  >
                    <TimePicker
                      value={entryTime}
                      onChange={setEntryTime}
                      onClose={() => setTimeOpen(false)}
                    />
                  </PopoverContent>
                </Popover>
              </div>
              {/* 1-click Fiscal Quarter Switcher */}
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[11px] font-medium text-muted-foreground mr-1">
                  Quarter:
                </span>
                {quarterOptions.map((q) => (
                  <button
                    key={q.quarterNumber}
                    type="button"
                    disabled={isRejectedEntry || !q.isSelectable}
                    onClick={() => {
                      setEntryDate(q.targetDate);
                      setDateOpen(false);
                    }}
                    title={
                      q.isSelectable
                        ? `Switch entry date to ${q.label} (${q.rangeLabel})`
                        : `${q.label} (${q.rangeLabel}) has not started yet`
                    }
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium transition-colors",
                      q.quarterNumber === currentQuarterNumber
                        ? "border-indigo-600 bg-indigo-600 text-white shadow-xs dark:border-indigo-500 dark:bg-indigo-500"
                        : q.isSelectable && !isRejectedEntry
                          ? "border-gray-200 bg-white text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800"
                          : "cursor-not-allowed border-gray-200 bg-gray-50 text-gray-400 opacity-60 dark:border-gray-800 dark:bg-gray-900/40 dark:text-gray-600",
                    )}
                  >
                    <span>{q.label}</span>
                    <span
                      className={cn(
                        "text-[10px]",
                        q.quarterNumber === currentQuarterNumber
                          ? "text-indigo-100"
                          : "text-muted-foreground",
                      )}
                    >
                      {q.rangeLabel}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Activity */}
            <div className="space-y-2">
              <Label
                htmlFor="activity"
                className="text-sm font-medium text-gray-700 dark:text-gray-300"
              >
                Activity <span className="text-red-500">*</span>
              </Label>
              <Input
                id="activity"
                placeholder="Enter activity title..."
                value={activity}
                onChange={(e) => setActivity(e.target.value)}
                disabled={isRejectedEntry}
                className={cn(
                  "h-10 text-sm",
                  isRejectedEntry && "bg-gray-100 dark:bg-gray-800 text-gray-500 cursor-not-allowed opacity-80"
                )}
              />
            </div>

            {/* Description */}
            <div className="space-y-2">
              <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                Description
              </Label>
              <Textarea
                placeholder="Describe what you did..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={isRejectedEntry}
                className={cn(
                  "min-h-[100px] text-sm resize-none",
                  isRejectedEntry && "bg-gray-100 dark:bg-gray-800 text-gray-500 cursor-not-allowed opacity-80"
                )}
              />
            </div>

            {/* Outcome */}
            <div className="space-y-2">
              <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                Outcome/Result
              </Label>
              <Textarea
                placeholder="What was the outcome or result..."
                value={outcome}
                onChange={(e) => setOutcome(e.target.value)}
                className="min-h-[100px] text-sm resize-none"
              />
            </div>

            {/* KPI Achievement */}
            <div className="space-y-3 rounded-lg border border-gray-200 p-4 dark:border-gray-700">
              <div>
                <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                  KPI Achievement (Optional)
                </Label>
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  Link this entry to a KPI so approved achievements count toward
                  KPI scorecards.
                </p>
              </div>

              <Select
                value={linkedKpiId || "none"}
                onValueChange={handleKpiChange}
                disabled={isRejectedEntry}
              >
                <SelectTrigger
                  className={cn(
                    "h-10 text-sm",
                    isRejectedEntry && "bg-gray-100 dark:bg-gray-800 text-gray-500 cursor-not-allowed opacity-80"
                  )}
                >
                  <SelectValue placeholder={kpisLoading ? "Loading your KPIs..." : "Select KPI"} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No KPI linked</SelectItem>
                  {kpisLoading && <SelectItem value="loading-kpis" disabled>Loading your KPIs...</SelectItem>}
                  {kpisError && <SelectItem value="error-kpis" disabled>Could not load your KPIs. Close and reopen to retry.</SelectItem>}
                  {linkedKpiId && !availableKpis.some((kpi) => kpi.kpiId === linkedKpiId) && (
                    <SelectItem value={linkedKpiId} disabled>
                      {editingEntry?.linkedKpi?.name || "Previously linked KPI"} · existing link
                    </SelectItem>
                  )}
                  {!kpisLoading && !kpisError && availableKpis.length === 0 && <SelectItem value="empty-kpis" disabled>No eligible KPIs assigned for this period</SelectItem>}
                  {availableKpis.map((kpi) => {
                    const mode = kpi.kpiMode || "AGGREGATED";
                    const suffix =
                      mode === "HYBRID"
                        ? ` · HYBRID ${Number(kpi.managerRetentionPercent || 0).toFixed(0)}% manager`
                        : mode === "DIRECT"
                          ? " · DIRECT"
                          : "";

                    return (
                      <SelectItem key={kpi.kpiId} value={kpi.kpiId}>
                        {linkedKpiLabel(kpi, availableKpis)}
                        {suffix}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>

              {/* Live KPI Target, Remaining Quota & Impact Preview Card */}
              {linkedKpiId && selectedKpi && (
                <KpiLiveImpactCard
                  kpiName={selectedKpi.name}
                  quarterNumber={currentQuarterNumber}
                  quarterTarget={liveQuarterTarget}
                  annualTarget={liveAnnualTarget}
                  quarterTargets={quarterTargetSchedule}
                  impact={liveImpact}
                  unitType={selectedKpi.unitType}
                  measurementUnit={selectedKpi.measurementUnit}
                />
              )}

              {linkedKpiId && isRetiredKpi && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
                  <span>
                    <strong>Retired Role KPI:</strong> Target for Quarter {currentQuarterNumber} was rebalanced to the department holding pool upon role promotion/transfer. New entries cannot be logged against this retired KPI.
                  </span>
                </div>
              )}

              {linkedKpiId && isFormulaKpi ? (
                <div className="space-y-4 rounded-md border border-indigo-200 bg-indigo-50/50 p-4">
                  <div>
                    <p className="text-sm font-medium text-indigo-950">
                      {selectedKpi?.calculationType === "WEIGHTED_INDEX"
                        ? "Weighted-index components"
                        : "Exact formula observations"}
                    </p>
                    <p className="mt-1 text-xs text-indigo-700">
                      Metric sources accept exact decimal observations. KPI
                      sources are resolved automatically after approval, and no
                      scalar achieved value is submitted for this formula KPI.
                    </p>
                  </div>
                  {formulaLoading ? (
                    <p className="text-sm text-gray-500">Loading formula…</p>
                  ) : boundFormula ? (
                    <div className="space-y-3">
                      {formulaSources.map((source) => {
                        const isDenominator =
                          source.side === "DENOMINATOR" ||
                          (!boundFormula?.expressionTerms?.length &&
                            selectedKpi?.calculationType === "RATIO_FORMULA" &&
                            source.position === 2);
                        const isLockedMetricFormulaDenominator = Boolean(
                          source.sourceType === "METRIC" &&
                            lockedFormulaDenominatorMetricId &&
                            lockedFormulaDenominatorExact &&
                            source.metricDefinitionId ===
                              lockedFormulaDenominatorMetricId,
                        );
                        const isLockedDenominator =
                          Boolean(isDenominator && resolvedQuarterDenominator) ||
                          isLockedMetricFormulaDenominator;
                        const lockedDisplayValue = isLockedMetricFormulaDenominator
                          ? lockedFormulaDenominatorExact ?? ""
                          : resolvedQuarterDenominator ?? "";

                        return (
                          <div
                            key={source.key}
                            className="space-y-3 rounded border bg-white px-3 py-3"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-2">
                                  <p className="text-xs font-medium text-indigo-800">
                                    {source.label}
                                  </p>
                                  {isLockedDenominator && (
                                    <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">
                                      Locked
                                    </span>
                                  )}
                                </div>
                                <p className="text-sm font-medium text-gray-900">
                                  {logbookFormulaSourceName(source)}
                                </p>
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {source.factorExact !== undefined && (
                                  <span className="rounded bg-indigo-100 px-2 py-1 font-mono text-xs text-indigo-900">
                                    Factor: {source.factorExact}
                                  </span>
                                )}
                                {source.weight !== undefined && (
                                  <span className="rounded bg-indigo-100 px-2 py-1 font-mono text-xs text-indigo-900">
                                    Weight: {source.weight}%
                                  </span>
                                )}
                              </div>
                            </div>

                            {source.sourceType === "METRIC" ? (
                              <div className="space-y-2">
                                <Label className="text-xs text-gray-700">
                                  Observed metric value
                                </Label>
                                <FormattedNumberInput
                                  autoComplete="off"
                                  value={
                                    isLockedDenominator
                                      ? lockedDisplayValue
                                      : (effectiveMetricObservationValues[
                                          source.metricDefinitionId
                                        ] || "")
                                  }
                                  onValueChange={(value) => {
                                    if (isLockedDenominator) return;
                                    setMetricObservationValues((current) => ({
                                      ...current,
                                      [source.metricDefinitionId]: value,
                                    }));
                                  }}
                                  disabled={isLockedDenominator}
                                  currency={
                                    source.metricDefinition?.unitType === "CURRENCY"
                                  }
                                  placeholder={isLockedDenominator ? lockedDisplayValue : "Exact decimal value"}
                                  className={cn(
                                    "h-10 font-mono text-sm",
                                    isLockedDenominator
                                      ? "cursor-not-allowed bg-slate-50 text-slate-700 border-slate-200"
                                      : "bg-white",
                                  )}
                                />
                                {isLockedDenominator ? (
                                  <div className="space-y-1">
                                    <div className="flex items-center gap-1.5 rounded bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700 border border-blue-200">
                                      <span className="inline-block h-2 w-2 rounded-full bg-blue-600" />
                                      Locked:{" "}
                                      {isLockedMetricFormulaDenominator
                                        ? `Cascaded quarterly denominator locked: ${lockedDisplayValue} (${logbookFormulaSourceName(source)}).`
                                        : `Approved quarterly quota locked: ${lockedDisplayValue} ${selectedKpi?.basisUnitType || selectedKpi?.denominatorLabel || "deliverables"}.`}
                                    </div>
                                    <p className="text-[11px] text-gray-500">
                                      {isLockedMetricFormulaDenominator
                                        ? "Uses the cascaded quarterly denominator from this KPI's formula plan and sums across entries."
                                        : "Users can no longer enter arbitrary denominator numbers that skew quarterly rates."}
                                    </p>
                                  </div>
                                ) : (
                                  <p className="text-[11px] text-gray-500">
                                    {source.metricDefinition?.code}
                                    {source.metricDefinition?.unitType
                                      ? ` · ${source.metricDefinition.unitType}`
                                      : ""}
                                  </p>
                                )}
                              </div>
                            ) : source.sourceType === "KPI" ? (
                              <div className="rounded border border-dashed bg-gray-50 px-3 py-2 text-xs text-gray-600">
                                Automatically resolved from the approved source KPI
                                result. Read-only; no observation is required.
                              </div>
                            ) : (
                              <div className="rounded border border-dashed bg-gray-50 px-3 py-2 text-xs text-gray-600">
                                Exact constant {source.constantValueExact} is preview-only;
                                no observation is submitted.
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-sm text-red-600">
                      No formula definition is bound to this KPI quarter.
                    </p>
                  )}
                </div>
              ) : linkedKpiId ? (
                <div className="space-y-4">
                  {/* Formula Configuration Card - Show guidance for all KPI types */}
                  {selectedKpi?.calculationType && (
                    <FormulaConfigurationCard
                      calculationType={selectedKpi.calculationType}
                      formula={boundFormula}
                      unitType={selectedKpi.unitType || undefined}
                      measurementUnit={selectedKpi.measurementUnit || undefined}
                      numeratorLabel={selectedKpi.numeratorLabel || undefined}
                      denominatorLabel={selectedKpi.denominatorLabel || undefined}
                    />
                  )}

                  {/* Conditional Input Sections based on Calculation Type */}
                  {isBasisDrivenKpi ? (
                    // Existing basis-driven KPI fields
                    <KpiResultEntryFields
                      unitType={(selectedKpi?.unitType || "PERCENT") as KpiUnitType}
                      inputMode={kpiResultInputMode}
                      onInputModeChange={setKpiResultInputMode}
                      numeratorExact={kpiActualNumeratorExact}
                      onNumeratorExactChange={setKpiActualNumeratorExact}
                      rateExact={kpiActualRateExact}
                      onRateExactChange={setKpiActualRateExact}
                      actualBasisExact={kpiActualBasisExact}
                      onActualBasisExactChange={setKpiActualBasisExact}
                      context={resultEntryContext}
                      contextLoading={resultContextLoading}
                      fallbackActualBasisSource={selectedKpi?.actualBasisSource}
                      fallbackNumeratorLabel={selectedKpi?.numeratorLabel}
                      fallbackDenominatorLabel={selectedKpi?.denominatorLabel}
                      fallbackBasisUnitType={selectedKpi?.basisUnitType}
                    />
                  ) : selectedKpi?.calculationType === "RATIO_FORMULA" ? (
                    // Ratio Formula: Numerator/Denominator input
                    <RatioFormulaInputSection
                      numeratorValue={kpiActualNumeratorExact || ""}
                      denominatorValue={kpiActualDenominatorExact || ""}
                      numeratorLabel={selectedKpi?.numeratorLabel || undefined}
                      denominatorLabel={selectedKpi?.denominatorLabel || undefined}
                      onNumeratorChange={(value) => {
                        setKpiActualNumeratorExact(value);
                        // Auto-calculate achieved value when both are provided
                        const num = parseFloat(value);
                        const den = parseFloat(kpiActualDenominatorExact || "0");
                        if (!isNaN(num) && !isNaN(den) && den !== 0) {
                          const multiplier = boundFormula?.multiplier || 100;
                          const result = (num / den) * multiplier;
                          setKpiAchievedValue(result.toFixed(2));
                        }
                      }}
                      onDenominatorChange={(value) => {
                        setKpiActualDenominatorExact(value);
                        // Auto-calculate achieved value when both are provided
                        const num = parseFloat(kpiActualNumeratorExact || "0");
                        const den = parseFloat(value);
                        if (!isNaN(num) && !isNaN(den) && den !== 0) {
                          const multiplier = boundFormula?.multiplier || 100;
                          const result = (num / den) * multiplier;
                          setKpiAchievedValue(result.toFixed(2));
                        }
                      }}
                      multiplier={boundFormula?.multiplier}
                      unitType={selectedKpi?.unitType || undefined}
                      targetValue={resolvedSectionTarget}
                      readOnlyDenominator={Boolean(resolvedQuarterDenominator)}
                      approvedQuotaMessage={
                        resolvedQuarterDenominator
                          ? "Approved quarterly quota locked: " +
                            resolvedQuarterDenominator +
                            " " +
                            (selectedKpi?.basisUnitType ||
                              selectedKpi?.denominatorLabel ||
                              "deliverables")
                          : undefined
                      }
                    />
                  ) : selectedKpi?.calculationType === "MANUAL_VALUE" ? (
                    // Direct Value Entry
                    <DirectValueInputSection
                      value={kpiAchievedValue}
                      onChange={setKpiAchievedValue}
                      targetValue={resolvedSectionTarget}
                      quarterNumber={currentQuarterNumber}
                      annualTargetValue={liveAnnualTarget}
                      unitType={selectedKpi?.unitType || undefined}
                      measurementUnit={selectedKpi?.measurementUnit || undefined}
                      label="Achievement Value"
                    />
                  ) : (
                    // Fallback to old grid layout for other types
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="space-y-2">
                        <Label className="text-xs text-gray-600 dark:text-gray-400">
                          Achieved Value
                        </Label>
                        <FormattedNumberInput
                          step="any"
                          min="0"
                          value={kpiAchievedValue}
                          onValueChange={setKpiAchievedValue}
                          currency={selectedKpi?.unitType === "CURRENCY"}
                          placeholder="0"
                          className="h-10 text-sm"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label className="text-xs text-gray-600 dark:text-gray-400">
                          Target Value
                        </Label>
                        <Input
                          type="number"
                          step="any"
                          min="0"
                          value={kpiTargetValue}
                          onChange={(e) => setKpiTargetValue(e.target.value)}
                          placeholder="Target"
                          className="h-10 text-sm"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label className="text-xs text-gray-600 dark:text-gray-400">
                          Unit
                        </Label>
                        <Input
                          value={contributionUnit}
                          onChange={(e) => setContributionUnit(e.target.value)}
                          placeholder="%, ETB, tasks..."
                          className="h-10 text-sm"
                        />
                      </div>
                    </div>
                  )}
                </div>
              ) : null}
            </div>

            {/* Attachment */}
            <div className="space-y-2">
              <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                Evidence file (Optional)
              </Label>
              <label
                htmlFor="file-upload-logbook"
                className={cn(
                  "flex flex-col items-center justify-center gap-2 p-4 rounded-lg cursor-pointer transition-colors",
                  "border-2 border-dashed border-gray-300 dark:border-gray-600",
                  "hover:border-[#3838EC] hover:bg-blue-50/30 dark:hover:bg-blue-950/10",
                )}
              >
                <input
                  id="file-upload-logbook"
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.[0]) setAttachment(e.target.files[0]);
                  }}
                />
                <div className="w-10 h-10 rounded-full bg-gray-100 dark:bg-gray-700 flex items-center justify-center">
                  <UploadIcon className="w-5 h-5 text-gray-400" />
                </div>
                <span className="text-xs text-gray-500 dark:text-gray-400">
                  Click or drag here to upload. Stored permanently in Google Drive; cannot be removed after submission.
                </span>
              </label>
              {attachment && (
                <div className="flex items-center gap-2 bg-gray-50 dark:bg-gray-800 px-3 py-2 rounded-md border border-gray-200 dark:border-gray-700">
                  <span className="text-xs text-gray-600 dark:text-gray-400 truncate flex-1">
                    {attachment.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => setAttachment(null)}
                    className="text-red-400 hover:text-red-600 shrink-0"
                  >
                    <XIcon className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-col-reverse sm:flex-row justify-end gap-3 px-6 py-4 border-t border-gray-200 dark:border-gray-700">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={mutationLoading}
            className="sm:w-auto"
          >
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={mutationLoading || isRetiredKpi}
            className="sm:w-auto bg-[#3838EC] hover:bg-[#2d2dbd] text-white"
          >
            {mutationLoading
              ? editingEntry
                ? isRejectedEntry
                  ? "Resubmitting..."
                  : "Saving..."
                : "Adding..."
              : editingEntry
                ? isRejectedEntry
                  ? "Update & Resubmit"
                  : "Save Changes"
                : "Add Entry"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
