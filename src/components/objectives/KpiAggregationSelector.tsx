"use client";

import { useId } from "react";
import { AlertCircle, Calculator } from "lucide-react";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  allowsScoreAverage,
  getCarryForwardRestriction,
  isAggregationMethodAllowed,
  isComponentRatioKpi,
} from "@/lib/objectives/kpiAggregationOptions";
import { isRateTargetUnit } from "@/utils/hybrid-targets";
import type {
  KpiAggregationMethod,
  KpiAggregationWeightSource,
  KpiCarryPolicy,
  KpiCalculationBasisSource,
  KpiCalculationType,
  KpiQuarterlyAggregationMethod,
  KpiUnitType,
} from "@/types/graphql";

interface KpiAggregationSelectorProps {
  method: KpiAggregationMethod;
  onMethodChange: (value: KpiAggregationMethod) => void;
  basisKpiId?: string;
  onBasisChange: (value: string) => void;
  weightSource: KpiAggregationWeightSource;
  onWeightSourceChange: (value: KpiAggregationWeightSource) => void;
  carryPolicy: KpiCarryPolicy;
  onCarryPolicyChange: (value: KpiCarryPolicy) => void;
  unitType?: KpiUnitType;
  quarterlyAggregationMethod?: KpiQuarterlyAggregationMethod;
  calculationBasisSource?: KpiCalculationBasisSource;
  calculationType?: KpiCalculationType;
  kpiMode?: string;
  candidateKpis: Array<{
    kpiId: string;
    name: string;
    unitType?: KpiUnitType | null;
  }>;
  currentKpiId?: string;
  disabled?: boolean;
}

const additiveUnits = new Set<KpiUnitType>([
  "NUMBER",
  "CURRENCY",
  "COUNT",
  "HOUR",
]);

