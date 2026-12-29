"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Building2, Layers, RotateCcw, Search } from "lucide-react";

export interface SharedKPIUnit {
  sharedKpiId: string;
  name: string;
  achievementScore: number;
  division?: {
    divisionId: string;
    name: string;
  } | null;
  department?: {
    departmentId: string;
    name: string;
    division?: {
      divisionId: string;
      name: string;
    } | null;
  } | null;
}

export function getUnitKind(
  unit: SharedKPIUnit,
): "division" | "department" | "ssu" {
  if (!unit.department) return "division";
  if (unit.department.division) return "department";
  return "ssu";
}

export function getUnitDisplayName(unit: SharedKPIUnit): string {
  if (unit.department) return unit.department.name;
  return unit.division?.name || unit.name;
}

interface SharedUnitsPickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employeeName: string;
  employeeTitle?: string;
  expectedSharedWeight: number;
  units: SharedKPIUnit[];
  initialWeights: Record<string, number>;
  saving?: boolean;
  onApply: (weights: Record<string, number>) => boolean | void | Promise<boolean | void>;
}

export function SharedUnitsPickerDialog({
  open,
  onOpenChange,
  employeeName,
  employeeTitle,
  expectedSharedWeight,
  units,
  initialWeights,
  saving = false,
  onApply,
}: SharedUnitsPickerDialogProps) {
  const [draftWeights, setDraftWeights] = useState<Record<string, number>>({});
  const [query, setQuery] = useState("");
  const wasOpenRef = useRef(false);

  // Only initialize draft weights when the dialog transitions from closed -> open
  // so parent re-renders (e.g. background queries finishing) never wipe user edits.
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setDraftWeights({ ...initialWeights });
      setQuery("");
    }
    wasOpenRef.current = open;
  }, [open, initialWeights]);

  const groups = useMemo(() => {
    const term = query.trim().toLowerCase();
    const matches = (label: string, groupLabel: string) =>
      !term ||
      label.toLowerCase().includes(term) ||
      groupLabel.toLowerCase().includes(term);

    const divisionMap = new Map<
      string,
      {
        key: string;
        label: string;
        divisionUnit: SharedKPIUnit | null;
        departments: SharedKPIUnit[];
      }
    >();
    const ssus: SharedKPIUnit[] = [];

    for (const unit of units) {
      const kind = getUnitKind(unit);
      if (kind === "division") {
        const divId = unit.division?.divisionId || unit.sharedKpiId;
        const label = unit.division?.name || unit.name;
        const existing = divisionMap.get(divId) || {
          key: divId,
          label,
          divisionUnit: null,
          departments: [],
        };
        existing.divisionUnit = unit;
        divisionMap.set(divId, existing);
      } else if (kind === "department") {
        const divId = unit.department!.division!.divisionId;
        const label = unit.department!.division!.name;
        const existing = divisionMap.get(divId) || {
          key: divId,
          label,
          divisionUnit: null,
          departments: [],
        };
        existing.departments.push(unit);
        divisionMap.set(divId, existing);
      } else {
        ssus.push(unit);
      }
    }

    const divisionGroups = Array.from(divisionMap.values())
      .map((g) => ({
        ...g,
        divisionUnit:
          g.divisionUnit &&
          matches(getUnitDisplayName(g.divisionUnit), g.label)
            ? g.divisionUnit
            : null,
        departments: g.departments
          .filter((d) => matches(getUnitDisplayName(d), g.label))
          .sort((a, b) =>
            getUnitDisplayName(a).localeCompare(getUnitDisplayName(b)),
          ),
      }))
      .filter((g) => g.divisionUnit || g.departments.length > 0)
      .sort((a, b) => a.label.localeCompare(b.label));

    const filteredSsus = ssus
      .filter((s) => matches(getUnitDisplayName(s), "Independent SSUs"))
      .sort((a, b) =>
        getUnitDisplayName(a).localeCompare(getUnitDisplayName(b)),
      );

    return { divisionGroups, filteredSsus };
  }, [units, query]);

  const totalAssigned = useMemo(
    () =>
      units.reduce(
        (sum, u) => sum + (Number(draftWeights[u.sharedKpiId]) || 0),
        0,
      ),
    [units, draftWeights],
  );

  const totalEarned = useMemo(
    () =>
      units.reduce((sum, u) => {
        const w = Number(draftWeights[u.sharedKpiId]) || 0;
        const ach = Number(u.achievementScore) || 0;
        return sum + (ach / 100) * w;
      }, 0),
    [units, draftWeights],
  );

  const diff = Number((totalAssigned - expectedSharedWeight).toFixed(2));
  const isExact = Math.abs(diff) < 0.01;

  const setWeight = (sharedKpiId: string, raw: string) => {
    const val = raw === "" ? 0 : parseFloat(raw);
    setDraftWeights((prev) => ({
      ...prev,
      [sharedKpiId]: Number.isFinite(val) && val >= 0 ? val : 0,
    }));
  };

  const handleClear = () => {
    const cleared: Record<string, number> = {};
    for (const u of units) {
      cleared[u.sharedKpiId] = 0;
    }
    setDraftWeights(cleared);
  };

  const renderUnitRow = (
    unit: SharedKPIUnit,
    kind: "division" | "department" | "ssu",
  ) => {
    const weight = Number(draftWeights[unit.sharedKpiId]) || 0;
    const live = Number(unit.achievementScore) || 0;
    const earned = (live / 100) * weight;
    const isSelected = weight > 0;

    return (
      <div
        key={unit.sharedKpiId}
        className={`flex items-center justify-between gap-3 rounded-md px-3 py-2 transition-colors ${
          kind === "department" ? "ml-5 border-l-2 border-muted pl-3" : ""
        } ${
          isSelected
            ? "bg-indigo-50/70 dark:bg-indigo-950/30 ring-1 ring-indigo-200 dark:ring-indigo-800"
            : "hover:bg-muted/60"
        }`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-medium truncate">
              {getUnitDisplayName(unit)}
            </span>
            {kind === "division" && (
              <Badge className="bg-indigo-100 text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-200 text-[10px] px-1.5 py-0">
                Whole Division
              </Badge>
            )}
            {kind === "ssu" && (
              <Badge className="bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-200 text-[10px] px-1.5 py-0">
                SSU
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Live KPI Score: <span className="font-medium">{live.toFixed(1)}%</span>
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="flex items-center gap-1">
            <Input
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={weight === 0 ? "" : weight}
              placeholder="0"
              onChange={(e) => setWeight(unit.sharedKpiId, e.target.value)}
              className="w-20 h-8 text-right text-sm"
            />
            <span className="text-xs text-muted-foreground w-3">%</span>
          </div>
          <div className="w-16 text-right text-xs font-medium tabular-nums">
            {isSelected ? (
              <span className="text-indigo-700 dark:text-indigo-300">
                +{earned.toFixed(2)}
              </span>
            ) : (
              <span className="text-muted-foreground">0.00</span>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Select Shared Units — {employeeName}</DialogTitle>
          <DialogDescription>
            {employeeTitle ? `${employeeTitle} · ` : ""}
            Assign up to{" "}
            <span className="font-semibold text-foreground">
              {expectedSharedWeight}%
            </span>{" "}
            from any combination of Whole Divisions, Departments, or Independent
            SSUs. Scores are fetched live from KPI scorecards.
          </DialogDescription>
        </DialogHeader>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search division, department, or SSU..."
            className="pl-9"
          />
        </div>

        <div className="flex-1 overflow-y-auto pr-1 space-y-4 py-1">
          {groups.divisionGroups.map((group) => (
            <div
              key={group.key}
              className="rounded-lg border bg-card p-3 space-y-1.5"
            >
              <div className="flex items-center gap-2 px-1 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <Building2 className="h-3.5 w-3.5" />
                <span>{group.label}</span>
              </div>
              {group.divisionUnit && renderUnitRow(group.divisionUnit, "division")}
              {group.departments.map((dept) => renderUnitRow(dept, "department"))}
            </div>
          ))}

          {groups.filteredSsus.length > 0 && (
            <div className="rounded-lg border bg-card p-3 space-y-1.5">
              <div className="flex items-center gap-2 px-1 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <Layers className="h-3.5 w-3.5" />
                <span>Independent SSUs</span>
              </div>
              {groups.filteredSsus.map((ssu) => renderUnitRow(ssu, "ssu"))}
            </div>
          )}

          {groups.divisionGroups.length === 0 &&
            groups.filteredSsus.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-6">
                No matching units found.
              </p>
            )}
        </div>

        <div className="flex items-center justify-between gap-4 rounded-lg bg-muted px-3 py-2 text-sm">
          <div className="flex items-center gap-2 flex-wrap">
            <span>
              Assigned:{" "}
              <span
                className={`font-semibold ${
                  isExact
                    ? "text-emerald-600 dark:text-emerald-400"
                    : diff > 0
                      ? "text-red-600 dark:text-red-400"
                      : "text-amber-600 dark:text-amber-400"
                }`}
              >
                {totalAssigned.toFixed(1)}%
              </span>{" "}
              / {expectedSharedWeight}%
            </span>
            {!isExact && (
              <span className="text-xs text-muted-foreground">
                ({diff > 0 ? `${diff.toFixed(1)}% over` : `${Math.abs(diff).toFixed(1)}% remaining`})
              </span>
            )}
          </div>
          <div className="text-xs sm:text-sm font-medium tabular-nums">
            Shared Value:{" "}
            <span className="text-indigo-700 dark:text-indigo-300 font-semibold">
              +{totalEarned.toFixed(2)}
            </span>
          </div>
        </div>

        <DialogFooter className="flex items-center justify-between sm:justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleClear}
            className="gap-1.5"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Clear all
          </Button>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={saving}
              onClick={async () => {
                const ok = await onApply(draftWeights);
                if (ok !== false) {
                  onOpenChange(false);
                }
              }}
            >
              {saving ? "Saving..." : "Save & Apply"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
