"use client";

import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { KpiModeBadge } from "@/components/kpis/KpiModeBadge";
import { getDetailedUnitLabel } from "@/utils/unitTypeDetection";
import { formatBasisNumber } from "@/utils/basisCalculation";
import { computeKpiCascadeQuota } from "@/utils/kpiCascadeAllocation";

import { useAssignmentContext } from "@/context/AssignmentContext";

export function KPISelectionCard() {
  const {
    availableKPIs: kpis,
    existingAllocationsByKpiId,
    selectedKPIs,
    toggleKPI,
    selectAllKPIs,
  } = useAssignmentContext();

  const assignableKPIs = kpis.filter(
    (kpi) => (kpi.kpiMode || "AGGREGATED") !== "DIRECT",
  );
  const allAssignableSelected =
    assignableKPIs.length > 0 &&
    assignableKPIs.every((kpi) => selectedKPIs.includes(kpi.kpiId));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <span>Select KPIs to Assign</span>
          <div className="flex items-center gap-2">
            <Checkbox
              checked={allAssignableSelected}
              disabled={assignableKPIs.length === 0}
              onCheckedChange={selectAllKPIs}
            />
            <Label className="text-sm">Select All</Label>
          </div>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          {kpis.map((kpi) => {
            const mode = kpi.kpiMode || "AGGREGATED";
            const isDirect = mode === "DIRECT";
            const isCurrency = kpi.unitType === "CURRENCY";
            const unitLabel = getDetailedUnitLabel(kpi);
            const formatTarget = (value: number) =>
              isCurrency ? value.toLocaleString() : value.toLocaleString();
            const quota = computeKpiCascadeQuota({
              kpi,
              existing: existingAllocationsByKpiId[kpi.kpiId],
            });
            const basisUnitLabel =
              kpi.basisUnitType && kpi.basisUnitType !== "NUMBER"
                ? kpi.basisUnitType
                : "deliverables";
            const hasRemainingTarget = quota.remainingBeforeStagingTarget > 0.01;
            const hasRemainingBasis = quota.remainingBeforeStagingBasis > 0.01;
            const isRequiredBasis = selectedKPIs.some((selectedId) => {
              const selected = kpis.find(
                (candidate) => candidate.kpiId === selectedId,
              );
              return (
                selected?.calculationBasisSource === "LINKED_KPI" &&
                selected.weightingBasisKpiId === kpi.kpiId
              );
            });

            return (
              <div
                key={kpi.kpiId}
                className={`flex items-center space-x-3 p-3 border rounded-lg ${isDirect ? "bg-gray-50 opacity-70" : ""}`}
              >
                <Checkbox
                  checked={selectedKPIs.includes(kpi.kpiId)}
                  disabled={isDirect || isRequiredBasis}
                  onCheckedChange={(checked) =>
                    toggleKPI(kpi.kpiId, checked as boolean)
                  }
                />
                <div className="flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="font-medium">{kpi.name}</h4>
                    <KpiModeBadge mode={mode} size="sm" />
                    {!isDirect && quota.isAdditive && quota.existingCount > 0 && (
                      <Badge
                        variant="outline"
                        className={
                          hasRemainingTarget
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200 text-xs"
                            : "bg-red-50 text-red-700 border-red-200 text-xs"
                        }
                      >
                        {hasRemainingTarget
                          ? `Remaining: ${formatTarget(quota.remainingBeforeStagingTarget)} ${unitLabel}`
                          : `0 ${unitLabel} remaining (Fully assigned)`}
                      </Badge>
                    )}
                    {!isDirect && quota.isDirectBasis && quota.existingCount > 0 && (
                      <Badge
                        variant="outline"
                        className={
                          hasRemainingBasis
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200 text-xs"
                            : "bg-red-50 text-red-700 border-red-200 text-xs"
                        }
                      >
                        {hasRemainingBasis
                          ? `Remaining: ${formatBasisNumber(quota.remainingBeforeStagingBasis)} ${basisUnitLabel}`
                          : `0 ${basisUnitLabel} remaining (Fully assigned)`}
                      </Badge>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-500 mt-1">
                    <span>Baseline: {kpi.baseline || "N/A"}</span>
                    <span>Weight: {kpi.weight}%</span>
                    {!isDirect && (
                      <span>
                        {quota.isHybrid ? "Cascade Target" : "Target"}:{" "}
                        <strong className="text-gray-700">
                          {formatTarget(quota.cascadeTarget)} {unitLabel}
                        </strong>
                      </span>
                    )}
                    {!isDirect && quota.isAdditive && quota.existingCount > 0 && (
                      <span>
                        Already Assigned:{" "}
                        <strong className="text-amber-700">
                          {formatTarget(quota.existingTotalTarget)} {unitLabel}
                        </strong>{" "}
                        ({quota.existingCount})
                      </span>
                    )}
                    {!isDirect && quota.isDirectBasis && quota.existingCount > 0 && (
                      <span>
                        Deliverables Assigned:{" "}
                        <strong className="text-amber-700">
                          {formatBasisNumber(quota.existingTotalBasis)} /{" "}
                          {formatBasisNumber(quota.cascadeBasis)} {basisUnitLabel}
                        </strong>{" "}
                        ({quota.existingCount})
                      </span>
                    )}
                    {!isDirect &&
                      !quota.isAdditive &&
                      !quota.isDirectBasis &&
                      quota.existingCount > 0 && (
                        <span>
                          Already assigned to {quota.existingCount} recipient
                          {quota.existingCount === 1 ? "" : "s"}
                        </span>
                      )}
                    {mode === "HYBRID" && kpi.managerRetentionPercent && (
                      <span>
                        Cascade portion: {100 - kpi.managerRetentionPercent}%
                      </span>
                    )}
                    {kpi.calculationBasisSource === "DIRECT_VALUE" && (
                      <span>Deliverables allocation required</span>
                    )}
                    {kpi.calculationBasisSource === "LINKED_KPI" && (
                      <span className="text-blue-700">
                        Requires linked denominator KPI:{" "}
                        {kpis.find(
                          (candidate) =>
                            candidate.kpiId === kpi.weightingBasisKpiId,
                        )?.name || "not available in this objective"}
                      </span>
                    )}
                    {isRequiredBasis && (
                      <span className="text-blue-700">
                        Automatically included as a selected KPI denominator
                      </span>
                    )}
                    {isDirect && <span>Direct KPI: not cascaded</span>}
                  </div>
                </div>
                <Badge
                  variant={kpi.status === "APPROVED" ? "default" : "secondary"}
                >
                  {kpi.status}
                </Badge>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
