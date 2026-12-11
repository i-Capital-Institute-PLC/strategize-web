"use client";

import React, { useMemo } from "react";
import { Loader2 } from "lucide-react";
import { useQuery } from "@apollo/client";
import { GET_ASSIGNED_FORMULA_INPUTS } from "@/lib/graphql/queries/kpi-formula-planning";
import type { Kpi } from "@/types/graphql";

interface AssignedFormulaInputsViewProps {
  kpi: Kpi;
  annualPeriodId?: string;
}

const QUARTERS = [1, 2, 3, 4] as const;

interface AssignedInput {
  quarterNumber: number;
  numerator?: string | null;
  denominator?: string | null;
  sharePercent: string;
  source: "OWN" | "PARENT";
}

/** Drops needless trailing zeros and groups thousands for display. */
function formatAmount(value: unknown): string {
  if (value == null || value === "") return "—";
  const [whole, fraction = ""] = String(value).split(".");
  const trimmed = fraction.replace(/0+$/, "");
  const grouped = whole.replace(/B(?=(d{3})+(?!d))/g, ",");
  return trimmed ? `${grouped}.${trimmed}` : grouped;
}

function formatShare(value: string): string {
  return `${formatAmount(value)}%`;
}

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
  const { data, loading, error } = useQuery<{
    assignedFormulaInputs: AssignedInput[];
  }>(GET_ASSIGNED_FORMULA_INPUTS, {
    variables: {
      organizationId: kpi.organizationId,
      kpiId: kpi.kpiId,
      annualPeriodId,
    },
    fetchPolicy: "cache-and-network",
  });

  const byQuarter = useMemo(
    () =>
      new Map(
        (data?.assignedFormulaInputs ?? []).map((row) => [
          row.quarterNumber,
          row,
        ]),
      ),
    [data],
  );
  const share = data?.assignedFormulaInputs?.find(
    (row) => row.source === "PARENT" && row.numerator != null,
  )?.sharePercent;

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

  const show = formatAmount;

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
                  {show(plan?.numerator)}
                </td>
                <td className="py-1">{show(plan?.denominator)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="text-xs text-gray-500">
        These values were assigned to you and are read-only.
        {share ? ` You receive ${formatShare(share)} of the parent KPI's values.` : ""}
      </p>
    </div>
  );
}
