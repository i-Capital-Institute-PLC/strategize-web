/**
 * Client-side helpers for leadership KPI task templates.
 * The server renders and validates the final wording; this only drives the
 * live preview and the form, so both sides use the same rules.
 */

export type PlaceholderType =
  | "text"
  | "textarea"
  | "number"
  | "currency"
  | "date";

export interface TemplatePlaceholder {
  key: string;
  label: string;
  hint: string;
  type: PlaceholderType | string;
  prefill?: string | null;
  fillAt: "PLANNING" | "CHECKOUT" | string;
  required: boolean;
}

export interface LeadershipTaskTemplate {
  leadershipTaskTemplateId: string;
  code: string;
  stageNo: number;
  pathway?: string | null;
  titleTemplate: string;
  descriptionTemplate: string;
  ownerUnits: string[];
  supportUnits: string[];
  isLogbookTrigger: boolean;
  logbookNote?: string | null;
  handoverNote?: string | null;
  version: number;
  placeholders: TemplatePlaceholder[];
  defaultCollaborator?: {
    employeeId: string;
    fullName: string;
    unitCode: string;
  } | null;
}

export interface LeadershipKpiTemplate {
  leadershipKpiTemplateId: string;
  code: string;
  name: string;
  definition?: string | null;
  sortOrder: number;
  nameKeywords: string[];
  logbookTriggerStage?: number | null;
  logbookInitiator?: string | null;
  logbookVerifiers?: string | null;
  logbookApprover?: string | null;
  tasks: LeadershipTaskTemplate[];
}

export type TemplateValues = Record<string, string>;

const TOKEN = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;
const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];
const UNIT_LABEL: Record<string, string> = {
  SBU: "SBU",
  SSU: "Relevant SSUs",
  RG: "RG",
  FP: "FP",
  PS_SMEAL: "PS (SMEAL)",
};
export const PATHWAY_LABEL: Record<string, string> = {
  DIRECT: "A. Direct business development",
  COMPETITIVE: "B. Competitive bidding",
  COMMON: "C. Proposal development and conversion",
};

export const unitLabel = (code: string) => UNIT_LABEL[code] ?? code;

const joinAnd = (items: string[]) =>
  items.length <= 1
    ? items.join("")
    : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

/** "SBU owns · RG supports" / "RG and SBU jointly own", as in the guide. */
export function ownershipLabel(ownerUnits: string[], supportUnits: string[]) {
  const owners = ownerUnits.map(unitLabel);
  const supports = supportUnits.map(unitLabel);
  const owner =
    owners.length > 1
      ? `${joinAnd(owners)} jointly own`
      : `${owners[0] ?? ""} owns`;
  if (!supports.length) return owner;
  return `${owner} · ${joinAnd(supports)} ${supports.length > 1 || supports[0] === "Relevant SSUs" ? "support" : "supports"}`;
}

export const MIN_OWNED_TASKS_FOR_SUPPORT = 6;

/** True when the task belongs to the caller's unit (or jointly). */
export function isOwnedByCaller(ownerUnits: string[], callerUnits: string[]) {
  return ownerUnits.some((unit) => callerUnits.includes(unit));
}

/** True when the caller's unit is listed as a supporting unit on the task. */
export function isSupportedByCaller(
  supportUnits: string[],
  callerUnits: string[],
) {
  return supportUnits.some((unit) => callerUnits.includes(unit));
}

/** True when the caller owns, jointly owns, or supports the task. */
export function isRelevantToCaller(
  task: Pick<LeadershipTaskTemplate, "ownerUnits" | "supportUnits">,
  callerUnits: string[],
) {
  return (
    isOwnedByCaller(task.ownerUnits, callerUnits) ||
    isSupportedByCaller(task.supportUnits, callerUnits)
  );
}

/** Only SBU and RG require 6 owned KPI Qualifying tasks before adding support tasks. */
export function hasSixOwnTasksGate(callerUnits: string[]): boolean {
  return callerUnits.some((unit) => unit === "SBU" || unit === "RG");
}

export interface SessionTemplateTaskLike {
  id?: string | null;
  checkinoutTaskId?: string | null;
  leadershipTaskTemplateId?: string | null;
  submissionStatus?: string | null;
}

