"use client";

import React, { useMemo } from "react";
import { DndContext, DragOverlay } from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { Table, TableBody, TableRow, TableCell } from "@/components/ui/table";
import { ChevronDown, ChevronRight, GripVertical } from "lucide-react";
import { Objective, Kpi } from "@/types/graphql";
export type { Objective };
import { useObjectiveTableLogic } from "./useObjectiveTableLogic";
import ObjectiveTableHeader from "./ObjectiveTableHeader";
import ObjectiveTableRow from "./ObjectiveTableRow";
import ExpandedKPIs from "./ExpandedKPIs";
import { useTableColumnControls } from "@/hooks/table/useTableColumnControls";
import { usesAnnualOnlyKpiTargets } from "@/lib/objectives/kpiWeightScope";

interface ObjectiveTableProps {
  objectives: Objective[];
  allObjectives?: Objective[];
  kpis: Kpi[];
  selected: string[];
  expanded: string | null;
  onSelect: (id: string) => void;
  onSelectAll?: () => void;
  onExpand: (id: string) => void;
  onObjectiveClick: (objective: Objective) => void;
  onViewObjective?: (objective: Objective) => void;
  onEditSuccess?: () => void;
  onDeleteObjective?: (objective: Objective) => void;
  onAssignSuccess?: () => void;
  loading?: boolean;
  error?: string;
  objectiveRejectionReasons?: Record<string, string>;
  kpiRejectionReasons?: Record<string, string>;
  childQuartersByParentId?: Record<
    string,
    Record<string, { q1?: number; q2?: number; q3?: number; q4?: number }>
  >;
  enableSorting?: boolean;
  onOrderChange?: (objectives: Objective[]) => void;
  sortConfig?: { key: string; direction: "asc" | "desc" } | null;
  onSort?: (key: string) => void;
  groupBy?: "none" | "division" | "department" | "personnel";
  unitNames?: Record<string, string>;
  startIndex?: number;
  emptyTitle?: string;
  emptyDescription?: string;
  readOnly?: boolean;
}

