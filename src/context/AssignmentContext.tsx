"use client";

import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useMemo,
} from "react";
import type { Objective, Kpi } from "@/types/graphql";
import {
  buildEmptyRatioQuarters,
  buildFullSupervisoryRatioQuarters,
  computeRatioTargetFromQuarters,
  extractParentRatioFormulaPool,
  type FormulaQuarterPlanLike,
  type ParentRatioFormulaPool,
  type RatioFormulaQuarterAllocation,
} from "@/lib/objectives/ratioFormulaCascade";

export type AssigneeType = "DIVISION" | "DEPARTMENT" | "UNIT" | "PERSONNEL";

export interface Assignment {
  assigneeId: string;
  assigneeType: AssigneeType;
  assigneeName: string;
  kpis: string[]; // KPI IDs to be assigned
}

export interface ExistingAllocation {
  assigneeId: string;
  assigneeType?: string;
  assigneeName?: string;
  targetValue: number;
  directBasisValue?: string;
  targets?: Array<{ timeline: string; target: number }>;
}

export interface ExistingKpiAllocations {
  totalTarget: number;
  totalBasis: number;
  allocations: ExistingAllocation[];
}

interface AssignmentContextType {
  // Configuration
  sourceObjective: Objective | null;
  availableKPIs: Kpi[];

  // Existing Allocations from prior sessions
  existingAllocationsByKpiId: Record<string, ExistingKpiAllocations>;

  // Search & Filter State
  searchTerm: string;
  setSearchTerm: (term: string) => void;

  // Selection State
  assigneeType: AssigneeType;
  setAssigneeType: (type: AssigneeType) => void;

  selectedAssignees: { id: string; name: string; type: AssigneeType }[]; // Objects of currently selected items in the tab
  toggleAssignee: (
    assignee: { id: string; name: string; type: AssigneeType },
    checked: boolean,
  ) => void;
  clearSelectedAssignees: () => void;

  selectedKPIs: string[]; // IDs of KPIs selected for the NEXT assignment
  toggleKPI: (id: string, checked: boolean) => void;
  selectAllKPIs: (checked: boolean) => void;

  // Assignments State (The list of "staged" assignments)
  assignments: Assignment[];
  addAssignment: (assignment: Assignment) => void;
  removeAssignment: (assigneeId: string) => void;
  clearAssignments: () => void;

  // Target values for assignments (kpiId -> assigneeId -> value)
  targets: Record<string, Record<string, number | null>>; // kpiId -> { assigneeId: targetValue }
  setTarget: (kpiId: string, assigneeId: string, value: number | null) => void;
  directBasisAllocations: Record<string, Record<string, string>>;
  setDirectBasisAllocation: (
    kpiId: string,
    assigneeId: string,
    value: string,
  ) => void;

  // Formula quarter numerator/denominator allocations for RATIO_FORMULA KPIs
  ratioFormulaPools: Record<string, ParentRatioFormulaPool>;
  existingChildFormulaPlans: Record<string, Record<string, FormulaQuarterPlanLike[]>>;
  formulaQuarterAllocations: Record<
    string,
    Record<string, RatioFormulaQuarterAllocation[]>
  >;
  setFormulaQuarterAllocation: (
    kpiId: string,
    assigneeId: string,
    quarterNumber: 1 | 2 | 3 | 4,
    field: "numeratorPlannedValue" | "denominatorPlannedValue",
    value: string,
  ) => void;
  setChildFormulaQuarterAllocations: (
    kpiId: string,
    assigneeId: string,
    rows: RatioFormulaQuarterAllocation[],
  ) => void;

  // Bulk Assignment Helper
  bulkAssignmentValues: Record<string, number>;
  setBulkAssignmentValue: (kpiId: string, value: number) => void;
}

const AssignmentContext = createContext<AssignmentContextType | undefined>(
  undefined,
);

