"use client";
import React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormattedNumberInput } from "@/components/ui/formatted-number-input";
import { Label } from "@/components/ui/label";
import type { Kpi, KpiQuarterPlanStatus } from "@/types/graphql";
import type {
  YearlyQuarters,
  AllocationInfo,
} from "@/hooks/objectives/useKPIFormState";
import { roundTarget, validateQuarterlyBreakdown } from "./validation";
import { isBasisDriven, type BasisQuarterValues } from "@/utils/basisCalculation";
import type { KpiCalculationBasisSource } from "@/types/graphql";

const LOCKED_PLAN_STATUSES: KpiQuarterPlanStatus[] = [
  "PENDING",
  "APPROVED",
  "LOCKED",
];

interface QuarterlyBreakdownProps {
  yearlyQuarters: Record<string, YearlyQuarters>;
  kpi: Kpi | undefined;
  canEditTargets: boolean;
  isEditing: boolean;
  remainingAllocation: AllocationInfo | null;
  strategicTargetsById?: Record<string, Record<string, number>>;
  onYearlyQuartersChange: (
    value: React.SetStateAction<Record<string, YearlyQuarters>>,
  ) => void;
  onReloadTargets?: () => void;
  getRemainingAllocation?: (year: string) => AllocationInfo | null;
  weightType?: string;
  mode?: "create" | "edit";
  basisSource?: KpiCalculationBasisSource;
  basisQuarters?: BasisQuarterValues;
}

