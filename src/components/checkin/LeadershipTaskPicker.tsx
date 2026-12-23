"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { InfoIcon, LinkIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { cn } from "@/lib/utils";
import {
  MIN_OWNED_TASKS_FOR_SUPPORT,
  PATHWAY_LABEL,
  type LeadershipKpiTemplate,
  type LeadershipTaskTemplate,
  type TemplatePlaceholder,
  type TemplateValues,
  hasSixOwnTasksGate,
  isOwnedByCaller,
  isRelevantToCaller,
  matchAssignedKpi,
  ownershipLabel,
  prefillValues,
  renderPreview,
  unitLabel,
  validateValues,
} from "./leadership-template";

export interface LeadershipPickerState {
  kpi: LeadershipKpiTemplate;
  template: LeadershipTaskTemplate;
  values: TemplateValues;
  title: string;
  description: string;
  errors: Record<string, string>;
  isValid: boolean;
}

interface LeadershipTaskPickerProps {
  kpis: LeadershipKpiTemplate[];
  callerUnits: string[];
  ownedQualifyingTaskCount?: number;
  assignedKpis: Array<{ kpiId: string; name: string }>;
  known: { sbuName?: string; planYear?: string; reportingPeriod?: string };
  /** Set when an existing template task is being edited. */
  initialTemplateId?: string | null;
  initialValues?: TemplateValues;
  disabled?: boolean;
  /** Show every missing/invalid field, e.g. after a failed save attempt. */
  showErrors?: boolean;
  /** Called once when the leader picks a task, so the form can link the KPI and collaborator. */
  onSelectTemplate: (
    kpi: LeadershipKpiTemplate,
    template: LeadershipTaskTemplate,
    matchedKpiId: string | null,
  ) => void;
  /** Called whenever the chosen task or any value changes; null until a task is chosen. */
  onChange: (state: LeadershipPickerState | null) => void;
}

