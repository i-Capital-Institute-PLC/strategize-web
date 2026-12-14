import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CorporateScorecard from "./CorporateScorecard";
import DepartmentScorecard from "./DepartmentScorecard";
import DivisionScorecard from "./DivisionScorecard";
import IndividualScorecard from "./IndividualScorecard";
import KpiScorecardDashboard from "./KpiScorecardDashboard";
import { QuarterPerformanceCell } from "./QuarterPerformanceCell";

let mockPathname = "/dashboard/corporate-performance/kpi-scorecard";
let mockUser: {
  employeeId: string;
  organizationId: string;
  role: string;
  canViewCorporatePerformance?: boolean;
} = {
  employeeId: "emp-mulu",
  organizationId: "org-1",
  role: "NORMAL",
  canViewCorporatePerformance: true,
};

const mockUseQuery = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
}));

vi.mock("@apollo/client", async () => {
  const actual = await vi.importActual<typeof import("@apollo/client")>("@apollo/client");
  return {
    ...actual,
    useQuery: (...args: unknown[]) => mockUseQuery(...args),
    useMutation: () => [vi.fn(), { loading: false }],
    useApolloClient: () => ({ refetchQueries: vi.fn() }),
  };
});

vi.mock("@/stores", () => ({
  useAuthStore: (selector: (s: { user: typeof mockUser }) => unknown) =>
    selector({ user: mockUser }),
  useStrategicPeriodStore: (selector: (s: { selectedPeriod: null }) => unknown) =>
    selector({ selectedPeriod: null }),
  useTransferViewStore: (selector: (s: { selectedHistoryTransfer: null }) => unknown) =>
    selector({ selectedHistoryTransfer: null }),
  useOrgUnitStore: (selector: (s: { selectedUnit: null }) => unknown) =>
    selector({ selectedUnit: null }),
}));

vi.mock("@/stores/authStore", () => ({
  useAuthStore: (selector: (s: { user: typeof mockUser }) => unknown) =>
    selector({ user: mockUser }),
}));

vi.mock("@/hooks/auth/useAuth", () => ({
  useAuth: () => ({ user: mockUser }),
}));

vi.mock("@/hooks/useOrganizationId", () => ({
  useOrganizationId: () => mockUser.organizationId,
}));

vi.mock("@/hooks/permissions/usePermissions", () => ({
  usePermissions: () => ({
    can: () => false,
    role: mockUser.role,
  }),
}));

vi.mock("@/components/dashboard/EmployeeLifecycleBanner", () => ({
  default: () => null,
}));

vi.mock("@/components/dashboard/TransferContextBar", () => ({
  default: () => null,
}));

afterEach(() => {
  cleanup();
  mockUseQuery.mockReset();
});

beforeEach(() => {
  mockPathname = "/dashboard/corporate-performance/kpi-scorecard";
  mockUser = {
    employeeId: "emp-mulu",
    organizationId: "org-1",
    role: "NORMAL",
    canViewCorporatePerformance: true,
  };

  mockUseQuery.mockImplementation((query: unknown) => {
    const queryStr = typeof query === "string" ? query : JSON.stringify(query);
    if (queryStr.includes("GetStrategicPeriods")) {
      return {
        data: {
          strategicPeriods: {
            items: [
              {
                strategicPeriodId: "period-2026",
                name: "Year 2026",
                status: "ACTIVE",
                periodType: "annual",
                startDate: "2026-07-01",
                endDate: "2027-06-30",
              },
            ],
          },
        },
        loading: false,
      };
    }
    if (queryStr.includes("GetCorporateEmployees") || queryStr.includes("GetEmployees")) {
      return {
        data: {
          employees: {
            items: [
              { employeeId: "emp-mulu", fullName: "Mulu Bekele", title: "Staff" },
              { employeeId: "emp-other", fullName: "Abebe Kebede", title: "Manager" },
            ],
          },
        },
        loading: false,
      };
    }
    if (queryStr.includes("GetDepartments")) {
      return {
        data: {
          departments: {
            items: [
              { departmentId: "dept-1", name: "Finance", division: { name: "Corporate" } },
            ],
          },
        },
        loading: false,
      };
    }
    if (queryStr.includes("GetDivisions")) {
      return {
        data: {
          divisions: {
            items: [
              { divisionId: "div-1", name: "Investment Partner", departments: [{ departmentId: "dept-1" }] },
            ],
          },
        },
        loading: false,
      };
    }
    return { data: undefined, loading: false, error: undefined };
  });
});

