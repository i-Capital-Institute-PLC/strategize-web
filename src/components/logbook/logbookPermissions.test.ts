import { describe, expect, it } from "vitest";
import { getLogbookEntryPermissions } from "./logbookPermissions";

describe("logbookPermissions", () => {
  it("keeps pre-transfer draft/rejected logbook entries in read-only mode", () => {
    const preTransferDraft = getLogbookEntryPermissions(
      {
        status: "DRAFT",
        evidenceApprovalStatus: null,
        createdAt: "2026-11-16T02:59:21.261Z",
      },
      {
        isOffboarded: false,
        latestTransferAt: "2026-11-26T09:30:52.074Z",
      },
    );

    expect(preTransferDraft.isHistoricalReadOnly).toBe(true);
    expect(preTransferDraft.isLocked).toBe(true);
    expect(preTransferDraft.canEdit).toBe(false);
    expect(preTransferDraft.canSubmit).toBe(false);
    expect(preTransferDraft.canSelect).toBe(false);

    const serverMarkedDraft = getLogbookEntryPermissions({
      status: "DRAFT",
      evidenceApprovalStatus: null,
      createdAt: "2026-11-27T08:00:00.000Z",
      isHistoricalReadOnly: true,
    });
    expect(serverMarkedDraft.canEdit).toBe(false);
    expect(serverMarkedDraft.canSubmit).toBe(false);
    expect(serverMarkedDraft.canSelect).toBe(false);
  });

  it("allows editing and submitting post-transfer draft entries", () => {
    const postTransferDraft = getLogbookEntryPermissions(
      {
        status: "DRAFT",
        evidenceApprovalStatus: null,
        createdAt: "2026-11-26T10:00:00.000Z",
        isHistoricalReadOnly: false,
      },
      {
        isOffboarded: false,
        latestTransferAt: "2026-11-26T09:30:52.074Z",
      },
    );

    expect(postTransferDraft.isHistoricalReadOnly).toBe(false);
    expect(postTransferDraft.isLocked).toBe(false);
    expect(postTransferDraft.canEdit).toBe(true);
    expect(postTransferDraft.canSubmit).toBe(true);
    expect(postTransferDraft.canSelect).toBe(true);
  });
});
