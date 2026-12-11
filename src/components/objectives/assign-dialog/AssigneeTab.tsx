"use client";

import React from "react";
import { TabsContent } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Search } from "lucide-react";
import type { Division, Department, Employee } from "@/types/graphql";
import { useAssignmentContext } from "@/context/AssignmentContext";
import { useAssignmentData } from "@/hooks/objectives/useAssignmentData";
import { getDetailedUnitLabel } from "@/utils/unitTypeDetection";

export function AssigneeTab({
  type,
}: { type: "DIVISION" | "DEPARTMENT" | "UNIT" | "PERSONNEL" }) {
  const {
    searchTerm,
    setSearchTerm,
    selectedAssignees,
    toggleAssignee,
    sourceObjective,
    availableKPIs,
    selectedKPIs,
    existingAllocationsByKpiId,
  } = useAssignmentContext();

  const { items, loading, error } = useAssignmentData(type);

  const getDisplayName = (item: any) => {
    if (type === "PERSONNEL") {
      return (item as Employee).fullName;
    }
    return item.name;
  };

  const getId = (item: any) => {
    if (type === "DIVISION") {
      return (item as Division).divisionId;
    } else if (type === "DEPARTMENT") {
      return (item as Department).departmentId;
    } else if (type === "UNIT") {
      return item.unitId ?? item.teamId;
    }
    return (item as Employee).employeeId;
  };

  const renderItemDetails = (item: any) => {
    switch (type) {
      case "DIVISION": {
        const division = item as Division;
        return (
          <>
            <p className="text-sm text-gray-500">
              Manager: {division.head?.fullName || "No Manager"}
            </p>
            <p className="text-sm text-gray-500">
              Departments: {division.departments?.length || 0}
            </p>
          </>
        );
      }
      case "DEPARTMENT": {
        const department = item as Department;
        return (
          <>
            <p className="text-sm text-gray-500">
              Manager: {department.head?.fullName || "No Manager"}
            </p>
            <p className="text-sm text-gray-500">
              Division: {department.division?.name || "No Division"}
            </p>
            <p className="text-sm text-gray-500">
              Employees: {department.employees?.length || 0}
            </p>
          </>
        );
      }
      case "UNIT": {
        const unit = item;
        return (
          <>
            <p className="text-sm text-gray-500">
              Unit Lead: {(unit.unitLead ?? unit.teamLead)?.fullName || "No Unit Lead"}
            </p>
            {unit.department?.name && (
              <p className="text-sm text-gray-500">
                Department: {unit.department.name}
              </p>
            )}
            {(unit.division ?? unit.department?.division)?.name && (
              <p className="text-sm text-gray-500">
                Division: {(unit.division ?? unit.department?.division)?.name}
              </p>
            )}
          </>
        );
      }
      case "PERSONNEL": {
        const employee = item as Employee;
        return (
          <>
            <p className="text-sm text-gray-500">Email: {employee.email}</p>
            <p className="text-sm text-gray-500">Role: {employee.role}</p>
            <p className="text-sm text-gray-500">Status: {employee.status}</p>
            {employee.departments && employee.departments.length > 0 && (
              <p className="text-sm text-gray-500">
                Department: {employee.departments.map((d) => d.name).join(", ")}
              </p>
            )}
          </>
        );
      }
    }
  };

  const pluralType =
    type === "DIVISION"
      ? "Divisions"
      : type === "DEPARTMENT"
        ? "Departments"
        : type === "UNIT"
          ? "Units"
          : "Employees";

  // Typing issue workaround: hooks return broad types, needed for specific rendering
  // Ideally, useAssignmentData would return generic type T based on assignType.
  const castItems = items as (Division | Department | Employee)[];

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label>Search {pluralType}</Label>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
          <Input
            placeholder={`Search ${pluralType.toLowerCase()}...`}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10"
          />
        </div>
      </div>

      <div className="grid gap-2 max-h-48 overflow-y-auto">
        {loading && (
          <div className="p-4 text-center text-gray-500">
            Loading {pluralType.toLowerCase()}...
          </div>
        )}
        {!loading && castItems.length === 0 && (
          <div className="p-8 text-center text-gray-500 border-2 border-dashed rounded-lg">
            {type === "PERSONNEL" ? (
              <div className="space-y-2">
                <p className="font-medium text-gray-500 italic">
                  {(() => {
                    const effectiveLevel = sourceObjective?.assigneeType || sourceObjective?.type;
                    return effectiveLevel === "DEPARTMENT"
                      ? "No employees found in this department"
                      : effectiveLevel === "UNIT"
                        ? "No employees found in this unit"
                        : effectiveLevel === "DIVISION"
                          ? "Searching for employees in this division..."
                          : "No personnel available for selection";
                  })()}
                </p>
                <p className="text-xs">
                  Make sure employees are assigned to the relevant departments in your organization.
                </p>
              </div>
            ) : (
              <p>No {pluralType.toLowerCase()} found</p>
            )}
          </div>
        )}
        {castItems.map((item) => {
          const id = getId(item);
          const name = getDisplayName(item);
          const isSelected = selectedAssignees.some((a) => a.id === id);
          const matchedExisting = selectedKPIs
            .map((kpiId) => {
              const alloc = existingAllocationsByKpiId[kpiId]?.allocations.find(
                (a) =>
                  a.assigneeId === id &&
                  (!a.assigneeType || a.assigneeType === type),
              );
              if (!alloc) return null;
              return {
                kpi: availableKPIs.find((k) => k.kpiId === kpiId),
                alloc,
              };
            })
            .filter(
              (
                entry,
              ): entry is {
                kpi: (typeof availableKPIs)[number] | undefined;
                alloc: NonNullable<
                  (typeof existingAllocationsByKpiId)[string]
                >["allocations"][number];
              } => entry !== null,
            );

          return (
            <div
              key={id}
              className={`p-3 border rounded-lg transition-colors ${isSelected
                ? "border-blue-500 bg-blue-50"
                : "border-gray-200 hover:border-gray-300"
                }`}
            >
              <div className="flex items-center gap-3">
                <Checkbox
                  checked={isSelected}
                  onCheckedChange={(checked) =>
                    toggleAssignee({ id, name, type }, checked as boolean)
                  }
                />
                <div className="flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="font-medium">{name}</h4>
                    {matchedExisting.length > 0 && (
                      <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                        {matchedExisting.length === 1 && matchedExisting[0].kpi
                          ? `Already assigned: ${matchedExisting[0].alloc.targetValue.toLocaleString()} ${getDetailedUnitLabel(matchedExisting[0].kpi)}`
                          : `Already assigned (${matchedExisting.length} KPIs)`}
                      </span>
                    )}
                  </div>
                  {renderItemDetails(item)}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