/** Counts owned KPI Qualifying tasks already in this week's session (Draft/Pending/Approved). */
export function countOwnedQualifyingTasks(
  sessionTasks: SessionTemplateTaskLike[],
  kpis: LeadershipKpiTemplate[],
  callerUnits: string[],
  excludeTaskId?: string | null,
): number {
  const ownedTemplateIds = new Set<string>();
  for (const kpi of kpis) {
    for (const task of kpi.tasks) {
      if (isOwnedByCaller(task.ownerUnits, callerUnits)) {
        ownedTemplateIds.add(task.leadershipTaskTemplateId);
      }
    }
  }
  return sessionTasks.filter((task) => {
    const taskId = task.id ?? task.checkinoutTaskId;
    if (excludeTaskId && taskId === excludeTaskId) return false;
    if (task.submissionStatus === "PERSONAL_TODO") return false;
    return (
      Boolean(task.leadershipTaskTemplateId) &&
      ownedTemplateIds.has(task.leadershipTaskTemplateId as string)
    );
  }).length;
}

export const clean = (raw: unknown) =>
  typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";

function parseIsoDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const probe = new Date(Date.UTC(y, m - 1, d));
  return probe.getUTCFullYear() === y &&
    probe.getUTCMonth() === m - 1 &&
    probe.getUTCDate() === d
    ? { y, m, d }
    : null;
}

function formatValue(placeholder: TemplatePlaceholder, value: string) {
  if (placeholder.type === "date") {
    const parts = parseIsoDate(value);
    return parts ? `${parts.d} ${MONTHS[parts.m - 1]} ${parts.y}` : value;
  }
  if (placeholder.type === "currency") {
    const n = Number(value.replace(/,/g, ""));
    return Number.isFinite(n)
      ? `ETB ${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`
      : value;
  }
  return value;
}

/** Same rule as the server: unfilled placeholders stay visible as [original wording]. */
export function renderPreview(
  template: string,
  placeholders: TemplatePlaceholder[],
  values: TemplateValues,
): string {
  const byKey = new Map(placeholders.map((p) => [p.key, p]));
  return template.replace(TOKEN, (_whole, key: string) => {
    const placeholder = byKey.get(key);
    if (!placeholder) return "";
    const value = clean(values[key]);
    return value ? formatValue(placeholder, value) : `[${placeholder.hint}]`;
  });
}

/** Returns one message per problem; empty when the values are ready to save. */
export function validateValues(
  placeholders: TemplatePlaceholder[],
  values: TemplateValues,
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const p of placeholders) {
    if (p.fillAt !== "PLANNING") continue;
    const value = clean(values[p.key]);
    if (!value) {
      if (p.required) errors[p.key] = `${p.label} is required`;
      continue;
    }
    const limit = p.type === "textarea" ? 2000 : 500;
    if (value.length > limit) {
      errors[p.key] = `At most ${limit} characters`;
    } else if (p.type === "number") {
      const n = Number(value);
      if (!Number.isInteger(n) || n < 1) errors[p.key] = "Enter a whole number of 1 or more";
    } else if (p.type === "currency") {
      const n = Number(value.replace(/,/g, ""));
      if (!Number.isFinite(n) || n < 0) errors[p.key] = "Enter a valid ETB amount";
    } else if (p.type === "date" && !parseIsoDate(value)) {
      errors[p.key] = "Pick a valid date";
    }
  }
  return errors;
}

/** Values the app already knows (SBU name, plan year); the leader can still edit them. */
export function prefillValues(
  placeholders: TemplatePlaceholder[],
  known: { sbuName?: string; planYear?: string; reportingPeriod?: string },
): TemplateValues {
  const values: TemplateValues = {};
  for (const p of placeholders) {
    const source = p.prefill
      ? known[p.prefill as keyof typeof known]
      : undefined;
    if (source) values[p.key] = source;
  }
  return values;
}

/**
 * Finds the leader's own assigned KPI that matches a template KPI by name.
 * Returns the id only when exactly one KPI matches, never a guess.
 */
export function matchAssignedKpi(
  template: Pick<LeadershipKpiTemplate, "nameKeywords">,
  assigned: Array<{ kpiId: string; name: string }>,
): string | null {
  const keywords = template.nameKeywords.map((k) => k.toLowerCase());
  const matches = assigned.filter((kpi) =>
    keywords.some((k) => kpi.name.toLowerCase().includes(k)),
  );
  return matches.length === 1 ? matches[0].kpiId : null;
}

export function parseStoredValues(raw?: string | null): TemplateValues {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed as Record<string, unknown>).filter(
        ([, v]) => typeof v === "string",
      ),
    ) as TemplateValues;
  } catch {
    return {};
  }
}
