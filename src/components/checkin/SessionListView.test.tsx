import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SessionListView from "./SessionListView";

const tomorrow = new Date();
tomorrow.setDate(tomorrow.getDate() + 2);
const yesterday = new Date();
yesterday.setDate(yesterday.getDate() - 2);

const formatLocalDate = (date: Date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");

const superAdminSession = {
  checkinoutSessionId: "sess-1",
  title: "Annual Check-in Task Draft",
  weekStartDate: formatLocalDate(yesterday),
  weekEndDate: formatLocalDate(tomorrow),
  overallStatus: "DRAFT",
  isLocked: false,
  hasApprovedTasks: false,
  scheduleWeekId: "week-22",
  employee: {
    employeeId: "dir-1",
    fullName: "Amare Jimma",
    role: "DIRECTOR",
  },
  supervisor: {
    employeeId: "super-admin-1",
    fullName: "Super Admin",
    role: "SUPER_ADMIN",
  },
  strategicPeriod: {
    strategicPeriodId: "fy-26",
    name: "FY 2026/27",
  },
};

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@apollo/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@apollo/client")>()),
  useQuery: (_doc: unknown, options?: { skip?: boolean; variables?: Record<string, unknown> }) => {
    if (options?.skip || options?.variables?.employeeUserId || options?.variables?.supervisorUserId) {
      return {
        data: { checkinoutSessions: { items: [] } },
        loading: false,
        refetch: vi.fn(),
      };
    }
    return {
      data: { checkinoutSessions: { items: [superAdminSession] } },
      loading: false,
      refetch: vi.fn(),
    };
  },
  useMutation: () => [vi.fn(), { loading: false }],
}));

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    dismiss: vi.fn(),
  }),
}));

vi.mock("./RescheduleSessionDialog", () => ({
  RescheduleSessionDialog: ({ open }: { open: boolean }) =>
    open ? <div>Reschedule Dialog Open</div> : null,
}));

afterEach(cleanup);

describe("SessionListView SMEAL and SUPER_ADMIN parity", () => {
  it.each(["SUPER_ADMIN", "SMEAL"])(
    "grants %s access to Create, My Team leadership week cards, Edit dates, Lock, Delete, and All Sessions tab",
    (role) => {
      render(
        <SessionListView
          currentUser={{ employeeId: `${role.toLowerCase()}-user`, role }}
          onCreateSession={vi.fn()}
          onSelectSession={vi.fn()}
        />,
      );

      expect(
        screen.getByRole("button", { name: /Create Check-In Period/i }),
      ).toBeTruthy();
      expect(
        screen.getByRole("tab", { name: /My Team \(1\)/i }),
      ).toBeTruthy();
      expect(
        screen.getByRole("tab", { name: /All Sessions \(1\)/i }),
      ).toBeTruthy();

      expect(screen.getByText("Amare Jimma")).toBeTruthy();
      expect(screen.getByRole("button", { name: /View Week/i })).toBeTruthy();
      expect(
        screen.getByRole("button", { name: /Edit dates/i }),
      ).toBeTruthy();
      expect(screen.getByTitle("Lock session")).toBeTruthy();
      expect(screen.getByTitle("Delete participant session")).toBeTruthy();

      fireEvent.click(screen.getByRole("button", { name: /Edit dates/i }));
      expect(screen.getByText("Reschedule Dialog Open")).toBeTruthy();
    },
  );
});
