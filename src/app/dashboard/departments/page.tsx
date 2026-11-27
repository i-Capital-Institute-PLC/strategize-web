"use client";
import React, { useState } from "react";
import { useMutation, useQuery } from "@apollo/client";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import DepartmentTable, {
  Department,
} from "@/components/departments/DepartmentTable";
import DepartmentFilterBar from "@/components/departments/DepartmentFilterBar";
import DepartmentPagination from "@/components/departments/DepartmentPagination";
import AddDepartmentDialog from "@/components/departments/AddDepartmentDialog";
import EmptyState from "@/components/departments/EmptyState";
import { AssignmentTransferDialog } from "@/components/shared/AssignmentTransferDialog";
import { GET_DEPARTMENTS, GET_DEPARTMENT, GET_DEPARTMENT_SAFE } from "@/lib/graphql/queries/departments";
import { GET_DIVISIONS, GET_DIVISION, GET_DIVISION_SAFE } from "@/lib/graphql/queries/divisions";
import { GET_EMPLOYEES } from "@/lib/graphql/queries/employees";
import { GET_STRATEGIC_PLANS } from "@/lib/graphql/queries/strategicPlans";
import { REQUEST_DEPARTURE_CLEARANCE } from "@/lib/graphql/mutations/target-rebalancing";
import { useDepartmentMutations } from "@/hooks/departments/useDepartmentMutations";
import { usePermissions } from "@/hooks/permissions/usePermissions";
import {
  findDepartmentAssignmentConflicts,
  type AssignmentConflict,
} from "@/lib/org-structure/assignment-conflicts";
import {
  DepartmentsQueryVariables,
  Department as GraphQLDepartment,
  Employee,
  EmployeeRole,
  PaginatedDepartments,
  PaginatedDivisions,
  PaginatedEmployees,
} from "@/types/graphql";
import { toast } from "sonner";
import { useAuthStore } from "@/stores";