function PlaceholderField({
  placeholder,
  value,
  error,
  disabled,
  onChange,
}: {
  placeholder: TemplatePlaceholder;
  value: string;
  error?: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const id = `leadership-${placeholder.key}`;
  const common = {
    id,
    value,
    disabled,
    "aria-invalid": Boolean(error),
    onChange: (
      event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
    ) => onChange(event.target.value),
  };
  return (
    <div
      className={cn(
        "space-y-1",
        placeholder.type === "textarea" && "sm:col-span-2",
      )}
    >
      <Label htmlFor={id} className="text-sm text-gray-700 dark:text-gray-300">
        {placeholder.label}
        {placeholder.required && <span className="text-red-500"> *</span>}
      </Label>
      {placeholder.type === "textarea" ? (
        <Textarea
          {...common}
          placeholder={placeholder.hint}
          className="min-h-[72px] resize-none text-sm"
        />
      ) : (
        <Input
          {...common}
          type={
            placeholder.type === "date"
              ? "date"
              : placeholder.type === "number"
                ? "number"
                : "text"
          }
          min={placeholder.type === "number" ? 1 : undefined}
          placeholder={placeholder.hint}
          className="h-10 text-sm"
        />
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}

export function LeadershipTaskPicker({
  kpis,
  callerUnits,
  ownedQualifyingTaskCount = 0,
  assignedKpis,
  known,
  initialTemplateId,
  initialValues,
  disabled = false,
  showErrors = false,
  onSelectTemplate,
  onChange,
}: LeadershipTaskPickerProps) {
  const initial = useMemo(() => {
    if (!initialTemplateId) return null;
    for (const kpi of kpis) {
      const template = kpi.tasks.find(
        (task) => task.leadershipTaskTemplateId === initialTemplateId,
      );
      if (template) return { kpi, template };
    }
    return null;
    // Only the first render matters; later edits are driven by local state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [kpiId, setKpiId] = useState(initial?.kpi.leadershipKpiTemplateId ?? "");
  const [templateId, setTemplateId] = useState(
    initial?.template.leadershipTaskTemplateId ?? "",
  );
  const [values, setValues] = useState<TemplateValues>(initialValues ?? {});
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  const kpi = kpis.find((item) => item.leadershipKpiTemplateId === kpiId);
  const template = kpi?.tasks.find(
    (task) => task.leadershipTaskTemplateId === templateId,
  );

  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });

  const state = useMemo<LeadershipPickerState | null>(() => {
    if (!kpi || !template) return null;
    const errors = validateValues(template.placeholders, values);
    return {
      kpi,
      template,
      values,
      title: renderPreview(template.titleTemplate, template.placeholders, values),
      description: renderPreview(
        template.descriptionTemplate,
        template.placeholders,
        values,
      ),
      errors,
      isValid: Object.keys(errors).length === 0,
    };
  }, [kpi, template, values]);

  useEffect(() => {
    onChangeRef.current(state);
  }, [state]);

  const supportGated =
    hasSixOwnTasksGate(callerUnits) &&
    ownedQualifyingTaskCount < MIN_OWNED_TASKS_FOR_SUPPORT;

  const visibleKpis = useMemo(
    () =>
      kpis.filter((item) =>
        item.tasks.some((task) => isRelevantToCaller(task, callerUnits)),
      ),
    [kpis, callerUnits],
  );

  const kpiOptions = visibleKpis.map((item, index) => ({
    value: item.leadershipKpiTemplateId,
    label: `${index + 1}. ${item.name}`,
    description: item.definition ?? undefined,
  }));

  const { selectableTasks, lockedSupportCount } = useMemo(() => {
    const relevant = (kpi?.tasks ?? []).filter((task) =>
      isRelevantToCaller(task, callerUnits),
    );
    const owned: LeadershipTaskTemplate[] = [];
    const supporting: LeadershipTaskTemplate[] = [];
    let lockedCount = 0;

    for (const task of relevant) {
      const owns = isOwnedByCaller(task.ownerUnits, callerUnits);
      if (owns) {
        owned.push(task);
      } else if (!supportGated || initialTemplateId === task.leadershipTaskTemplateId) {
        supporting.push(task);
      } else {
        lockedCount += 1;
      }
    }
    return {
      selectableTasks: [...owned, ...supporting],
      lockedSupportCount: lockedCount,
    };
  }, [kpi?.tasks, callerUnits, supportGated, initialTemplateId]);

  const taskOptions = selectableTasks.map((task) => {
    const roleTag = isOwnedByCaller(task.ownerUnits, callerUnits)
      ? "Owned"
      : "Support";
    return {
      value: task.leadershipTaskTemplateId,
      label: `Task ${task.stageNo} — ${renderPreview(task.titleTemplate, task.placeholders, {})}`,
      description: [
        roleTag,
        task.pathway ? PATHWAY_LABEL[task.pathway] : null,
        ownershipLabel(task.ownerUnits, task.supportUnits),
        task.isLogbookTrigger ? "Triggers Logbook approval" : null,
      ]
        .filter(Boolean)
        .join(" · "),
    };
  });

  const handleKpiChange = (nextKpiId: string) => {
    if (nextKpiId === kpiId) return;
    setKpiId(nextKpiId);
    setTemplateId("");
    setValues({});
    setTouched({});
  };

  const handleTemplateChange = (nextTemplateId: string) => {
    const nextTemplate = kpi?.tasks.find(
      (task) => task.leadershipTaskTemplateId === nextTemplateId,
    );
    if (!kpi || !nextTemplate) return;
    setTemplateId(nextTemplateId);
    // Keep anything already typed that the new task also asks for (client, product...).
    const carried: TemplateValues = {};
    for (const p of nextTemplate.placeholders) {
      if (values[p.key]) carried[p.key] = values[p.key];
    }
    setValues({ ...prefillValues(nextTemplate.placeholders, known), ...carried });
    setTouched({});
    onSelectTemplate(kpi, nextTemplate, matchAssignedKpi(kpi, assignedKpis));
  };

  const planningFields = template?.placeholders.filter((p) => p.fillAt === "PLANNING") ?? [];
  const checkoutFields = template?.placeholders.filter((p) => p.fillAt !== "PLANNING") ?? [];
  const callerOwns = template ? isOwnedByCaller(template.ownerUnits, callerUnits) : true;

  return (
    <div className="space-y-4 rounded-lg border border-[#3838EC]/20 bg-[#3838EC]/[0.03] p-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="space-y-1">
          <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
            Priority KPI <span className="text-red-500">*</span>
          </Label>
          <SearchableSelect
            options={kpiOptions}
            value={kpiId}
            onValueChange={handleKpiChange}
            placeholder="Select the KPI this task serves"
            searchPlaceholder="Search KPI..."
            disabled={disabled}
          />
          {kpi?.definition && (
            <p className="text-xs text-muted-foreground">{kpi.definition}</p>
          )}
        </div>
        <div className="space-y-1">
          <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
            Qualifying task <span className="text-red-500">*</span>
          </Label>
          <SearchableSelect
            options={taskOptions}
            value={templateId}
            onValueChange={handleTemplateChange}
            placeholder={kpi ? "Select the qualifying task" : "Select a KPI first"}
            searchPlaceholder="Search task..."
            disabled={disabled || !kpi}
          />
          {kpi && lockedSupportCount > 0 && (
            <p className="text-xs text-amber-700 dark:text-amber-300">
              {lockedSupportCount} supporting{" "}
              {lockedSupportCount === 1 ? "task" : "tasks"} under this KPI will
              unlock after {MIN_OWNED_TASKS_FOR_SUPPORT} owned KPI Qualifying
              tasks are in this week ({ownedQualifyingTaskCount}/
              {MIN_OWNED_TASKS_FOR_SUPPORT} added).
            </p>
          )}
        </div>
      </div>

      {template && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-gray-700 dark:bg-gray-800 dark:text-gray-200">
              {ownershipLabel(template.ownerUnits, template.supportUnits)}
            </span>
            {template.pathway && (
              <span className="rounded-full bg-gray-100 px-2 py-0.5 text-gray-700 dark:bg-gray-800 dark:text-gray-200">
                {PATHWAY_LABEL[template.pathway]}
              </span>
            )}
            {template.isLogbookTrigger && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200">
                Logbook triggering task
              </span>
            )}
          </div>

          {!callerOwns && (
            <div className="flex gap-2 rounded-md border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-200">
              <LinkIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                This task is owned by{" "}
                <strong>{template.ownerUnits.map(unitLabel).join(" and ")}</strong>.
                {template.defaultCollaborator ? (
                  <>
                    {" "}
                    <strong>{template.defaultCollaborator.fullName}</strong> is
                    selected below as your collaborator so the work is linked.
                  </>
                ) : (
                  <> Choose that unit&apos;s leader as your collaborator below.</>
                )}
              </span>
            </div>
          )}

          {planningFields.length > 0 && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {planningFields.map((placeholder) => (
                <PlaceholderField
                  key={placeholder.key}
                  placeholder={placeholder}
                  value={values[placeholder.key] ?? ""}
                  disabled={disabled}
                  error={
                    showErrors || touched[placeholder.key]
                      ? state?.errors[placeholder.key]
                      : undefined
                  }
                  onChange={(value) => {
                    setValues((current) => ({ ...current, [placeholder.key]: value }));
                    setTouched((current) => ({ ...current, [placeholder.key]: true }));
                  }}
                />
              ))}
            </div>
          )}

          {checkoutFields.length > 0 && (
            <p className="flex gap-1.5 text-xs text-muted-foreground">
              <InfoIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Still to be confirmed at check-out:{" "}
              {checkoutFields.map((p) => p.label).join(", ")}.
            </p>
          )}

          <div className="space-y-2 rounded-md border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-900">
            <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
              Task as it will be saved
            </p>
            <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
              {state?.title}
            </p>
            <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
              What shows the task is complete at check-out
            </p>
            <p className="text-sm text-gray-700 dark:text-gray-300">
              {state?.description}
            </p>
            {template.handoverNote && (
              <p className="text-xs text-muted-foreground">{template.handoverNote}</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
