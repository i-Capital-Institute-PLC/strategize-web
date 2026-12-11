"use client";

import React, { useMemo } from "react";
import { useQuery } from "@apollo/client";
import { AlertCircle, Loader2, LockKeyhole } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { GET_ASSIGNED_FORMULA_INPUTS } from "@/lib/graphql/queries/kpi-formula-planning";
import type { Kpi } from "@/types/graphql";

interface AssignedFormulaInputsViewProps {
  kpi: Kpi;
  annualPeriodId?: string;
}

interface AssignedInput {
  quarterNumber: number;
  numerator?: string | null;
  denominator?: string | null;
  sharePercent: string;
  source: "OWN" | "PARENT";
}

const QUARTERS = [1, 2, 3, 4] as const;

/** Drops needless trailing zeros and groups thousands for display. */
function formatAmount(value: unknown): string {
  if (value == null || value === "") return "—";
  const [whole, fraction = ""] = String(value).split(".");
  const trimmed = fraction.replace(/0+$/, "");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return trimmed ? `${grouped}.${trimmed}` : grouped;
}

/**
 * Read-only view for the receiver of a cascaded formula KPI: only the
 * numerator and denominator assigned to them for each quarter. The formula
 * definition and its inputs are not shown and cannot be edited (the API
 * enforces the same rule). Styled like the formula target inputs card.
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

  return (
    <div
      data-testid="assigned-formula-inputs"
      className="space-y-4 rounded-lg border border-indigo-200 bg-indigo-50/40 p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="font-medium text-indigo-950">Formula target inputs</h4>
          <p className="mt-1 text-xs text-indigo-700">
            The numerator and denominator assigned to you for each quarter.
            {share
              ? ` You receive ${formatAmount(share)}% of the parent KPI's values.`
              : ""}{" "}
            They are set by whoever assigned this KPI and cannot be edited.
          </p>
        </div>
        <Badge
          variant="outline"
          className="border-indigo-200 bg-white text-indigo-700"
        >
          <LockKeyhole className="mr-1 h-3 w-3" /> ASSIGNED · READ ONLY
        </Badge>
      </div>

      {loading && !data && (
        <div className="flex items-center gap-2 text-sm text-indigo-700">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading assigned values…
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          <AlertCircle className="h-4 w-4" />
          Could not load the assigned numerator and denominator.
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        {QUARTERS.map((quarterNumber) => {
          const row = byQuarter.get(quarterNumber);
          const assigned = row?.numerator != null || row?.denominator != null;
          return (
            <section
              key={quarterNumber}
              className="overflow-hidden rounded-lg border bg-white shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
                <h5 className="font-semibold text-indigo-950">
                  Q{quarterNumber}
                </h5>
                <div className="flex items-center gap-2">
                  <Badge
                    variant="outline"
                    className={
                      assigned
                        ? "border-green-200 bg-green-50 text-green-700"
                        : "border-amber-200 bg-amber-50 text-amber-700"
                    }
                  >
                    {assigned ? "ASSIGNED" : "NOT ASSIGNED YET"}
                  </Badge>
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <LockKeyhole className="h-3 w-3" /> Locked
                  </span>
                </div>
              </div>

              <div className="grid gap-2 bg-slate-50/70 p-3 sm:grid-cols-2">
                <div className="rounded-md border bg-white p-2">
                  <div className="text-[11px] text-muted-foreground">
                    Assigned numerator
                  </div>
                  <div className="mt-1 break-all font-mono text-xs">
                    {formatAmount(row?.numerator)}
                  </div>
                </div>
                <div className="rounded-md border bg-white p-2">
                  <div className="text-[11px] text-muted-foreground">
                    Assigned denominator
                  </div>
                  <div className="mt-1 break-all font-mono text-xs">
                    {formatAmount(row?.denominator)}
                  </div>
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
