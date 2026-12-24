"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useMutation, useQuery } from "@apollo/client";
import {
  CREATE_CHECKINOUT_TASK,
  UPDATE_CHECKINOUT_TASK,
} from "@/lib/graphql/mutations/checkins";

import { linkedKpiLabel, useLinkedKpis } from "@/hooks/kpis/useLinkedKpis";
import { GET_INITIATIVES } from "@/lib/graphql/queries/initiatives";
import { GET_EMPLOYEES } from "@/lib/graphql/queries/employees";
import { GET_LEADERSHIP_TASK_CATALOG } from "@/lib/graphql/queries/leadership-task-catalog";
import { GET_CHECKINOUT_TASKS } from "@/lib/graphql/queries/checkins";
import { useAuthStore, useOrgUnitStore, useStrategicPeriodStore } from "@/stores";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { showErrorToast, showSuccessToast } from "@/utils/error-handling";
import {
  EVIDENCE_ACCEPT,
  uploadFile,
  validateEvidenceFile,
} from "@/utils/fileUpload";
import { Calendar } from "@/components/ui/calendar";
import { format } from "date-fns";
import {
  CalendarIcon,
  UploadIcon,
  XIcon,
  SearchIcon,
  ClockIcon,
  LinkIcon,
  AlertCircle,
} from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { TimePicker } from "@/components/ui/time-picker";
import { CheckboxSelect } from "@/components/ui/checkbox-select";
import { cn } from "@/lib/utils";
import { TimeAvailabilityView } from "./TimeAvailabilityView";
import {
  DEFAULT_TASK_TYPE,
  TASK_TYPES,
  getCheckoutStatusOptions,
  getTaskEditMode,
  getPlanningCollaborationFields,
  getStatusAfterTaskTypeChange,
  isKpiReadyForAchievementSubmission,
  normalizeCheckoutStatus,
  requiresCheckoutEvidence,
  requiresLinkedKpi,
  type TaskType,
} from "./task-form";
import {
  getTaskOverlapFeedback,
  validateTaskTimeRange,
} from "./task-schedule-validation";
import { upsertCheckinTask } from "./checkin-cache";
import {
  LeadershipTaskPicker,
  type LeadershipPickerState,
} from "./LeadershipTaskPicker";
import {
  type LeadershipKpiTemplate,
  type LeadershipTaskTemplate,
  MIN_OWNED_TASKS_FOR_SUPPORT,
  countOwnedQualifyingTasks,
  hasSixOwnTasksGate,
  parseStoredValues,
} from "./leadership-template";

interface AddTaskDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
  sessionId?: string;
  editingTask?: any;
  session?: any; // Add session prop to check lock status
  initialIsMidWeek?: boolean;
}


type TimeValue = { hour: string; minute: string; period: "AM" | "PM" };

const addOneHour = (time: TimeValue): TimeValue => {
  let hour = Number(time.hour) % 12;
  if (time.period === "PM") hour += 12;
  hour = (hour + 1) % 24;
  return {
    hour: String(hour % 12 || 12).padStart(2, "0"),
    minute: time.minute,
    period: hour >= 12 ? "PM" : "AM",
  };
};

// Temporary hotfix: allow any starting action verb unless explicitly re-enabled via env.
const ENFORCE_QUALIFYING_VERB_RESTRICTION =
  process.env.NEXT_PUBLIC_ENFORCE_TASK_ACTION_VERB === "true";

