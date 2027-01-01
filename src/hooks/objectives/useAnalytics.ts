import { useQuery } from "@apollo/client";
import { useMemo } from "react";
import { GET_DIVISIONS } from "@/lib/graphql/queries/divisions";
import { GET_DEPARTMENTS_ANALYTICS } from "@/lib/graphql/queries/departments";
import { GET_EMPLOYEES_COUNT } from "@/lib/graphql/queries/employees";
import { GET_OBJECTIVES } from "@/lib/graphql/queries/objectives";
import { GET_KPIS } from "@/lib/graphql/queries/kpis";
import { GET_DIVISION_SAFE } from "@/lib/graphql/queries/divisions";
import { GET_DEPARTMENT_SAFE } from "@/lib/graphql/queries/departments";
import { GET_INITIATIVES } from "@/lib/graphql/queries/initiatives";
import type {
  PaginatedDivisions,
  PaginatedDepartments,
  PaginatedObjectives,
  PaginatedKpis,
  Division,
  Department,
  Employee,
  Objective,
} from "@/types/graphql";
import { filterDashboardObjectives } from "@/lib/dashboard/filterDashboardObjectives";

export interface AnalyticsStats {
  // Core counts
  divisionsCount: number;
  departmentsCount: number;
  employeesCount: number;
  objectivesCount: number;
  kpisCount: number;
  initiativesCount: number; // TODO: Update when backend is ready

  // Growth percentages
  divisionsGrowth: string;
  departmentsGrowth: string;
  employeesGrowth: string;
  objectivesGrowth: string;
  kpisGrowth: string;
  initiativesGrowth: string; // TODO: Update when backend is ready

  // Additional insights
  activeDivisionsCount: number;
  departmentsWithManagersCount: number;
  activeEmployeesCount: number;
  managerCount: number;
  adminCount: number;

  // Loading states
  loading: boolean;
  divisionsLoading: boolean;
  departmentsLoading: boolean;
  employeesLoading: boolean;
  objectivesLoading: boolean;
  kpisLoading: boolean;

  // Error states
  error: string | null;

  // Objectives included in dashboard scope (for charts)
  filteredObjectives: Objective[];
}

interface ItemWithDateFields {
  createdAt?: string;
  updatedAt?: string;
}

interface UseAnalyticsOptions {
  selectedUnit?: { id: string; type: "division" | "department" } | null;
  userRole?: string;
  userId?: string;
  organizationId?: string;
  annualTimeline?: string | null;
  selectedPeriodId?: string | null;
  contextReady?: boolean;
  useSmealManagerScope?: boolean;
  includeHistorical?: boolean;
  historicalDepartmentId?: string;
  /** Read-only organization-wide scope (Corporate Performance page). */
  corporateView?: boolean;
}

