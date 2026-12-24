import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WeeklySubmissionPanel } from "./WeeklySubmissionPanel";
import {
  canSubmitWeeklyTasks,
  getSubmissionStatusMeta,
} from "./weekly-submission";

const summary = {
  sessionId: "session-1",
  draftCount: 7,
  submittedCount: 0,
  pendingApprovalCount: 0,
  approvedCount: 0,
  approvedInitialCount: 0,
  initialWeeklyApprovalCompliant: false,
  personalTodoCount: 2,
  activeCount: 9,
  remainingCapacity: 6,
  minimumSubmissionCount: 6,
  maximumSubmissionCount: 10,
  maximumActiveTaskCount: 15,
};

afterEach(cleanup);

describe("weekly task submission", () => {
  it.each([
    [5, 1, false],
    [6, 0, false],
    [6, 1, true],
    [10, 1, true],
    [11, 1, false],
  ])(
    "validates a selection of %i tasks with %i fulfilled KPI tasks",
    (count, fulfilledCount, expected) => {
      expect(canSubmitWeeklyTasks(count, fulfilledCount, 6, 10)).toBe(expected);
    },
  );

  it("shows pool capacity, status labels, and private personal-to-do guidance", () => {
    render(
      <WeeklySubmissionPanel
        summary={summary}
        selectedCount={6}
        selectedKpiFulfilledCount={1}
        alreadySubmitted={false}
        onSubmit={vi.fn()}
      />,
    );

    expect(screen.getByText("9/15")).toBeTruthy();
    expect(screen.getByText("DRAFT 7")).toBeTruthy();
    expect(screen.getByText("PENDING 0")).toBeTruthy();
    expect(screen.getByText("APPROVED 0")).toBeTruthy();
    expect(screen.getByText("PERSONAL_TODO 2")).toBeTruthy();
    expect(
      screen.getByText(/Personal to-dos stay private and are visible only to you/i),
    ).toBeTruthy();
    expect(screen.getByText(/1 KPI_FULFILLED selected/i)).toBeTruthy();
    expect(
      screen.getByText(/linked logbook may remain Draft/i),
    ).toBeTruthy();
    expect(
      (screen.getByRole("button", {
        name: "Submit weekly tasks",
      }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("disables resubmission and explains that later tasks remain private", () => {
    render(
      <WeeklySubmissionPanel
        summary={{
          ...summary,
          draftCount: 0,
          pendingApprovalCount: 6,
          approvedInitialCount: 0,
        }}
        selectedCount={0}
        selectedKpiFulfilledCount={0}
        alreadySubmitted
        onSubmit={vi.fn()}
      />,
    );

    expect(
      screen.getByText(/Rejected tasks return to DRAFT/i),
    ).toBeTruthy();
    expect(
      (screen.getByRole("button", {
        name: "Submit weekly tasks",
      }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("lets the employee select or clear all eligible drafts", () => {
    const onToggleAllDrafts = vi.fn();
    const { rerender } = render(
      <WeeklySubmissionPanel
        summary={summary}
        selectedCount={0}
        selectedKpiFulfilledCount={0}
        draftTaskCount={7}
        bulkSelectableCount={7}
        allBulkDraftsSelected={false}
        alreadySubmitted={false}
        onToggleAllDrafts={onToggleAllDrafts}
        onSubmit={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Select all drafts (7)" }));
    expect(onToggleAllDrafts).toHaveBeenCalledTimes(1);

    rerender(
      <WeeklySubmissionPanel
        summary={summary}
        selectedCount={7}
        selectedKpiFulfilledCount={1}
        draftTaskCount={7}
        bulkSelectableCount={7}
        allBulkDraftsSelected
        alreadySubmitted={false}
        onToggleAllDrafts={onToggleAllDrafts}
        onSubmit={vi.fn()}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Clear selection" }),
    ).toBeTruthy();
  });

  it("explains that carried-over drafts are mandatory", () => {
    render(
      <WeeklySubmissionPanel
        summary={summary}
        selectedCount={1}
        selectedKpiFulfilledCount={0}
        draftTaskCount={11}
        bulkSelectableCount={10}
        requiredCarryoverCount={1}
        alreadySubmitted={false}
        onToggleAllDrafts={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );

    expect(
      screen.getByText(/1 carried-over task is required and preselected/i),
    ).toBeTruthy();
    expect(screen.getByText(/counts toward the 10-task maximum/i)).toBeTruthy();
  });

  it("provides explicit status privacy and visibility text", () => {
    expect(getSubmissionStatusMeta("DRAFT")).toMatchObject({
      label: "DRAFT",
      description: "Private until you submit it",
    });
    expect(getSubmissionStatusMeta("PENDING_APPROVAL")).toMatchObject({
      label: "PENDING APPROVAL",
      description: "Awaiting supervisor review — not yet official",
    });
    expect(getSubmissionStatusMeta("APPROVED")).toMatchObject({
      label: "APPROVED",
      description: "Approved and included in the official task list",
    });
    expect(getSubmissionStatusMeta("PERSONAL_TODO")).toMatchObject({
      label: "PERSONAL_TODO",
      description: "Private personal to-do — only you can see this task",
    });
  });

  it("allows leadership submission without KPI_FULFILLED when requiresKpiFulfilled is false", () => {
    render(
      <WeeklySubmissionPanel
        summary={{ ...summary, requiresKpiFulfilled: false }}
        selectedCount={6}
        selectedKpiFulfilledCount={0}
        alreadySubmitted={false}
        onSubmit={vi.fn()}
      />,
    );

    expect(
      screen.getByText(/KPI_FULFILLED optional for leadership KPI plan/i),
    ).toBeTruthy();
    expect(
      (screen.getByRole("button", {
        name: "Submit weekly tasks",
      }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });
});
