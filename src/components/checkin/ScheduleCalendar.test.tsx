import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ScheduleCalendar } from "./ScheduleCalendar";
import type { CheckinoutSchedule } from "./schedule-types";

const formatLocalDate = (date: Date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");

const today = new Date();
const weekStart = new Date(today);
weekStart.setDate(today.getDate() - 1);
const weekEnd = new Date(today);
weekEnd.setDate(today.getDate() + 4);

const scheduleData: { checkinoutSchedules: CheckinoutSchedule[] } = {
  checkinoutSchedules: [
    {
      scheduleId: "sched-1",
      title: "Annual Check-in Task Draft",
      rangeStartDate: "2026-07-06",
      rangeEndDate: "2027-06-30",
      status: "OPEN",
      participants: [{ employeeId: "dir-1", fullName: "Director One" }],
      weeks: [
        {
          scheduleWeekId: "week-22",
          name: "Week 22",
          sequence: 22,
          weekOfMonth: 5,
          weekStartDate: formatLocalDate(weekStart),
          weekEndDate: formatLocalDate(weekEnd),
          status: "DRAFT",
          fiscalYearLabel: "FY 2026/27",
          fiscalQuarterNumber: 2,
          sessions: [
            {
              checkinoutSessionId: "sess-1",
              weekStartDate: formatLocalDate(weekStart),
              weekEndDate: formatLocalDate(weekEnd),
              overallStatus: "DRAFT",
              hasApprovedTasks: false,
              scheduleWeekId: "week-22",
              employee: {
                employeeId: "dir-1",
                fullName: "Director One",
                role: "DIRECTOR",
              },
              supervisor: {
                employeeId: "super-admin-1",
                fullName: "Super Admin",
                role: "SUPER_ADMIN",
              },
            },
          ],
          coverages: [],
        },
      ],
    },
  ],
};

const mocks = vi.hoisted(() => ({
  activate: vi.fn(),
  refetch: vi.fn(),
}));

vi.mock("@apollo/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@apollo/client")>()),
  useQuery: () => ({
    data: scheduleData,
    loading: false,
    error: undefined,
    refetch: mocks.refetch,
  }),
  useMutation: () => [mocks.activate, { loading: false }],
}));

vi.mock("sonner", () => ({
  toast: { info: vi.fn(), success: vi.fn(), error: vi.fn() },
}));

vi.mock("./GenerateScheduleDialog", () => ({
  GenerateScheduleDialog: ({ open }: { open: boolean }) =>
    open ? <div>Generate Dialog Open</div> : null,
}));

vi.mock("./RescheduleSessionDialog", () => ({
  RescheduleSessionDialog: ({ open }: { open: boolean }) =>
    open ? <div>Reschedule Dialog Open</div> : null,
}));

afterEach(cleanup);

describe("ScheduleCalendar corporate check-in is for the Deputy CEO and super admins", () => {
  it.each(["DCEO", "SUPER_ADMIN"])("shows Generate schedule, Edit and Activate on a corporate week to %s", (role) => {
    render(
      <ScheduleCalendar
        // The Deputy CEO supervises the corporate sessions (same id as the mock supervisor).
        currentUser={{ employeeId: "super-admin-1", role }}
        onSelectSession={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("button", { name: /Generate schedule/i }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /FY 2026\/27/i }));

    expect(screen.getByRole("button", { name: /^Edit$/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Activate$/i })).toBeTruthy();
  });

  it.each(["SMEAL"])(
    "hides Edit and Activate on a corporate week from %s",
    (role) => {
      render(
        <ScheduleCalendar
          currentUser={{ employeeId: `${role.toLowerCase()}-user`, role }}
          onSelectSession={vi.fn()}
        />,
      );

      fireEvent.click(screen.getByRole("button", { name: /FY 2026\/27/i }));

      expect(screen.queryByRole("button", { name: /^Edit$/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /^Activate$/i })).toBeNull();
    },
  );

  it("hides schedule management buttons from roles without schedule rights like HR", () => {
    render(
      <ScheduleCalendar
        currentUser={{ employeeId: "hr-1", role: "HR" }}
        onSelectSession={vi.fn()}
      />,
    );

    expect(
      screen.queryByRole("button", { name: /Generate schedule/i }),
    ).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /FY 2026\/27/i }));

    expect(screen.queryByRole("button", { name: /^Edit$/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Activate$/i })).toBeNull();
  });
});