export function KpiAggregationSelector({
  method,
  onMethodChange,
  basisKpiId,
  onBasisChange,
  weightSource,
  onWeightSourceChange,
  carryPolicy,
  onCarryPolicyChange,
  unitType,
  quarterlyAggregationMethod,
  calculationBasisSource = "NONE",
  calculationType,
  kpiMode = "AGGREGATED",
  candidateKpis,
  currentKpiId,
  disabled = false,
}: KpiAggregationSelectorProps) {
  const percentageCompatible = unitType === "PERCENT" || unitType === "RATIO";
  const formulaRatio = calculationType === "RATIO_FORMULA";
  const scoreAverageAllowed =
    kpiMode === "AGGREGATED" &&
    !formulaRatio &&
    allowsScoreAverage(unitType, calculationBasisSource);
  const componentRatio =
    formulaRatio || isComponentRatioKpi(unitType, calculationBasisSource);
  const weighted = method === "DENOMINATOR_WEIGHTED_AVERAGE";
  const carryConfig = { unitType, quarterlyAggregationMethod, method, calculationBasisSource, calculationType };
  const carryRestriction = getCarryForwardRestriction(carryConfig);
  const carryDescription = disabled
    ? "Quarter carry-forward is locked for this approved KPI."
    : carryRestriction;
  const carryDescriptionId = useId();
  const carryTriggerId = useId();
  const showRateAverage = percentageCompatible && isRateTargetUnit({ ...carryConfig, aggregationMethod: "SUM" });
  const directBasis = calculationBasisSource === "DIRECT_VALUE";
  const linkedBasis = calculationBasisSource === "LINKED_KPI";
  const needsStandaloneBasis =
    weighted && !directBasis && !linkedBasis && !formulaRatio;
  const weightedMethodLabel =
    unitType === "RATIO"
      ? "Ratio component rollup"
      : "Percentage component rollup";
  const basisOptions = candidateKpis.filter(
    (candidate) =>
      candidate.kpiId !== currentKpiId &&
      candidate.unitType &&
      additiveUnits.has(candidate.unitType),
  );

  return (
    <section className="space-y-4 rounded-lg border border-slate-200 bg-slate-50/60 p-4">
      <div className="flex items-start gap-3">
        <Calculator className="mt-0.5 h-5 w-5 text-slate-600" />
        <div>
          <h3 className="font-semibold text-slate-900">Aggregation calculation</h3>
          <p className="text-sm text-slate-600">
            Configure how immediate child results contribute to this KPI. This is
            independent of Direct, Aggregated, or Hybrid performance mode.
          </p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label>Aggregation method</Label>
          <Select
            value={method}
            disabled={disabled || calculationBasisSource !== "NONE"}
            onValueChange={(value) => {
              const next = value as KpiAggregationMethod;
              onMethodChange(next);
              if (next === "DENOMINATOR_WEIGHTED_AVERAGE" || next === "SIMPLE_AVERAGE") {
                onCarryPolicyChange("NONE");
              }
              if (next !== "DENOMINATOR_WEIGHTED_AVERAGE" && calculationBasisSource === "NONE") {
                onBasisChange("");
              }
            }}
          >
            <SelectTrigger className="min-h-[44px] h-auto py-2 text-left">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                value="SUM"
                disabled={
                  !isAggregationMethodAllowed({
                    method: "SUM",
                    unitType,
                    calculationBasisSource,
                    calculationType,
                  })
                }
                className="py-2"
              >
                <div className="flex flex-col gap-0.5 text-left">
                  <span className="font-semibold text-xs sm:text-sm">{showRateAverage ? "Default percentage average" : "Sum child values"}</span>
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400">{showRateAverage ? "Average the child percentages" : "Add the child actuals"}</span>
                </div>
              </SelectItem>
              <SelectItem
                value="SIMPLE_AVERAGE"
                disabled={!scoreAverageAllowed}
                className="py-2"
              >
                <div className="flex flex-col gap-0.5 text-left">
                  <span className="font-semibold text-xs sm:text-sm">Score average</span>
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400">Equal weight given to each child score</span>
                </div>
              </SelectItem>
              <SelectItem
                value="DENOMINATOR_WEIGHTED_AVERAGE"
                disabled={!percentageCompatible}
                className="py-2"
              >
                <div className="flex flex-col gap-0.5 text-left">
                  <span className="font-semibold text-xs sm:text-sm">
                    {unitType === "RATIO" ? "Ratio components" : "Percentage components"}
                  </span>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400">
                    ∑ Numerator ÷ ∑ Denominator
                  </span>
                </div>
              </SelectItem>
            </SelectContent>
          </Select>
          {weighted && (
            <p className="text-xs text-slate-500">
              {formulaRatio
                ? "The approved formula supplies exact numerator and denominator components; no separate weighting-basis KPI is required."
                : directBasis
                  ? "Child numerators and direct denominator values roll up as exact formula components; no linked weighting KPI is required."
                  : linkedBasis
                    ? `${weightedMethodLabel} uses the additive KPI selected in Basis calculation above.`
                    : `${weightedMethodLabel} uses an additive denominator KPI and never averages child rates.`}
            </p>
          )}
          {calculationBasisSource !== "NONE" && (
            <p className="text-xs text-blue-700">
              Basis-driven rates always aggregate as sum of numerators divided
              by sum of denominators.
            </p>
          )}
          {scoreAverageAllowed && (
            <p className="text-xs text-slate-500">
              Score average gives each child score equal influence. It is explicit
              score aggregation, not arithmetic over numerator/denominator components.
            </p>
          )}
          {unitType === "PERCENT" && kpiMode !== "AGGREGATED" && (
            <p className="text-xs text-slate-500">
              Score average is available only in Aggregated mode.
            </p>
          )}
          {componentRatio && (
            <p className="text-xs font-medium text-amber-700">
              Component ratios cannot be summed or score-averaged. Aggregated and
              Hybrid component-rate KPIs require a denominator-weighted rollup.
            </p>
          )}
          {!percentageCompatible && (
            <p className="text-xs text-slate-500">
              Denominator-weighted averaging is available only for percentage or
              ratio KPIs.
            </p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor={carryTriggerId}>Quarter carry-forward</Label>
          <Select
            value={carryRestriction ? "NONE" : carryPolicy}
            disabled={Boolean(carryDescription)}
            onValueChange={(value) =>
              onCarryPolicyChange(value as KpiCarryPolicy)
            }
          >
            <SelectTrigger
              id={carryTriggerId}
              aria-describedby={carryDescription ? carryDescriptionId : undefined}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ADDITIVE">Add variance to next quarter</SelectItem>
              <SelectItem value="NONE">No carry-forward</SelectItem>
            </SelectContent>
          </Select>
          {carryDescription && (
            <p id={carryDescriptionId} className="text-xs text-slate-600">
              {carryDescription}
            </p>
          )}
        </div>
      </div>

      {needsStandaloneBasis && (
        <div className="grid gap-4 border-t border-slate-200 pt-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label>Weighting-basis KPI</Label>
            <Select
              value={basisKpiId || undefined}
              disabled={disabled || basisOptions.length === 0}
              onValueChange={onBasisChange}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select denominator or additive basis KPI" />
              </SelectTrigger>
              <SelectContent>
                {basisOptions.map((candidate) => (
                  <SelectItem key={candidate.kpiId} value={candidate.kpiId}>
                    {candidate.name} ({candidate.unitType})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Performance weight source</Label>
            <Select
              value={weightSource}
              disabled={disabled}
              onValueChange={(value) =>
                onWeightSourceChange(value as KpiAggregationWeightSource)
              }
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="PLANNED_TARGET">Approved basis target</SelectItem>
                <SelectItem value="APPROVED_ACTUAL">Approved basis actual</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {basisOptions.length === 0 && (
            <div className="flex gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 md:col-span-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              This method needs an additive denominator or weighting basis. Create
              or cascade a KPI such as Revenue, Pipeline, Count, or Hours first, or
              choose Equal average if every child should contribute equally.
            </div>
          )}
        </div>
      )}
    </section>
  );
}
