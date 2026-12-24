import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PropsWithChildren } from "react";
import { AddTaskDialog } from "./AddTaskDialog";

const catalog = vi.hoisted(() => ({
  isLeader: true,
  unitCodes: ["SBU"],
  kpis: [
    {
      leadershipKpiTemplateId: "kpi-innovation",
      code: "INNOVATION_REVENUE_RATIO",
      name: "Innovation Revenue Ratio",
      definition: "Share of revenue from innovative products.",
      sortOrder: 1,
      nameKeywords: ["innovation revenue"],
      logbookTriggerStage: 7,
      tasks: [
        {
          leadershipTaskTemplateId: "tpl-test",
          code: "INN-T03",
          stageNo: 3,
          pathway: null,
          titleTemplate:
            "Test {{productOrVersion}} with {{pilotClientOrUsers}} against {{agreedTestingCriteria}}",
          descriptionTemplate:
            "Testing is completed, and the results against the agreed criteria are documented.",
          ownerUnits: ["SBU"],
          supportUnits: ["RG"],
          isLogbookTrigger: false,
          version: 1,
          placeholders: [
            { key: "productOrVersion", label: "Product or version", hint: "Name the product or version", type: "text", prefill: null, fillAt: "PLANNING", required: true },
            { key: "pilotClientOrUsers", label: "Pilot client or users", hint: "Name the pilot client or users", type: "text", prefill: null, fillAt: "PLANNING", required: true },
            { key: "agreedTestingCriteria", label: "Agreed testing criteria", hint: "Agreed testing criteria", type: "textarea", prefill: null, fillAt: "PLANNING", required: true },
          ],
          defaultCollaborator: null,
        },
        {
          leadershipTaskTemplateId: "tpl-verify",
          code: "INN-T07",
          stageNo: 7,
          pathway: null,
          titleTemplate:
            "Verify revenue recognized from {{approvedInnovativeProduct}} for inclusion in the Innovation Revenue Ratio",
          descriptionTemplate:
            "FP verifies the recognized revenue of {{etbAmount}} attributable to the approved innovative product.",
          ownerUnits: ["FP"],
          supportUnits: ["SBU"],
          isLogbookTrigger: true,
          version: 1,
          placeholders: [
            { key: "approvedInnovativeProduct", label: "Approved innovative product", hint: "Name the approved innovative product", type: "text", prefill: null, fillAt: "PLANNING", required: true },
            { key: "etbAmount", label: "ETB amount", hint: "ETB amount", type: "currency", prefill: null, fillAt: "PLANNING", required: true },
          ],
          defaultCollaborator: {
            employeeId: "fp-leader",
            fullName: "Fiona Finance",
            unitCode: "FP",
          },
        },
        {
          leadershipTaskTemplateId: "tpl-rg-only",
          code: "QPC-T01",
          stageNo: 9,
          pathway: null,
          titleTemplate: "RG only task",
          descriptionTemplate: "Only for RG.",
          ownerUnits: ["RG"],
          supportUnits: [],
          isLogbookTrigger: false,
          version: 1,
          placeholders: [],
          defaultCollaborator: null,
        },
      ],
    },
  ],
}));

const mocks = vi.hoisted(() => ({
  save: vi.fn(),
  isLeader: true,
  unitCodes: ["SBU"] as string[],
  sessionTasks: [] as Array<{
    checkinoutTaskId: string;
    leadershipTaskTemplateId: string | null;
    submissionStatus: string;
  }>,
}));

