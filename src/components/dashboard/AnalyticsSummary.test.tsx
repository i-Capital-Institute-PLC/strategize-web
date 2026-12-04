import { ApolloClient, ApolloLink, ApolloProvider, InMemoryCache, Observable } from "@apollo/client";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { removeAccessToken, setAccessToken } from "@/lib/auth-utils";
import { GET_EMPLOYEES_COUNT } from "@/lib/graphql/queries/employees";
import AnalyticsSummary from "./AnalyticsSummary";

const state = vi.hoisted(() => ({
  auth: {
    user: {
      role: "MANAGER",
      employeeId: "lead",
      organizationId: "org",
      departments: [],
      managedDepartmentIds: [],
    },
    isLoading: false,
  },
  period: {
    selectedPeriod: { strategicPeriodId: "current-period" } as { strategicPeriodId: string } | null,
    annualTimeline: "2026/27" as string | null,
    selectionValidated: true,
  },
}));

vi.mock("@/stores", () => ({
  useAuthStore: (selector: (value: typeof state.auth) => unknown) => selector(state.auth),
  useOrgUnitStore: (selector: (value: { selectedUnit: null }) => unknown) =>
    selector({ selectedUnit: null }),
  useTransferViewStore: (selector: (value: { selectedHistoryTransfer: null }) => unknown) =>
    selector({ selectedHistoryTransfer: null }),
  useStrategicPeriodStore: () => state.period,
}));

function mountPortfolio({ empty = false } = {}) {
  const claims = Buffer.from(JSON.stringify({
    role: "SMEAL",
    smealPortal: "MANAGER",
  })).toString("base64url");
  setAccessToken(`e30.${claims}.test`);

  const objectives = {
    items: [
      {
        objectiveId: "unit-objective",
        strategicPeriod: { strategicPeriodId: "current-period" },
        kpis: [{ targets: [{ timeline: "2026/27" }] }, { targets: [{ timeline: "2026/27-Q2" }] }],
      },
      {
        objectiveId: "past-objective",
        strategicPeriod: { strategicPeriodId: "past-period" },
        kpis: [{ targets: [{ timeline: "2025/26" }] }],
      },
    ],
  };
  const responses: Record<string, object> = {
    GetObjectives: { objectives: empty ? { items: [] } : objectives },
    GetEmployeesCount: { employees: { meta: { totalItems: 4 } } },
  };

  const operations: Array<{ name: string; variables: Record<string, unknown> }> = [];
  const cache = new InMemoryCache();
  cache.writeQuery({
    query: GET_EMPLOYEES_COUNT,
    variables: { page: 1, limit: 1 },
    data: { employees: { meta: { totalItems: 99 } } },
  });
  const client = new ApolloClient({
    cache,
    link: new ApolloLink(({ operationName, variables }) => new Observable((observer) => {
      operations.push({ name: operationName, variables });
      observer.next({ data: responses[operationName] });
      observer.complete();
    })),
  });
  render(<ApolloProvider client={client}><AnalyticsSummary /></ApolloProvider>);
  return operations;
}

beforeEach(() => {
  state.period.selectedPeriod = { strategicPeriodId: "current-period" };
  state.period.annualTimeline = "2026/27";
});

afterEach(() => {
  cleanup();
  removeAccessToken();
});

describe("SMEAL Manager Portfolio Overview", () => {
  it("loads the scoped counts for the selected period without department membership", async () => {
    const operations = mountPortfolio();

    expect(await screen.findByRole("link", { name: "Objectives 1" })).toBeTruthy();
    expect(await screen.findByRole("link", { name: "KPIs 2" })).toBeTruthy();
    expect(await screen.findByRole("link", { name: "Employees 4" })).toBeTruthy();
    expect(operations.map(({ name }) => name).sort()).toEqual([
      "GetEmployeesCount",
      "GetObjectives",
    ]);
    expect(operations.find(({ name }) => name === "GetObjectives")?.variables).toEqual({
      page: 1, limit: 1000, organizationId: "org",
    });
  });

  it("shows an empty state when planning-period validation has finished without a period", () => {
    state.period.selectedPeriod = null;
    state.period.annualTimeline = null;

    expect(mountPortfolio()).toEqual([]);
    expect(screen.getByText(/once a planning period is available/i)).toBeTruthy();
  });

  it("shows zero counts and explains an empty managed scope", async () => {
    mountPortfolio({ empty: true });

    expect(await screen.findByRole("link", { name: "Objectives 0" })).toBeTruthy();
    expect(await screen.findByRole("link", { name: "KPIs 0" })).toBeTruthy();
    expect(screen.getByText(/no objectives with KPI targets/i)).toBeTruthy();
  });
});
