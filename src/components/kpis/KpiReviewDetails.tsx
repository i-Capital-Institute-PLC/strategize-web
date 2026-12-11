import { KpiModeBadge } from "@/components/kpis/KpiModeBadge";
import type { SubmissionKpi } from "@/hooks/submissions/types";
import type { KpiUnitType } from "@/types/graphql";
import { isShareablePercentageTarget } from "@/utils/hybrid-targets";

const unitSuffix: Partial<Record<KpiUnitType, string>> = {
  PERCENT: "%",
  PERCENTAGE_POINTS: " pp",
  CURRENCY: " ETB",
  HOUR: " hrs",
};

export function formatKpiReviewTarget(
  value: number | string,
  kpi: Pick<SubmissionKpi, "unitType" | "quarterlyAggregationMethod">,
) {
  const suffix = isShareablePercentageTarget(kpi) ? " pp" : unitSuffix[kpi.unitType ?? "NUMBER"] ?? "";
  return `${Number(value).toLocaleString(undefined, { maximumFractionDigits: 4 })}${suffix}`;
}

export function KpiReviewTargets({ kpi }: { kpi?: SubmissionKpi | null }) {
  if (!kpi) return <span className="text-muted-foreground">No saved target</span>;

  const annualTarget = kpi.targetValue ?? kpi.targets?.find(({ timeline }) => !/-Q[1-4]$/i.test(timeline))?.target;
  const sourceTarget = kpi.parent?.targetValue;
  const quarterTargets = kpi.quarterPlans?.length
    ? kpi.quarterPlans.map(({ timeline, originalTarget, isApplicable }) => ({
        timeline, target: originalTarget, isApplicable,
      }))
    : (kpi.targets ?? []).filter(({ timeline }) => /-Q[1-4]$/i.test(timeline));

  return (
    <div className="space-y-1 text-sm">
      {annualTarget != null && (
        <div>
          <span className="text-muted-foreground">{kpi.parent ? "Assigned annual target" : "Annual target"} </span>
          <strong>{formatKpiReviewTarget(annualTarget, kpi)}</strong>
        </div>
      )}
      {kpi.parent && sourceTarget != null && (
        <div className="text-xs text-muted-foreground">
          Source annual target <span>{formatKpiReviewTarget(sourceTarget, kpi.parent)}</span>
        </div>
      )}
      {quarterTargets.length > 0 && (
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {[...quarterTargets].sort((a, b) => a.timeline.localeCompare(b.timeline)).map((quarter) => (
            <li key={quarter.timeline}>
              {quarter.timeline.replace(/-Q([1-4])$/i, " Q$1")}{" "}
              {quarter.isApplicable === false ? "Not applicable" : formatKpiReviewTarget(quarter.target, kpi)}
            </li>
          ))}
        </ul>
      )}
      {annualTarget == null && quarterTargets.length === 0 && (
        <span className="text-muted-foreground">No saved target</span>
      )}
    </div>
  );
}

function ReviewMode({ kpi, mode = kpi.kpiMode }: {
  kpi: Pick<SubmissionKpi, "kpiMode" | "isSupervisoryMode" | "managerRetentionPercent">;
  mode?: string;
}) {
  const retention = kpi.managerRetentionPercent;
  return (
    <>
      <KpiModeBadge mode={mode} isSupervisoryMode={kpi.isSupervisoryMode} />
      {mode === "HYBRID" && (
        <p className="text-xs text-muted-foreground">
          {kpi.isSupervisoryMode
            ? "Full team target"
            : retention != null && `${retention}% manager / ${100 - Number(retention)}% team`}
        </p>
      )}
    </>
  );
}

export function KpiReviewModes({ kpi }: { kpi?: SubmissionKpi | null }) {
  if (!kpi) return null;
  const mode = kpi.assigneeType === "PERSONNEL" ||
    kpi.objective?.assigneeType === "PERSONNEL" || kpi.objective?.type === "PERSONNEL"
    ? "DIRECT"
    : kpi.kpiMode;

  return (
    <div className="flex flex-wrap gap-2">
      {kpi.parent && (
        <div className="space-y-0.5">
          <p className="text-xs text-muted-foreground">Source mode</p>
          <ReviewMode kpi={kpi.parent} />
        </div>
      )}
      <div className="space-y-0.5">
        {kpi.parent && <p className="text-xs text-muted-foreground">Assigned mode</p>}
        <ReviewMode kpi={kpi} mode={mode} />
      </div>
    </div>
  );
}