const DepartmentsPage = () => {
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage] = useState(10);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterStatus, setFilterStatus] = useState<
    | "all"
    | "with_manager"
    | "no_manager"
    | "has_members"
    | "no_members"
    | "recent"
  >("all");

  // Get permissions to check if user can access employees
  const user = useAuthStore((state) => state.user);
  const { guards, scope, isLoading: permissionsLoading } = usePermissions();
  const canAccessEmployees =
    guards.isAdmin || guards.isSuperAdmin || guards.isSMEAL || guards.isHR;
  const isAdmin =
    guards.isAdmin || guards.isSuperAdmin || guards.isSMEAL || guards.isHR;
  const isManagement = guards.isDirector || guards.isManager;
  const managerDeptId =
    scope?.managedDepartmentIds?.[0] ||
    scope?.departmentIds?.[0] ||
    user?.departments?.[0]?.departmentId;

  // GraphQL queries
  const {
    data: globalDepartmentsData,
    loading: globalDepartmentsLoading,
    error: globalDepartmentsError,
    refetch: globalRefetch,
  } = useQuery<{ departments: PaginatedDepartments }>(GET_DEPARTMENTS, {
    variables: {
      page: currentPage,
      limit: itemsPerPage,
      search: searchTerm || undefined,
    } as DepartmentsQueryVariables,
    fetchPolicy: "cache-first",
    nextFetchPolicy: "cache-first",
    skip: isManagement,
  });

  // Fetch full department list for accurate cross-department transfer conflict checks
  const {
    data: allDepartmentsData,
    refetch: refetchAllDepartments,
  } = useQuery<{ departments: PaginatedDepartments }>(GET_DEPARTMENTS, {
    variables: {
      page: 1,
      limit: 200,
    } as DepartmentsQueryVariables,
    fetchPolicy: "cache-first",
    nextFetchPolicy: "cache-first",
    skip: !canAccessEmployees,
  });

  // Scoped queries for Directors/Managers
  const {
    data: scopedDivisionData,
    loading: divisionLoading,
    error: divisionError,
    refetch: divisionRefetch,
  } = useQuery<{ division: any }>(GET_DIVISION_SAFE, {
    variables: { divisionId: scope?.managedDivisionIds[0] },
    skip: !guards.isDirector || !scope?.managedDivisionIds?.[0],
    fetchPolicy: "cache-first",
    nextFetchPolicy: "cache-first",
  });

  const {
    data: scopedDepartmentData,
    loading: departmentLoading,
    error: departmentError,
    refetch: departmentRefetch,
  } = useQuery<{ department: any }>(GET_DEPARTMENT_SAFE, {
    variables: { departmentId: managerDeptId },
    skip: !guards.isManager || !managerDeptId,
    fetchPolicy: "cache-first",
    nextFetchPolicy: "cache-first",
  });

  const { data: divisionsData } = useQuery<{ divisions: PaginatedDivisions }>(
    GET_DIVISIONS,
    {
      variables: { page: 1, limit: 100 },
      skip: !isAdmin,
    }
  );

  // Get strategic plans to extract organizationId
  const { data: strategicPlansData } = useQuery(GET_STRATEGIC_PLANS, {
    variables: { page: 1, limit: 100, search: "" },
    skip: !isAdmin,
  });

  // Only fetch employees if user has admin access (backend requires ADMIN or SUPER_ADMIN)
  const { data: employeesData } = useQuery<{ employees: PaginatedEmployees }>(
    GET_EMPLOYEES,
    {
      variables: { page: 1, limit: 200 },
      skip: !canAccessEmployees,
    }
  );

  // Department mutations
  const { createDepartment, loading: mutationLoading } =
    useDepartmentMutations();
  const [requestDepartureClearance] = useMutation(REQUEST_DEPARTURE_CLEARANCE);

  // Add Department Dialog state
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [departmentName, setDepartmentName] = useState("");
  const [departmentManager, setDepartmentManager] = useState("");
  const [selectedDivision, setSelectedDivision] = useState("");
  const [departmentMembers, setDepartmentMembers] = useState<string[]>([]);
  const [pendingConflicts, setPendingConflicts] = useState<AssignmentConflict[]>([]);
  const [showTransferDialog, setShowTransferDialog] = useState(false);
  const [transferSubmitting, setTransferSubmitting] = useState(false);

  // Transform GraphQL data to UI format
  const transformDepartment = (dept: any): Department => ({
    id: dept.departmentId,
    departmentName: dept.name,
    createdBy: "System",
    createdOn: new Date(dept.createdAt).toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }),
    managedBy: dept.head?.fullName || "Unassigned",
    division: dept.division?.name || "Unassigned",
    members: dept.employees?.length || 0,
  });

  // Transform and filter departments
  const departments = React.useMemo(() => {
    let rawItems: any[] = [];
    if (isAdmin) {
      rawItems = globalDepartmentsData?.departments?.items || [];
    } else if (guards.isDirector) {
      rawItems = (scopedDivisionData?.division?.departments || []).filter(
        (dept: any) => !dept.isDeleted,
      );
    } else if (guards.isManager) {
      if (scopedDepartmentData?.department) {
        rawItems = [scopedDepartmentData.department];
      } else if (user?.departments?.length) {
        rawItems = user.departments as any[];
      } else {
        rawItems = [];
      }
    }

    let filteredDepartments = [...rawItems];

    // Local search for non-admins
    if (!isAdmin && searchTerm) {
      filteredDepartments = filteredDepartments.filter((dept: any) =>
        dept.name.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    // Apply status filters (client-side)
    if (filterStatus !== "all") {
      filteredDepartments = filteredDepartments.filter(
        (dept: any) => {
          switch (filterStatus) {
            case "with_manager":
              return dept.head !== null;
            case "no_manager":
              return dept.head === null;
            case "has_members":
              return (dept.employees?.length || 0) > 0;
            case "no_members":
              return (dept.employees?.length || 0) === 0;
            case "recent":
              const weekAgo = new Date();
              weekAgo.setDate(weekAgo.getDate() - 7);
              return new Date(dept.createdAt) > weekAgo;
            default:
              return true;
          }
        }
      );
    }

    return filteredDepartments.map(transformDepartment);
  }, [globalDepartmentsData, scopedDivisionData, scopedDepartmentData, isAdmin, guards, filterStatus, searchTerm]);

  const totalItems = isAdmin
    ? (globalDepartmentsData?.departments?.meta?.totalItems || 0)
    : departments.length;
  const totalPages = isAdmin
    ? Math.ceil(totalItems / itemsPerPage)
    : 1;

  const refetch = () => {
    if (isAdmin) globalRefetch();
    if (canAccessEmployees) void refetchAllDepartments();
    if (guards.isDirector) divisionRefetch();
    if (guards.isManager) departmentRefetch();
  };

  // Get available divisions for filter
  const divisions = divisionsData?.divisions?.items || [];

  const rawDepartments =
    allDepartmentsData?.departments?.items ||
    globalDepartmentsData?.departments?.items ||
    [];
  const rawEmployees = employeesData?.employees?.items || [];

  // Get managers (department leaders: MANAGER, HR, SMEAL, COORDINATOR)
  const managers = rawEmployees.filter(
    (emp: Employee) =>
      emp.status === "ACTIVE" &&
      (emp.role === EmployeeRole.MANAGER ||
        emp.role === EmployeeRole.HR ||
        emp.role === EmployeeRole.SMEAL ||
        emp.role === EmployeeRole.COORDINATOR),
  );

  // Get all active non-executive employees for member selection (includes NORMAL, SMEAL, HR, COORDINATOR, MANAGER)
  const allEmployees = rawEmployees.filter(
    (emp: Employee) =>
      emp.status === "ACTIVE" &&
      emp.role !== EmployeeRole.SUPER_ADMIN &&
      emp.role !== EmployeeRole.ADMIN &&
      emp.role !== EmployeeRole.CEO &&
      emp.role !== EmployeeRole.DCEO,
  );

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
      | "with_manager"
      | "no_manager"
      | "has_members"
      | "no_members"
      | "recent"
  ) => {
    setFilterStatus(filterValue);
    setCurrentPage(1); // Reset to first page when filtering
  };

  const handleAddDepartment = () => {
    setIsAddDialogOpen(true);
  };

  const resetAddForm = () => {
    setDepartmentName("");
    setDepartmentManager("");
    setSelectedDivision("");
    setDepartmentMembers([]);
    setPendingConflicts([]);
    setShowTransferDialog(false);
    setIsAddDialogOpen(false);
    refetch();
  };

  const executeCreateDepartment = async (
    mode: "normal" | "requestApproval",
    conflicts: AssignmentConflict[] = [],
  ) => {
    const activeStrategicPlan = strategicPlansData?.strategicPlans?.items?.find(
      (plan: any) => plan.isActive
    );
    const organizationId = activeStrategicPlan?.organization?.organizationId;

    if (!organizationId) {
      toast.error("No active strategic plan found. Please contact your administrator.");
      return;
    }

    const effectiveDate = new Date().toISOString().split("T")[0];
    const conflictIds = new Set(conflicts.map((c) => c.id));
    const headConflicted = Boolean(departmentManager && conflictIds.has(departmentManager));
    const nonConflictingMembers = departmentMembers.filter((id) => !conflictIds.has(id));

    try {
      setTransferSubmitting(true);
      const created = await createDepartment({
        input: {
          name: departmentName.trim(),
          divisionId: selectedDivision || undefined,
          headUserId:
            mode === "requestApproval" && headConflicted
              ? undefined
              : departmentManager || undefined,
          organizationId,
        },
        employeeIds:
          mode === "normal"
            ? departmentMembers
            : nonConflictingMembers,
      });

      if (created && conflicts.length > 0 && mode === "requestApproval") {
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

      resetAddForm();
    } catch (error) {
      console.error("Failed to create department:", error);
      toast.error(
        error instanceof Error ? error.message : "Failed to complete department transfer.",
      );
    } finally {
      setTransferSubmitting(false);
    }
  };

  const handleSubmitDepartment = async () => {
    if (!departmentName.trim()) {
      return;
    }

    const conflicts = findDepartmentAssignmentConflicts({
      selectedHeadId: departmentManager || undefined,
      selectedMemberIds: departmentMembers,
      departments: rawDepartments,
      employees: rawEmployees,
    });

    if (conflicts.length > 0) {
      setPendingConflicts(conflicts);
      setShowTransferDialog(true);
      return;
    }

    await executeCreateDepartment("normal");
  };

  const loading = (isAdmin ? globalDepartmentsLoading : (divisionLoading || departmentLoading)) || mutationLoading.create;
  const error = isAdmin ? globalDepartmentsError : (divisionError || departmentError);

  if (permissionsLoading || (isManagement && loading && departments.length === 0)) {
    return (
      <div className="flex flex-col gap-6 px-2 md:px-6 py-8">
        <div className="animate-pulse">
          <div className="h-10 w-48 bg-gray-200 dark:bg-gray-800 rounded mb-6" />
          <div className="h-12 w-full bg-gray-200 dark:bg-gray-800 rounded mb-4" />
          <div className="space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-16 bg-gray-200 dark:bg-gray-800 rounded" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      {/* Header and Actions */}
      <div className="flex flex-col gap-3 sm:gap-4">
        <div>
          <h1 className="mobile-heading text-[#3F3F46] dark:text-gray-100 font-bold tracking-tight">
            Departments
          </h1>
          <p className="mobile-text text-gray-500 dark:text-gray-400 mt-1">
            {isAdmin ? "Manage organization-wide departments" : guards.isDirector ? "Manage departments in your division" : "Manage your department"}
          </p>
        </div>
      </div>

      {/* Only show filter bar and actions when there's data or loading */}
      {(loading || error || departments.length > 0) && (
        <>
          <div className="flex flex-col gap-3 sm:gap-4">
            <DepartmentFilterBar
              onSearchChange={handleSearchChange}
              onFilterChange={handleFilterChange}
              searchValue={searchTerm}
              filterValue={filterStatus}
              disabled={loading}
            />
            {/* Only show Add Department button for admins */}
            {canAccessEmployees && (
              <div className="flex gap-2 items-center justify-end sm:justify-start">
                <Button
                  className="w-full sm:w-auto"
                  onClick={handleAddDepartment}
                  disabled={loading}
                >
                  <Plus className="w-4 h-4 sm:mr-2" />
                  <span className="hidden sm:inline">Add Department</span>
                  <span className="sm:hidden">Add</span>
                </Button>
              </div>
            )}
          </div>

          {/* Results Summary */}
          {(searchTerm || filterStatus !== "all") && (
            <div className="flex items-center justify-between mobile-text text-gray-600 dark:text-gray-400">
              <span className="truncate">
                Showing {departments.length} of {totalItems} departments
                {searchTerm && (
                  <span className="ml-1 hidden sm:inline">
                    matching &quot;{searchTerm}&quot;
                  </span>
                )}
                {filterStatus !== "all" && (
                  <span className="ml-1 hidden sm:inline">
                    with status &quot;{filterStatus.replace("_", " ")}&quot;
                  </span>
                )}
              </span>
            </div>
          )}
        </>
      )}

      {/* Error State */}
      {error && (
        <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-lg mobile-card">
          <p className="mobile-text text-red-600">
            Error loading departments: {error.message}
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            className="mt-2"
          >
            Try Again
          </Button>
        </div>
      )}

      {/* Empty State or Table */}
      {!loading && !error && departments.length === 0 ? (
        canAccessEmployees ? (
          <EmptyState onAddDepartment={handleAddDepartment} />
        ) : (
          <div className="mobile-card text-center text-gray-500 dark:text-gray-400">
            No departments found.
          </div>
        )
      ) : (
        <>
          {/* Table */}
          <div className="dark:bg-muted rounded-lg border table-container">
            <DepartmentTable
              departments={departments}
              rawDepartments={rawDepartments}
              rawEmployees={rawEmployees}
              readOnly={!canAccessEmployees}
              loading={loading}
              error={error?.message}
              onAddDepartment={handleAddDepartment}
              managers={managers}
              divisions={divisions}
              allMembers={allEmployees}
              onDeleteSuccess={() => refetch()}
              onEditSuccess={() => refetch()}
            />
          </div>

          {/* Pagination */}
          <DepartmentPagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={totalItems}
            itemsPerPage={itemsPerPage}
            onPageChange={handlePageChange}
            loading={loading}
          />
        </>
      )}

      {/* Add Department Dialog */}
      <AddDepartmentDialog
        open={isAddDialogOpen}
        onOpenChange={setIsAddDialogOpen}
        departmentName={departmentName}
        setDepartmentName={setDepartmentName}
        departmentManager={departmentManager}
        setDepartmentManager={setDepartmentManager}
        selectedDivision={selectedDivision}
        setSelectedDivision={setSelectedDivision}
        departmentMembers={departmentMembers}
        setDepartmentMembers={setDepartmentMembers}
        managers={managers}
        divisions={divisions}
        allMembers={allEmployees}
        onSubmit={handleSubmitDepartment}
        loading={mutationLoading.create || transferSubmitting}
      />

      <AssignmentTransferDialog
        open={showTransferDialog}
        onOpenChange={setShowTransferDialog}
        entityLabel="Department"
        targetName={departmentName.trim() || "New Department"}
        conflicts={pendingConflicts}
        loading={mutationLoading.create || transferSubmitting}
        onRequestApproval={() => executeCreateDepartment("requestApproval", pendingConflicts)}
      />
    </div>
  );
};

export default DepartmentsPage;
