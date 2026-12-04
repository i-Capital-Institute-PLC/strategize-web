import { ApolloClient, ApolloLink, ApolloProvider, InMemoryCache, Observable } from "@apollo/client";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { removeAccessToken, setAccessToken } from "@/lib/auth-utils";
import EmployeeLifecycleBanner from "./EmployeeLifecycleBanner";
import Sidebar from "./Sidebar";

const session = vi.hoisted(() => ({
  user: { role: "MANAGER", employeeId: "smeal-lead", status: "ACTIVE" },
}));

vi.mock("@/stores", () => ({
  useAuthStore: (selector: (value: typeof session) => unknown) => selector(session),
  useUIStore: (selector: (value: { sidebarOpen: boolean }) => unknown) =>
    selector({ sidebarOpen: true }),
}));

vi.mock("@/hooks/permissions/usePermissions", () => ({
  usePermissions: () => ({ can: () => true }),
}));

vi.mock("@/providers/PendingApprovalsProvider", () => ({
  usePendingApprovalsBadge: () => ({ count: 0 }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard/checkin",
  useSearchParams: () => new URLSearchParams(),
}));

const operationResults: Record<string, object> = {
  GetMyEvidenceApproverAuthorization: { myEvidenceApproverAuthorization: null },
  GetMyFlaggedKpiCount: { myFlaggedKpiCount: 1 },
  GetTeamFlaggedKpiCount: { teamFlaggedKpiCount: 2 },
  PendingTaskCollaborationRequests: { pendingTaskCollaborationRequests: [] },
  GetDepartureClearanceRequests: { departureClearanceRequests: [] },
};

function renderDashboard(role: string, portal?: "MANAGER" | "CORPORATE") {
  session.user.role = portal === "CORPORATE" ? "SUPER_ADMIN" : "MANAGER";
  const claims = Buffer.from(JSON.stringify({
    role,
    smealPortal: portal,
    exp: Math.floor(Date.now() / 1000) + 3600,
  })).toString("base64url");
  setAccessToken(`e30.${claims}.test`);

  const operations: string[] = [];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(({ operationName }) => new Observable((observer) => {
      operations.push(operationName);
      observer.next({ data: operationResults[operationName] });
      observer.complete();
    })),
  });
  render(
    <ApolloProvider client={client}>
      <Sidebar />
      <EmployeeLifecycleBanner />
    </ApolloProvider>,
  );
  return operations;
}

afterEach(() => {
  cleanup();
  removeAccessToken();
});

describe("SMEAL Manager dashboard access", () => {
  it("keeps check-ins available and skips the four restricted background requests", async () => {
    const operations = renderDashboard("SMEAL", "MANAGER");

    expect(screen.getByRole("link", { name: "Check-In/Out" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Task Requests" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Flagged KPIs" })).toBeNull();
    await waitFor(() => {
      expect(operations).toEqual(["GetMyEvidenceApproverAuthorization"]);
    });
  });

  it.each([
    { role: "SMEAL", portal: "CORPORATE" as const },
    { role: "MANAGER", portal: undefined },
  ])("retains the existing requests in the $role $portal session", async ({ role, portal }) => {
    const operations = renderDashboard(role, portal);

    expect(screen.getByRole("link", { name: "Task Requests" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Flagged KPIs/ })).toBeTruthy();
    await waitFor(() => {
      expect(operations).toEqual(expect.arrayContaining(Object.keys(operationResults)));
    });
  });
});