vi.mock("@apollo/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@apollo/client")>()),
  useApolloClient: () => ({ query: vi.fn() }),
  useMutation: () => [mocks.save, { loading: false }],
  useQuery: (doc: { definitions: Array<{ name?: { value: string } }> }) => {
    const name = doc.definitions[0]?.name?.value;
    if (name === "LeadershipTaskCatalog") {
      return {
        data: {
          leadershipTaskCatalog: mocks.isLeader
            ? { ...catalog, unitCodes: mocks.unitCodes }
            : { isLeader: false, unitCodes: [], kpis: [] },
        },
      };
    }
    if (name === "GetCheckinoutTasks") {
      return {
        data: {
          checkinoutTasks: { items: mocks.sessionTasks },
        },
      };
    }
    return { data: { initiatives: { items: [] }, employees: { items: [] } } };
  },
}));
vi.mock("@/hooks/kpis/useLinkedKpis", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/kpis/useLinkedKpis")>()),
  useLinkedKpis: () => ({
    items: [
      {
        kpiId: "kpi-assigned",
        name: "Innovation Revenue Ratio",
        status: "APPROVED",
        quarterPlans: [{ status: "APPROVED" }],
      },
    ],
    loading: false,
    error: undefined,
  }),
}));
vi.mock("@/stores", () => ({
  useAuthStore: (select: (state: unknown) => unknown) =>
    select({ user: { employeeId: "sbu-leader" } }),
  useOrgUnitStore: (select: (state: unknown) => unknown) =>
    select({ selectedUnit: { type: "division", id: "d1", name: "Amare Institute" } }),
  useStrategicPeriodStore: (select: (state: unknown) => unknown) =>
    select({ selectedPeriod: { strategicPeriodId: "p1", name: "FY 2026/27" } }),
}));
vi.mock("@/utils/error-handling", () => ({
  showErrorToast: vi.fn(),
  showSuccessToast: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), warning: vi.fn() } }));
vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ children }: PropsWithChildren) => <div>{children}</div>,
  DialogContent: ({ children }: PropsWithChildren) => <div>{children}</div>,
  DialogHeader: ({ children }: PropsWithChildren) => <div>{children}</div>,
  DialogTitle: ({ children }: PropsWithChildren) => <h2>{children}</h2>,
}));
vi.mock("@/components/ui/checkbox-select", () => ({ CheckboxSelect: () => null }));
vi.mock("@/components/ui/time-picker", () => ({ TimePicker: () => null }));
// A native select keeps these tests about our logic, not about the popover widget.
vi.mock("@/components/ui/searchable-select", () => ({
  SearchableSelect: ({
    options,
    value,
    onValueChange,
    placeholder,
    disabled,
  }: {
    options: Array<{ value: string; label: string }>;
    value?: string;
    onValueChange: (value: string) => void;
    placeholder?: string;
    disabled?: boolean;
  }) => (
    <select
      aria-label={placeholder}
      value={value ?? ""}
      disabled={disabled}
      onChange={(event) => onValueChange(event.target.value)}
    >
      <option value="">—</option>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  ),
}));

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const start = new Date();
const end = new Date(Date.now() + 6 * 864e5);
const session = { weekStartDate: iso(start), weekEndDate: iso(end), isLocked: false };

function renderDialog() {
  return render(
    <AddTaskDialog
      open
      onOpenChange={vi.fn()}
      onSuccess={vi.fn()}
      sessionId="session-1"
      session={session}
    />,
  );
}
const type = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const pick = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const save = () => fireEvent.click(screen.getByRole("button", { name: /save private draft/i }));

const sixOwnedTasks = Array.from({ length: 6 }, (_, index) => ({
  checkinoutTaskId: `own-${index}`,
  leadershipTaskTemplateId: "tpl-test",
  submissionStatus: "DRAFT",
}));

beforeEach(() => {
  mocks.isLeader = true;
  mocks.unitCodes = ["SBU"];
  mocks.sessionTasks = [];
  mocks.save.mockReset().mockResolvedValue({
    data: {
      createCheckinoutTask: { checkinoutTaskId: "t1", submissionStatus: "DRAFT" },
    },
  });
});
afterEach(cleanup);

