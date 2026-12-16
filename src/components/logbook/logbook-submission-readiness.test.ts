import { describe, expect, it } from "vitest";
import {
  filterPersonalLogbookEntries,
  getLogbookKpiResultSummary,
  getLogbookStatusBadgeMeta,
  getQuarterPlanSubmissionBlock,
  isQuarterPlanSubmissionError,
} from "./logbook-submission-readiness";

describe("logbook submission readiness", () => {
  it("allows an approved quarter plan", () => {
    expect(
      getQuarterPlanSubmissionBlock("kpi-1", {
        quarterNumber: 1,
        status: "APPROVED",
      }),
    ).toBeNull();
  });

  it("explains that weekly task submission does not approve a draft KPI plan", () => {
    const block = getQuarterPlanSubmissionBlock("kpi-1", {
      quarterNumber: 1,
      status: "DRAFT",
    });

    expect(block?.title).toBe("Q1 target plan is draft");
    expect(block?.description).toContain(
      "Submitting weekly tasks does not approve KPI targets",
    );
  });

  it("allows entries without a linked KPI", () => {
    expect(getQuarterPlanSubmissionBlock(null, null)).toBeNull();
  });

  it("recognizes the API quarter-plan governance error", () => {
    expect(
      isQuarterPlanSubmissionError(
        new Error(
          "Logbook achievement cannot be submitted or approved while Q1 plan is DRAFT.",
        ),
      ),
    ).toBe(true);
  });
});

describe("logbook row clarity helpers", () => {
  it("resolves unified status badge metadata across all workflow states", () => {
    expect(getLogbookStatusBadgeMeta("SUBMITTED", true).label).toBe(
      "Evidence Review Pending",
    );
    expect(getLogbookStatusBadgeMeta("SUBMITTED", false)).toEqual({
      label: "Pending Approval",
      className: expect.stringContaining("bg-yellow-100"),
    });
    expect(getLogbookStatusBadgeMeta("APPROVED", false).className).toContain(
      "bg-green-100",
    );
    expect(getLogbookStatusBadgeMeta("REJECTED", false).className).toContain(
      "bg-red-100",
    );
    expect(getLogbookStatusBadgeMeta("DRAFT", false).label).toBe("DRAFT");
  });

  it("summarizes recorded KPI results vs missing draft results", () => {
    expect(
      getLogbookKpiResultSummary({
        linkedKpiId: "kpi-1",
        linkedKpi: { unitType: "PERCENT", name: "Enhancement Score" },
        kpiAchievedValue: null,
      }),
    ).toEqual({
      hasLinkedKpi: true,
      hasResult: false,
      label: "Needs KPI result",
    });

    expect(
      getLogbookKpiResultSummary({
        linkedKpiId: "kpi-1",
        linkedKpi: { unitType: "PERCENT", name: "Enhancement Score" },
        kpiAchievedValue: 100,
      }),
    ).toEqual({
      hasLinkedKpi: true,
      hasResult: true,
      label: "Result: 100%",
    });

    expect(
      getLogbookKpiResultSummary({
        linkedKpiId: "kpi-2",
        linkedKpi: { unitType: "PERCENT", name: "Delivery Excellence" },
        kpiActualNumeratorExact: "5",
        kpiActualBasisExact: "5",
      }),
    ).toEqual({
      hasLinkedKpi: true,
      hasResult: true,
      label: "Result: 5 / 5",
    });

    expect(getLogbookKpiResultSummary({ linkedKpiId: null })).toEqual({
      hasLinkedKpi: false,
      hasResult: false,
      label: "",
    });
  });

  it("filters logbook entries by status and searches activity or KPI name", () => {
    const rows = [
      {
        id: "1",
        activity: "Enhance UI components",
        description: "Improve layouts",
        outcome: "",
        status: "DRAFT",
        linkedKpi: { name: "System Software Enhancement Score" },
      },
      {
        id: "2",
        activity: "Client fix",
        description: "Patched bug",
        outcome: "Done",
        status: "SUBMITTED",
        evidenceApprovalStatus: "PENDING",
        linkedKpi: { name: "System Software Maintenance Score" },
      },
      {
        id: "3",
        activity: "Release",
        description: "Shipped feature",
        outcome: "Approved",
        status: "APPROVED",
        linkedKpi: { name: "New Features" },
      },
    ];

    expect(
      filterPersonalLogbookEntries(rows, "enhancement score", "DRAFT").map(
        (r) => r.id,
      ),
    ).toEqual(["1"]);

    expect(
      filterPersonalLogbookEntries(rows, "", "SUBMITTED").map((r) => r.id),
    ).toEqual(["2"]);

    expect(
      filterPersonalLogbookEntries(rows, "new features", "ALL").map(
        (r) => r.id,
      ),
    ).toEqual(["3"]);
  });
});