const ObjectiveTable: React.FC<ObjectiveTableProps> = (props) => {
  const {
    objectives,
    allObjectives = objectives,
    kpis,
    selected,
    expanded,
    onSelect,
    onSelectAll,
    onExpand,
    onObjectiveClick,
    onViewObjective,
    onEditSuccess,
    onDeleteObjective,
    onAssignSuccess,
    loading = false,
    error,
    kpiRejectionReasons,
    childQuartersByParentId,
    enableSorting = false,
    onOrderChange,
    sortConfig = null,
    groupBy = "none",
    unitNames = {},
    startIndex = 0,
    emptyTitle = "No objectives found.",
    emptyDescription = "Change your filters or add a new objective.",
    readOnly = false,
  } = props;

  const columns = useMemo(
    () => [
      {
        id: "name",
        accessor: (obj: Objective) => {
          if (obj.parent) {
            return (obj.parent.title || obj.parent.name || "").trim();
          }
          return (obj.title || obj.name || "").trim();
        },
      },
      {
        id: "levelColumn",
        accessor: (obj: Objective) => {
          if (usesAnnualOnlyKpiTargets(obj)) return "N/A";
          if (obj.type === "PERSONNEL" || obj.assigneeType === "PERSONNEL") {
            return (
              unitNames[obj.assigneeId || ""] ||
              obj.ownerUser?.fullName ||
              (obj.title || obj.name || "").trim()
            );
          }
          return (obj.title || obj.name || "").trim();
        },
      },
      {
        id: "progress",
        accessor: (obj: Objective) =>
          obj.kpis && obj.kpis.length > 0
            ? obj.kpis.length
            : kpis.filter(
                (k) =>
                  k.objective?.objectiveId === obj.objectiveId ||
                  (k as any).strategicObjectiveId === obj.objectiveId,
              ).length,
      },
      {
        id: "status",
        accessor: (obj: Objective) => obj.status,
        filterFn: (obj: Objective, value: string) => obj.status === value,
      },
      {
        id: "createdAt",
        accessor: (obj: Objective) =>
          obj.createdAt ? new Date(obj.createdAt) : null,
      },
    ],
    [kpis, unitNames],
  );

  const { processedRows, getHeaderProps } = useTableColumnControls({
    rows: objectives,
    columns,
    initialSort: sortConfig
      ? { key: sortConfig.key, direction: sortConfig.direction }
      : { key: "createdAt", direction: "desc" },
  });

  const {
    groupedObjectives,
    groupKeys,
    columnHeaders,
    expandedGroups,
    toggleGroup,
    sensors,
    handleDragStart,
    handleDragEnd,
    objectiveIds,
    activeObjective,
  } = useObjectiveTableLogic({
    objectives: processedRows,
    allObjectives,
    kpis,
    groupBy,
    enableSorting,
    onOrderChange,
    sortConfig: null,
    startIndex,
  });

  // Calculate weight summary unconditionally before early returns so React hooks
  // always execute in the same order across loading, empty, error, and data renders.
  const distinctPersonnelAssignees =
    groupBy === "personnel"
      ? new Set(
          objectives
            .map((obj) => obj.assigneeId)
            .filter((id): id is string => Boolean(id)),
        )
      : new Set<string>();
  const isMultiAssigneePersonnelView =
    groupBy === "personnel" && distinctPersonnelAssignees.size > 1;

  // The total counts every allocated KPI weight, including rejected ones: a
  // rejected KPI still holds its share until it is fixed and resubmitted, so the
  // budget must not drop below 100% just because part of it was rejected.
  // The approved part is reported separately; the rest is still draft, pending
  // or rejected.
  const { totalWeight, approvedWeight } = useMemo(() => {
    const getObjWeights = (obj: Objective) => {
      const objectiveKPIs = kpis.filter(
        (k) =>
          k.objective?.objectiveId === obj.objectiveId ||
          (k as any).strategicObjectiveId === obj.objectiveId,
      );
      return objectiveKPIs.reduce(
        (acc, kpi) => {
          const weight = parseFloat(String(kpi.weight)) || 0;
          acc.total += weight;
          if (kpi.status === "APPROVED") acc.approved += weight;
          return acc;
        },
        { total: 0, approved: 0 },
      );
    };

    if (isMultiAssigneePersonnelView) {
      const byEmployee = new Map<string, { total: number; approved: number }>();
      objectives.forEach((obj) => {
        const key = obj.assigneeId || "unassigned";
        const current = byEmployee.get(key) || { total: 0, approved: 0 };
        const next = getObjWeights(obj);
        byEmployee.set(key, {
          total: current.total + next.total,
          approved: current.approved + next.approved,
        });
      });
      // Highest individual allocation, with that same employee's approved part.
      const highest = [...byEmployee.values()].reduce(
        (max, value) => (value.total > max.total ? value : max),
        { total: 0, approved: 0 },
      );
      return { totalWeight: highest.total, approvedWeight: highest.approved };
    }

    return objectives.reduce(
      (acc, obj) => {
        const next = getObjWeights(obj);
        return {
          totalWeight: acc.totalWeight + next.total,
          approvedWeight: acc.approvedWeight + next.approved,
        };
      },
      { totalWeight: 0, approvedWeight: 0 },
    );
  }, [objectives, kpis, isMultiAssigneePersonnelView]);

  if (loading) {
    return (
      <div className="rounded-lg border bg-white dark:bg-[#18181b] p-12 text-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto" />
        <p className="mt-4 text-gray-500 dark:text-gray-400 font-medium">
          Loading objectives...
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border bg-red-50 dark:bg-red-950/30 p-12 text-center">
        <p className="text-red-600 font-medium">
          Error loading objectives: {error}
        </p>
      </div>
    );
  }

  if (objectives.length === 0) {
    return (
      <div className="rounded-lg border border-dashed bg-gray-50/50 dark:bg-gray-800/30 p-12 text-center">
        <p className="text-gray-500 font-medium">{emptyTitle}</p>
        <p className="text-sm text-gray-400 mt-1">{emptyDescription}</p>
      </div>
    );
  }

  const allSelected =
    objectives.length > 0 &&
    objectives.every((obj) => selected.includes(obj.objectiveId));
  const totalColumnCount =
    (enableSorting ? 1 : 0) + (columnHeaders.showSecondColumn ? 1 : 0) + 9;

  const isWeightComplete = Math.abs(totalWeight - 100) < 0.01;
  const weightColor = isWeightComplete
    ? "text-green-600 bg-green-50 border-green-200"
    : totalWeight > 100
    ? "text-red-600 bg-red-50 border-red-200"
    : "text-amber-600 bg-amber-50 border-amber-200";

  const tableContent = (
    <Table>
      <ObjectiveTableHeader
        onSelectAll={onSelectAll}
        allSelected={allSelected}
        showLevelSpecificColumn={columnHeaders.showSecondColumn}
        columnHeaders={columnHeaders}
        enableSorting={enableSorting}
        getHeaderProps={getHeaderProps}
      />
      <TableBody>
        {groupBy === "none" && objectives.length > 0 && (
          <TableRow className="bg-gray-50/80 dark:bg-gray-800/50">
            <TableCell colSpan={totalColumnCount} className="px-6 py-3">
              <div className="flex items-center justify-end">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-gray-500 uppercase">
                    Total Weight Budget:
                  </span>
                  <span
                    className={`text-sm font-bold ${
                      totalWeight > 100 ? "text-red-600" : "text-blue-600"
                    }`}
                  >
                    {totalWeight.toFixed(1)}% / 100%
                  </span>
                </div>
              </div>
            </TableCell>
          </TableRow>
        )}
        {groupKeys.map((groupId) => {
          const groupObjectives = groupedObjectives[groupId];
          const isGroupExpanded =
            groupBy === "none" || expandedGroups[groupId] !== false;
          let groupName = unitNames[groupId];
          if (!groupName && groupId.includes("|")) {
            const [divPart, deptPart] = groupId.split("|");
            if (divPart === "Other") {
              groupName = unitNames[deptPart] || deptPart;
            } else {
              const deptName = unitNames[deptPart] || deptPart;
              const divName = unitNames[divPart];
              groupName = divName ? `${deptName} (${divName})` : deptName;
            }
          }
          if (!groupName) {
            groupName = groupId === "Unassigned" ? "Unassigned" : groupId;
          }

          const groupDistinctEmployees =
            groupBy === "personnel"
              ? new Set(
                  groupObjectives
                    .map((o) => o.assigneeId)
                    .filter((id): id is string => Boolean(id)),
                ).size
              : 0;

          const getGroupObjectiveWeight = (obj: Objective) => {
            const objKPIs =
              obj.kpis && obj.kpis.length > 0
                ? (obj.kpis as Kpi[]).filter((k) => k.status !== "REJECTED")
                : kpis.filter(
                    (k) =>
                      (k.objective?.objectiveId === obj.objectiveId ||
                        (k as any).strategicObjectiveId === obj.objectiveId) &&
                      k.status !== "REJECTED",
                  );
            return objKPIs.reduce((sum, kpi) => sum + (kpi.weight || 0), 0);
          };

          const groupWeight =
            groupBy === "personnel" && groupDistinctEmployees > 1
              ? (() => {
                  const byEmp = new Map<string, number>();
                  groupObjectives.forEach((obj) => {
                    const empKey = obj.assigneeId || "unassigned";
                    byEmp.set(
                      empKey,
                      (byEmp.get(empKey) || 0) + getGroupObjectiveWeight(obj),
                    );
                  });
                  return Math.max(0, ...byEmp.values());
                })()
              : groupObjectives.reduce(
                  (total, obj) => total + getGroupObjectiveWeight(obj),
                  0,
                );

          return (
            <React.Fragment key={groupId}>
              {groupBy !== "none" && (
                <TableRow
                  className="bg-gray-50/80 dark:bg-gray-800/50 hover:bg-gray-100/80 dark:hover:bg-gray-700/50 cursor-pointer transition-colors border-l-4 border-l-blue-500"
                  onClick={() => toggleGroup(groupId)}
                >
                  <TableCell colSpan={totalColumnCount} className="px-6 py-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        {expandedGroups[groupId] === false ? (
                          <ChevronRight className="h-4 w-4" />
                        ) : (
                          <ChevronDown className="h-4 w-4" />
                        )}
                        <span className="font-bold text-gray-700 dark:text-gray-300 text-sm">
                          {groupBy === "personnel"
                            ? `TEAM: ${groupName} (${groupObjectives.length})`
                            : `${groupBy.toUpperCase()}: ${groupName} (${groupObjectives.length})`}
                        </span>
                      </div>
                      
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-gray-500 uppercase">
                          {groupBy === "personnel" && groupDistinctEmployees > 1
                            ? "Max Employee Weight:"
                            : "Weight Budget:"}
                        </span>
                        <span
                          className={`text-sm font-bold ${
                            groupWeight > 100 ? "text-red-600" : "text-blue-600"
                          }`}
                        >
                          {groupWeight.toFixed(1)}% / 100%
                        </span>
                      </div>
                    </div>
                  </TableCell>
                </TableRow>
              )}
              {isGroupExpanded &&
                groupObjectives.map((obj, idx) => (
                  <React.Fragment key={obj.objectiveId}>
                    <ObjectiveTableRow
                      objective={obj}
                      idx={idx}
                      kpis={kpis}
                      selected={selected.includes(obj.objectiveId)}
                      onSelect={onSelect}
                      expanded={expanded === obj.objectiveId}
                      onExpand={onExpand}
                      onObjectiveClick={onObjectiveClick}
                      onViewObjective={onViewObjective}
                      onEditSuccess={onEditSuccess}
                      onDeleteObjective={onDeleteObjective}
                      onAssignSuccess={onAssignSuccess}
                      showLevelSpecificColumn={columnHeaders.showSecondColumn}
                      columnHeaders={columnHeaders}
                      unitNames={unitNames}
                      enableSorting={enableSorting}
                      allObjectives={allObjectives}
                      readOnly={readOnly}
                    />
                    {expanded === obj.objectiveId && (
                      <ExpandedKPIs
                        objective={obj}
                        objectiveKPIs={(
                          obj.kpis && obj.kpis.length > 0
                            ? (obj.kpis as Kpi[])
                            : kpis.filter(
                                (k) =>
                                  k.objective?.objectiveId === obj.objectiveId ||
                                  (k as any).strategicObjectiveId === obj.objectiveId,
                              )
                        ).map((k) => (k.objective ? k : { ...k, objective: obj }))}
                        totalColumnCount={totalColumnCount}
                        showReasonColumn={
                          !objectives.every((o) => o.type === "CORPORATE") &&
                          kpis.some((k) => k.status === "REJECTED")
                        }
                        kpiRejectionReasons={kpiRejectionReasons}
                        childQuartersByParentId={childQuartersByParentId}
                        allKpis={kpis}
                        enableSorting={enableSorting && !readOnly}
                        readOnly={readOnly}
                        onRefresh={onEditSuccess}
                      />
                    )}
                  </React.Fragment>
                ))}
            </React.Fragment>
          );
        })}
      </TableBody>
    </Table>
  );

  return (
    <>
      {/* Total Weight Display */}
      {objectives.length > 0 && (
        <div className={`flex items-center justify-between p-3 rounded-lg border mb-3 ${weightColor}`}>
          <div>
            <p className="text-sm font-medium">
              {isMultiAssigneePersonnelView
                ? "Max Employee KPI Weight"
                : "Total KPI Weight"}
            </p>
            <p className="text-xs opacity-75">
              {isMultiAssigneePersonnelView
                ? `${distinctPersonnelAssignees.size} employees shown (highest individual allocation)`
                : isWeightComplete
                  ? "All weights allocated"
                  : totalWeight > 100
                    ? "Exceeds 100%"
                    : `${(100 - totalWeight).toFixed(2)}% remaining`}
            </p>
            {totalWeight > 0 && (
              <p className="text-xs opacity-75">
                {approvedWeight.toFixed(2)}% approved ·{" "}
                {(totalWeight - approvedWeight).toFixed(2)}% still draft, pending or rejected
              </p>
            )}
          </div>
          <div className="text-right">
            <p className="text-2xl font-bold">{totalWeight.toFixed(2)}%</p>
            <p className="text-xs opacity-75">of 100%</p>
          </div>
        </div>
      )}

      <div className="rounded-lg border bg-white dark:bg-[#18181b] shadow-sm overflow-hidden">
      {enableSorting ? (
        <DndContext
          sensors={sensors}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={objectiveIds}
            strategy={verticalListSortingStrategy}
          >
            {tableContent}
          </SortableContext>
          <DragOverlay>
            {activeObjective ? (
              <div className="bg-white dark:bg-[#18181b] shadow-xl rounded-lg border-2 border-blue-400 p-4 opacity-95 flex items-center gap-3">
                <GripVertical className="h-5 w-5 text-blue-500" />
                <div>
                  <p className="font-bold text-gray-900 dark:text-gray-100">
                    {activeObjective.title ||
                      activeObjective.name ||
                      "Unnamed Objective"}
                  </p>
                  <p className="text-xs text-gray-500 uppercase font-medium">
                    {activeObjective.type} OBJECTIVE
                  </p>
                </div>
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      ) : (
        tableContent
      )}
      </div>
    </>
  );
};

export default ObjectiveTable;
