"use client";
import React, { useState } from "react";
import { useQuery } from "@apollo/client";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import DivisionTable from "@/components/divisions/DivisionTable";
import type { Division } from "@/components/divisions/DivisionTable";
import DivisionFilterBar from "@/components/divisions/DivisionFilterBar";
import DivisionPagination from "@/components/divisions/DivisionPagination";
import AddDivisionDialog from "@/components/divisions/AddDivisionDialog";
import AddDepartmentDialog from "@/components/departments/AddDepartmentDialog";
import EmptyState from "@/components/divisions/EmptyState";
import { AssignmentTransferDialog } from "@/components/shared/AssignmentTransferDialog";
import { GET_DIVISIONS } from "@/lib/graphql/queries/divisions";
import { GET_EMPLOYEES } from "@/lib/graphql/queries/employees";
import { GET_DEPARTMENTS } from "@/lib/graphql/queries/departments";
import { REQUEST_DEPARTURE_CLEARANCE } from "@/lib/graphql/mutations/target-rebalancing";
import { useDivisionMutations } from "@/hooks/divisions/useDivisionMutations";
import { useDepartmentMutations } from "@/hooks/departments/useDepartmentMutations";
import { usePermissions } from "@/hooks/permissions/usePermissions";
import { useOrganizationId } from "@/hooks/useOrganizationId";
import {
  findDivisionAssignmentConflicts,
  findDepartmentAssignmentConflicts,
  type AssignmentConflict,
} from "@/lib/org-structure/assignment-conflicts";
import { toast } from "sonner";
import { useMutation } from "@apollo/client";
import type {
  PaginatedDivisions,
  PaginatedEmployees,
  PaginatedDepartments,
  Division as GraphQLDivision,
  Employee as GraphQLEmployee,
  Department as GraphQLDepartment,
} from "@/types/graphql";