describe("leader KPI task entry", () => {
  it("builds the title and description from the catalog and saves the template with its values", async () => {
    renderDialog();
    pick(/KPI this task serves/i, "kpi-innovation");
    pick(/qualifying task/i, "tpl-test");

    // Before anything is typed the preview keeps the guide's bracketed wording.
    expect(
      screen.getAllByText(/Test \[Name the product or version\] with/)[0],
    ).toBeTruthy();

    type(/Product or version/i, "Smart Loan");
    type(/Pilot client or users/i, "Acme Bank");
    type(/Agreed testing criteria/i, "Uptime above 99%");
    expect(
      screen.getAllByText("Test Smart Loan with Acme Bank against Uptime above 99%")
        .length,
    ).toBeGreaterThan(0);

    save();
    await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce());
    const input = mocks.save.mock.calls[0][0].variables.input;
    expect(input).toMatchObject({
      sessionId: "session-1",
      taskTitle: "Test Smart Loan with Acme Bank against Uptime above 99%",
      plannedDescription:
        "Testing is completed, and the results against the agreed criteria are documented.",
      taskLinkType: "KPI_UNMET",
      // The leader's own Innovation Revenue Ratio KPI is linked automatically.
      linkedKpiId: "kpi-assigned",
      leadershipTaskTemplateId: "tpl-test",
    });
    expect(JSON.parse(input.leadershipTemplateValues)).toEqual({
      productOrVersion: "Smart Loan",
      pilotClientOrUsers: "Acme Bank",
      agreedTestingCriteria: "Uptime above 99%",
    });
    expect(input.relatedToEmployeeId).toBeFalsy();
  });

  it("does not save until every required detail is filled", async () => {
    renderDialog();
    pick(/KPI this task serves/i, "kpi-innovation");
    pick(/qualifying task/i, "tpl-test");
    type(/Product or version/i, "Smart Loan");
    save();
    await waitFor(() =>
      expect(screen.getAllByText(/is required/i).length).toBeGreaterThan(0),
    );
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it("selects the owning unit's leader as collaborator for a task another unit owns", async () => {
    mocks.sessionTasks = sixOwnedTasks;
    renderDialog();
    pick(/KPI this task serves/i, "kpi-innovation");
    pick(/qualifying task/i, "tpl-verify");
    expect(screen.getByText(/Fiona Finance/)).toBeTruthy();
    type(/Approved innovative product/i, "Smart Loan");
    type(/ETB amount/i, "1250000");
    save();
    await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce());
    const input = mocks.save.mock.calls[0][0].variables.input;
    expect(input).toMatchObject({
      relatedToEmployeeId: "fp-leader",
      // The logbook triggering stage is planned as an achievement task.
      taskLinkType: "KPI_FULFILLED",
      leadershipTaskTemplateId: "tpl-verify",
    });
    // The ETB amount is known at check-in and goes straight into the description.
    expect(input.plannedDescription).toContain("ETB 1,250,000");
    expect(input.plannedDescription).not.toContain("[ETB amount]");
  });

  it("hides attachment and remark while planning", () => {
    renderDialog();
    expect(screen.queryByText(/^Attachment/)).toBeNull();
    expect(screen.queryByText(/^Remark/)).toBeNull();
  });

  it("requires the ETB amount at check-in", async () => {
    mocks.sessionTasks = sixOwnedTasks;
    renderDialog();
    pick(/KPI this task serves/i, "kpi-innovation");
    pick(/qualifying task/i, "tpl-verify");
    type(/Approved innovative product/i, "Smart Loan");
    save();
    await waitFor(() =>
      expect(screen.getAllByText(/ETB amount is required/i).length).toBeGreaterThan(0),
    );
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it("lets a logbook-triggering task become Unmet but never Fulfilled again", () => {
    mocks.sessionTasks = sixOwnedTasks;
    renderDialog();
    pick(/KPI this task serves/i, "kpi-innovation");
    pick(/qualifying task/i, "tpl-verify");
    const fulfilled = screen.getByRole("radio", { name: "KPI Fulfilled" }) as HTMLInputElement;
    const unmet = screen.getByRole("radio", { name: "KPI Unmet" }) as HTMLInputElement;
    expect(fulfilled.checked).toBe(true);
    expect(fulfilled.disabled).toBe(false);

    fireEvent.click(unmet);
    expect(unmet.checked).toBe(true);
    expect(fulfilled.disabled).toBe(true);

    // Picking the same task again keeps it Unmet.
    pick(/qualifying task/i, "tpl-test");
    pick(/qualifying task/i, "tpl-verify");
    expect(
      (screen.getByRole("radio", { name: "KPI Unmet" }) as HTMLInputElement).checked,
    ).toBe(true);
    expect(
      (screen.getByRole("radio", { name: "KPI Fulfilled" }) as HTMLInputElement).disabled,
    ).toBe(true);
  });

  it("keeps a saved Unmet logbook-triggering draft from going back to Fulfilled", () => {
    render(
      <AddTaskDialog
        open
        onOpenChange={vi.fn()}
        onSuccess={vi.fn()}
        session={session}
        editingTask={{
          id: "t9",
          taskType: "KPI_UNMET",
          task: "Verify revenue recognized from Smart Loan for inclusion in the Innovation Revenue Ratio",
          description: "FP verifies the recognized revenue.",
          linkedKpiId: "kpi-assigned",
          relatedToEmployeeId: "",
          startTime: new Date().toISOString(),
          endTime: new Date(Date.now() + 36e5).toISOString(),
          checkoutStatus: "NOT_DONE",
          submissionStatus: "DRAFT",
          isMidWeekTask: false,
          leadershipTaskTemplateId: "tpl-verify",
          leadershipTemplateValues: JSON.stringify({
            approvedInnovativeProduct: "Smart Loan",
            etbAmount: "1250000",
          }),
        }}
      />,
    );
    expect(
      (screen.getByRole("radio", { name: "KPI Fulfilled" }) as HTMLInputElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByRole("radio", { name: "KPI Unmet" }) as HTMLInputElement).checked,
    ).toBe(true);
  });

  it("locks Other Task until SBU has 6 owned KPI Qualifying tasks, then lets them switch to a free-text task", async () => {
    mocks.sessionTasks = [];
    const first = renderDialog();
    const otherButton = screen.getByRole("button", { name: /Other task/i }) as HTMLButtonElement;
    expect(otherButton.disabled).toBe(true);
    expect(
      screen.getByText(/Other Tasks unlock after 6 owned KPI Qualifying Tasks.*0\/6 added/i),
    ).toBeTruthy();
    first.unmount();

    mocks.sessionTasks = Array.from({ length: 6 }, (_, index) => ({
      checkinoutTaskId: `own-${index}`,
      leadershipTaskTemplateId: "tpl-test",
      submissionStatus: "DRAFT",
    }));
    renderDialog();
    const unlockedButton = screen.getByRole("button", { name: /Other task/i }) as HTMLButtonElement;
    expect(unlockedButton.disabled).toBe(false);
    fireEvent.click(unlockedButton);
    const taskInput = screen.getByPlaceholderText(/Prepare quarterly report/i);
    fireEvent.change(taskInput, { target: { value: "Prepare quarterly report" } });
    fireEvent.change(screen.getByPlaceholderText(/detailed description/i), {
      target: { value: "Prepare the quarterly report for review." },
    });
    fireEvent.click(screen.getByRole("radio", { name: "Unlinked" }));
    save();
    await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce());
    const input = mocks.save.mock.calls[0][0].variables.input;
    expect(input.taskTitle).toBe("Prepare quarterly report");
    expect(input).not.toHaveProperty("leadershipTaskTemplateId");
    mocks.sessionTasks = [];
  });

  it("shows no leadership options to an employee without a leadership profile", () => {
    mocks.isLeader = false;
    renderDialog();
    expect(screen.queryByRole("button", { name: "KPI Qualifying Task" })).toBeNull();
    expect(screen.queryByLabelText(/KPI this task serves/i)).toBeNull();
  });

  it("hides unrelated tasks and locks support tasks until SBU has 6 owned tasks", () => {
    renderDialog();
    pick(/KPI this task serves/i, "kpi-innovation");
    const taskSelect = screen.getByLabelText(/qualifying task/i);
    const options = Array.from(taskSelect.querySelectorAll("option")).map((o) =>
      o.getAttribute("value"),
    );
    expect(options).toContain("tpl-test");
    expect(options).not.toContain("tpl-verify");
    expect(options).not.toContain("tpl-rg-only");
    expect(
      screen.getByText(/supporting task.*unlock after 6 owned KPI Qualifying tasks.*0\/6 added/i),
    ).toBeTruthy();
  });

  it("allows F&P (including SSU) to see owned and supported tasks without 6 owned tasks", () => {
    mocks.unitCodes = ["FP", "SSU"];
    renderDialog();
    pick(/KPI this task serves/i, "kpi-innovation");
    const taskSelect = screen.getByLabelText(/qualifying task/i);
    const options = Array.from(taskSelect.querySelectorAll("option")).map((o) =>
      o.getAttribute("value"),
    );
    expect(options).toContain("tpl-verify");
    expect(options).not.toContain("tpl-test");
  });
});