export function QuarterlyBreakdown({
  yearlyQuarters,
  kpi,
  canEditTargets,
  isEditing,
  remainingAllocation,
  strategicTargetsById,
  onYearlyQuartersChange,
  onReloadTargets,
  getRemainingAllocation,
  weightType,
  basisSource,
  basisQuarters,
}: QuarterlyBreakdownProps) {
  const weighted = isBasisDriven(basisSource);
  const shouldAverage = kpi
    ? kpi.quarterlyAggregationMethod === "AVERAGE" ||
      (!kpi.quarterlyAggregationMethod &&
        (kpi.unitType === "PERCENT" || kpi.unitType === "RATIO"))
    : weightType === "PERCENT" || weightType === "RATIO";

  if (Object.keys(yearlyQuarters).length === 0) {
    return (
      <div className="text-center py-8 text-gray-500 border rounded-lg border-dashed">
        <p>No quarterly breakdown initialized.</p>
        <p className="text-sm mt-1">
          Please ensure an annual target is set for the strategic period.
        </p>
        {isEditing && onReloadTargets && (
          <div className="mt-4">
            <Button type="button" variant="outline" onClick={onReloadTargets}>
              Reload Targets
            </Button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-blue-50 p-4 rounded-lg">
        <h4 className="font-medium text-blue-900 mb-2">Quarterly Breakdown</h4>
        <p className="text-sm text-blue-700">
          {weighted
            ? "The annual target is weighted by each applicable quarter’s denominator. Enter zero basis for quarters marked Not applicable."
            : `The ${shouldAverage ? "average" : "sum"} of applicable quarter targets must match the annual target.`}
        </p>
      </div>

      {Object.entries(yearlyQuarters).map(([year, quarters]) => {
        const yearAllocation = getRemainingAllocation
          ? getRemainingAllocation(year)
          : remainingAllocation;

        const isPercent = kpi?.unitType
          ? kpi.unitType === "PERCENT" || kpi.unitType === "RATIO"
          : weightType === "PERCENT" || weightType === "RATIO";
        const isCurrency = kpi?.unitType === "CURRENCY";
        const isFormulaKpi =
          kpi?.calculationType === "RATIO_FORMULA" ||
          kpi?.calculationType === "SCALAR_FORMULA" ||
          kpi?.calculationType === "WEIGHTED_INDEX";

        const validation = validateQuarterlyBreakdown(
          year,
          yearlyQuarters,
          kpi,
          yearAllocation,
          strategicTargetsById,
          weightType,
          weighted ? { source: basisSource, quarters: basisQuarters } : undefined,
        );

        return (
          <div key={year} className="border rounded-lg p-4">
            <div className="flex items-center justify-between mb-4">
              <h5 className="font-medium text-gray-900">{year}</h5>
              <div className="flex items-center gap-4">
                <div className="text-sm text-gray-600">
                  {validation.assignedTarget !== null && (
                    <>
                      Target Value:{" "}
                      <span className="font-medium">
                        {roundTarget(validation.assignedTarget)}{" "}
                        {validation.unitLabel}
                      </span>
                    </>
                  )}
                </div>
                {/* Auto Distribute Button */}
                {canEditTargets &&
                  !isFormulaKpi &&
                  validation.assignedTarget !== null &&
                  validation.assignedTarget > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        const targetToDistribute = validation.assignedTarget!;
                        const quarterKeys = ["q1", "q2", "q3", "q4"] as const;
                        const applicableKeys = quarterKeys.filter(
                          (qKey) => !quarters.notApplicable?.[qKey],
                        );
                        if (applicableKeys.length === 0) return;

                        const nextValues: Record<
                          "q1" | "q2" | "q3" | "q4",
                          string
                        > = {
                          q1: "0",
                          q2: "0",
                          q3: "0",
                          q4: "0",
                        };

                        if (weighted || shouldAverage) {
                          const v = (
                            Math.round(targetToDistribute * 100) / 100
                          ).toString();
                          applicableKeys.forEach((qKey) => {
                            nextValues[qKey] = v;
                          });
                        } else {
                          const base =
                            Math.round(
                              (targetToDistribute / applicableKeys.length) *
                                100,
                            ) / 100;
                          const headTotal = base * (applicableKeys.length - 1);
                          const tail =
                            Math.round((targetToDistribute - headTotal) * 100) /
                            100;
                          applicableKeys.forEach((qKey, idx) => {
                            nextValues[qKey] =
                              idx === applicableKeys.length - 1
                                ? tail.toString()
                                : base.toString();
                          });
                        }

                        onYearlyQuartersChange((prev) => ({
                          ...prev,
                          [year]: {
                            ...prev[year],
                            ...nextValues,
                          },
                        }));
                      }}
                      className="text-xs bg-blue-50 hover:bg-blue-100 text-blue-700 border-blue-200"
                    >
                      Auto Distribute
                    </Button>
                  )}
              </div>
            </div>

            {/* Validation Status */}
            {validation.assignedTarget !== null && !isFormulaKpi && (
              <div
                className={`mb-4 p-3 rounded-lg ${
                  validation.isValid
                    ? validation.message.includes("Perfect")
                      ? "bg-green-50 border border-green-200"
                      : "bg-yellow-50 border border-yellow-200"
                    : "bg-red-50 border border-red-200"
                }`}
              >
                <div
                  className={`flex items-center gap-2 text-sm ${
                    validation.isValid
                      ? validation.message.includes("Perfect")
                        ? "text-green-700"
                        : "text-yellow-700"
                      : "text-red-700"
                  }`}
                >
                  <span>
                    {validation.isValid
                      ? validation.message.includes("Perfect")
                        ? "✅"
                        : "⚠️"
                      : "❌"}
                  </span>
                  <span>{validation.message}</span>
                </div>
                {!validation.isValid && (
                  <p className="text-xs mt-1 text-red-600">
                    Please adjust quarterly values to match the assigned target.
                  </p>
                )}
                <div className="text-xs mt-1 text-gray-600">
                  {validation.currentSum !== null && (
                    <>Planned annual {weighted ? "rate" : shouldAverage ? "average" : "total"}{" "}
                      {roundTarget(validation.currentSum)} {validation.unitLabel}</>
                  )}
                  {validation.remainingAllocation !== undefined && (
                    <span className="ml-2 text-blue-600">
                      (Available Limit:{" "}
                      {roundTarget(validation.remainingAllocation)}{" "}
                      {validation.unitLabel})
                    </span>
                  )}
                </div>
              </div>
            )}

            {isFormulaKpi && (
              <div className="mb-4 rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-700">
                Formula KPI quarter targets are validated against their exact
                inputs and the approved formula&apos;s configured annual rollup.
              </div>
            )}

            {/* Quarter Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {(["q1", "q2", "q3", "q4"] as const).map((quarter, index) => {
                const plan = kpi?.quarterPlans?.find(
                  (candidate) => candidate.quarterNumber === index + 1,
                );
                const planLocked = plan
                  ? LOCKED_PLAN_STATUSES.includes(plan.status)
                  : false;
                const isNotApplicable = Boolean(
                  quarters.notApplicable?.[quarter],
                );
                const applicableQuarterCount = (
                  ["q1", "q2", "q3", "q4"] as const
                ).filter((qKey) => !quarters.notApplicable?.[qKey]).length;
                const cannotUncheckLastApplicable =
                  !isNotApplicable && applicableQuarterCount <= 1;

                return (
                  <div key={quarter} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label>Q{index + 1}</Label>
                      <div className="flex items-center gap-1">
                        {isNotApplicable && (
                          <Badge
                            variant="outline"
                            className="border-amber-200 bg-amber-50 text-amber-800 text-[10px]"
                          >
                            Not due
                          </Badge>
                        )}
                        {plan && (
                          <Badge
                            variant="outline"
                            className={
                              plan.status === "APPROVED" ||
                              plan.status === "LOCKED"
                                ? "border-green-200 bg-green-50 text-green-700"
                                : plan.status === "REJECTED"
                                  ? "border-red-200 bg-red-50 text-red-700"
                                  : plan.status === "PENDING"
                                    ? "border-amber-200 bg-amber-50 text-amber-700"
                                    : "border-slate-200 bg-slate-50 text-slate-700"
                            }
                          >
                            {plan.status}
                          </Badge>
                        )}
                      </div>
                    </div>
                    <FormattedNumberInput
                      step="any"
                      min="0"
                      value={isNotApplicable ? "0" : quarters[quarter]}
                      currency={isCurrency}
                      onValueChange={(value) => {
                        if (isNotApplicable) return;
                        onYearlyQuartersChange((prev) => ({
                          ...prev,
                          [year]: {
                            ...prev[year],
                            [quarter]: value,
                          },
                        }));
                      }}
                      placeholder={
                        isNotApplicable
                          ? "Not applicable"
                          : isCurrency
                            ? "283,654,789"
                            : "0"
                      }
                      disabled={!canEditTargets || planLocked || isNotApplicable}
                      className={
                        isNotApplicable
                          ? "bg-slate-50 text-slate-400"
                          : validation.isValid
                            ? ""
                            : "border-red-300 focus:border-red-500"
                      }
                    />
                    <label
                      className={`flex items-center gap-1.5 text-xs select-none ${
                        !canEditTargets ||
                        planLocked ||
                        cannotUncheckLastApplicable
                          ? "text-gray-400 cursor-not-allowed"
                          : "text-gray-600 cursor-pointer"
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                        checked={isNotApplicable}
                        disabled={
                          !canEditTargets ||
                          planLocked ||
                          cannotUncheckLastApplicable
                        }
                        onChange={(event) => {
                          const checked = event.target.checked;
                          onYearlyQuartersChange((prev) => {
                            const current = prev[year] ?? {
                              q1: "0",
                              q2: "0",
                              q3: "0",
                              q4: "0",
                            };
                            return {
                              ...prev,
                              [year]: {
                                ...current,
                                [quarter]: checked ? "0" : current[quarter],
                                notApplicable: {
                                  ...(current.notApplicable ?? {}),
                                  [quarter]: checked,
                                },
                              },
                            };
                          });
                        }}
                      />
                      <span>Not Applicable</span>
                    </label>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
