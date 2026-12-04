import { gql, InMemoryCache } from "@apollo/client";
import { describe, expect, it } from "vitest";
import {
  LOGBOOK_SCORECARD_INVALIDATION_FIELDS,
  invalidateLogbookScorecardCaches,
} from "../cache-invalidation";

const QUARTERLY_REPORT_QUERY = gql`
  query TestQuarterReport($level: String!) {
    kpiQuarterPerformanceReport(level: $level) {
      summary {
        actual
      }
    }
  }
`;

const REALTIME_SCORECARD_QUERY = gql`
  query TestRealtimeScorecard($departmentId: ID!) {
    realtimeDepartmentScorecard(departmentId: $departmentId) {
      totalScore
    }
  }
`;

const ME_QUERY = gql`
  query TestMe {
    me {
      employeeId
    }
  }
`;

describe("invalidateLogbookScorecardCaches", () => {
  it("evicts all argument variants of scorecard and dashboard report fields while preserving unrelated queries", () => {
    const cache = new InMemoryCache();

    cache.writeQuery({
      query: QUARTERLY_REPORT_QUERY,
      variables: { level: "DEPARTMENT" },
      data: { kpiQuarterPerformanceReport: { __typename: "Report", summary: { actual: 45 } } },
    });
    cache.writeQuery({
      query: QUARTERLY_REPORT_QUERY,
      variables: { level: "INDIVIDUAL" },
      data: { kpiQuarterPerformanceReport: { __typename: "Report", summary: { actual: 100 } } },
    });
    cache.writeQuery({
      query: REALTIME_SCORECARD_QUERY,
      variables: { departmentId: "dept-1" },
      data: { realtimeDepartmentScorecard: { __typename: "TotalScore", totalScore: 45 } },
    });
    cache.writeQuery({
      query: ME_QUERY,
      data: { me: { __typename: "Employee", employeeId: "emp-1" } },
    });

    invalidateLogbookScorecardCaches(cache);

    expect(
      cache.readQuery({
        query: QUARTERLY_REPORT_QUERY,
        variables: { level: "DEPARTMENT" },
      }),
    ).toBeNull();
    expect(
      cache.readQuery({
        query: QUARTERLY_REPORT_QUERY,
        variables: { level: "INDIVIDUAL" },
      }),
    ).toBeNull();
    expect(
      cache.readQuery({
        query: REALTIME_SCORECARD_QUERY,
        variables: { departmentId: "dept-1" },
      }),
    ).toBeNull();
    expect(cache.readQuery({ query: ME_QUERY })).toEqual({
      me: { __typename: "Employee", employeeId: "emp-1" },
    });
  });

  it("includes every scorecard, dashboard, and logbook root field in the shared list", () => {
    expect(LOGBOOK_SCORECARD_INVALIDATION_FIELDS).toEqual(
      expect.arrayContaining([
        "logbookEntries",
        "evidenceApprovalInbox",
        "kpiQuarterPerformanceReport",
        "supportPerformanceReport",
        "ceoMonthlyPerformanceReport",
        "realtimeIndividualScorecard",
        "realtimeDepartmentScorecard",
        "realtimeDivisionScorecard",
        "realtimeCorporateScorecard",
        "totalScorecardScore",
        "unifiedEmployeePerformance",
        "unifiedTeamPerformance",
        "kpis",
        "kpi",
      ]),
    );
  });
});