export const useAnalytics = (
  options: UseAnalyticsOptions = {}
): AnalyticsStats => {
  const {
    selectedUnit,
    userRole,
    userId,
    organizationId,
    annualTimeline,
    selectedPeriodId,
    contextReady = true,
    useSmealManagerScope = false,
    includeHistorical = false,
    historicalDepartmentId,
    corporateView = false,
  } = options;
  const corporateVars = corporateView ? { corporateView: true } : {};

  const objectivesAssigneeId =
    selectedUnit?.id ?? (userRole === "NORMAL" ? userId : undefined);

  // Check if user has permission for global data queries
  const canAccessGlobalData =
    !useSmealManagerScope &&
    !includeHistorical &&
    (userRole === "ADMIN" ||
      userRole === "SUPER_ADMIN" ||
      userRole === "SMEAL" ||
      userRole === "HR" ||
      userRole === "CEO" ||
      userRole === "DCEO");
  const canFetchEmployeeCount = canAccessGlobalData || useSmealManagerScope;
  // These queries use the same arguments in both portals, with different server-side scopes.
  const portfolioFetchPolicy = useSmealManagerScope ? "no-cache" : "cache-first";

  // Fetch real data from GraphQL - conditionally skip for managers
  const {
    data: divisionsData,
    loading: divisionsLoading,
    error: divisionsError,
  } = useQuery<{ divisions: PaginatedDivisions }>(GET_DIVISIONS, {
    variables: { page: 1, limit: 1000, organizationId }, // Get all divisions for accurate count
    fetchPolicy: "cache-first",
    nextFetchPolicy: "cache-first",
    notifyOnNetworkStatusChange: true,
    skip: !contextReady || !canAccessGlobalData, // Skip for managers
  });

  const {
    data: departmentsData,
    loading: departmentsLoading,
    error: departmentsError,
  } = useQuery<{ departments: PaginatedDepartments }>(GET_DEPARTMENTS_ANALYTICS, {
    variables: { page: 1, limit: 1000, organizationId }, // Get all departments for accurate count
    fetchPolicy: "cache-first",
    nextFetchPolicy: "cache-first",
    notifyOnNetworkStatusChange: true,
    skip: !contextReady || !canAccessGlobalData, // Skip for managers
  });

  const {
    data: employeesCountData,
    loading: employeesLoading,
    error: employeesError,
  } = useQuery<{ employees: { meta: { totalItems: number } } }>(GET_EMPLOYEES_COUNT, {
    variables: { page: 1, limit: 1, ...corporateVars },
    fetchPolicy: portfolioFetchPolicy,
    nextFetchPolicy: portfolioFetchPolicy,
    notifyOnNetworkStatusChange: true,
    skip: !contextReady || !canFetchEmployeeCount,
  });

  // For objectives, pass assigneeId if a unit is selected
  const {
    data: objectivesData,
    loading: objectivesLoading,
    error: objectivesError,
  } = useQuery<{ objectives: PaginatedObjectives }>(GET_OBJECTIVES, {
    variables: {
      page: 1,
      limit: 1000,
      assigneeId: objectivesAssigneeId,
      organizationId,
      ...corporateVars,
      ...(includeHistorical ? { includeHistorical: true } : {}),
      ...(historicalDepartmentId ? { historicalDepartmentId } : {}),
    },
    fetchPolicy: portfolioFetchPolicy,
    nextFetchPolicy: portfolioFetchPolicy,
    notifyOnNetworkStatusChange: true,
    skip: !contextReady,
  });

  // Fetch global KPIs for admins, or direct personal KPIs for NORMAL users so
  // Portfolio overview matches Executive pulse even if a KPI lacks a Personal Objective.
  const canFetchDirectKpis =
    (canAccessGlobalData && !selectedUnit) ||
    (userRole === "NORMAL" && Boolean(userId) && !includeHistorical);
  const {
    data: kpisData,
    loading: kpisLoading,
    error: kpisError,
  } = useQuery<{ kpis: PaginatedKpis }>(GET_KPIS, {
    variables: {
      page: 1,
      limit: 1000,
      organizationId,
      ...(userRole === "NORMAL" && userId ? { assigneeId: userId } : {}),
      ...corporateVars,
    },
    fetchPolicy: portfolioFetchPolicy,
    nextFetchPolicy: portfolioFetchPolicy,
    notifyOnNetworkStatusChange: true,
    skip: !contextReady || !canFetchDirectKpis,
  });

  const {
    data: initiativesData,
    loading: initiativesLoading,
    error: initiativesError,
  } = useQuery(GET_INITIATIVES, {
    variables: { page: 1, limit: 1000, organizationId, ...corporateVars },
    fetchPolicy: "cache-first",
    nextFetchPolicy: "cache-first",
    notifyOnNetworkStatusChange: true,
    skip: !contextReady || !canAccessGlobalData, // Skip when not global admin
  });

  // Scoped queries for Directors/Managers who can't access global data
  const {
    data: scopedDivisionData,
    loading: scopedDivisionLoading,
    error: scopedDivisionError,
  } = useQuery<{ division: Division }>(GET_DIVISION_SAFE, {
    variables: { divisionId: selectedUnit?.id },
    skip: !contextReady || !selectedUnit || selectedUnit.type !== "division",
    fetchPolicy: "cache-first",
    nextFetchPolicy: "cache-first",
    notifyOnNetworkStatusChange: true,
  });

  const {
    data: scopedDepartmentData,
    loading: scopedDepartmentLoading,
    error: scopedDepartmentError,
  } = useQuery<{ department: Department }>(GET_DEPARTMENT_SAFE, {
    variables: { departmentId: selectedUnit?.id },
    skip: !contextReady || !selectedUnit || selectedUnit.type !== "department",
    fetchPolicy: "cache-first",
    nextFetchPolicy: "cache-first",
    notifyOnNetworkStatusChange: true,
  });

  // Calculate statistics
  const analytics = useMemo(() => {
    // Helper function to calculate recent growth
    const calculateRecentGrowth = (
      items: Array<ItemWithDateFields>,
      dateField: keyof ItemWithDateFields = "createdAt"
    ): string => {
      if (!items || items.length === 0) return "0%";

      const now = new Date();
      const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

      const recentItems = items.filter((item) => {
        const dateValue = item[dateField];
        if (!dateValue) return false;
        const itemDate = new Date(dateValue);
        return itemDate > weekAgo;
      });

      const growthRate =
        items.length > 0 ? (recentItems.length / items.length) * 100 : 0;
      return growthRate > 0 ? `+${growthRate.toFixed(1)}%` : "0%";
    };

    // Filter data based on selected unit - only if we have access to the data
    let filteredDivisions = divisionsData?.divisions?.items || [];
    let filteredDepartments = departmentsData?.departments?.items || [];
    // We no longer fetch full employee rows for corporate analytics to avoid
    // non-null departments errors. For admin context we use counts from meta.
    let filteredEmployees: Employee[] = [];

    // For managers, we'll get limited data - they won't have access to all divisions/departments/employees
    // So we'll rely on objectives data and show placeholder values for unavailable data
    if (selectedUnit && canAccessGlobalData) {
      if (selectedUnit.type === "division") {
        // Filter to show only the selected division
        filteredDivisions = filteredDivisions.filter(
          (d) => d.divisionId === selectedUnit.id
        );
        // Filter departments belonging to this division
        filteredDepartments = filteredDepartments.filter(
          (d) => d.division?.divisionId === selectedUnit.id
        );
        // Get employees from departments in this division
        filteredEmployees = [];
        filteredDepartments.forEach((dept) => {
          if (dept.employees) {
            filteredEmployees.push(...dept.employees);
          }
        });
      } else if (selectedUnit.type === "department") {
        // Filter to show only the selected department
        filteredDepartments = filteredDepartments.filter(
          (d) => d.departmentId === selectedUnit.id
        );
        // Get employees from this department
        filteredEmployees = [];
        const selectedDept = filteredDepartments[0];
        if (selectedDept?.employees) {
          filteredEmployees = selectedDept.employees;
        }
        // Show parent division if exists
        if (selectedDept?.division) {
          filteredDivisions = [selectedDept.division];
        } else {
          filteredDivisions = [];
        }
      }
    }

    // Basic counts - handle both admin and manager cases
    const divisionsCount = canAccessGlobalData
      ? selectedUnit
        ? filteredDivisions.length
        : divisionsData?.divisions?.meta?.totalItems || 0
      : 0; // Managers don't see division counts
    const departmentsCount = canAccessGlobalData
      ? selectedUnit
        ? filteredDepartments.length
        : departmentsData?.departments?.meta?.totalItems || 0
      : selectedUnit?.type === "division"
        ? scopedDivisionData?.division?.departments?.length || 0
        : 0;

    const employeesCount = canFetchEmployeeCount
      ? canAccessGlobalData && selectedUnit
        ? filteredEmployees.length
        : (employeesCountData?.employees.meta.totalItems ?? 0)
      : selectedUnit?.type === "department"
        ? (scopedDepartmentData?.department?.employees?.length || 0)
        : selectedUnit?.type === "division"
          ? (scopedDivisionData?.division?.departments?.reduce((acc: number, dept: any) => acc + (dept.employees?.length || 0), 0) || 0)
          : 0;
    // 4. Filtering Objectives & KPIs based on Role (Corporate filter), Strategic Period, and Timeline
    const allObjectivesRaw = objectivesData?.objectives?.items || [];

    const filteredObjectivesByTimeline = filterDashboardObjectives({
      objectives: allObjectivesRaw,
      userRole,
      selectedUnit,
      selectedPeriodId,
      annualTimeline,
    });

    const objectivesCount = filteredObjectivesByTimeline.length;

    // Calculate KPIs count from the filtered objectives (and for NORMAL users,
    // use the direct KPI count if higher so Portfolio overview never disagrees with Executive pulse).
    let kpisCount = 0;
    filteredObjectivesByTimeline.forEach(obj => {
      if (obj.kpis) {
        // Count all KPIs in the filtered objectives
        kpisCount += obj.kpis.length;
      }
    });
    if (userRole === "NORMAL" && !includeHistorical) {
      const directPersonalKpisCount = (kpisData?.kpis?.items || []).filter(
        (k: any) => !k.isDeleted && k.assigneeId === userId,
      ).length;
      if (directPersonalKpisCount > kpisCount) {
        kpisCount = directPersonalKpisCount;
      }
    }

    // Calculate growth rates (use filtered data if available)
    const divisionsGrowth = canAccessGlobalData
      ? calculateRecentGrowth(filteredDivisions)
      : "0%";
    const departmentsGrowth = canAccessGlobalData
      ? calculateRecentGrowth(filteredDepartments)
      : "0%";
    const employeesGrowth = canAccessGlobalData
      ? calculateRecentGrowth(filteredEmployees)
      : "0%";
    const objectivesGrowth = calculateRecentGrowth(
      objectivesData?.objectives?.items || []
    );

    // Calculate KPIs growth - use KPIs from objectives when unit is selected or for non-global-admin roles
    let kpisForGrowth: ItemWithDateFields[] = [];
    if (selectedUnit || !canAccessGlobalData) {
      const objectives = objectivesData?.objectives?.items || [];
      objectives.forEach((obj) => {
        if (obj.kpis) {
          // KPIs from objectives may not have date fields, treat as current items
          kpisForGrowth.push(...obj.kpis.map(() => ({ createdAt: undefined, updatedAt: undefined })));
        }
      });
    } else {
      kpisForGrowth = kpisData?.kpis?.items || [];
    }
    const kpisGrowth = calculateRecentGrowth(kpisForGrowth);

    // Additional insights (use filtered data if available)
    const activeDivisionsCount = canAccessGlobalData
      ? filteredDivisions.filter(
        (division: Division) =>
          division.departments && division.departments.length > 0
      ).length
      : 0;

    const departmentsWithManagersCount = canAccessGlobalData
      ? filteredDepartments.filter(
        (department: any) => department.head && department.head !== null
      ).length
      : 0;

    const activeEmployeesCount = 0; // Skipped in lightweight mode

    const managerCount = 0; // Skipped in lightweight mode

    const adminCount = 0; // Skipped in lightweight mode

    const contextLoading = !contextReady;
    const divisionsAreLoading = contextLoading || divisionsLoading;
    const departmentsAreLoading = contextLoading || departmentsLoading;
    const employeesAreLoading =
      contextLoading ||
      (canFetchEmployeeCount && employeesLoading) ||
      (selectedUnit?.type === "division" && scopedDivisionLoading) ||
      (selectedUnit?.type === "department" && scopedDepartmentLoading);
    const objectivesAreLoading = contextLoading || objectivesLoading;
    const kpisAreLoading = objectivesAreLoading || kpisLoading;
    const loading =
      contextLoading ||
      employeesAreLoading ||
      (canAccessGlobalData && (divisionsLoading || departmentsLoading || initiativesLoading)) ||
      objectivesLoading ||
      (!selectedUnit && canAccessGlobalData && kpisLoading);
    const error =
      objectivesError?.message ||
      (canFetchEmployeeCount && employeesError?.message) ||
      (canAccessGlobalData &&
        (divisionsError?.message ||
          departmentsError?.message ||
          initiativesError?.message ||
          (!selectedUnit && kpisError?.message))) ||
      (selectedUnit?.type === "division" && scopedDivisionError?.message) ||
      (selectedUnit?.type === "department" && scopedDepartmentError?.message) ||
      null;

    const initiativesCount = (initiativesData as any)?.initiatives?.meta?.totalItems || (initiativesData as any)?.initiatives?.items?.length || 0;
    const initiativesGrowth = calculateRecentGrowth((initiativesData as any)?.initiatives?.items || []);

    return {
      // Core counts
      divisionsCount,
      departmentsCount,
      employeesCount,
      objectivesCount,
      kpisCount,
      initiativesCount,

      // Growth percentages
      divisionsGrowth,
      departmentsGrowth,
      employeesGrowth,
      objectivesGrowth,
      kpisGrowth,
      initiativesGrowth,

      // Additional insights
      activeDivisionsCount,
      departmentsWithManagersCount,
      activeEmployeesCount,
      managerCount,
      adminCount,

      // Loading states
      loading,
      divisionsLoading: divisionsAreLoading,
      departmentsLoading: departmentsAreLoading,
      employeesLoading: employeesAreLoading,
      objectivesLoading: objectivesAreLoading,
      kpisLoading: kpisAreLoading,

      // Error states
      error,

      filteredObjectives: filteredObjectivesByTimeline,
    };
  }, [
    divisionsData,
    departmentsData,
    employeesCountData,
    objectivesData,
    kpisData,
    initiativesData,
    divisionsLoading,
    departmentsLoading,
    employeesLoading,
    objectivesLoading,
    kpisLoading,
    initiativesLoading,
    divisionsError,
    departmentsError,
    employeesError,
    objectivesError,
    kpisError,
    initiativesError,
    selectedUnit,
    userRole,
    userId,
    objectivesAssigneeId,
    canAccessGlobalData,
    canFetchEmployeeCount,
    contextReady,
    annualTimeline,
    selectedPeriodId,
    scopedDivisionData,
    scopedDepartmentData,
    scopedDivisionLoading,
    scopedDepartmentLoading,
    scopedDivisionError,
    scopedDepartmentError,
  ]);

  return analytics;
};