const DivisionsPage = () => {
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage] = useState(10);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterType, setFilterType] = useState<
    "all" | "managed" | "recent" | "with_departments" | "no_departments"
  >("all");

  // Get permissions to check if user can access employees
  const { guards } = usePermissions();
  const canAccessEmployees =
    guards.isAdmin || guards.isSuperAdmin || guards.isSMEAL || guards.isHR;
  const organizationId = useOrganizationId();

  // GraphQL queries
  const {
    data: divisionsData,
    loading: divisionsLoading,
    error: divisionsError,
    refetch: refetchDivisions,
  } = useQuery<{ divisions: PaginatedDivisions }>(GET_DIVISIONS, {
    variables: {
      page: currentPage,
      limit: itemsPerPage,
      search: searchTerm || undefined,
    },
    fetchPolicy: "cache-first",
    nextFetchPolicy: "cache-first",
  });

  // Fetch full division list for accurate transfer conflict checks beyond page 1
  const {
    data: allDivisionsData,
    refetch: refetchAllDivisions,
  } = useQuery<{ divisions: PaginatedDivisions }>(GET_DIVISIONS, {
    variables: {
      page: 1,
      limit: 200,
    },
    fetchPolicy: "cache-first",
    nextFetchPolicy: "cache-first",
    skip: !canAccessEmployees,
  });

  // Fetch employees for director selection (DIRECTOR role for divisions)
  // Only fetch if user has admin access (backend requires ADMIN or SUPER_ADMIN)
  const { data: employeesData } = useQuery<{ employees: PaginatedEmployees }>(
    GET_EMPLOYEES,
    {
      variables: {
        page: 1,
        limit: 200,
      },
      fetchPolicy: "cache-first",
      skip: !canAccessEmployees,
    }
  );

  // Fetch departments for department selection
  const { data: departmentsData } = useQuery<{
    departments: PaginatedDepartments;
  }>(GET_DEPARTMENTS, {
    variables: {
      page: 1,
      limit: 200, // Get enough departments for dropdowns & conflict checks
    },
    fetchPolicy: "cache-first",
    nextFetchPolicy: "cache-first",
    notifyOnNetworkStatusChange: true,
  });

  // Division mutations
  const { createDivision, updateDivision, loading: mutationLoading } = useDivisionMutations();

  // Department mutations
  const {
    createDepartment,
    updateDepartment,
    loading: departmentMutationLoading,
  } = useDepartmentMutations();
  const [requestDepartureClearance] = useMutation(REQUEST_DEPARTURE_CLEARANCE);

  const [conflictDialogState, setConflictDialogState] = useState<{
    open: boolean;
    entityLabel: "Division" | "Department";
    targetName: string;
    conflicts: AssignmentConflict[];
  }>({
    open: false,
    entityLabel: "Division",
    targetName: "",
    conflicts: [],
  });
  const [conflictBusy, setConflictBusy] = useState(false);

  // Add Division Dialog state
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [divisionName, setDivisionName] = useState("");
  const [divisionManager, setDivisionManager] = useState("");
  const [selectedDepartments, setSelectedDepartments] = useState<string[]>([]);

  // Add Department Dialog state
  const [isAddDepartmentDialogOpen, setIsAddDepartmentDialogOpen] =
    useState(false);
  const [departmentName, setDepartmentName] = useState("");
  const [departmentManager, setDepartmentManager] = useState("");
  const [selectedDepartment, setSelectedDepartment] = useState("");
  const [departmentMembers, setDepartmentMembers] = useState<string[]>([]);

  // Transform GraphQL data to match UI interface and apply filters
  const transformedDivisions: Division[] = React.useMemo(() => {
    if (!divisionsData?.divisions.items) return [];

    let filteredDivisions = divisionsData.divisions.items;

    // Apply filters
    if (filterType !== "all") {
      filteredDivisions = filteredDivisions.filter(
        (division: GraphQLDivision) => {
          switch (filterType) {
            case "managed":
              return division.head !== null;
            case "recent":
              const weekAgo = new Date();
              weekAgo.setDate(weekAgo.getDate() - 7);
              return new Date(division.createdAt) > weekAgo;
            case "with_departments":
              return (division.departments?.length || 0) > 0;
            case "no_departments":
              return (division.departments?.length || 0) === 0;
            default:
              return true;
          }
        }
      );
    }

    return filteredDivisions.map((graphqlDivision: GraphQLDivision) => ({
      id: graphqlDivision.divisionId, // Keep as string ID
      divisionName: graphqlDivision.name,
      createdBy: "System", // GraphQL doesn't provide createdBy info
      createdOn: new Date(graphqlDivision.createdAt).toLocaleDateString(
        "en-US",
        {
          year: "numeric",
          month: "long",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        }
      ),
      managedBy: graphqlDivision.head?.fullName || "No Manager",
      headEmployeeId: graphqlDivision.head?.employeeId || null,
      departments: graphqlDivision.departments?.length || 0,
    }));
  }, [divisionsData, filterType]);

  // Filter directors (DIRECTOR role only) for division management
  const managers = React.useMemo(() => {
    if (!employeesData?.employees.items) return [];

    return employeesData.employees.items
      .filter((employee: GraphQLEmployee) => employee.role === "DIRECTOR")
      .map((employee: GraphQLEmployee) => ({
        id: employee.employeeId,
        name: employee.fullName,
      }));
  }, [employeesData]);

  // Transform departments data for UI
  const allDepartments = React.useMemo(() => {
    if (!departmentsData?.departments.items) return [];

    return departmentsData.departments.items.map(
      (department: GraphQLDepartment) => department.name
    );
  }, [departmentsData]);

  // Transform employees data for department members (includes NORMAL, SMEAL, HR, COORDINATOR, MANAGER)
  const allMembers = React.useMemo(() => {
    if (!employeesData?.employees.items) return [];

    return employeesData.employees.items
      .filter(
        (employee: GraphQLEmployee) =>
          employee.status === "ACTIVE" &&
          employee.role !== "SUPER_ADMIN" &&
          employee.role !== "ADMIN" &&
          employee.role !== "CEO" &&
          employee.role !== "DCEO",
      )
      .map((employee: GraphQLEmployee) => ({
        employeeId: employee.employeeId,
        fullName: employee.fullName,
      }));
  }, [employeesData]);

  const deptManagers = React.useMemo(() => {
    if (!employeesData?.employees.items) return [];
    return employeesData.employees.items
      .filter(
        (employee: GraphQLEmployee) =>
          employee.status === "ACTIVE" &&
          ["MANAGER", "HR", "SMEAL", "COORDINATOR"].includes(employee.role),
      )
      .map((employee: GraphQLEmployee) => ({
        employeeId: employee.employeeId,
        fullName: employee.fullName,
      }));
  }, [employeesData]);

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
  };

  const handleSearchChange = (searchTerm: string) => {
    setSearchTerm(searchTerm);
    setCurrentPage(1); // Reset to first page when searching
  };

  const handleFilterChange = (
    filterValue:
      | "all"
      | "managed"
      | "recent"
      | "with_departments"
      | "no_departments"
  ) => {
    setFilterType(filterValue);
    setCurrentPage(1); // Reset to first page when filtering
  };

  const handleAddDivision = () => {
    setIsAddDialogOpen(true);
  };

  const executeCreateDivision = async (conflicts: AssignmentConflict[] = []) => {
    if (!divisionName.trim() || !divisionManager) {
      return;
    }

    try {
      setConflictBusy(true);
      for (const conflict of conflicts) {
        if (conflict.isEmployee && conflict.fromDivisionId) {
          await updateDivision({
            input: {
              divisionId: conflict.fromDivisionId,
              headUserId: null as unknown as string,
            },
          });
        }
      }

      // First create the division
      const createdDivision = await createDivision({
        input: {
          name: divisionName.trim(),
          headUserId: divisionManager,
          organizationId,
        },
      });

      // If departments were selected and division was created successfully, assign them
      if (createdDivision && selectedDepartments.length > 0) {
        const departmentIds =
          departmentsData?.departments.items
            .filter((dept) => selectedDepartments.includes(dept.name))
            .map((dept) => dept.departmentId) || [];

        const updatePromises = departmentIds.map((departmentId) =>
          updateDepartment({
            input: {
              departmentId,
              divisionId: createdDivision.divisionId,
            },
          })
        );

        await Promise.all(updatePromises);
      }

      setDivisionName("");
      setDivisionManager("");
      setSelectedDepartments([]);
      setIsAddDialogOpen(false);
      setConflictDialogState((prev) => ({ ...prev, open: false, conflicts: [] }));
      void refetchDivisions();
    } catch (error) {
      console.error("Error creating division:", error);
    } finally {
      setConflictBusy(false);
    }
  };

  const handleSubmitDivision = async () => {
    if (!divisionName.trim() || !divisionManager) {
      return;
    }

    const selectedDeptIds =
      departmentsData?.departments.items
        .filter((dept) => selectedDepartments.includes(dept.name))
        .map((dept) => dept.departmentId) || [];

    const conflicts = findDivisionAssignmentConflicts({
      selectedHeadId: divisionManager,
      selectedDepartmentIds: selectedDeptIds,
      divisions: allDivisionsData?.divisions.items || divisionsData?.divisions.items || [],
      departments: departmentsData?.departments.items || [],
      managers,
    });

    if (conflicts.length > 0) {
      setConflictDialogState({
        open: true,
        entityLabel: "Division",
        targetName: divisionName.trim(),
        conflicts,
      });
      return;
    }

    await executeCreateDivision();
  };

  const handleAddDepartment = () => {
    setIsAddDepartmentDialogOpen(true);
  };

  const executeCreateDeptFromDivisionPage = async (
    conflicts: AssignmentConflict[] = [],
  ) => {
    if (!departmentName.trim() || !departmentManager || !selectedDepartment) {
      return;
    }
    const effectiveDate = new Date().toISOString().split("T")[0];
    const conflictIds = new Set(conflicts.map((c) => c.id));
    const headConflicted = Boolean(departmentManager && conflictIds.has(departmentManager));
    const nonConflictingMembers = departmentMembers.filter((id) => !conflictIds.has(id));

    try {
      setConflictBusy(true);
      const created = await createDepartment({
        input: {
          name: departmentName.trim(),
          headUserId: headConflicted ? undefined : departmentManager,
          divisionId: selectedDepartment,
        },
        employeeIds: conflicts.length > 0 ? nonConflictingMembers : departmentMembers,
      });

      if (created && conflicts.length > 0) {
        for (const conflict of conflicts) {
          if (!conflict.fromDepartmentId) continue;
          const roleTag = conflict.isDepartmentHeadConflict ? "[TARGET_ROLE=HEAD] " : "";
          await requestDepartureClearance({
            variables: {
              input: {
                employeeId: conflict.id,
                departmentId: conflict.fromDepartmentId,
                effectiveDate,
                reason: `[INTERNAL_TRANSFER:toDepartmentId=${created.departmentId}] ${roleTag}Transfer requested during creation of ${created.name}`,
              },
            },
          });
        }
        toast.success(
          `Transfer request notification(s) sent to CEO / DCEO / HR for ${conflicts.length} employee(s).`,
        );
      }

      setDepartmentName("");
      setDepartmentManager("");
      setSelectedDepartment("");
      setDepartmentMembers([]);
      setIsAddDepartmentDialogOpen(false);
      setConflictDialogState((prev) => ({ ...prev, open: false, conflicts: [] }));
      void refetchDivisions();
      if (canAccessEmployees) void refetchAllDivisions();
    } catch (error) {
      console.error("Error creating department:", error);
    } finally {
      setConflictBusy(false);
    }
  };

  const handleSubmitDepartment = async () => {
    if (!departmentName.trim() || !departmentManager || !selectedDepartment) {
      return;
    }

    const conflicts = findDepartmentAssignmentConflicts({
      selectedHeadId: departmentManager,
      selectedMemberIds: departmentMembers,
      departments: departmentsData?.departments.items || [],
      employees: employeesData?.employees.items || [],
    });

    if (conflicts.length > 0) {
      setConflictDialogState({
        open: true,
        entityLabel: "Department",
        targetName: departmentName.trim(),
        conflicts,
      });
      return;
    }

    await executeCreateDeptFromDivisionPage();
  };

  // Loading state
  const loading =
    divisionsLoading ||
    mutationLoading.create ||
    departmentMutationLoading.create ||
    departmentMutationLoading.update;

  // Error state
  if (divisionsError) {
    return (
      <div className="flex flex-col gap-6 px-2 md:px-6 py-8">
        <div className="p-8 text-center">
          <p className="text-red-600">
            Error loading divisions: {String(divisionsError)}
          </p>
          <Button onClick={() => void refetchDivisions()} className="mt-4">
            Retry
          </Button>
        </div>
      </div>
    );
  }

  const totalItems = divisionsData?.divisions.meta.totalItems || 0;
  const totalPages = divisionsData?.divisions.meta.totalPages || 0;

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      {/* Header and Actions */}
      <div className="flex flex-col gap-3 sm:gap-4">
        <h1 className="mobile-heading text-[#3F3F46] dark:text-gray-100 font-bold tracking-tight">
          Divisions
        </h1>
      </div>

      {/* Only show filter bar and actions when there's data or loading */}
      {(divisionsLoading ||
        divisionsError ||
        transformedDivisions.length > 0) && (
          <>
            <div className="flex flex-col gap-3 sm:gap-4">
              <DivisionFilterBar
                onSearchChange={handleSearchChange}
                onFilterChange={handleFilterChange}
                searchValue={searchTerm}
                filterValue={filterType}
                disabled={loading}
              />
              {/* Only show Add Division button for admins */}
              {canAccessEmployees && (
                <div className="flex gap-2 items-center justify-end sm:justify-start">
                  <Button
                    className="w-full sm:w-auto"
                    onClick={handleAddDivision}
                    disabled={loading}
                  >
                    <Plus className="w-4 h-4 sm:mr-2" />
                    <span className="hidden sm:inline">Add Division</span>
                    <span className="sm:hidden">Add</span>
                  </Button>
                </div>
              )}
            </div>

            {/* Results Summary */}
            {(searchTerm || filterType !== "all") && (
              <div className="flex items-center justify-between mobile-text text-gray-600 dark:text-gray-400">
                <span className="truncate">
                  Showing {transformedDivisions.length} of {totalItems} divisions
                  {searchTerm && (
                    <span className="ml-1 hidden sm:inline">
                      matching &quot;{searchTerm}&quot;
                    </span>
                  )}
                </span>
              </div>
            )}
          </>
        )}

      {/* Empty State or Table */}
      {!divisionsLoading &&
        !divisionsError &&
        transformedDivisions.length === 0 ? (
        canAccessEmployees ? (
          <EmptyState onAddDivision={handleAddDivision} />
        ) : (
          <div className="mobile-card text-center text-gray-500 dark:text-gray-400">
            No divisions found.
          </div>
        )
      ) : (
        <>
          {/* Table */}
          <div className="dark:bg-muted rounded-lg border table-container">
            <DivisionTable
              divisions={transformedDivisions}
              loading={loading}
              error={divisionsError ? String(divisionsError) : undefined}
              managers={managers}
              allDivisions={allDivisionsData?.divisions.items || divisionsData?.divisions.items || []}
              allDepartments={departmentsData?.departments?.items?.map((d) => ({
                departmentId: d.departmentId,
                name: d.name,
                divisionId: d.division?.divisionId || null,
              })) || []}
              onAddDepartment={handleAddDepartment}
              onEditSuccess={() => {
                void refetchDivisions();
                if (canAccessEmployees) void refetchAllDivisions();
              }}
              readOnly={!(guards.isAdmin || guards.isSuperAdmin || guards.isSMEAL || guards.isHR || guards.isDirector)}
            />
          </div>

          {/* Pagination */}
          <DivisionPagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={totalItems}
            itemsPerPage={itemsPerPage}
            onPageChange={handlePageChange}
            loading={loading}
          />
        </>
      )}

      {/* Add Division Dialog */}
      <AddDivisionDialog
        open={isAddDialogOpen}
        onOpenChange={setIsAddDialogOpen}
        divisionName={divisionName}
        setDivisionName={setDivisionName}
        divisionManager={divisionManager}
        setDivisionManager={setDivisionManager}
        departments={selectedDepartments}
        setDepartments={setSelectedDepartments}
        managers={managers}
        allDepartments={allDepartments}
        onSubmit={handleSubmitDivision}
        loading={mutationLoading.create}
      />

      {/* Add Department Dialog */}
      <AddDepartmentDialog
        open={isAddDepartmentDialogOpen}
        onOpenChange={setIsAddDepartmentDialogOpen}
        departmentName={departmentName}
        setDepartmentName={setDepartmentName}
        departmentManager={departmentManager}
        setDepartmentManager={setDepartmentManager}
        selectedDivision={selectedDepartment}
        setSelectedDivision={setSelectedDepartment}
        departmentMembers={departmentMembers}
        setDepartmentMembers={setDepartmentMembers}
        managers={deptManagers}
        divisions={
          divisionsData?.divisions.items.map((d) => ({
            divisionId: d.divisionId,
            name: d.name,
          })) || []
        }
        allMembers={allMembers}
        onSubmit={handleSubmitDepartment}
      />

      <AssignmentTransferDialog
        open={conflictDialogState.open}
        onOpenChange={(open) =>
          setConflictDialogState((prev) => ({ ...prev, open }))
        }
        entityLabel={conflictDialogState.entityLabel}
        targetName={conflictDialogState.targetName || "Target Unit"}
        conflicts={conflictDialogState.conflicts}
        loading={conflictBusy || mutationLoading.create || departmentMutationLoading.create}
        transferNowLabel="Confirm Reassignment"
        onTransferNow={
          conflictDialogState.entityLabel === "Division"
            ? () => executeCreateDivision(conflictDialogState.conflicts)
            : undefined
        }
        onRequestApproval={
          conflictDialogState.entityLabel === "Department"
            ? () => executeCreateDeptFromDivisionPage(conflictDialogState.conflicts)
            : undefined
        }
      />
    </div>
  );
};

export default DivisionsPage;