export function AssignmentProvider({
  children,
  objective,
  kpis,
  existingAllocations = {},
  parentFormulaPlans = {},
  existingChildFormulaPlans = {},
}: {
  children: React.ReactNode;
  objective: Objective;
  kpis: Kpi[];
  existingAllocations?: Record<string, ExistingKpiAllocations>;
  parentFormulaPlans?: Record<string, FormulaQuarterPlanLike[]>;
  existingChildFormulaPlans?: Record<string, Record<string, FormulaQuarterPlanLike[]>>;
}) {
  // State
  const [searchTerm, setSearchTerm] = useState("");

  // Initialize assigneeType based on the current objective level. For older cascaded
  // objectives, `type` may still be CORPORATE, so prefer `assigneeType` when present.
  const [assigneeType, setAssigneeType] = useState<AssigneeType>(() => {
    const currentLevel = objective.assigneeType || objective.type;
    if (currentLevel === "DIVISION") return "DEPARTMENT";
    if (currentLevel === "DEPARTMENT") return "UNIT";
    if (currentLevel === "UNIT") return "PERSONNEL";
    return "DIVISION"; // Default for CORPORATE or others
  });

  const [selectedAssignees, setSelectedAssignees] = useState<
    { id: string; name: string; type: AssigneeType }[]
  >([]);

  const assignableKPIs = useMemo(
    () => kpis.filter((k) => (k.kpiMode || "AGGREGATED") !== "DIRECT"),
    [kpis],
  );

  // Auto-select all cascade-able KPIs by default. DIRECT KPIs stay with the current manager.
  const [selectedKPIs, setSelectedKPIs] = useState<string[]>(() =>
    assignableKPIs.map((k) => k.kpiId),
  );

  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [targets, setTargets] = useState<
    Record<string, Record<string, number | null>>
  >({});
  const [directBasisAllocations, setDirectBasisAllocations] = useState<
    Record<string, Record<string, string>>
  >({});
  const [formulaQuarterAllocations, setFormulaQuarterAllocations] = useState<
    Record<string, Record<string, RatioFormulaQuarterAllocation[]>>
  >({});
  const [bulkAssignmentValues, setBulkAssignmentValues] = useState<
    Record<string, number>
  >({});

  const ratioFormulaPools = useMemo(() => {
    const pools: Record<string, ParentRatioFormulaPool> = {};
    for (const kpi of kpis) {
      const pool = extractParentRatioFormulaPool(kpi, parentFormulaPlans[kpi.kpiId]);
      if (pool) {
        pools[kpi.kpiId] = pool;
      }
    }
    return pools;
  }, [kpis, parentFormulaPlans]);

  // Actions
  const toggleAssignee = useCallback(
    (
      assignee: { id: string; name: string; type: AssigneeType },
      checked: boolean,
    ) => {
      setSelectedAssignees((prev) =>
        checked
          ? [...prev, assignee]
          : prev.filter((a) => a.id !== assignee.id),
      );
    },
    [],
  );

  const clearSelectedAssignees = useCallback(() => {
    setSelectedAssignees([]);
  }, []);

  const toggleKPI = useCallback(
    (id: string, checked: boolean) => {
      const selectedKpi = assignableKPIs.find((k) => k.kpiId === id);
      if (checked && !selectedKpi) return;

      setSelectedKPIs((prev) => {
        if (!checked) {
          const requiredBySelectedRate = assignableKPIs.some(
            (kpi) =>
              prev.includes(kpi.kpiId) &&
              kpi.calculationBasisSource === "LINKED_KPI" &&
              kpi.weightingBasisKpiId === id,
          );
          return requiredBySelectedRate
            ? prev
            : prev.filter((selectedId) => selectedId !== id);
        }
        const linkedBasisId =
          selectedKpi?.calculationBasisSource === "LINKED_KPI"
            ? selectedKpi.weightingBasisKpiId
            : null;
        if (linkedBasisId && !prev.includes(linkedBasisId)) {
          return [...prev, id, linkedBasisId];
        }
        return [...prev, id];
      });
    },
    [assignableKPIs],
  );

  const selectAllKPIs = useCallback(
    (checked: boolean) => {
      setSelectedKPIs(checked ? assignableKPIs.map((k) => k.kpiId) : []);
    },
    [assignableKPIs],
  );

  const addAssignment = useCallback((newAssignment: Assignment) => {
    setAssignments((prev) => {
      const existingIndex = prev.findIndex(
        (a) =>
          a.assigneeId === newAssignment.assigneeId &&
          a.assigneeType === newAssignment.assigneeType,
      );

      if (existingIndex >= 0) {
        // Merge KPIs
        const updated = [...prev];
        const existing = updated[existingIndex];
        const mergedKPIs = Array.from(
          new Set([...existing.kpis, ...newAssignment.kpis]),
        );
        updated[existingIndex] = { ...existing, kpis: mergedKPIs };
        return updated;
      }

      return [...prev, newAssignment];
    });

    // Seed formula allocations & computed target for split-eligible RATIO_FORMULA KPIs
    for (const kpiId of newAssignment.kpis) {
      const pool = ratioFormulaPools[kpiId];
      if (!pool) continue;
      if (pool.isSupervisoryMode) {
        const rows = buildFullSupervisoryRatioQuarters(pool);
        const computed = computeRatioTargetFromQuarters(
          rows,
          pool.multiplier,
          pool.temporalRollupMethod,
        );
        setFormulaQuarterAllocations((prev) => ({
          ...prev,
          [kpiId]: {
            ...(prev[kpiId] || {}),
            [newAssignment.assigneeId]: prev[kpiId]?.[newAssignment.assigneeId] ?? rows,
          },
        }));
        setTargets((prevTargets) => {
          if (prevTargets[kpiId]?.[newAssignment.assigneeId] !== undefined) {
            return prevTargets;
          }
          return {
            ...prevTargets,
            [kpiId]: {
              ...(prevTargets[kpiId] || {}),
              [newAssignment.assigneeId]: computed,
            },
          };
        });
      } else {
        setFormulaQuarterAllocations((prev) => {
          if (prev[kpiId]?.[newAssignment.assigneeId]) return prev;
          return {
            ...prev,
            [kpiId]: {
              ...(prev[kpiId] || {}),
              [newAssignment.assigneeId]: buildEmptyRatioQuarters(),
            },
          };
        });
      }
    }
  }, [ratioFormulaPools]);

  const removeAssignment = useCallback((assigneeId: string) => {
    setAssignments((prev) =>
      prev.filter((assignment) => assignment.assigneeId !== assigneeId),
    );
    // Task 2.2: Cleanly purge removed assignee's data from targets and basis maps
    setTargets((prev) => {
      let modified = false;
      const next: Record<string, Record<string, number | null>> = {};
      for (const [kpiId, assigneeMap] of Object.entries(prev)) {
        if (assigneeMap && assigneeId in assigneeMap) {
          modified = true;
          const { [assigneeId]: _, ...rest } = assigneeMap;
          next[kpiId] = rest;
        } else {
          next[kpiId] = assigneeMap;
        }
      }
      return modified ? next : prev;
    });
    setDirectBasisAllocations((prev) => {
      let modified = false;
      const next: Record<string, Record<string, string>> = {};
      for (const [kpiId, basisMap] of Object.entries(prev)) {
        if (basisMap && assigneeId in basisMap) {
          modified = true;
          const { [assigneeId]: _, ...rest } = basisMap;
          next[kpiId] = rest;
        } else {
          next[kpiId] = basisMap;
        }
      }
      return modified ? next : prev;
    });
    setFormulaQuarterAllocations((prev) => {
      let modified = false;
      const next: Record<string, Record<string, RatioFormulaQuarterAllocation[]>> = {};
      for (const [kpiId, ratioMap] of Object.entries(prev)) {
        if (ratioMap && assigneeId in ratioMap) {
          modified = true;
          const { [assigneeId]: _, ...rest } = ratioMap;
          next[kpiId] = rest;
        } else {
          next[kpiId] = ratioMap;
        }
      }
      return modified ? next : prev;
    });
  }, []);

  const clearAssignments = useCallback(() => {
    setAssignments([]);
    setTargets({});
    setDirectBasisAllocations({});
    setFormulaQuarterAllocations({});
  }, []);

  const setTarget = useCallback(
    (kpiId: string, assigneeId: string, value: number | null) => {
      setTargets((prev) => ({
        ...prev,
        [kpiId]: {
          ...(prev[kpiId] || {}),
          [assigneeId]: value,
        },
      }));
    },
    [],
  );

  const setDirectBasisAllocation = useCallback(
    (kpiId: string, assigneeId: string, value: string) => {
      setDirectBasisAllocations((prev) => ({
        ...prev,
        [kpiId]: {
          ...(prev[kpiId] || {}),
          [assigneeId]: value,
        },
      }));
    },
    [],
  );

  const setBulkAssignmentValue = useCallback((kpiId: string, value: number) => {
    setBulkAssignmentValues((prev) => ({
      ...prev,
      [kpiId]: value,
    }));
  }, []);

  const setChildFormulaQuarterAllocations = useCallback(
    (
      kpiId: string,
      assigneeId: string,
      rows: RatioFormulaQuarterAllocation[],
    ) => {
      setFormulaQuarterAllocations((prev) => ({
        ...prev,
        [kpiId]: {
          ...(prev[kpiId] || {}),
          [assigneeId]: rows,
        },
      }));
      const pool = ratioFormulaPools[kpiId];
      if (pool) {
        const computed = computeRatioTargetFromQuarters(
          rows,
          pool.multiplier,
          pool.temporalRollupMethod,
        );
        setTargets((prev) => ({
          ...prev,
          [kpiId]: {
            ...(prev[kpiId] || {}),
            [assigneeId]: computed,
          },
        }));
      }
    },
    [ratioFormulaPools],
  );

  const setFormulaQuarterAllocation = useCallback(
    (
      kpiId: string,
      assigneeId: string,
      quarterNumber: 1 | 2 | 3 | 4,
      field: "numeratorPlannedValue" | "denominatorPlannedValue",
      value: string,
    ) => {
      const currentRows =
        formulaQuarterAllocations[kpiId]?.[assigneeId] ??
        buildEmptyRatioQuarters();
      const nextRows = currentRows.map((row) =>
        row.quarterNumber === quarterNumber ? { ...row, [field]: value } : row,
      );
      setFormulaQuarterAllocations((prev) => ({
        ...prev,
        [kpiId]: {
          ...(prev[kpiId] || {}),
          [assigneeId]: nextRows,
        },
      }));
      const pool = ratioFormulaPools[kpiId];
      if (pool) {
        const computed = computeRatioTargetFromQuarters(
          nextRows,
          pool.multiplier,
          pool.temporalRollupMethod,
        );
        setTargets((prevTargets) => ({
          ...prevTargets,
          [kpiId]: {
            ...(prevTargets[kpiId] || {}),
            [assigneeId]: computed,
          },
        }));
      }
    },
    [formulaQuarterAllocations, ratioFormulaPools],
  );

  const value = useMemo(
    () => ({
      sourceObjective: objective,
      availableKPIs: kpis,
      existingAllocationsByKpiId: existingAllocations,
      searchTerm,
      setSearchTerm,
      assigneeType,
      setAssigneeType,
      selectedAssignees,
      toggleAssignee,
      clearSelectedAssignees,
      selectedKPIs,
      toggleKPI,
      selectAllKPIs,
      assignments,
      addAssignment,
      removeAssignment,
      clearAssignments,
      targets,
      setTarget,
      directBasisAllocations,
      setDirectBasisAllocation,
      ratioFormulaPools,
      existingChildFormulaPlans,
      formulaQuarterAllocations,
      setFormulaQuarterAllocation,
      setChildFormulaQuarterAllocations,
      bulkAssignmentValues,
      setBulkAssignmentValue,
    }),
    [
      objective,
      kpis,
      existingAllocations,
      searchTerm,
      assigneeType,
      selectedAssignees,
      selectedKPIs,
      assignments,
      targets,
      directBasisAllocations,
      ratioFormulaPools,
      existingChildFormulaPlans,
      formulaQuarterAllocations,
      bulkAssignmentValues,
      toggleAssignee,
      clearSelectedAssignees,
      toggleKPI,
      selectAllKPIs,
      addAssignment,
      removeAssignment,
      clearAssignments,
      setTarget,
      setDirectBasisAllocation,
      setFormulaQuarterAllocation,
      setChildFormulaQuarterAllocations,
      setBulkAssignmentValue,
    ],
  );

  return (
    <AssignmentContext.Provider value={value}>
      {children}
    </AssignmentContext.Provider>
  );
}

export function useAssignmentContext() {
  const context = useContext(AssignmentContext);
  if (context === undefined) {
    throw new Error(
      "useAssignmentContext must be used within an AssignmentProvider",
    );
  }
  return context;
}
