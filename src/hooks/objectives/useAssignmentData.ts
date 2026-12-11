"use client";

import { useQuery } from "@apollo/client";
import { useMemo } from "react";
import { GET_DIVISIONS } from "@/lib/graphql/queries/divisions";
import { GET_DEPARTMENTS, GET_DEPARTMENT_SAFE } from "@/lib/graphql/queries/departments";
import { GET_DIVISION_SAFE } from "@/lib/graphql/queries/divisions";
import { GET_EMPLOYEES, GET_DIRECT_REPORTS } from "@/lib/graphql/queries/employees";
import { GET_TEAMS, GET_TEAM } from "@/lib/graphql/queries/teams";
import { GET_UNITS } from "@/lib/graphql/queries/units";
import { useAssignmentContext, type AssigneeType } from "@/context/AssignmentContext";
import { usePermissions } from "@/hooks/permissions/usePermissions";
import { useUser } from "@/stores";
import type { Division, Department, Employee } from "@/types/graphql";

export function useAssignmentData(assigneeTypeOverride?: AssigneeType) {
    const context = useAssignmentContext();
    const searchTerm = context.searchTerm;
    const sourceObjective = context.sourceObjective;
    const assigneeType = assigneeTypeOverride || context.assigneeType;
    const { guards } = usePermissions();
    const currentUser = useUser();
    const organizationId = currentUser?.organizationId;
    const isAdmin = guards.isAdmin || guards.isSuperAdmin;
    const canReadLegacyTeams = guards.isSuperAdmin || guards.isHR;

    // 1. Fetching Divisions (Corporate -> Division)
    // Logic: Always fetch all/search divisions as Corporate can assign to any.
    const shouldFetchDivisions = assigneeType === "DIVISION";
    const { data: divisionsData, loading: loadingDivisions } = useQuery(GET_DIVISIONS, {
        variables: {
            page: 1,
            limit: 50,
            search: searchTerm,
            organizationId,
        },
        skip: !shouldFetchDivisions || !organizationId,
        fetchPolicy: "cache-first",
        nextFetchPolicy: "cache-first",
    });

    // Determine effective source level:
    // For cascaded objectives, assigneeType reflects the actual level (e.g., a CORPORATE-type
    // objective assigned to DIVISION has assigneeType=DIVISION). Use assigneeType first.
    const sourceObjectiveType = sourceObjective?.type?.toUpperCase();
    const effectiveSourceType = sourceObjective?.assigneeType?.toUpperCase() || sourceObjectiveType;
    const isDivisionSource = effectiveSourceType === "DIVISION" && sourceObjective?.assigneeId;
    const isDepartmentSource = effectiveSourceType === "DEPARTMENT" && sourceObjective?.assigneeId;
    const isUnitSource = effectiveSourceType === "UNIT" && sourceObjective?.assigneeId;
    const shouldFetchDepartments = assigneeType === "DEPARTMENT";
    const shouldFetchUnits = assigneeType === "UNIT";
    const shouldFetchPersonnel = assigneeType === "PERSONNEL";

    const { data: unitsData, loading: loadingUnits, error: unitsError } = useQuery(GET_UNITS, {
        variables: {
            page: 1,
            limit: 1000,
            organizationId,
            divisionId: isDivisionSource ? sourceObjective?.assigneeId : undefined,
            departmentId: isDepartmentSource ? sourceObjective?.assigneeId : undefined,
        },
        skip: (!shouldFetchUnits && !isUnitSource) || !organizationId,
        fetchPolicy: "cache-and-network",
        nextFetchPolicy: "cache-first",
    });
    const hierarchyUnit = isUnitSource
        ? unitsData?.units?.items?.find((unit: { unitId: string }) => unit.unitId === sourceObjective?.assigneeId)
        : undefined;

    // Include legacy team recipients where the account already has Team access.
    const { data: teamsData, loading: loadingTeams } = useQuery(GET_TEAMS, {
        variables: {
            page: 1,
            limit: 1000,
            search: searchTerm || undefined,
            divisionId: isDivisionSource ? sourceObjective?.assigneeId : undefined,
            departmentId: isDepartmentSource ? sourceObjective?.assigneeId : undefined,
        },
        skip: !shouldFetchUnits || !canReadLegacyTeams,
        fetchPolicy: "cache-first",
        nextFetchPolicy: "cache-first",
    });

    // Use full GET_DEPARTMENTS to get employees and division info safely for local filtering
    const { data: allDepartmentsData, loading: loadingAllDepartments } = useQuery(GET_DEPARTMENTS, {
        variables: {
            page: 1,
            limit: 1000,
            organizationId,
            divisionId: isDivisionSource ? sourceObjective?.assigneeId : undefined,
        },
        skip:
            (!shouldFetchDepartments && !shouldFetchPersonnel) ||
            !organizationId,
        fetchPolicy: "cache-first",
        nextFetchPolicy: "cache-first",
    });

    // 3. Fetching Personnel
    // Scenario: Department -> Personnel. Source is Department. Fetch ONLY employees in that department.

    // 4. Fetch Global Employees - SKIP for non-admins as backend restricts it
    const { data: globalEmployeesData, loading: loadingGlobalEmployees } = useQuery(GET_EMPLOYEES, {
        variables: {
            page: 1,
            limit: 1000,
            search: searchTerm || undefined
        },
        skip: !isAdmin || !shouldFetchPersonnel, // Skip if not admin or not fetching personnel
        fetchPolicy: "cache-first",
    });

    // B: Fetch scoped division/department data ONLY for listing names/basic info if needed
    // But we'll try to rely on allDepartmentsData for most filtering to stay stable.
    const { data: scopedDivisionData, loading: loadingScopedDivision } = useQuery(GET_DIVISION_SAFE, {
        variables: { divisionId: sourceObjective?.assigneeId },
        skip: !isDivisionSource,
        fetchPolicy: "cache-first",
        nextFetchPolicy: "cache-first",
    });

    const { data: scopedDepartmentData, loading: loadingScopedDepartment } = useQuery(GET_DEPARTMENT_SAFE, {
        variables: { departmentId: sourceObjective?.assigneeId },
        skip: !isDepartmentSource,
        fetchPolicy: "cache-first",
        nextFetchPolicy: "cache-first",
    });

    const { data: scopedTeamData, loading: loadingScopedTeam } = useQuery(GET_TEAM, {
        variables: { teamId: sourceObjective?.assigneeId },
        skip: !isUnitSource || Boolean(hierarchyUnit) || loadingUnits || !canReadLegacyTeams,
        fetchPolicy: "cache-first",
        nextFetchPolicy: "cache-first",
    });

    // C: Fetch direct reports of the division/department head
    // This is crucial for divisions that do not have departments, but only have direct employees
    const headUserId = scopedDivisionData?.division?.head?.employeeId || scopedDepartmentData?.department?.head?.employeeId;
    const { data: directReportsData, loading: loadingDirectReports } = useQuery(GET_DIRECT_REPORTS, {
        variables: { managerId: headUserId },
        skip: !shouldFetchPersonnel || !headUserId,
        fetchPolicy: "cache-first",
        nextFetchPolicy: "cache-first",
    });

    // Compute final lists
    const availableAssignees = useMemo(() => {
        if (assigneeType === "DIVISION") {
            return (divisionsData?.divisions?.items || []) as Division[];
        }

        if (assigneeType === "DEPARTMENT") {
            const allItems = (allDepartmentsData?.departments?.items || []) as Department[];

            if (isDivisionSource) {
                // Scenario: Division -> Department (Assign kpi to its child departments)
                const activeDivisionId = sourceObjective.assigneeId?.toString();
                // Filter departments where division matches or parent division is this one
                const filtered = allItems.filter(
                    (department) =>
                        department.division?.divisionId?.toString() === activeDivisionId,
                );

                if (!searchTerm) return filtered;
                return filtered.filter((department) =>
                    department.name.toLowerCase().includes(searchTerm.toLowerCase())
                );
            } else {
                // Corporate Level: Show ALL departments for skip-level assignment
                // (Previously filtered only standalone, but user wants to see their division-linked ones too)
                const filtered = allItems;

                if (!searchTerm) return filtered;
                return filtered.filter((department) =>
                    department.name.toLowerCase().includes(searchTerm.toLowerCase())
                );
            }
        }

        if (assigneeType === "UNIT") {
            const allTeams = [
                ...(unitsData?.units?.items ?? []),
                ...(teamsData?.teams?.items ?? []),
            ].filter((unit) => unit.isActive !== false);
            let filtered = allTeams;

            if (isDepartmentSource) {
                const targetDeptId = sourceObjective?.assigneeId?.toString();
                filtered = allTeams.filter(
                    (team: any) =>
                        team.department?.departmentId?.toString() === targetDeptId ||
                        team.departmentId?.toString() === targetDeptId,
                );
            } else if (isDivisionSource) {
                const targetDivId = sourceObjective?.assigneeId?.toString();
                filtered = allTeams.filter(
                    (team: any) =>
                        team.division?.divisionId?.toString() === targetDivId ||
                        team.divisionId?.toString() === targetDivId ||
                        team.department?.division?.divisionId?.toString() === targetDivId,
                );
            }

            if (!searchTerm) return filtered;
            return filtered.filter((team: any) =>
                team.name.toLowerCase().includes(searchTerm.toLowerCase()),
            );
        }

        if (assigneeType === "PERSONNEL") {
            let allEmployees: Employee[] = [];
            const allDepts = (allDepartmentsData?.departments?.items || []) as Department[];

            if (isUnitSource && hierarchyUnit) {
                const candidates = [...(hierarchyUnit.members ?? []), hierarchyUnit.unitLead]
                    .filter((employee): employee is Employee => Boolean(employee && employee.status === "ACTIVE"));
                allEmployees = [...new Map(candidates.map((employee) => [employee.employeeId, employee])).values()];
            } else if (isUnitSource) {
                // Legacy Teams used their parent department/division for membership.
                const unit = scopedTeamData?.team;
                const deptId = unit?.department?.departmentId;
                if (deptId) {
                    const deptMatch = allDepts.find(
                        (department) => department.departmentId?.toString() === deptId.toString(),
                    );
                    allEmployees = deptMatch?.employees ? [...deptMatch.employees] : [];
                } else if (unit?.division?.divisionId) {
                    const activeDivisionId = unit.division.divisionId.toString();
                    const divisionDeptsFallback = allDepts.filter(
                        (department) => department.division?.divisionId?.toString() === activeDivisionId,
                    );
                    const seenIds = new Set<string>();
                    divisionDeptsFallback.forEach((department) => {
                        (department.employees || []).forEach((employee) => {
                            if (!seenIds.has(employee.employeeId)) {
                                seenIds.add(employee.employeeId);
                                allEmployees.push(employee);
                            }
                        });
                    });
                }
                if (unit?.teamLead && !allEmployees.some((e) => e.employeeId === unit.teamLead.employeeId)) {
                    allEmployees.unshift(unit.teamLead as Employee);
                }
            } else if (isDepartmentSource) {
                // Scenario: Department -> Personnel
                // Use GET_DEPARTMENT_SAFE as it matches the working employee dashboard 
                const dept = scopedDepartmentData?.department;
                if (dept?.employees && dept.employees.length > 0) {
                    allEmployees = dept.employees;
                } else if (!loadingScopedDepartment) {
                    // Fallback to finding it in the allDepts list if scoped fetch is done and empty
                    const sourceId = sourceObjective.assigneeId?.toString();
                    const deptMatch = allDepts.find(
                        (department) => department.departmentId?.toString() === sourceId,
                    );
                    allEmployees = deptMatch?.employees || [];
                }
            } else if (isDivisionSource) {
                // Scenario: Division -> Personnel (Aggregate from its departments)
                // Try scoped division data first for more accuracy
                const divisionDepts = (scopedDivisionData?.division?.departments || []) as Department[];
                const seenIds = new Set<string>();

                if (divisionDepts.length > 0) {
                    divisionDepts.forEach((department) => {
                        const employees = department.employees || [];
                        employees.forEach((employee) => {
                            if (!seenIds.has(employee.employeeId)) {
                                seenIds.add(employee.employeeId);
                                allEmployees.push({
                                    ...employee,
                                    departments: employee.departments || [{
                                        name: department.name,
                                        departmentId: department.departmentId,
                                    }],
                                });
                            }
                        });
                    });
                } else if (!loadingScopedDivision) {
                    // Fallback to allDepartmentsData filtering if scoped is empty
                    const activeDivisionId = sourceObjective.assigneeId?.toString();
                    const divisionDeptsFallback = allDepts.filter(
                        (department) =>
                            department.division?.divisionId?.toString() === activeDivisionId,
                    );

                    divisionDeptsFallback.forEach((department) => {
                        const employees = department.employees || [];
                        employees.forEach((employee) => {
                            if (!seenIds.has(employee.employeeId)) {
                                seenIds.add(employee.employeeId);
                                allEmployees.push({
                                    ...employee,
                                    departments: employee.departments || [{
                                        name: department.name,
                                        departmentId: department.departmentId,
                                    }],
                                });
                            }
                        });
                    });
                }
            } else if (isAdmin) {
                // Scenario: Corporate -> Personnel (Global)
                allEmployees = globalEmployeesData?.employees?.items || [];
            }

            // Merge in direct reports (to cover employees who report directly to the division head without a department)
            const directReports = (directReportsData?.directReports || []) as Employee[];
            if (directReports.length > 0) {
                const existingIds = new Set(
                    allEmployees.map((employee) => employee.employeeId),
                );
                directReports.forEach((employee) => {
                    if (!existingIds.has(employee.employeeId)) {
                        allEmployees.push(employee);
                    }
                });
            }

            // CLIENT-SIDE SEARCH
            if (searchTerm) {
                const term = searchTerm.toLowerCase();
                allEmployees = allEmployees.filter(
                    (employee) =>
                        employee.fullName?.toLowerCase().includes(term) ||
                        employee.email?.toLowerCase().includes(term),
                );
            }

            return allEmployees;
        }

        return [];
    }, [
        assigneeType,
        searchTerm,
        divisionsData,
        allDepartmentsData,
        teamsData,
        unitsData,
        hierarchyUnit,
        scopedDivisionData,
        scopedDepartmentData,
        scopedTeamData,
        globalEmployeesData,
        directReportsData,
        isAdmin,
        isDivisionSource,
        isDepartmentSource,
        isUnitSource,
        sourceObjective,
        loadingScopedDepartment,
        loadingScopedDivision,
        loadingScopedTeam,
    ]);

    const loading = loadingUnits || loadingDivisions || loadingAllDepartments || loadingTeams || loadingScopedDivision || loadingScopedDepartment || loadingScopedTeam || loadingGlobalEmployees || loadingDirectReports;
    const error = unitsError?.message ?? null;

    return {
        items: availableAssignees,
        loading,
        error
    };
}