describe("Corporate Performance KPI Scorecards access", () => {
  it("allows granted NORMAL user on corporate-performance route to view Corporate, Division, Department, and all-Employee Individual scorecards", () => {
    render(<CorporateScorecard />);
    expect(screen.queryByText(/You do not have permission to view corporate scorecards/i)).toBeNull();
    expect(screen.getByText("Corporate KPI Scorecard")).toBeTruthy();

    cleanup();
    render(<DivisionScorecard />);
    expect(screen.queryByText(/You don't have permission to view division scorecards/i)).toBeNull();
    expect(screen.getByText("Division KPI Scorecard")).toBeTruthy();

    cleanup();
    render(<DepartmentScorecard />);
    expect(screen.queryByText(/You don't have permission to view department scorecards/i)).toBeNull();
    expect(screen.getByText("Department KPI Scorecard")).toBeTruthy();

    cleanup();
    render(<IndividualScorecard />);
    expect(screen.getByText("Individual KPI Scorecard")).toBeTruthy();
    expect(screen.getByText("Employee")).toBeTruthy();
  });

  it("queries employees with corporateView=true in IndividualScorecard for corporate viewers", () => {
    render(<IndividualScorecard />);

    const empCall = mockUseQuery.mock.calls.find(([query]) =>
      JSON.stringify(query).includes("GetCorporateEmployees"),
    );
    expect(empCall).toBeTruthy();
    expect(empCall?.[1]).toMatchObject({
      variables: { page: 1, limit: 1000, corporateView: true },
      skip: false,
    });
  });

  it("selects an ACTIVE period in CorporateScorecard even when isActive field is absent", () => {
    render(<CorporateScorecard />);

    const corpCall = mockUseQuery.mock.calls.find(
      ([query, opts]) =>
        JSON.stringify(query).includes("GetRealtimeCorporateScorecard") &&
        opts?.skip === false,
    );
    expect(corpCall).toBeTruthy();
    expect(corpCall?.[1]?.variables?.periodId).toBe("period-2026");
  });

  it("blocks Corporate, Division, and Department scorecards outside corporate-performance route for NORMAL user", () => {
    mockPathname = "/dashboard/kpi-scorecard";

    render(<CorporateScorecard />);
    expect(screen.getByText(/You do not have permission to view corporate scorecards/i)).toBeTruthy();

    cleanup();
    render(<DivisionScorecard />);
    expect(screen.getByText(/You don't have permission to view division scorecards/i)).toBeTruthy();

    cleanup();
    render(<DepartmentScorecard />);
    expect(screen.getByText(/You don't have permission to view department scorecards/i)).toBeTruthy();
  });

  it("keeps QuarterPerformanceCell read-only in corporate-performance route even for elevated role", () => {
    mockUser = { ...mockUser, role: "SMEAL" };
    render(
      <QuarterPerformanceCell
        kpiId="kpi-1"
        plans={[
          {
            kpiQuarterPlanId: "qp-1",
            quarterNumber: 1,
            targetValue: 100,
            status: "APPROVED",
          } as never,
        ]}
        results={[
          {
            kpiQuarterResultId: "qr-1",
            quarterNumber: 1,
            actualValue: 80,
            achievementRate: 0.8,
            status: "PROVISIONAL",
          } as never,
        ]}
      />,
    );

    expect(screen.queryByRole("button", { name: /Finalize/i })).toBeNull();
  });

  it("enables all 4 scorecard tabs without Mappings tab in KpiScorecardDashboard for corporate viewer", () => {
    render(<KpiScorecardDashboard />);
    expect((screen.getByRole("tab", { name: "Department" }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole("tab", { name: "Division" }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole("tab", { name: "Corporate" }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByRole("tab", { name: "Mappings" })).toBeNull();
  });
});
