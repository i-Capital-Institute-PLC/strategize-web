import { gql, InMemoryCache } from "@apollo/client";
import { MockedProvider } from "@apollo/client/testing";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UPDATE_LOGBOOK_ENTRY } from "@/lib/graphql/mutations/logbook";
import { LogbookApprovalActions } from "./LogbookApprovalActions";

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("./LogbookAchievementDetails", () => ({
  LogbookAchievementDetails: () => <div>Achievement details</div>,
}));

const CACHED_REPORT_QUERY = gql`
  query CachedReport($level: String!) {
    kpiQuarterPerformanceReport(level: $level) {
      actual
    }
  }
`;

afterEach(() => {
  cleanup();
});

describe("LogbookApprovalActions", () => {
  it("evicts cached kpiQuarterPerformanceReport after approving a logbook entry", async () => {
    const cache = new InMemoryCache();
    cache.writeQuery({
      query: CACHED_REPORT_QUERY,
      variables: { level: "DEPARTMENT" },
      data: {
        kpiQuarterPerformanceReport: {
          __typename: "KpiQuarterPerformanceReport",
          actual: 45,
        },
      },
    });

    const onSuccess = vi.fn();
    const mocks = [
      {
        request: {
          query: UPDATE_LOGBOOK_ENTRY,
          variables: {
            input: {
              logbookEntryId: "entry-1",
              entryStatus: "APPROVED",
            },
          },
        },
        result: {
          data: {
            updateLogbookEntry: {
              __typename: "LogbookEntry",
              logbookEntryId: "entry-1",
              entryDate: "2026-12-03T00:00:00.000Z",
              activityDescription: "know about shofer",
              entryStatus: "APPROVED",
              linkedKpiId: "kpi-1",
              linkedKpi: null,
              quarterPlan: null,
              metricObservations: [],
              kpiTargetValue: 100,
              kpiAchievedValue: 100,
              kpiActualDenominator: null,
              kpiResultInputMode: null,
              kpiActualNumeratorExact: null,
              kpiActualRateExact: null,
              kpiActualBasisExact: null,
              kpiCompletionPercent: 100,
              contributionUnit: null,
              evidenceUrl: null,
              evidenceItems: [],
              evidenceDescription: null,
              decisionsMade: null,
              risksIssues: null,
              lessonsLearned: null,
              submittedAt: "2026-12-03T07:23:49.000Z",
              approvedAt: "2026-12-03T07:24:29.000Z",
              rejectionReason: null,
              evidenceApprovalRequired: false,
              evidenceApprovalStatus: null,
              evidenceApproverId: null,
              evidenceApprovalRevision: 0,
              evidenceReviewedAt: null,
              evidenceRejectionReason: null,
              updatedAt: "2026-12-03T07:24:29.000Z",
              owner: {
                __typename: "Employee",
                employeeId: "emp-1",
                fullName: "Bereket Zeselassie",
              },
              approvedBy: {
                __typename: "Employee",
                employeeId: "emp-2",
                fullName: "Dawit Solomon",
              },
            },
          },
        },
      },
    ];

    render(
      <MockedProvider cache={cache} mocks={mocks}>
        <LogbookApprovalActions
          logbookEntryId="entry-1"
          activityDescription="know about shofer"
          currentStatus="SUBMITTED"
          showAchievementButton={false}
          onSuccess={onSuccess}
        />
      </MockedProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /^approve$/i }));
    fireEvent.click(screen.getByRole("button", { name: /approve entry/i }));

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });

    expect(
      cache.readQuery({
        query: CACHED_REPORT_QUERY,
        variables: { level: "DEPARTMENT" },
      }),
    ).toBeNull();
  });
});
