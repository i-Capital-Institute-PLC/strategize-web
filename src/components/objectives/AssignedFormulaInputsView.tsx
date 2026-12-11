"use client";

import React, { useMemo } from "react";
import { Loader2 } from "lucide-react";
import { useKpiFormulaQuarterPlanning } from "@/hooks/kpi-formulas/useKpiFormulaQuarterPlanning";
import type { Kpi } from "@/types/graphql";

interface AssignedFormulaInputsViewProps {
  kpi: Kpi;
  annualPeriodId?: string;
}

const QUARTERS = [1, 2, 3, 4] as const;

/**
 * Read-only view for the assignee of a cascaded formula KPI: only the
 * numerator and denominator assigned to them for each quarter. The formula
 * definition and its inputs are not shown and cannot be edited (the API
 * enforces the same rule).
 */
export function AssignedFormulaInputsView({
  kpi,
  annualPeriodId,
}: AssignedFormulaInputsViewProps) {
  const { plans, loading, error } = useKpiFormulaQuarterPlanning({
    organizationId: kpi.organizationId,
    kpiId: kpi.kpiId,
    annualPeriodId,
    enabled: true,
  });

  const byQuarter = useMemo(
    () =>
      new Map(
        (plans ?? []).map((plan) => [plan.quarterPlan.quarterNumber, plan]),
      ),
    [plans],
  );

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-gray-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading assigned values…
      </div>
    );
  }
  if (error) {
    return (
      <p className="text-sm text-destructive">
        Could not load the assigned numerator and denominator.
      </p>
    );
  }

  const show = (value: unknown) =>
    value == null || value === "" ? "—" : String(value);

  return (
    <div data-testid="assigned-formula-inputs" className="space-y-3">
      <h4 className="font-medium text-gray-700">
        Assigned numerator and denominator
      </h4>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-gray-500">
            <th className="py-1 pr-4">Quarter</th>
            <th className="py-1 pr-4">Numerator</th>
            <th className="py-1">Denominator</th>
          </tr>
        </thead>
        <tbody>
          {QUARTERS.map((quarter) => {
            const plan = byQuarter.get(quarter);
            return (
              <tr key={quarter} className="border-t">
                <td className="py-1 pr-4 font-medium">Q{quarter}</td>
                <td className="py-1 pr-4">
                  {show(plan?.numeratorPlannedValue)}
                </td>
                <td className="py-1">{show(plan?.denominatorPlannedValue)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="text-xs text-gray-500">
        These values were assigned to you and are read-only.
      </p>
    </div>
  );
}
