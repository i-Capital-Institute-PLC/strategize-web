"use client";

import { useEffect, useMemo, useState } from "react";
import { useApolloClient } from "@apollo/client";
import { GET_KPI_FORMULA_QUARTER_PLANS } from "@/lib/graphql/queries/kpi-formula-planning";
import type { FormulaQuarterPlanLike } from "@/lib/objectives/ratioFormulaCascade";
import type { Kpi } from "@/types/graphql";

export function useRatioFormulaCascadePlans({
  open,
  organizationId,
  annualPeriodId,
  kpis,
  childKpiItems,
}: {
  open: boolean;
  organizationId?: string | null;
  annualPeriodId?: string | null;
  kpis: Kpi[];
  childKpiItems?: unknown[] | null;
}) {
  const client = useApolloClient();
  const [parentFormulaPlans, setParentFormulaPlans] = useState<
    Record<string, FormulaQuarterPlanLike[]>
  >({});
  const [existingChildFormulaPlans, setExistingChildFormulaPlans] = useState<
    Record<string, Record<string, FormulaQuarterPlanLike[]>>
  >({});

  const ratioParentKpis = useMemo(
    () =>
      (kpis || []).filter(
        (k) =>
          k &&
          k.calculationType === "RATIO_FORMULA" &&
          (k.calculationBasisSource ?? "NONE") === "NONE",
      ),
    [kpis],
  );

  useEffect(() => {
    if (!open || !organizationId || ratioParentKpis.length === 0) {
      setParentFormulaPlans({});
      setExistingChildFormulaPlans({});
      return;
    }

    let cancelled = false;
    const childKpis = ((childKpiItems || []) as Array<
      Kpi & { isDeleted?: boolean; parent?: { kpiId: string } | null }
    >).filter(
      (child) =>
        !child.isDeleted &&
        child.parent?.kpiId &&
        ratioParentKpis.some((p) => p.kpiId === child.parent?.kpiId),
    );

    const loadFormulaPlans = async () => {
      const nextParent: Record<string, FormulaQuarterPlanLike[]> = {};
      const nextChildren: Record<
        string,
        Record<string, FormulaQuarterPlanLike[]>
      > = {};

      await Promise.all([
        ...ratioParentKpis.map(async (kpi) => {
          try {
            const { data } = await client.query({
              query: GET_KPI_FORMULA_QUARTER_PLANS,
              variables: {
                organizationId,
                kpiId: kpi.kpiId,
                ...(annualPeriodId ? { annualPeriodId } : {}),
              },
              fetchPolicy: "network-only",
            });
            if (data?.kpiFormulaQuarterPlans) {
              nextParent[kpi.kpiId] = data.kpiFormulaQuarterPlans;
            }
          } catch {
            // Best-effort lookup; dialog falls back to standard target mode if unavailable.
          }
        }),
        ...childKpis.map(async (child) => {
          const parentId = child.parent?.kpiId;
          if (!parentId || !child.assigneeId) return;
          try {
            const { data } = await client.query({
              query: GET_KPI_FORMULA_QUARTER_PLANS,
              variables: {
                organizationId,
                kpiId: child.kpiId,
                ...(annualPeriodId ? { annualPeriodId } : {}),
              },
              fetchPolicy: "network-only",
            });
            if (data?.kpiFormulaQuarterPlans) {
              nextChildren[parentId] = nextChildren[parentId] || {};
              nextChildren[parentId][child.assigneeId] =
                data.kpiFormulaQuarterPlans;
            }
          } catch {
            // Ignore missing child formula plans.
          }
        }),
      ]);

      if (!cancelled) {
        setParentFormulaPlans(nextParent);
        setExistingChildFormulaPlans(nextChildren);
      }
    };

    void loadFormulaPlans();
    return () => {
      cancelled = true;
    };
  }, [open, organizationId, annualPeriodId, ratioParentKpis, childKpiItems, client]);

  return {
    parentFormulaPlans,
    existingChildFormulaPlans,
  };
}