export function AddTaskDialog({
  open,
  onOpenChange,
  onSuccess,
  sessionId,
  editingTask,
  session,
  initialIsMidWeek = false,
}: AddTaskDialogProps) {
  const user = useAuthStore((state) => state.user);
  const selectedUnit = useOrgUnitStore((state) => state.selectedUnit);
  const uploadDivisionId =
    selectedUnit?.type === "division"
      ? selectedUnit.id
      : selectedUnit?.type === "department"
        ? (selectedUnit.data as { division?: { divisionId?: string } })?.division
            ?.divisionId
        : (user?.departments?.[0] as { division?: { divisionId?: string } } | undefined)
            ?.division?.divisionId;
  const editMode = editingTask
    ? getTaskEditMode(editingTask.submissionStatus)
    : "PLANNING";
  const isPlanningForm = !editingTask || editMode === "PLANNING";
  const isCheckoutOnlyEdit = Boolean(editingTask) && editMode === "CHECKOUT";
  const sessionReadOnly =
    Boolean(session?.isLocked) ||
    String(session?.overallStatus || "").toUpperCase() === "CLOSED";

  useEffect(() => {
    if (open && sessionReadOnly) {
      toast.error(
        String(session?.overallStatus || "").toUpperCase() === "CLOSED"
          ? "This session is closed. Tasks can no longer be changed."
          : "This session is locked. No tasks can be added or edited.",
      );
      onOpenChange(false);
    }
  }, [open, onOpenChange, session?.overallStatus, sessionReadOnly]);

  // Mutations
  const [createTaskMutation, { loading: creating }] = useMutation(
    CREATE_CHECKINOUT_TASK,
    {
      errorPolicy: "none",
      update: (cache, { data }) => {
        const createdTask = data?.createCheckinoutTask;
        const createdSessionId =
          createdTask?.session?.checkinoutSessionId || sessionId;
        if (createdTask && createdSessionId) {
          upsertCheckinTask(cache, createdSessionId, {
            ...createdTask,
            planningReviewHistory: createdTask.planningReviewHistory || [],
          });
        }
      },
    },
  );

  const [updateTaskMutation, { loading: updating }] = useMutation(
    UPDATE_CHECKINOUT_TASK,
    {
      errorPolicy: "none",
      update: (cache, { data }) => {
        const updatedTask = data?.updateCheckinoutTask;
        const updatedSessionId =
          updatedTask?.session?.checkinoutSessionId ||
          editingTask?.sessionId ||
          sessionId;
        if (updatedTask && updatedSessionId) {
          upsertCheckinTask(cache, updatedSessionId, updatedTask);
        }
      },
    },
  );

  const mutationLoading = creating || updating;
  const selectedPeriod = useStrategicPeriodStore((state) => state.selectedPeriod);
  const {
    items: assignedKpis,
    loading: kpisLoading,
    error: kpisError,
  } = useLinkedKpis<{
    kpiId: string;
    name: string;
    status?: string;
    quarterPlans?: Array<{ status?: string }>;
  }>({
    open,
    userId: user?.employeeId,
    strategicPeriodId: selectedPeriod?.strategicPeriodId,
    status: "APPROVED",
  });

  const linkedKpiOptions = useMemo(() => {
    const options = assignedKpis.map((kpi) => ({
        value: kpi.kpiId,
        label: isKpiReadyForAchievementSubmission(kpi)
          ? linkedKpiLabel(kpi, assignedKpis)
          : `${linkedKpiLabel(kpi, assignedKpis)} — quarter plan not approved`,
    }));
    // Keep historical links visible without offering them as new assignments.
    if (editingTask?.linkedKpiId && !options.some((option) => option.value === editingTask.linkedKpiId)) {
      options.push({
        value: editingTask.linkedKpiId,
        label: `${editingTask.linkedKpi?.name || "Previously linked KPI"} — existing link`,
      });
    }
    return options;
  }, [assignedKpis, editingTask]);

  const { data: initiativesData } = useQuery(GET_INITIATIVES, {
    variables: { page: 1, limit: 100 },
    skip: !open,
  });

  const { data: employeesData } = useQuery(GET_EMPLOYEES, {
    variables: { page: 1, limit: 500 },
    skip: !open,
  });

  // Corporate leaders plan KPI tasks from a fixed catalog (CEO office guide).
  const { data: leadershipCatalogData } = useQuery(GET_LEADERSHIP_TASK_CATALOG, {
    skip: !open || !isPlanningForm,
    fetchPolicy: "cache-first",
  });
  const leadershipCatalog = leadershipCatalogData?.leadershipTaskCatalog as
    | {
        isLeader: boolean;
        unitCodes: string[];
        kpis: LeadershipKpiTemplate[];
      }
    | undefined;
  const isLeader = Boolean(leadershipCatalog?.isLeader);
  const effectiveSessionId = sessionId || editingTask?.sessionId || "";

  const { data: sessionTasksData } = useQuery(GET_CHECKINOUT_TASKS, {
    variables: { sessionId: effectiveSessionId, limit: 100, page: 1 },
    skip: !open || !isPlanningForm || !isLeader || !effectiveSessionId,
    fetchPolicy: "cache-and-network",
    nextFetchPolicy: "cache-first",
  });

  const ownedQualifyingTaskCount = useMemo(() => {
    const items = sessionTasksData?.checkinoutTasks?.items ?? [];
    if (!leadershipCatalog?.kpis?.length || !leadershipCatalog?.unitCodes?.length) {
      return 0;
    }
    return countOwnedQualifyingTasks(
      items,
      leadershipCatalog.kpis,
      leadershipCatalog.unitCodes,
      editingTask?.id,
    );
  }, [
    editingTask?.id,
    leadershipCatalog?.kpis,
    leadershipCatalog?.unitCodes,
    sessionTasksData?.checkinoutTasks?.items,
  ]);

  const today = new Date();

  const [taskType, setTaskType] = useState<TaskType>(DEFAULT_TASK_TYPE);
  const [task, setTask] = useState("");
  const [description, setDescription] = useState("");
  const [relatedTo, setRelatedTo] = useState("");
  const [collaborationMessage, setCollaborationMessage] = useState("");
  const [entryMode, setEntryMode] = useState<"template" | "free">("template");
  const [leadership, setLeadership] = useState<LeadershipPickerState | null>(null);
  const [leadershipShowErrors, setLeadershipShowErrors] = useState(false);
  // Remember what we filled in automatically so we never overwrite the leader's own choice.
  const autoCollaboratorRef = useRef<string | null>(null);
  const autoKpiRef = useRef<string | null>(null);
  // Logbook-triggering tasks the leader switched to Unmet; they cannot go back to Fulfilled.
  const [unmetLockedTemplateIds, setUnmetLockedTemplateIds] = useState<string[]>([]);
  const useTemplate = isLeader && isPlanningForm && entryMode === "template";
  const otherTaskLocked =
    isLeader &&
    isPlanningForm &&
    Boolean(leadershipCatalog?.unitCodes?.length) &&
    hasSixOwnTasksGate(leadershipCatalog?.unitCodes ?? []) &&
    ownedQualifyingTaskCount < MIN_OWNED_TASKS_FOR_SUPPORT &&
    (!editingTask || Boolean(editingTask.leadershipTaskTemplateId));
  const taskFieldsLocked = !isPlanningForm || useTemplate;
  const triggerTemplateId =
    useTemplate && leadership?.template.isLogbookTrigger
      ? leadership.template.leadershipTaskTemplateId
      : null;
  // A saved draft that is already Unmet stays Unmet for a logbook-triggering stage.
  const fulfilledBlocked =
    Boolean(triggerTemplateId) &&
    (unmetLockedTemplateIds.includes(triggerTemplateId as string) ||
      (editingTask?.taskType === "KPI_UNMET" &&
        editingTask?.leadershipTaskTemplateId === triggerTemplateId));

  // The preselected unit leader must stay visible even if the employee list is paged.
  const collaboratorOptions = useMemo(() => {
    const employees: Array<{ employeeId: string; fullName: string }> =
      employeesData?.employees?.items ?? [];
    const options = employees
      .filter((emp) => emp.employeeId !== user?.employeeId)
      .map((emp) => ({ value: emp.employeeId, label: emp.fullName }));
    const suggested = leadership?.template.defaultCollaborator;
    if (suggested && !options.some((o) => o.value === suggested.employeeId)) {
      options.unshift({ value: suggested.employeeId, label: suggested.fullName });
    }
    return options;
  }, [employeesData, user?.employeeId, leadership]);
  const [linkedKpi, setLinkedKpi] = useState("");
  const [linkedInitiative, setLinkedInitiative] = useState("");
  const [startDate, setStartDate] = useState<Date>(today);
  const [startTime, setStartTime] = useState<TimeValue>({
    hour: "07",
    minute: "00",
    period: "AM",
  });
  const [endDate, setEndDate] = useState<Date>(new Date(today));
  const [endTime, setEndTime] = useState<TimeValue>({
    hour: "08",
    minute: "00",
    period: "AM",
  });
  const [checkoutStatus, setCheckoutStatus] = useState("");
  const [attachment, setAttachment] = useState<File | null>(null);
  const [uploadedEvidenceUrl, setUploadedEvidenceUrl] = useState("");
  const [attachmentLink, setAttachmentLink] = useState("");
  const [uploadingEvidence, setUploadingEvidence] = useState(false);
  const [evidenceUploadError, setEvidenceUploadError] = useState<string | null>(
    null,
  );
  const [remark, setRemark] = useState("");
  const [isMidWeekTask, setIsMidWeekTask] = useState(initialIsMidWeek);
  const [midWeekTaskCount, setMidWeekTaskCount] = useState(0);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [showAvailability, setShowAvailability] = useState(false);
  const evidenceUploadRequestId = useRef(0);

  // Session date bounds to keep task dates strictly within [today, sessionEndDate]
  const sessionStartDate = useMemo(() => {
    if (!session) return null;
    const raw = session.weekStartDate || session.startDate;
    if (!raw) return null;
    const match = typeof raw === "string" ? raw.match(/^(\d{4})-(\d{2})-(\d{2})/) : null;
    const dt = match
      ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 0, 0, 0, 0)
      : new Date(raw);
    if (!match) dt.setHours(0, 0, 0, 0);
    return dt;
  }, [session]);

  const sessionEndDate = useMemo(() => {
    if (!session) return null;
    const raw = session.weekEndDate || session.endDate;
    if (!raw) return null;
    const match = typeof raw === "string" ? raw.match(/^(\d{4})-(\d{2})-(\d{2})/) : null;
    const dt = match
      ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 23, 59, 59, 999)
      : new Date(raw);
    if (!match) dt.setHours(23, 59, 59, 999);
    return dt;
  }, [session]);

  const getInitialStartDate = useCallback(() => {
    const now = new Date();
    const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();

    if (sessionStartDate && todayMidnight < sessionStartDate.getTime()) {
      return new Date(sessionStartDate);
    }
    if (sessionEndDate && todayMidnight > sessionEndDate.getTime()) {
      return new Date(sessionEndDate);
    }
    return now;
  }, [sessionStartDate, sessionEndDate]);

  // ✅ Track popover open states separately so they don't conflict
  const [startDateOpen, setStartDateOpen] = useState(false);
  const [endDateOpen, setEndDateOpen] = useState(false);
  const [startTimeOpen, setStartTimeOpen] = useState(false);
  const [endTimeOpen, setEndTimeOpen] = useState(false);

  function resetForm() {
    evidenceUploadRequestId.current += 1;
    const initialDate = getInitialStartDate();
    setTaskType(DEFAULT_TASK_TYPE);
    setTask("");
    setDescription("");
    setRelatedTo("");
    setCollaborationMessage("");
    setLinkedKpi("");
    setLinkedInitiative("");
    setStartDate(initialDate);
    setStartTime({ hour: "07", minute: "00", period: "AM" });
    setEndDate(new Date(initialDate));
    setEndTime({ hour: "08", minute: "00", period: "AM" });
    setCheckoutStatus("");
    setAttachment(null);
    setUploadedEvidenceUrl("");
    setAttachmentLink("");
    setUploadingEvidence(false);
    setEvidenceUploadError(null);
    setRemark("");
    setIsMidWeekTask(initialIsMidWeek);
    setScheduleError(null);
    setEntryMode("template");
    setLeadership(null);
    setLeadershipShowErrors(false);
    setUnmetLockedTemplateIds([]);
    autoCollaboratorRef.current = null;
    autoKpiRef.current = null;
  }

  // Ensure initial task date falls within valid bounds when opening for new task
  useEffect(() => {
    if (otherTaskLocked && entryMode === "free") {
      setEntryMode("template");
    }
  }, [otherTaskLocked, entryMode]);

  // Ensure initial task date falls within valid bounds when opening for new task
  useEffect(() => {
    if (open && !editingTask) {
      const initialDate = getInitialStartDate();
      setStartDate(initialDate);
      setEndDate(new Date(initialDate));
    }
  }, [open, editingTask, getInitialStartDate]);

  // Populate form when editing
  useEffect(() => {
    if (editingTask && open) {
      setTaskType(editingTask.taskType);
      setTask(editingTask.task);
      setDescription(editingTask.description || "");
      setRelatedTo(editingTask.relatedToEmployeeId || "");
      setCollaborationMessage("");
      setLinkedKpi(editingTask.linkedKpiId || "");
      setLinkedInitiative(editingTask.linkedInitiativeId || "");

      const startDateTime = new Date(editingTask.startTime);
      setStartDate(startDateTime);
      setStartTime({
        hour:
          startDateTime.getHours() > 12
            ? String(startDateTime.getHours() - 12).padStart(2, "0")
            : String(startDateTime.getHours() || 12).padStart(2, "0"),
        minute: String(startDateTime.getMinutes()).padStart(2, "0"),
        period: startDateTime.getHours() >= 12 ? "PM" : "AM",
      });

      const endDateTime = new Date(editingTask.endTime);
      setEndDate(endDateTime);
      setEndTime({
        hour:
          endDateTime.getHours() > 12
            ? String(endDateTime.getHours() - 12).padStart(2, "0")
            : String(endDateTime.getHours() || 12).padStart(2, "0"),
        minute: String(endDateTime.getMinutes()).padStart(2, "0"),
        period: endDateTime.getHours() >= 12 ? "PM" : "AM",
      });

      setCheckoutStatus(
        normalizeCheckoutStatus(
          editingTask.taskType,
          editingTask.checkoutStatus,
        ),
      );
      setRemark(editingTask.remark || editingTask.achievedDescription || "");
      setAttachment(null);
      setUploadedEvidenceUrl("");
      setAttachmentLink(editingTask.evidenceUrl || editingTask.attachment || "");
      setEvidenceUploadError(null);
      setIsMidWeekTask(Boolean(editingTask.isMidWeekTask));
    } else if (!open) {
      // Reset form when dialog closes
      resetForm();
    }
  }, [editingTask, initialIsMidWeek, open]);

  // An existing draft keeps the mode it was created in; new tasks start from the catalog.
  useEffect(() => {
    if (!open) return;
    setEntryMode(
      editingTask && !editingTask.leadershipTaskTemplateId ? "free" : "template",
    );
  }, [open, editingTask]);

  // The title and description come from the template while it is in use.
  useEffect(() => {
    if (!useTemplate || !leadership) return;
    setTask(leadership.title);
    setDescription(leadership.description);
  }, [useTemplate, leadership]);

  const handleSelectTemplate = (
    _kpi: LeadershipKpiTemplate,
    template: LeadershipTaskTemplate,
    matchedKpiId: string | null,
  ) => {
    // The logbook-triggering stage starts as KPI Fulfilled unless the leader
    // already chose Unmet for it (then it stays Unmet).
    const nextType: TaskType =
      template.isLogbookTrigger &&
      !unmetLockedTemplateIds.includes(template.leadershipTaskTemplateId)
        ? "KPI_FULFILLED"
        : "KPI_UNMET";
    setTaskType(nextType);
    setCheckoutStatus((currentStatus) =>
      getStatusAfterTaskTypeChange(taskType, nextType, currentStatus),
    );

    const previousKpi = autoKpiRef.current;
    autoKpiRef.current = matchedKpiId;
    setLinkedKpi((current) =>
      matchedKpiId ? matchedKpiId : current === previousKpi ? "" : current,
    );

    // Tasks owned by another unit start with that unit's leader as collaborator.
    const nextCollaborator = template.defaultCollaborator?.employeeId ?? "";
    const previousCollaborator = autoCollaboratorRef.current;
    autoCollaboratorRef.current = nextCollaborator || null;
    setRelatedTo((current) =>
      !current || current === previousCollaborator ? nextCollaborator : current,
    );
  };

  const handleTaskTypeChange = (nextTaskType: TaskType) => {
    if (!isPlanningForm) return;
    if (nextTaskType === "KPI_FULFILLED" && fulfilledBlocked) return;
    if (nextTaskType === "KPI_UNMET" && triggerTemplateId) {
      setUnmetLockedTemplateIds((ids) =>
        ids.includes(triggerTemplateId) ? ids : [...ids, triggerTemplateId],
      );
    }
    setTaskType(nextTaskType);
    setCheckoutStatus((currentStatus) =>
      getStatusAfterTaskTypeChange(taskType, nextTaskType, currentStatus),
    );
  };

  const handleStartDateChange = (date: Date | undefined) => {
    if (date) {
      setStartDate(date);
      setEndDate(new Date(date));
      setScheduleError(null);
      setStartDateOpen(false);
      setShowAvailability(true); // Show availability when date changes
    }
  };

  const handleStartTimeChange = (value: TimeValue) => {
    setStartTime(value);
    setScheduleError(null);
    const nextStart = buildDateTime(startDate, value);
    const currentEnd = buildDateTime(endDate, endTime);
    if (currentEnd <= nextStart) {
      setEndDate(new Date(startDate));
      setEndTime(addOneHour(value));
    }
  };

  const buildDateTime = (date: Date, time: TimeValue): Date => {
    const dt = new Date(date);
    let hour = parseInt(time.hour);
    if (time.period === "PM" && hour !== 12) hour += 12;
    if (time.period === "AM" && hour === 12) hour = 0;
    dt.setHours(hour, parseInt(time.minute), 0, 0);
    return dt;
  };

  const isValidUrl = (urlString: string): boolean => {
    try {
      const url = new URL(urlString);
      return url.protocol === "http:" || url.protocol === "https:";
    } catch {
      return false;
    }
  };

  const handleEvidenceFileSelect = async (file: File) => {
    const requestId = evidenceUploadRequestId.current + 1;
    evidenceUploadRequestId.current = requestId;
    setAttachment(file);
    setUploadedEvidenceUrl("");
    setAttachmentLink("");
    setEvidenceUploadError(null);

    const validation = validateEvidenceFile(file);
    if (!validation.valid) {
      const message =
        validation.error ||
        "Only PDF, DOC, DOCX, JPEG, PNG, and WebP evidence files are allowed";
      setEvidenceUploadError(message);
      toast.error("Evidence upload failed", { description: message });
      return;
    }

    setUploadingEvidence(true);

    try {
      const uploadResult = await uploadFile(file, {
        category: "TaskEvidence",
        divisionId: uploadDivisionId,
        employeeId: user?.employeeId,
      });
      if (!uploadResult.url) {
        throw new Error("The upload completed without returning a file URL.");
      }
      if (evidenceUploadRequestId.current === requestId) {
        setUploadedEvidenceUrl(uploadResult.url);
      }
    } catch (error) {
      if (evidenceUploadRequestId.current === requestId) {
        const message =
          error instanceof Error ? error.message : "Evidence upload failed.";
        setEvidenceUploadError(message);
        toast.error("Evidence upload failed", { description: message });
      }
    } finally {
      if (evidenceUploadRequestId.current === requestId) {
        setUploadingEvidence(false);
      }
    }
  };

  const normalizedCheckoutStatus = normalizeCheckoutStatus(
    taskType,
    checkoutStatus,
  );
  
  // Evidence is only required during checkout (not during planning/creation)
  const checkoutEvidenceRequired = !isPlanningForm && requiresCheckoutEvidence(
    taskType,
    normalizedCheckoutStatus,
  );

  const handleSubmit = async () => {
    if (sessionReadOnly) {
      toast.error("This session is locked or closed. Tasks cannot be changed.");
      return;
    }

    if (uploadingEvidence) {
      toast.error("Wait for the evidence upload to finish before saving.");
      return;
    }

    console.log("🚀 [TASK CREATION] Starting task submission...");
    console.log("📋 [TASK CREATION] Session ID:", sessionId);
    console.log("📋 [TASK CREATION] Editing Task:", editingTask);
    if (isPlanningForm && useTemplate) {
      if (!leadership) {
        toast.error("Select a priority KPI and one of its qualifying tasks.");
        return;
      }
      if (!leadership.isValid) {
        setLeadershipShowErrors(true);
        toast.error(
          Object.values(leadership.errors)[0] ||
            "Complete the highlighted task details.",
        );
        return;
      }
    }

    if (isPlanningForm && otherTaskLocked && !useTemplate) {
      toast.error(
        `Add at least ${MIN_OWNED_TASKS_FOR_SUPPORT} owned KPI Qualifying Tasks in this week before creating an Other Task (${ownedQualifyingTaskCount}/${MIN_OWNED_TASKS_FOR_SUPPORT} added).`,
      );
      return;
    }

    if (isPlanningForm && (!task.trim() || !startDate || !endDate)) {
      console.error("❌ [TASK CREATION] Validation failed: Missing required fields");
      toast.error("Please fill in all required fields");
      return;
    }

    if (isPlanningForm) {
      // Catalog tasks use the CEO office wording, so the free-text verb rule is skipped.
      if (!useTemplate && ENFORCE_QUALIFYING_VERB_RESTRICTION) {
        const words = task.trim().split(/\s+/);
        // Frontend validation (disabled temporarily while ENFORCE_QUALIFYING_VERB_RESTRICTION is false)
        const QUALIFYING_VERBS = [
          // Core task verbs
          'prepare', 'submit', 'review', 'complete', 'deliver',
          'meet', 'meeting', 'discuss', 'analyze', 'create',
          'develop', 'implement', 'test', 'deploy', 'present',
          'coordinate', 'organize', 'plan', 'research', 'document',
          'approve', 'finalize', 'update', 'monitor', 'evaluate',
          'conduct', 'schedule', 'send', 'follow-up', 'attend',
          'draft', 'compile', 'process', 'verify', 'confirm',
          'validate', 'engage', 'execute', 'onboard', 'facilitate',
          'provide',
          'prepare update meeting',
          'monitoring',
          'onboarding',
          'on-board',
          'communicating',
          'truck',
          'trucking',
          'revise',
          'revising',
          'progress',
          'progress report',
          'progress-report',
          'attending',
          'approving',
          'training',
          'cascading',
          'facilitating',
          'conducting',
          'reviewing',
          'developing',
          // Technical development
          'build', 'design', 'refactor', 'integrate', 'configure',
          'optimize', 'debug', 'migrate', 'release', 'maintain',
          'upgrade', 'automate', 'prototype', 'architect', 'troubleshoot',
          'enhance', 'improve',
          'code', 'program', 'script', 'scaffold', 'bootstrap',
          'stub', 'mock', 'sandbox', 'modularize', 'decouple',
          'encapsulate', 'benchmark', 'profile', 'instrument', 'fuzz',
          'lint', 'audit', 'inspect', 'sanitize', 'trace',
          'diagnose', 'reproduce', 'isolate', 'patch', 'hotfix',
          'remediate', 'fix', 'commit', 'branch', 'merge',
          'rebase', 'cherry-pick', 'sync', 'synchronize', 'stash',
          'dockerize', 'containerize', 'provision', 'orchestrate', 'pipeline',
          'publish', 'tag', 'seed', 'backfill', 'reconcile',
          'persist', 'cache', 'flush', 'index', 'query',
          'serialize', 'deserialize', 'normalize', 'denormalize', 'compile',
          'transpile', 'bundle', 'minify', 'telemetry', 'log',
          'throttle',
          // Investment
          'assess', 'appraise', 'underwrite', 'structure', 'negotiate',
          'forecast', 'model', 'allocate', 'screen', 'value',
          'price', 'acquire', 'close', 'originate', 'syndicate',
          'diligence',
          // Organizational development
          'coach', 'mentor', 'train', 'align', 'define',
          'cascade', 'redesign', 'transform', 'strengthen', 'enable',
          'empower', 'induct', 'capacitate', 'workshop',
          // Relations
          'liaise', 'partner', 'collaborate', 'communicate', 'mediate',
          'resolve', 'nurture', 'cultivate', 'represent', 'advocate',
          'network', 'reconcile',
          // Growth & strategy
          'scale', 'expand', 'launch', 'grow', 'strategize',
          'position', 'promote', 'pursue', 'identify', 'prioritize',
          'drive', 'lead', 'establish', 'initiate', 'streamline',
          'innovate', 'measure', 'track', 'report', 'synthesize',
          'recommend', 'propose', 'advise', 'consult', 'support',
          'manage', 'oversee', 'govern', 'steer', 'accelerate',
          'capture', 'retain', 'activate',
        ];
        const firstWord = words[0].toLowerCase();
        const firstTwoWords = words.length >= 2 ? `${words[0]} ${words[1]}`.toLowerCase() : '';
        const firstThreeWords = words.length >= 3 ? `${words[0]} ${words[1]} ${words[2]}`.toLowerCase() : '';
        const hasValidVerb =
          QUALIFYING_VERBS.includes(firstWord) ||
          (firstTwoWords && QUALIFYING_VERBS.includes(firstTwoWords)) ||
          (firstThreeWords && QUALIFYING_VERBS.includes(firstThreeWords));
        if (!hasValidVerb) {
          console.error("❌ [TASK CREATION] Validation failed: Invalid action verb");
          toast.error(
            "Task must start with an action verb (e.g., Prepare, Submit, Meet, Review)",
          );
          return;
        }
        if (words.length < 2 || task.trim().length < 8) {
          toast.error(
            'Add a specific outcome after the action verb (e.g., "Prepare quarterly report").',
          );
          return;
        }
      }

      if (!description || description.trim().length < 10) {
        console.error("❌ [TASK CREATION] Validation failed: Description too short or missing");
        toast.error(
          "Please provide a detailed description (minimum 10 characters)",
        );
        return;
      }
    }

    if (isPlanningForm && requiresLinkedKpi(taskType) && !linkedKpi) {
      toast.error(
        taskType === "KPI_FULFILLED"
          ? "Select the KPI this achievement fulfills."
          : "Select the KPI this unmet outcome relates to.",
      );
      return;
    }

    const isInitiativeTask =
      taskType === "INITIATIVE_FULFILLED" || taskType === "INITIATIVE_UNMET";
    if (isPlanningForm && isInitiativeTask && !linkedInitiative) {
      toast.error("Select the initiative this task relates to.");
      return;
    }

    // Checkout-only edits require an outcome remark. Private planning edits use
    // the same optional remark behavior as task creation.
    if (isCheckoutOnlyEdit && (!remark || remark.trim().length === 0)) {
      console.error("❌ [TASK EDIT] Validation failed: Remark is required when editing");
      toast.error("Remark is required when updating task status");
      return;
    }

    // Validate attachment link format if provided
    if (attachmentLink.trim() && !isValidUrl(attachmentLink.trim())) {
      console.error("❌ [TASK CREATION] Validation failed: Invalid URL format");
      toast.error("Please enter a valid URL (e.g., https://drive.google.com/...)");
      return;
    }

    if (!sessionId && !editingTask) {
      console.error("❌ [TASK CREATION] Validation failed: No active session");
      toast.error("No active session found");
      return;
    }

    const taskStartDateTime = buildDateTime(startDate, startTime);
    const taskEndDateTime = buildDateTime(endDate, endTime);
    if (isPlanningForm) {
      const localScheduleError = validateTaskTimeRange(
        taskStartDateTime,
        taskEndDateTime,
      );
      if (localScheduleError) {
        setScheduleError(localScheduleError);
        toast.warning("Check the task schedule", {
          description: localScheduleError,
        });
        return;
      }
      setScheduleError(null);
    }

    // Draft and personal-to-do edits obey the same session date range as create.
    if (session && isPlanningForm) {
      if (!editingTask) {
        const todayMidnight = new Date();
        todayMidnight.setHours(0, 0, 0, 0);
        if (taskStartDateTime < todayMidnight) {
          const message = "Task start date cannot be in the past.";
          setScheduleError(message);
          toast.warning("Check the task schedule", { description: message });
          return;
        }
      }

      if (sessionStartDate && taskStartDateTime < sessionStartDate) {
        const message = `Task start date cannot be before session start date (${format(sessionStartDate, "MMM d, yyyy")}).`;
        setScheduleError(message);
        toast.warning("Check the task schedule", { description: message });
        return;
      }

      if (sessionEndDate && taskStartDateTime > sessionEndDate) {
        const message = `Task start date cannot be after session end date (${format(sessionEndDate, "MMM d, yyyy")}).`;
        setScheduleError(message);
        toast.warning("Check the task schedule", { description: message });
        return;
      }

      if (sessionEndDate && taskEndDateTime > sessionEndDate) {
        const message = `Task end date cannot be after session end date (${format(sessionEndDate, "MMM d, yyyy")}).`;
        setScheduleError(message);
        toast.warning("Check the task schedule", { description: message });
        return;
      }
    }

    const evidenceUrl = attachmentLink.trim() || uploadedEvidenceUrl;
    
    // Evidence is only required during CHECKOUT (not during initial task creation)
    if (
      !isPlanningForm && // Only check during checkout/edit mode
      requiresCheckoutEvidence(taskType, normalizedCheckoutStatus) &&
      !evidenceUrl
    ) {
      console.error(
        "❌ [TASK CHECKOUT] Validation failed: Checkout evidence is required",
      );
      toast.error("Evidence is required for this completed task.");
      return;
    }

    const isUnmetTask = [
      "KPI_UNMET",
      "INITIATIVE_UNMET",
      "SELF_DEVELOPMENT_UNMET",
    ].includes(taskType);
    if (normalizedCheckoutStatus === "DONE" && isUnmetTask && !remark.trim()) {
      console.error(
        "❌ [TASK CREATION] Validation failed: Completed unmet task has no remark",
      );
      toast.error("A remark is required when marking an unmet task as done.");
      return;
    }

    const templateFields =
      useTemplate && leadership
        ? {
            leadershipTaskTemplateId:
              leadership.template.leadershipTaskTemplateId,
            leadershipTemplateValues: JSON.stringify(leadership.values),
          }
        : editingTask?.leadershipTaskTemplateId
          ? { leadershipTaskTemplateId: null, leadershipTemplateValues: null }
          : {};

    try {
      const taskData = {
        taskTitle: task.trim(),
        taskLinkType: taskType,
        linkedKpiId:
          (taskType === "KPI_FULFILLED" || taskType === "KPI_UNMET") &&
          linkedKpi
            ? linkedKpi
            : null,
        linkedInitiativeId:
          (taskType === "INITIATIVE_FULFILLED" ||
            taskType === "INITIATIVE_UNMET") &&
          linkedInitiative
            ? linkedInitiative
            : null,
        ...(isPlanningForm
          ? getPlanningCollaborationFields(editingTask, relatedTo, collaborationMessage)
          : {}),
        plannedDescription: description.trim(),
        ...(isPlanningForm ? templateFields : {}),
        taskStartDate: taskStartDateTime.toISOString(),
        taskEndDate: taskEndDateTime.toISOString(),
        taskStatus: normalizedCheckoutStatus,
        evidenceUrl: evidenceUrl || null,
        challenges: remark.trim() || null,
        achievedDescription: remark.trim() || null,
        isMidWeekTask: isMidWeekTask,
      };

      console.log("📤 [TASK CREATION] Prepared task data:", taskData);

      if (editingTask) {
        console.log("✏️ [TASK CREATION] Updating existing task:", editingTask.id);
        const updateInput = isPlanningForm
          ? {
              checkinoutTaskId: editingTask.id,
              ...taskData,
            }
          : {
              checkinoutTaskId: editingTask.id,
              taskStatus: normalizedCheckoutStatus,
              achievedDescription: remark.trim() || null,
              challenges: remark.trim() || null,
              evidenceUrl: evidenceUrl || null,
            };
        const result = await updateTaskMutation({
          variables: { input: updateInput },
        });
        if (!result.data?.updateCheckinoutTask) {
          throw new Error("The server did not confirm the task update.");
        }
        console.log("✅ [TASK CREATION] Update mutation result:", result);
        console.log("✅ [TASK CREATION] Updated task data:", result.data.updateCheckinoutTask);
        showSuccessToast("Task updated successfully");
      } else {
        console.log("➕ [TASK CREATION] Creating new task for session:", sessionId);
        const result = await createTaskMutation({
          variables: {
            input: {
              sessionId: sessionId!,
              ...taskData,
            },
          },
        });
        if (!result.data?.createCheckinoutTask) {
          throw new Error("The server did not confirm task creation.");
        }
        console.log("✅ [TASK CREATION] Create mutation result:", result);
        console.log("✅ [TASK CREATION] Created task data:", result.data.createCheckinoutTask);
        console.log("🆔 [TASK CREATION] New task ID:", result.data?.createCheckinoutTask?.checkinoutTaskId);
        const submissionStatus =
          result.data?.createCheckinoutTask?.submissionStatus;
        showSuccessToast(
          submissionStatus === "PERSONAL_TODO"
            ? "Task saved as a private personal to-do"
            : isMidWeekTask
              ? "Midweek task saved as a draft. Submit it for planning approval from the task list."
              : "Task saved privately as a draft",
        );
      }

      console.log("🔄 [TASK CREATION] Calling onSuccess callback to refetch...");

      onSuccess();
      console.log("✅ [TASK CREATION] onSuccess callback completed");
      resetForm();
      console.log("✅ [TASK CREATION] Form reset completed");
    } catch (error: unknown) {
      const overlapFeedback = getTaskOverlapFeedback(error);
      if (overlapFeedback) {
        setScheduleError(overlapFeedback.inlineMessage);
        toast.warning("Time slot unavailable", {
          description: overlapFeedback.toastDescription,
          duration: 7000,
        });
        return;
      }

      console.error("❌ [TASK CREATION] Error during task operation:", error);
      showErrorToast(error);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[min(90dvh,900px)] max-w-[95vw] gap-0 overflow-hidden p-0 lg:max-w-[90vw] xl:max-w-[85vw]">
        <DialogHeader className="border-b border-gray-200 px-4 pt-6 pb-4 dark:border-gray-700 sm:px-6">
          <DialogTitle className="text-xl font-semibold">
            {editingTask ? "Edit Task" : "Add a Task"}
          </DialogTitle>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {editingTask?.submissionStatus === "PENDING_APPROVAL"
              ? "This plan is awaiting supervisor approval and cannot be edited."
              : isCheckoutOnlyEdit
                ? "This approved task is checkout-only. Planning details cannot be changed."
                : editingTask
                  ? "This draft is fully editable and can be resubmitted for planning approval."
                  : "This task is saved privately as a draft. Midweek drafts can be submitted explicitly for approval from the task list."}
          </p>
        </DialogHeader>

        <div className="max-h-[min(70dvh,720px)] overflow-y-auto px-4 py-6 sm:px-6">
          {isLeader && isPlanningForm && leadershipCatalog && (
            <div className="mb-6 space-y-3">
              <div
                role="group"
                aria-label="How to add this task"
                className="inline-flex rounded-md border border-gray-200 p-0.5 dark:border-gray-700"
              >
                {(
                  [
                    ["template", "KPI Qualifying Task"],
                    ["free", "Other Task"],
                  ] as const
                ).map(([mode, label]) => {
                  const tabDisabled = mode === "free" && otherTaskLocked;
                  return (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={entryMode === mode}
                      disabled={tabDisabled}
                      title={
                        tabDisabled
                          ? `Add ${MIN_OWNED_TASKS_FOR_SUPPORT} owned KPI Qualifying Tasks first (${ownedQualifyingTaskCount}/${MIN_OWNED_TASKS_FOR_SUPPORT})`
                          : undefined
                      }
                      onClick={() => {
                        if (!tabDisabled) setEntryMode(mode);
                      }}
                      className={cn(
                        "rounded px-3 py-1.5 text-sm transition-colors",
                        entryMode === mode
                          ? "bg-[#3838EC] text-white"
                          : tabDisabled
                            ? "cursor-not-allowed text-gray-400 opacity-60 dark:text-gray-500"
                            : "text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800",
                      )}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              {otherTaskLocked && (
                <p className="text-xs text-amber-700 dark:text-amber-300">
                  Other Tasks unlock after {MIN_OWNED_TASKS_FOR_SUPPORT} owned
                  KPI Qualifying Tasks are in this week ({ownedQualifyingTaskCount}/
                  {MIN_OWNED_TASKS_FOR_SUPPORT} added).
                </p>
              )}
              {entryMode === "template" && (
                <LeadershipTaskPicker
                  key={editingTask?.id ?? "new-task"}
                  kpis={leadershipCatalog.kpis}
                  callerUnits={leadershipCatalog.unitCodes}
                  ownedQualifyingTaskCount={ownedQualifyingTaskCount}
                  assignedKpis={assignedKpis}
                  known={{
                    sbuName: selectedUnit?.name,
                    planYear: selectedPeriod?.name,
                  }}
                  initialTemplateId={editingTask?.leadershipTaskTemplateId}
                  initialValues={parseStoredValues(
                    editingTask?.leadershipTemplateValues,
                  )}
                  showErrors={leadershipShowErrors}
                  onSelectTemplate={handleSelectTemplate}
                  onChange={setLeadership}
                />
              )}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-5">
            {/* Task Type */}
            <div className="space-y-3">
              <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                Task Type
              </Label>
              <div className="space-y-2">
                {TASK_TYPES.filter(
                  (type) =>
                    !useTemplate ||
                    type.value === "KPI_UNMET" ||
                    type.value === "KPI_FULFILLED",
                ).map((type) => (
                  <label
                    key={type.value}
                    className={cn(
                      "flex items-center gap-2",
                      !isPlanningForm
                        ? "cursor-not-allowed opacity-60"
                        : "cursor-pointer"
                    )}
                  >
                    <input
                      type="radio"
                      name="taskType"
                      value={type.value}
                      checked={taskType === type.value}
                      onChange={(e) =>
                        handleTaskTypeChange(e.target.value as TaskType)
                      }
                      disabled={
                        !isPlanningForm ||
                        (type.value === "KPI_FULFILLED" && fulfilledBlocked)
                      }
                      className="w-4 h-4 text-[#3838EC] border-gray-300 focus:ring-[#3838EC] disabled:cursor-not-allowed"
                    />
                    <span className="text-sm text-gray-700 dark:text-gray-300">
                      {type.label}
                    </span>
                  </label>
                ))}
              </div>

              {/* Linked Dropdowns — react-select handles portal automatically */}
              {(taskType === "KPI_FULFILLED" || taskType === "KPI_UNMET") && (
                <div className="pt-2">
                  <Label className="text-xs text-gray-500 mb-1 block">
                    Linked KPI <span className="text-red-500">*</span>
                  </Label>
                  <CheckboxSelect
                    options={linkedKpiOptions}
                    value={linkedKpi ? [linkedKpi] : []}
                    onChange={(vals) => setLinkedKpi(vals[0] || "")}
                    placeholder={
                      kpisLoading
                        ? "Loading KPIs..."
                        : linkedKpiOptions.length
                          ? "Select Linked KPI"
                          : "No approved KPIs available"
                    }
                    searchable
                    searchPlaceholder="Search KPI..."
                    disabled={!isPlanningForm || kpisLoading}
                  />
                  {kpisError && (
                    <p className="mt-1 text-xs text-red-600">
                      Could not load KPIs: {kpisError.message}
                    </p>
                  )}
                  {!kpisLoading && !kpisError && linkedKpiOptions.length === 0 && (
                    <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                      No approved KPIs are assigned to you for the selected period.
                    </p>
                  )}
                  {isPlanningForm && linkedKpiOptions.length > 0 && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Approved KPIs can be linked for weekly planning. Achievement
                      submission requires an approved quarterly plan.
                    </p>
                  )}
                </div>
              )}

              {fulfilledBlocked && (
                <p className="text-xs text-amber-700 dark:text-amber-300">
                  This logbook-triggering task is Unmet, so it can no longer be
                  changed to KPI Fulfilled.
                </p>
              )}

              {taskType === "KPI_FULFILLED" && (
                <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                  KPI Fulfilled starts as <strong>Done Pending</strong> and only
                  changes to <strong>Done</strong> once its linked logbook
                  achievement is approved by your immediate manager.
                </div>
              )}

              {(taskType === "INITIATIVE_FULFILLED" ||
                taskType === "INITIATIVE_UNMET") && (
                <div className="pt-2">
                  <Label className="text-xs text-gray-500 mb-1 block">
                    Linked Initiative <span className="text-red-500">*</span>
                  </Label>
                  <CheckboxSelect
                    options={
                      initiativesData?.initiatives?.items?.map((init: any) => ({
                        value: init.initiativeId,
                        label: init.title,
                      })) || []
                    }
                    value={linkedInitiative ? [linkedInitiative] : []}
                    onChange={(vals) => setLinkedInitiative(vals[0] || "")}
                    placeholder="Select Linked Initiative"
                    searchable
                    searchPlaceholder="Search Initiative..."
                    disabled={!isPlanningForm}
                  />
                </div>
              )}
            </div>

            {/* Task */}
            <div className="space-y-2">
              <Label
                htmlFor="task"
                className="text-sm font-medium text-gray-700 dark:text-gray-300"
              >
                {useTemplate
                  ? "Task (from the selected KPI task)"
                  : ENFORCE_QUALIFYING_VERB_RESTRICTION
                    ? "Task — start with an action verb"
                    : "Task"}{" "}
                <span className="text-red-500">*</span>
              </Label>
              <Input
                id="task"
                placeholder="e.g., Prepare quarterly report, Submit proposal, Meet with client..."
                value={task}
                onChange={(e) => setTask(e.target.value)}
                required
                disabled={taskFieldsLocked}
                className={cn(
                  "h-10 text-sm",
                  taskFieldsLocked &&
                    "bg-gray-50 cursor-not-allowed opacity-60",
                )}
              />
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {useTemplate
                  ? "Filled in automatically from the KPI task and the details above."
                  : "💡 Tip: Start with an action verb and clear outcome (e.g., Prepare quarterly report, Meet with client)."}
              </p>

              {/* Mid-Week Task Checkbox */}
              {isPlanningForm && (
                <div className="flex items-center space-x-2 pt-2">
                  <Checkbox
                    id="midWeekTask"
                    checked={isMidWeekTask}
                    onCheckedChange={(checked) =>
                      setIsMidWeekTask(checked as boolean)
                    }
                    disabled={
                      initialIsMidWeek ||
                      (!isMidWeekTask && midWeekTaskCount >= 3)
                    }
                  />
                  <label
                    htmlFor="midWeekTask"
                    className="text-sm text-gray-700 dark:text-gray-300 cursor-pointer"
                  >
                    {initialIsMidWeek
                      ? `Additional approval task (${midWeekTaskCount}/3)`
                      : `Mid-Week Task (${midWeekTaskCount}/3)`}
                  </label>
                </div>
              )}
            </div>

            {/* Description */}
            <div className="space-y-2 sm:col-span-2 lg:col-span-1">
              <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                Required description <span className="text-red-500">*</span>
              </Label>
              <Textarea
                placeholder="Provide detailed description of what needs to be done (minimum 10 characters)..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
                minLength={10}
                disabled={taskFieldsLocked}
                className={cn(
                  "min-h-[100px] text-sm resize-none",
                  taskFieldsLocked &&
                    "bg-gray-50 cursor-not-allowed opacity-60",
                )}
              />
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {description.trim().length}/10 characters minimum
              </p>
            </div>

            {/* Related To */}
            <div className="space-y-2">
              <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                Invite a Collaborator (Optional)
              </Label>
              <CheckboxSelect
                options={collaboratorOptions}
                value={relatedTo ? [relatedTo] : []}
                onChange={(vals) => setRelatedTo(vals[0] || "")}
                placeholder="Search a person..."
                searchable
                searchPlaceholder="Search employees..."
                disabled={!isPlanningForm}
              />
              <p className="text-xs text-muted-foreground">
                Selecting a person sends them a collaboration request. Their task
                is added only after they accept.
              </p>
              {relatedTo && !editingTask && (
                <Textarea
                  value={collaborationMessage}
                  onChange={(event) =>
                    setCollaborationMessage(event.target.value)
                  }
                  placeholder="Optional message for the collaborator"
                  className="min-h-20 resize-none text-sm"
                />
              )}
            </div>

            {/* Start Date & Time */}
            <div className="space-y-2">
              <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                Start Date & Time
              </Label>
              <div
                className={cn(
                  "flex gap-2 rounded-md",
                  scheduleError && "ring-2 ring-red-300 ring-offset-2",
                )}
              >
                {/* ✅ Calendar Popover */}
                <Popover
                  open={startDateOpen}
                  onOpenChange={setStartDateOpen}
                  modal={true}
                >
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      disabled={!isPlanningForm}
                      className={cn(
                        "flex-1 h-10 justify-start text-sm font-normal",
                        !isPlanningForm &&
                          "bg-gray-50 cursor-not-allowed opacity-60",
                      )}
                    >
                      <CalendarIcon className="mr-2 h-4 w-4 text-gray-500 shrink-0" />
                      <span className="truncate">
                        {format(startDate, "MMM d, yyyy")}
                      </span>
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    className="w-auto p-0 z-[9999]"
                    align="start"
                    sideOffset={5}
                  >
                    <Calendar
                      mode="single"
                      selected={startDate}
                      onSelect={handleStartDateChange}
                      disabled={(d) => {
                        const dMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
                        const now = new Date();
                        const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
                        const minTime = editingTask
                          ? (sessionStartDate ? sessionStartDate.getTime() : 0)
                          : (sessionStartDate ? Math.max(todayMidnight, sessionStartDate.getTime()) : todayMidnight);
                        if (dMidnight < minTime) return true;
                        if (sessionEndDate) {
                          const sessionEndMidnight = new Date(
                            sessionEndDate.getFullYear(),
                            sessionEndDate.getMonth(),
                            sessionEndDate.getDate(),
                          ).getTime();
                          if (dMidnight > sessionEndMidnight) return true;
                        }
                        return false;
                      }}
                      initialFocus
                    />
                  </PopoverContent>
                </Popover>

                {/* ✅ Time Popover */}
                <Popover
                  open={startTimeOpen}
                  onOpenChange={setStartTimeOpen}
                  modal={true}
                >
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      disabled={!isPlanningForm}
                      className={cn(
                        "w-28 h-10 justify-start text-sm font-normal shrink-0",
                        !isPlanningForm &&
                          "bg-gray-50 cursor-not-allowed opacity-60",
                      )}
                    >
                      <ClockIcon className="mr-1.5 h-4 w-4 text-gray-500 shrink-0" />
                      <span className="tabular-nums text-xs">
                        {startTime.hour}:{startTime.minute} {startTime.period}
                      </span>
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    className="w-auto p-0 z-[9999]"
                    align="start"
                    sideOffset={5}
                  >
                    <TimePicker
                      value={startTime}
                      onChange={handleStartTimeChange}
                      onClose={() => setStartTimeOpen(false)}
                    />
                  </PopoverContent>
                </Popover>
              </div>
            </div>

            {/* End Date & Time */}
            <div className="space-y-2">
              <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                End Date & Time
              </Label>
              <div
                className={cn(
                  "flex gap-2 rounded-md",
                  scheduleError && "ring-2 ring-red-300 ring-offset-2",
                )}
              >
                <Popover
                  open={endDateOpen}
                  onOpenChange={setEndDateOpen}
                  modal={true}
                >
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      disabled={!isPlanningForm}
                      className={cn(
                        "flex-1 h-10 justify-start text-sm font-normal",
                        !isPlanningForm &&
                          "bg-gray-50 cursor-not-allowed opacity-60",
                      )}
                    >
                      <CalendarIcon className="mr-2 h-4 w-4 text-gray-500 shrink-0" />
                      <span className="truncate">
                        {format(endDate, "MMM d, yyyy")}
                      </span>
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    className="w-auto p-0 z-[9999]"
                    align="start"
                    sideOffset={5}
                  >
                    <Calendar
                      mode="single"
                      selected={endDate}
                      onSelect={(d) => {
                        if (d) {
                          setEndDate(d);
                          setScheduleError(null);
                          setEndDateOpen(false);
                        }
                      }}
                      disabled={(d) => {
                        const dMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
                        const startDateMidnight = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate()).getTime();
                        if (dMidnight < startDateMidnight) return true;
                        if (sessionEndDate) {
                          const sessionEndMidnight = new Date(
                            sessionEndDate.getFullYear(),
                            sessionEndDate.getMonth(),
                            sessionEndDate.getDate(),
                          ).getTime();
                          if (dMidnight > sessionEndMidnight) return true;
                        }
                        return false;
                      }}
                      initialFocus
                    />
                  </PopoverContent>
                </Popover>

                <Popover
                  open={endTimeOpen}
                  onOpenChange={setEndTimeOpen}
                  modal={true}
                >
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      disabled={!isPlanningForm}
                      className={cn(
                        "w-28 h-10 justify-start text-sm font-normal shrink-0",
                        !isPlanningForm &&
                          "bg-gray-50 cursor-not-allowed opacity-60",
                      )}
                    >
                      <ClockIcon className="mr-1.5 h-4 w-4 text-gray-500 shrink-0" />
                      <span className="tabular-nums text-xs">
                        {endTime.hour}:{endTime.minute} {endTime.period}
                      </span>
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    className="w-auto p-0 z-[9999]"
                    align="start"
                    sideOffset={5}
                  >
                    <TimePicker
                      value={endTime}
                      onChange={(value) => {
                        setEndTime(value);
                        setScheduleError(null);
                      }}
                      onClose={() => setEndTimeOpen(false)}
                    />
                  </PopoverContent>
                </Popover>
              </div>
            </div>

            {scheduleError && (
              <div
                role="alert"
                className="flex gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-red-900 sm:col-span-2 lg:col-span-3 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
              >
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                <div className="flex-1 space-y-2">
                  <p className="text-sm font-semibold">Time slot unavailable</p>
                  <div className="text-sm whitespace-pre-line">{scheduleError}</div>
                  {scheduleError.includes("Available times:") && (
                    <div className="mt-3 rounded-md border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-800 dark:bg-emerald-950/50">
                      <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-100">
                        💡 Quick Tip
                      </p>
                      <p className="mt-1 text-xs text-emerald-800 dark:text-emerald-200">
                        Click on any green time slot below to automatically select an available time.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Time Availability View - Shows existing tasks and available slots */}
            {isPlanningForm && (showAvailability || scheduleError) && (
              <div className="sm:col-span-2 lg:col-span-3">
                <TimeAvailabilityView
                  date={startDate}
                  existingTasks={(session?.tasks || []).filter(
                    (t: any) =>
                      t.checkinoutTaskId !== editingTask?.id &&
                      !t.isDeleted &&
                      new Date(t.taskStartDate).toDateString() === startDate.toDateString()
                  )}
                  selectedStart={buildDateTime(startDate, startTime)}
                  selectedEnd={buildDateTime(endDate, endTime)}
                  onTimeSlotClick={(hour) => {
                    // Quick-select available time slot
                    const newStart = new Date(startDate);
                    newStart.setHours(hour, 0, 0, 0);
                    setStartTime({
                      hour: String(hour % 12 || 12).padStart(2, "0"),
                      minute: "00",
                      period: hour >= 12 ? "PM" : "AM",
                    });
                    
                    const newEnd = new Date(startDate);
                    newEnd.setHours(hour + 1, 0, 0, 0);
                    setEndDate(newStart);
                    setEndTime({
                      hour: String((hour + 1) % 12 || 12).padStart(2, "0"),
                      minute: "00",
                      period: (hour + 1) >= 12 ? "PM" : "AM",
                    });
                    setScheduleError(null);
                  }}
                />
              </div>
            )}

            {/* Attachment: hidden while planning, shown at check-out */}
            {!isPlanningForm && (
            <div className="space-y-2">
              <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                {checkoutEvidenceRequired ? "Evidence" : "Attachment"}{" "}
                {checkoutEvidenceRequired ? (
                  <span className="text-red-500">*</span>
                ) : (
                  <span className="text-gray-500">(Optional)</span>
                )}
              </Label>
              
              {/* File Upload */}
              <label
                htmlFor="file-upload"
                className={cn(
                  "flex flex-col items-center justify-center gap-2 p-4 rounded-lg cursor-pointer transition-colors",
                  "border-2 border-dashed border-gray-300 dark:border-gray-600",
                  "hover:border-[#3838EC] hover:bg-blue-50/30 dark:hover:bg-blue-950/10",
                  uploadingEvidence && "cursor-not-allowed opacity-60",
                )}
              >
                <input
                  id="file-upload"
                  type="file"
                  accept={EVIDENCE_ACCEPT}
                  className="hidden"
                  disabled={uploadingEvidence}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleEvidenceFileSelect(file);
                    e.target.value = "";
                  }}
                />
                <div className="w-10 h-10 rounded-full bg-gray-100 dark:bg-gray-700 flex items-center justify-center">
                  <UploadIcon className="w-5 h-5 text-gray-400" />
                </div>
                <span className="text-xs text-gray-500 dark:text-gray-400">
                  {uploadingEvidence
                    ? "Uploading evidence..."
                    : "Click or drag here to upload"}
                </span>
                <span className="text-[11px] text-gray-400 dark:text-gray-500">
                  PDF, DOC, DOCX, JPEG, PNG, or WebP · max 10MB
                </span>
              </label>
              
              {attachment && (
                <div className="flex items-center gap-2 bg-gray-50 dark:bg-gray-800 px-3 py-2 rounded-md border border-gray-200 dark:border-gray-700">
                  <span className="text-xs text-gray-600 dark:text-gray-400 truncate flex-1">
                    {attachment.name}
                    {uploadingEvidence
                      ? " — uploading"
                      : uploadedEvidenceUrl
                        ? " — uploaded"
                        : ""}
                  </span>
                  <button
                    type="button"
                    disabled={uploadingEvidence}
                    onClick={() => {
                      evidenceUploadRequestId.current += 1;
                      setAttachment(null);
                      setUploadedEvidenceUrl("");
                      setEvidenceUploadError(null);
                    }}
                    className="text-red-400 hover:text-red-600 shrink-0 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <XIcon className="w-4 h-4" />
                  </button>
                </div>
              )}

              {evidenceUploadError && (
                <p role="alert" className="text-xs text-red-500">
                  {evidenceUploadError} Select the file again to retry.
                </p>
              )}
              
              {/* Or divider */}
              <div className="flex items-center gap-2 py-2">
                <div className="flex-1 h-px bg-gray-200 dark:bg-gray-700"></div>
                <span className="text-xs text-gray-400 dark:text-gray-500">OR</span>
                <div className="flex-1 h-px bg-gray-200 dark:bg-gray-700"></div>
              </div>
              
              {/* Link Input */}
              <div className="space-y-1">
                <div className="relative">
                  <LinkIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <Input
                    type="url"
                    placeholder="Paste Google Drive link or any file URL..."
                    value={attachmentLink}
                    disabled={uploadingEvidence}
                    onChange={(e) => {
                      setAttachmentLink(e.target.value);
                      if (e.target.value.trim()) {
                        evidenceUploadRequestId.current += 1;
                        setAttachment(null);
                        setUploadedEvidenceUrl("");
                        setEvidenceUploadError(null);
                      }
                    }}
                    className={cn(
                      "pl-9 h-10 text-sm",
                      attachmentLink.trim() && !isValidUrl(attachmentLink.trim()) && 
                      "border-red-300 focus:border-red-500 focus:ring-red-500"
                    )}
                  />
                </div>
                {attachmentLink.trim() && !isValidUrl(attachmentLink.trim()) && (
                  <p className="text-xs text-red-500">
                    ⚠️ Please enter a valid URL starting with http:// or https://
                  </p>
                )}
                {(!attachmentLink.trim() || isValidUrl(attachmentLink.trim())) && (
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    💡 Paste a link to Google Drive, Dropbox, or any file sharing service
                  </p>
                )}
              </div>
            </div>
            )}

            {/* Checkout Status - only shown while editing an existing task */}
            {editingTask && (
              <div className="space-y-2">
                <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                  Checkout Status
                </Label>
                <CheckboxSelect
                  options={[...getCheckoutStatusOptions(taskType)]}
                  value={[
                    normalizeCheckoutStatus(taskType, checkoutStatus),
                  ]}
                  onChange={(vals) =>
                    setCheckoutStatus(
                      normalizeCheckoutStatus(
                        taskType,
                        vals[vals.length - 1],
                      ),
                    )
                  }
                  placeholder="Select checkout status"
                  disabled={taskType === "KPI_FULFILLED"}
                />
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {taskType === "KPI_FULFILLED"
                    ? "KPI Fulfilled stays Done Pending until approved by your immediate manager."
                    : "Choose Not Done, Done, Postponed, or Cancelled."}
                </p>
              </div>
            )}

            {/* Remark: hidden while planning, shown at check-out */}
            {!isPlanningForm && (
            <div className="space-y-2 sm:col-span-2 lg:col-span-1">
              <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                Remark {isCheckoutOnlyEdit && <span className="text-red-500">*</span>}
                {!isCheckoutOnlyEdit && (
                  <span className="text-gray-500">(Optional)</span>
                )}
              </Label>
              <Textarea
                placeholder={
                  isCheckoutOnlyEdit
                    ? "Remark is required when updating task status..."
                    : "Write remark..."
                }
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                className="min-h-[100px] text-sm resize-none"
              />
              {isCheckoutOnlyEdit && (
                <p className="text-xs text-red-500">
                  ⚠️ Remark is mandatory when updating a submitted task status
                </p>
              )}
            </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-col-reverse sm:flex-row justify-end gap-3 px-6 py-4 border-t border-gray-200 dark:border-gray-700">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={mutationLoading}
            className="sm:w-auto"
          >
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={mutationLoading || uploadingEvidence || sessionReadOnly}
            className="sm:w-auto bg-[#3838EC] hover:bg-[#2d2dbd] text-white"
          >
            {uploadingEvidence
              ? "Uploading evidence..."
              : mutationLoading
              ? editingTask
                ? "Updating..."
                : "Saving privately..."
              : editingTask
                ? "Save Changes"
                : "Save private draft"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
