import { Kpi } from "@/types/graphql";
import { weightedQuarterTarget } from "@/utils/basisCalculation";

export type QuarterTargetValues = {
    q1?: number;
    q2?: number;
    q3?: number;
    q4?: number;
};

const roundToTwoDecimals = (value: number) => Math.round(value * 100) / 100;

const shouldAverageQuarterTargets = (kpi?: Partial<Kpi>) => {
    if (kpi?.quarterlyAggregationMethod) {
        return kpi.quarterlyAggregationMethod === "AVERAGE";
    }
    return kpi?.unitType === "PERCENT" || kpi?.unitType === "RATIO";
};

export const getQuarterTargetRollup = (
    quarters: QuarterTargetValues,
    kpi?: Partial<Kpi>,
    year?: string,
) => {
    const keys = ["q1", "q2", "q3", "q4"] as const;
    const entries = keys.flatMap((qKey) => {
        const value = quarters[qKey];
        return value !== undefined && Number.isFinite(value) ? [{ qKey, value }] : [];
    });
    if (!entries.length) return null;
    if (kpi?.calculationType && kpi.calculationType !== "MANUAL_VALUE") return null;

    if (kpi?.calculationBasisSource && kpi.calculationBasisSource !== "NONE") {
        const basis = Object.fromEntries(keys.map((qKey) => {
            const timeline = `${year}-${qKey.toUpperCase()}`;
            const value = kpi.quarterPlans?.find((plan) => plan.timeline === timeline)?.approvedBasisTarget
                ?? kpi.directBasisTargets?.find((target) => target.timeline === timeline)?.value;
            return [qKey, value ?? ""];
        })) as Record<(typeof keys)[number], string>;
        const weighted = weightedQuarterTarget(entries, basis);
        return weighted === null ? null : { label: "Basis-weighted rate", value: roundToTwoDecimals(weighted) };
    }

    const sum = entries.reduce((total, { value }) => total + value, 0);
    const shouldAverage = shouldAverageQuarterTargets(kpi);
    return {
        label: shouldAverage ? "Average" : "Sum",
        value: roundToTwoDecimals(shouldAverage ? sum / entries.length : sum),
    } as const;
};

/** Uses the explicit annual target when available, otherwise rolls up applicable quarters. */
export const getYearlyTotals = (targets: Kpi["targets"], kpi?: Partial<Kpi>) => {
    const totals: Record<string, number> = {};
    for (const target of targets) {
        if (!target.timeline.includes("-")) {
            totals[target.timeline] = roundToTwoDecimals(Number(target.target || 0));
        }
    }

    const { qByYear } = getQuartersByYear(targets);
    for (const [year, quarters] of Object.entries(qByYear)) {
        if (year in totals) continue;
        const formula = kpi?.calculationType && kpi.calculationType !== "MANUAL_VALUE";
        const rateWithBasis = kpi?.calculationBasisSource && kpi.calculationBasisSource !== "NONE";
        if ((formula || rateWithBasis) && Object.keys(qByYear).length === 1 && kpi?.targetValue != null) {
            totals[year] = roundToTwoDecimals(Number(kpi.targetValue));
            continue;
        }
        const rollup = getQuarterTargetRollup(quarters, kpi, year);
        if (rollup) totals[year] = rollup.value;
    }

    const years = Object.keys(totals).sort((a, b) => {
        const aNum = parseInt(a.split("/")?.[0] || "0", 10);
        const bNum = parseInt(b.split("/")?.[0] || "0", 10);
        return aNum - bNum;
    });
    return { years, totals } as const;
};

/**
 * Maps quarters per year for easier consumption in UI.
 */
export const getQuartersByYear = (targets: Kpi["targets"]) => {
    const qByYear: Record<
        string,
        { q1?: number; q2?: number; q3?: number; q4?: number }
    > = {};

    for (const t of targets) {
        if (t.isApplicable === false) continue;
        const parts = t.timeline.split("-");
        if (parts.length === 2) {
            const year = parts[0];
            const quarter = parts[1];
            if (!qByYear[year]) qByYear[year] = {};

            const qn = quarter.toUpperCase();
            if (qn === "Q1") qByYear[year].q1 = Number(t.target || 0);
            if (qn === "Q2") qByYear[year].q2 = Number(t.target || 0);
            if (qn === "Q3") qByYear[year].q3 = Number(t.target || 0);
            if (qn === "Q4") qByYear[year].q4 = Number(t.target || 0);
        }
    }

    const years = Object.keys(qByYear).sort((a, b) => {
        const aNum = parseInt(a.split("/")?.[0] || "0", 10);
        const bNum = parseInt(b.split("/")?.[0] || "0", 10);
        return aNum - bNum;
    });

    return { years, qByYear } as const;
};

/**
 * Calculates remaining target allocation for division KPIs sharing the same parent.
 */
export const calculateRemainingTargets = (
    currentKpi: Kpi,
    allKpis: Kpi[],
    strategicTargetsById?: Record<string, Record<string, number>>
) => {
    // Only calculate for division KPIs that have a parent
    if (currentKpi.objective?.type !== "DIVISION" || !currentKpi.parent?.kpiId) {
        return null;
    }

    const parentKpiId = currentKpi.parent.kpiId;

    // Get parent KPI's total targets
    const parentTargets = strategicTargetsById?.[parentKpiId] || {};

    if (Object.keys(parentTargets).length === 0) {
        return null;
    }

    // Find all division KPIs from the SAME DIVISION that share the same parent
    const currentDivisionId = currentKpi.objective?.objectiveId;
    const sameDivisionSiblingKPIs = allKpis.filter(
        (kpi) =>
            kpi.parent?.kpiId === parentKpiId &&
            kpi.objective?.type === "DIVISION" &&
            kpi.objective?.objectiveId === currentDivisionId
    );

    // Calculate total allocated by siblings from the SAME DIVISION only
    const totalAllocated: Record<string, number> = {};
    sameDivisionSiblingKPIs.forEach((siblingKpi) => {
        const siblingTargets = getYearlyTotals(siblingKpi.targets, siblingKpi).totals;
        Object.keys(siblingTargets).forEach((year) => {
            totalAllocated[year] = (totalAllocated[year] || 0) + siblingTargets[year];
        });
    });

    // Calculate remaining targets
    const remainingTargets: Record<string, number> = {};
    Object.keys(parentTargets).forEach((year) => {
        const parentTarget = parentTargets[year] || 0;
        const allocated = totalAllocated[year] || 0;
        remainingTargets[year] = Math.max(0, parentTarget - allocated);
    });

    return remainingTargets;
};
