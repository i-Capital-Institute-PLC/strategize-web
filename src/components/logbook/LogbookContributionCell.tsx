"use client";

import type { LogbookApprovalAchievementEntry } from "@/types/logbook";
import { exactValueToDecimal } from "@/utils/basisCalculation";

interface LogbookContributionCellProps {
  entry: LogbookApprovalAchievementEntry;
}

function formatExactOrNumber(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") {
    return Number.isFinite(value)
      ? new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 }).format(value)
      : null;
  }
  const decimal = exactValueToDecimal(value, 4) ?? value;
  const parsed = Number(decimal);
  if (Number.isFinite(parsed)) {
    return new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 }).format(parsed);
  }
  return decimal;
}

function unitSuffix(entry: LogbookApprovalAchievementEntry): string {
  const unit = entry.linkedKpi?.measurementUnit || entry.linkedKpi?.unitType || "";
  if (!unit) return "";
  if (unit === "%" || unit.toUpperCase() === "PERCENT" || unit.toLowerCase() === "percentage") {
    return "%";
  }
  return ` ${unit}`;
}

export function LogbookContributionCell({ entry }: LogbookContributionCellProps) {
  const actualRaw = entry.kpiActualRateExact ?? entry.kpiAchievedValue;
  const actualFormatted = formatExactOrNumber(actualRaw);
  const targetFormatted = formatExactOrNumber(entry.kpiTargetValue);
  const suffix = unitSuffix(entry);

  if (entry.kpiCompletionPercent != null && Number.isFinite(entry.kpiCompletionPercent)) {
    const clampedPercent = Math.min(Math.max(entry.kpiCompletionPercent, 0), 100);
    return (
      <div className="space-y-1 min-w-[110px]">
        <div className="flex items-center gap-2">
          <div className="flex-1 bg-gray-200 dark:bg-gray-700 rounded-full h-2 max-w-[100px]">
            <div
              className="bg-blue-600 h-2 rounded-full"
              style={{ width: `${clampedPercent}%` }}
            />
          </div>
          <span className="text-xs font-medium text-gray-700 dark:text-gray-300">
            {entry.kpiCompletionPercent}%
          </span>
        </div>
        {entry.contributionUnit ? (
          <p className="text-[11px] text-gray-500 dark:text-gray-400">
            {entry.contributionUnit}
          </p>
        ) : actualFormatted != null ? (
          <p className="text-[11px] text-gray-500 dark:text-gray-400">
            {actualFormatted}
            {suffix}
            {targetFormatted != null ? ` / ${targetFormatted}${suffix}` : ""}
          </p>
        ) : null}
      </div>
    );
  }

  if (entry.contributionUnit) {
    return (
      <span className="text-sm text-gray-600 dark:text-gray-400">
        {entry.contributionUnit}
      </span>
    );
  }

  if (actualFormatted != null) {
    return (
      <span className="text-xs font-medium text-gray-700 dark:text-gray-300">
        {actualFormatted}
        {suffix}
        {targetFormatted != null ? ` / ${targetFormatted}${suffix}` : ""}
      </span>
    );
  }

  if (entry.metricObservations && entry.metricObservations.length > 0) {
    return (
      <span className="text-xs text-gray-600 dark:text-gray-400">
        {entry.metricObservations
          .map((obs) => `${obs.metricDefinition?.name || "Metric"}: ${obs.value}`)
          .join(" · ")}
      </span>
    );
  }

  return <span className="text-gray-400">—</span>;
}
