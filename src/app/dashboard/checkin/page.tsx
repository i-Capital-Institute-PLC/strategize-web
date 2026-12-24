"use client";

import { useCallback, useEffect, useState, useMemo, useRef } from "react";
import { useQuery, useMutation, useApolloClient } from "@apollo/client";
import {
  GET_CHECKINOUT_SESSIONS,
  GET_CHECKINOUT_SESSION,
  GET_CHECKINOUT_TASKS,
  GET_CHECKINOUT_TASK,
  GET_TASK_POOL_SUMMARY,
} from "@/lib/graphql/queries/checkins";
import {
  CREATE_CHECKINOUT_SESSION,
  SUBMIT_TASK_FOR_PLANNING_APPROVAL,
  SUBMIT_WEEKLY_TASKS,
} from "@/lib/graphql/mutations/checkins";
import { useAuthStore } from "@/stores";
import { CheckInTable } from "@/components/checkin/CheckInTable";
import { AddTaskDialog } from "@/components/checkin/AddTaskDialog";
import { FilterDialog, FilterState } from "@/components/checkin/FilterDialog";
import CreateSessionDialog from "@/components/checkin/CreateSessionDialog";
import SessionListView from "@/components/checkin/SessionListView";
import SyncButton from "@/components/shared/SyncButton";
import { TaskColorLegend } from "@/components/checkin/TaskColorLegend";
import { WeeklySubmissionPanel } from "@/components/checkin/WeeklySubmissionPanel";
import { ScheduleCalendar } from "@/components/checkin/ScheduleCalendar";
import { TaskPlanningApprovalQueue } from "@/components/checkin/TaskPlanningApprovalQueue";
import {
  canSubmitWeeklyTasks,
  getBulkDraftTaskIds,
  isOfficialTaskStatus,
} from "@/components/checkin/weekly-submission";
import { upsertCheckinTask } from "@/components/checkin/checkin-cache";
import {
  summarizeTaskTypes,
  type TaskTypeSummary,
} from "@/components/checkin/task-summary";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  ChevronDown,
  ChevronUp,
  Users,
  PlusIcon,
  SearchIcon,
  FilterIcon,
  ArrowLeft,
  Target,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  TrendingUp,
  Calendar,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import {
  CHECKIN_SUPERVISED_SESSIONS_LIMIT,
  buildWeekParticipantsQueryVariables,
  getCheckinoutSessionWeekKey,
  getSuperAdminCheckinoutSessions,
  getCorporateSupervisedSessions,
  groupCheckinoutSessionsByWeek,
  hasCheckinSuperAdminAccess,
  hasCorporateCheckinAccess,
  type CheckinoutSessionLike,
} from "@/utils/checkin-session-groups";
import {
  deduplicateCheckinoutSessions,
  isClosedCheckinoutSession,
} from "@/utils/checkin-session-history";

// Helper function to map backend task to frontend format
const mapTaskToFrontend = (task: any) => ({
  id: task.checkinoutTaskId,
  taskType: task.taskLinkType,
  task: task.taskTitle,
  description: task.plannedDescription || "",
  leadershipTaskTemplateId: task.leadershipTaskTemplateId || null,
  leadershipTemplateValues: task.leadershipTemplateValues || null,
  relatedTo: task.relatedTo?.fullName || "",
  relatedToEmployeeId: task.relatedTo?.employeeId || "",
  linkedKpiId: task.linkedKpiId || "",
  linkedKpiName: task.linkedKpi?.name || "",
  linkedInitiativeId: task.linkedInitiativeId || "",
  linkedInitiativeName: task.linkedInitiative?.title || "",
  startTime: task.taskStartDate,
  endTime: task.taskEndDate,
  checkoutStatus: task.taskStatus,
  requiresApproval: task.requiresApproval || false,
  approvedAt: task.approvedAt || null,
  attachment: task.evidenceUrl || null,
  remark: task.challenges || "",
  isKpiMet: task.taskLinkType === "KPI_FULFILLED",
  isInitiativeMet: task.taskLinkType === "INITIATIVE_FULFILLED",
  isSelfDevComplete:
    task.taskLinkType === "SELF_DEVELOPMENT_FULFILLED",
  submissionStatus: task.submissionStatus,
  planningRevision: task.planningRevision ?? 0,
  planningReviewHistory: task.planningReviewHistory || [],
  logbookStatus: task.logbookStatus || null,
  submittedAt: task.submittedAt || null,
  submissionBatchId: task.submissionBatchId || null,
  isCollaborativeTask: task.isCollaborativeTask || false,
  collaborationRequestId: task.collaborationRequestId || null,
  createdAt: task.createdAt,
  sessionId: task.session?.checkinoutSessionId || null,
  isMidWeekTask: Boolean(task.isMidWeekTask),
  achievedDescription: task.achievedDescription || "",
  nextSteps: task.nextSteps || "",
  carryoverRootTaskId: task.carryoverRootTaskId || null,
  carryoverPredecessorTaskId: task.carryoverPredecessorTaskId || null,
  carryoverGeneration: task.carryoverGeneration ?? 0,
  isCarryoverOverdue: Boolean(task.isCarryoverOverdue),
  carryoverEscalatedAt: task.carryoverEscalatedAt || null,
  isApprovalOverdue: Boolean(task.isApprovalOverdue),
  approvalEscalatedAt: task.approvalEscalatedAt || null,
});

function EmployeeTaskCard({
  session,
  isExpanded,
  onToggle,
  onEditTask,
  onAddTask,
  onTasksSummary,
  currentUser,
  searchQuery,
  filters,
}: any) {
  const {
    data: tasksData,
    loading: tasksLoading,
    refetch: refetchTasks,
  } = useQuery(GET_CHECKINOUT_TASKS, {
    variables: {
      sessionId: session.checkinoutSessionId,
      limit: 100,
      page: 1,
    },
    // Fetch fresh tasks when card is expanded, showing cache immediately
    skip: !session.checkinoutSessionId || !isExpanded,
    fetchPolicy: "cache-and-network",
    nextFetchPolicy: "cache-first",
  });

  const tasks = useMemo(() => {
    const items = tasksData?.checkinoutTasks?.items || [];
    return items
      .filter(
        (task: any) =>
          task.session?.checkinoutSessionId === session.checkinoutSessionId &&
          (session.employee?.employeeId === currentUser?.employeeId ||
            isOfficialTaskStatus(task.submissionStatus)),
      )
      .map(mapTaskToFrontend);
  }, [
    currentUser?.employeeId,
    session.employee?.employeeId,
    session.checkinoutSessionId,
    tasksData,
  ]);

  useEffect(() => {
    if (!onTasksSummary || !session?.checkinoutSessionId) return;
    onTasksSummary(
      session.checkinoutSessionId,
      summarizeTaskTypes(tasks),
    );
  }, [onTasksSummary, session?.checkinoutSessionId, tasks]);

  const isCurrentUser =
    session.employee?.employeeId === currentUser?.employeeId;
  const isManagerOfThisEmployee =
    session.supervisor?.employeeId === currentUser?.employeeId;
  // Permission rule:
  // - Employees can edit/delete only their own tasks
  // - Supervisors/session creators can view team tasks but cannot edit/delete them
  // (Backend also enforces this.)
  const sessionReadOnly =
    Boolean(session.isLocked) || isClosedCheckinoutSession(session);
  const canEdit = isCurrentUser && !sessionReadOnly;

  return (
    <div
      className={cn(
        "bg-white dark:bg-gray-800 rounded-xl border transition-all duration-300 overflow-hidden mb-6 shadow-sm",
        isExpanded
          ? "ring-1 ring-[#3838EC]/30 border-[#3838EC]/20 shadow-md"
          : "border-gray-200 dark:border-gray-700 hover:border-[#3838EC]/30 hover:shadow-md",
      )}
    >
      <div
        className={cn(
          "p-5 flex items-center justify-between cursor-pointer group",
          isExpanded
            ? "bg-[#3838EC]/5 dark:bg-[#3838EC]/10"
            : "hover:bg-gray-50/50 dark:hover:bg-gray-700/30",
        )}
        onClick={onToggle}
      >
        <div className="flex items-center gap-5">
          <div className="relative">
            <Avatar className="h-12 w-12 border-2 border-white dark:border-gray-700 shadow-sm">
              <AvatarImage src={undefined} />
              <AvatarFallback className="bg-gradient-to-br from-[#3838EC] to-[#5B5BF7] text-white font-bold">
                {session.employee?.fullName
                  ?.split(" ")
                  .map((n: string) => n[0])
                  .join("")}
              </AvatarFallback>
            </Avatar>
            <div
              className={cn(
                "absolute -bottom-1 -right-1 w-4 h-4 rounded-full border-2 border-white dark:border-gray-800 shadow-sm",
                session.overallStatus === "ACTIVE"
                  ? "bg-green-500"
                  : "bg-gray-400",
              )}
            />
          </div>

          <div>
            <div className="flex items-center gap-2 mb-0.5">
              <h3 className="font-bold text-gray-900 dark:text-white text-lg">
                {session.employee?.fullName}
              </h3>
              {isCurrentUser && (
                <Badge className="bg-[#3838EC] text-white text-[10px] font-bold px-1.5 py-0 h-4 uppercase tracking-wider">
                  Me
                </Badge>
              )}
              {isManagerOfThisEmployee && !isCurrentUser && (
                <Badge
                  variant="outline"
                  className="text-[10px] h-4 border-[#3838EC] text-[#3838EC] bg-[#3838EC]/5 font-bold uppercase tracking-wider"
                >
                  My Team
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-3 text-sm text-gray-500 dark:text-gray-400">
              <span className="flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />
                {session.employee?.title || "Team Member"}
              </span>
              <span className="w-1 h-1 rounded-full bg-gray-300 dark:bg-gray-600" />
              <span className="font-medium text-[#3838EC] dark:text-[#5B5BF7]">
                {!isExpanded && !tasksData
                  ? "View tasks"
                  : tasksLoading
                    ? "Loading…"
                    : `${tasks.length} ${tasks.length === 1 ? "Task" : "Tasks"}`}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 mr-2">
            {isCurrentUser && (
              <Button
                size="sm"
                variant="ghost"
                onClick={(e) => {
                  e.stopPropagation();
                  if (sessionReadOnly) {
                    toast.error(
                      isClosedCheckinoutSession(session)
                        ? "This session is closed. Tasks can no longer be changed."
                        : "This session is locked. No tasks can be added or edited.",
                    );
                    return;
                  }
                  onAddTask(session.checkinoutSessionId);
                }}
                disabled={sessionReadOnly}
                className={cn(
                  "h-9 px-3 font-bold gap-2 rounded-lg border shadow-sm",
                  sessionReadOnly
                    ? "bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed"
                    : "text-[#3838EC] hover:bg-[#3838EC]/10 border-[#3838EC]/20"
                )}
              >
                <PlusIcon className="w-4 h-4" />
                {sessionReadOnly ? "Session Locked" : "Add My Task"}
              </Button>
            )}
          </div>

          <div className="flex flex-col items-end gap-1">
            <Badge
              className={cn(
                "font-bold text-[11px] px-2.5 py-0.5 rounded-full uppercase tracking-tighter",
                session.overallStatus === "COMPLETED"
                  ? "bg-green-100 text-green-700 border border-green-200"
                  : session.overallStatus === "ACTIVE"
                    ? "bg-blue-100 text-blue-700 border border-blue-200"
                    : "bg-gray-100 text-gray-700 border border-gray-200",
              )}
            >
              {session.overallStatus}
            </Badge>
            {tasks.some(
              (t: any) =>
                t.isApprovalOverdue || Boolean(t.approvalEscalatedAt),
            ) && (
              <Badge className="gap-1 bg-red-600 text-[10px] font-semibold text-white">
                <AlertTriangle className="h-3 w-3" />
                {
                  tasks.filter(
                    (t: any) =>
                      t.isApprovalOverdue || Boolean(t.approvalEscalatedAt),
                  ).length
                }{" "}
                Unapproved 2+ wks
              </Badge>
            )}
          </div>

          <div
            className={cn(
              "p-2 rounded-full transition-colors",
              isExpanded
                ? "bg-[#3838EC]/10 text-[#3838EC]"
                : "text-gray-400 group-hover:bg-gray-100 dark:group-hover:bg-gray-700",
            )}
          >
            {isExpanded ? (
              <ChevronUp className="h-5 w-5" />
            ) : (
              <ChevronDown className="h-5 w-5" />
            )}
          </div>
        </div>
      </div>

      {isExpanded && (
        <div className="bg-white dark:bg-gray-800">
          <div className="px-5 py-4 border-t border-gray-100 dark:border-gray-700 flex items-center justify-between bg-gray-50/50 dark:bg-gray-900/10">
            <h4 className="text-sm font-bold text-gray-700 dark:text-gray-300 flex items-center gap-2 uppercase tracking-widest">
              <div className="w-1 h-4 bg-[#3838EC] rounded-full" />
              Session Tasks
            </h4>
            {isCurrentUser && (
              <span className="text-[11px] text-gray-500 font-medium">
                You can add, edit or delete your tasks here
              </span>
            )}
            {isManagerOfThisEmployee && !isCurrentUser && (
              <span className="text-[11px] text-gray-500 font-medium">
                You can view your team’s tasks here. Only employees can edit or
                delete their own tasks.
              </span>
            )}
          </div>

          <TaskPlanningApprovalQueue
            sessionId={session.checkinoutSessionId}
            canReview={
              !isCurrentUser &&
              (isManagerOfThisEmployee ||
                hasCheckinSuperAdminAccess(currentUser?.role) ||
                hasCorporateCheckinAccess(currentUser?.role))
            }
          />

          <div className="p-0 overflow-x-auto">
            {tasksLoading ? (
              <div className="p-12 text-center">
                <div
                  className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-[#3838EC] border-r-transparent align-[-0.125em] motion-reduce:animate-[spin_1.5s_linear_infinite]"
                  role="status"
                >
                  <span className="!absolute !-m-px !h-px !w-px !overflow-hidden !whitespace-nowrap !border-0 !p-0 ![clip:rect(0,0,0,0)]">
                    Loading...
                  </span>
                </div>
                <p className="mt-4 text-sm text-gray-500 font-medium">
                  Fetching tasks...
                </p>
              </div>
            ) : tasks.length === 0 ? (
              <div className="p-16 text-center">
                <div className="w-16 h-16 bg-gray-50 dark:bg-gray-800 rounded-full flex items-center justify-center mx-auto mb-4">
                  <SearchIcon className="w-8 h-8 text-gray-300" />
                </div>
                <h5 className="text-gray-900 dark:text-white font-semibold mb-1">
                  No tasks found
                </h5>
                <p className="text-sm text-gray-500">
                  This employee hasn't added any tasks to this session yet.
                </p>
              </div>
            ) : (
              <CheckInTable
                tasks={tasks}
                createdDate={new Date(session.weekStartDate)}
                endDate={new Date(session.weekEndDate)}
                searchQuery={searchQuery}
                onRefetch={() => {
                  console.log("🔄 [EMPLOYEE CARD] onRefetch triggered from CheckInTable");
                  console.log("🔄 [EMPLOYEE CARD] Session ID:", session.checkinoutSessionId);
                  refetchTasks();
                }}
                onEditTask={onEditTask}
                filters={filters}
                isEditable={canEdit}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function CheckInPage() {
  const apolloClient = useApolloClient();
  const loadingTaskEditor = useRef(false);
  const [view, setView] = useState<"list" | "detail">("list");
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
    null,
  );
  const [targetSessionId, setTargetSessionId] = useState<string | null>(null);
  const [isAddTaskOpen, setIsAddTaskOpen] = useState(false);
  const [addAsMidWeekTask, setAddAsMidWeekTask] = useState(false);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [isCreateSessionOpen, setIsCreateSessionOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [editingTask, setEditingTask] = useState<any>(null);
  const [selectedTaskIds, setSelectedTaskIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [teamTaskSummaries, setTeamTaskSummaries] = useState<
    Record<string, TaskTypeSummary>
  >({});
  const handleTasksSummary = useCallback(
    (sessionId: string, summary: TaskTypeSummary) => {
      setTeamTaskSummaries((prev) => {
        const existing = prev[sessionId];
        if (
          existing &&
          existing.totalTasks === summary.totalTasks &&
          existing.totalKpiTasks === summary.totalKpiTasks &&
          existing.nonKpiTasks === summary.nonKpiTasks &&
          existing.kpiFulfilled === summary.kpiFulfilled &&
          existing.kpiUnmet === summary.kpiUnmet &&
          existing.overdueKpiFulfilled === summary.overdueKpiFulfilled
        ) {
          return prev;
        }
        return { ...prev, [sessionId]: summary };
      });
    },
    [],
  );

  const handleEditTask = async (task: any) => {
    if (loadingTaskEditor.current) return;
    loadingTaskEditor.current = true;
    try {
      // A supervisor may have returned this task to draft since the list loaded.
      // Open using authoritative planning status, not the stale row snapshot.
      const { data } = await apolloClient.query({
        query: GET_CHECKINOUT_TASK,
        variables: { checkinoutTaskId: task.id },
        fetchPolicy: "network-only",
        errorPolicy: "none",
      });
      const freshTask = data?.checkinoutTask;
      if (!freshTask) throw new Error("The task could not be loaded. Please retry.");
      if (freshTask.submissionStatus === "PENDING_APPROVAL") {
        toast.error("This task is awaiting planning approval and cannot be edited yet.");
        return;
      }
      setAddAsMidWeekTask(false);
      setTargetSessionId(task.sessionId || null);
      setEditingTask({ ...mapTaskToFrontend(freshTask), sessionId: task.sessionId });
      setIsAddTaskOpen(true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load the task for editing.");
    } finally {
      loadingTaskEditor.current = false;
    }
  };
  const [filters, setFilters] = useState<FilterState>({
    objective: "",
    startDate: undefined,
    endDate: undefined,
    attachment: "all",
    checkoutStatus: [],
  });

  // Get current user from auth store (no redundant GET_ME API call)
  const currentUser = useAuthStore((state) => state.user);
  const hasSuperAdminAccess = hasCheckinSuperAdminAccess(currentUser?.role);
  const canAccessCorporateView =
    hasSuperAdminAccess || hasCorporateCheckinAccess(currentUser?.role);

  const [createMySession, { loading: creatingMySession }] = useMutation(
    CREATE_CHECKINOUT_SESSION,
  );

  // Get check-in sessions for current user (as employee)
  const {
    data: employeeData,
    loading: employeeLoading,
    refetch: refetchEmployeeSessions,
  } = useQuery(GET_CHECKINOUT_SESSIONS, {
    variables: {
      employeeUserId: currentUser?.employeeId,
      limit: 100,
      page: 1,
    },
    skip: !currentUser?.employeeId,
  });

  // Get check-in sessions where current user is supervisor
  const {
    data: supervisorData,
    loading: supervisorLoading,
    refetch: refetchSupervisorSessions,
  } = useQuery(GET_CHECKINOUT_SESSIONS, {
    variables: {
      supervisorUserId: currentUser?.employeeId,
      limit: CHECKIN_SUPERVISED_SESSIONS_LIMIT,
      page: 1,
    },
    skip: !currentUser?.employeeId,
  });

  // Super Admin / DCEO shared list: used for corporate check-in sessions (direct CEO reports).
  const {
    data: allSessionsData,
    loading: allSessionsLoading,
    refetch: refetchAllSessions,
  } = useQuery(GET_CHECKINOUT_SESSIONS, {
    // Corporate check-in screen: only sessions of direct CEO reports
    // (division/department screens use their own queries without this flag).
    variables: { limit: 200, page: 1, corporateOnly: true },
    skip: !canAccessCorporateView,
    fetchPolicy: "cache-first",
    nextFetchPolicy: "cache-first",
  });

  const employeeSessions = useMemo<CheckinoutSessionLike[]>(
    () => employeeData?.checkinoutSessions?.items || [],
    [employeeData],
  );
  const supervisedSessions = useMemo<CheckinoutSessionLike[]>(
    () => supervisorData?.checkinoutSessions?.items || [],
    [supervisorData],
  );
  const organizationSessions = useMemo<CheckinoutSessionLike[]>(
    () => getSuperAdminCheckinoutSessions(
      allSessionsData?.checkinoutSessions?.items || [],
      currentUser?.employeeId,
    ),
    [allSessionsData, currentUser?.employeeId],
  );
  const leadershipSessions = useMemo(
    () => getCorporateSupervisedSessions(organizationSessions).filter(
      (session) => session.employee?.employeeId !== currentUser?.employeeId,
    ),
    [organizationSessions, currentUser?.employeeId],
  );

  // Combine all relevant sessions for the list and selected detail view.
  const allSessions = useMemo(
    () =>
      deduplicateCheckinoutSessions([
        ...employeeSessions,
        ...supervisedSessions,
        ...(canAccessCorporateView ? organizationSessions : []),
      ]),
    [employeeSessions, canAccessCorporateView, organizationSessions, supervisedSessions],
  );

  // Anchor the opened session even when it falls outside list pagination
  // (e.g. calendar click into a week whose peers were outside the first page).
  const { data: selectedSessionData } = useQuery(GET_CHECKINOUT_SESSION, {
    variables: { checkinoutSessionId: selectedSessionId },
    skip: !selectedSessionId || view !== "detail",
    fetchPolicy: "cache-first",
    nextFetchPolicy: "cache-first",
  });

  const selectedSessionAnchor = useMemo(() => {
    if (!selectedSessionId) return null;
    return (
      allSessions.find(
        (session) => session.checkinoutSessionId === selectedSessionId,
      ) ||
      selectedSessionData?.checkinoutSession ||
      null
    );
  }, [allSessions, selectedSessionData, selectedSessionId]);

  const weekScope = useMemo(() => {
    const session = selectedSessionAnchor;
    if (!session) return null;
    const supervisorUserId = session.supervisor?.employeeId;
    const strategicPeriodId = session.strategicPeriod?.strategicPeriodId;
    const weekStartDate = session.weekStartDate?.slice(0, 10);
    const weekEndDate = session.weekEndDate?.slice(0, 10);
    if (!supervisorUserId || !strategicPeriodId || !weekStartDate || !weekEndDate) {
      return null;
    }
    return { supervisorUserId, strategicPeriodId, weekStartDate, weekEndDate };
  }, [selectedSessionAnchor]);

  // Opened-week participants: load by supervisor + period (production-compatible),
  // then filter to the selected week client-side. Avoids the cross-week list
  // pagination hole without requiring undeployed weekStartDate/weekEndDate args.
  const canLoadWeekParticipants = Boolean(
    view === "detail" &&
      weekScope &&
      currentUser?.employeeId &&
      (canAccessCorporateView ||
        weekScope.supervisorUserId === currentUser.employeeId),
  );

  const {
    data: weekSessionsData,
    refetch: refetchWeekSessions,
  } = useQuery(GET_CHECKINOUT_SESSIONS, {
    variables: buildWeekParticipantsQueryVariables(weekScope, canAccessCorporateView),
    skip: !canLoadWeekParticipants,
    fetchPolicy: "cache-and-network",
    nextFetchPolicy: "cache-first",
  });

  const weekParticipantSessions = useMemo<CheckinoutSessionLike[]>(() => {
    if (!weekScope) return [];
    return (weekSessionsData?.checkinoutSessions?.items || []).filter(
      (session: CheckinoutSessionLike) =>
        Boolean(session?.employee) &&
        session.weekStartDate?.slice(0, 10) === weekScope.weekStartDate &&
        session.weekEndDate?.slice(0, 10) === weekScope.weekEndDate,
    );
  }, [weekScope, weekSessionsData]);

  // Current session logic
  const currentSession = useMemo(() => {
    if (selectedSessionId) {
      return (
        weekParticipantSessions.find(
          (session) => session.checkinoutSessionId === selectedSessionId,
        ) ||
        selectedSessionAnchor ||
        null
      );
    }
    return employeeSessions[0] || supervisedSessions[0] || null;
  }, [
    employeeSessions,
    selectedSessionAnchor,
    selectedSessionId,
    supervisedSessions,
    weekParticipantSessions,
  ]);

  // isManagerMode: True ONLY if the current user is the supervisor of the current session
  // This determines whether to show team view or individual view
  const isManagerMode = useMemo(() => {
    if (!currentSession || !currentUser) return false;
    // A self-supervised session is still the employee's own detail view.
    return (
      currentSession.employee?.employeeId !== currentUser.employeeId &&
      (canAccessCorporateView ||
        currentSession.supervisor?.employeeId === currentUser.employeeId)
    );
  }, [currentSession, currentUser, canAccessCorporateView]);

  const [weekTaskTypeSummary, setWeekTaskTypeSummary] =
    useState<TaskTypeSummary | null>(null);

  // Helper to normalize dates for comparison (ignoring time components)
  const normalizeDate = (dateStr: string) => {
    if (!dateStr) return 0;
    const d = new Date(dateStr);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };

  // Find all team sessions for the same week as currentSession
  // IMPORTANT: Only show team view if the current user is the SUPERVISOR of the current session
  const teamSessions = useMemo(() => {
    if (!currentSession || !currentUser) return [];

    const isCurrentSessionSupervisor =
      currentSession.supervisor?.employeeId === currentUser.employeeId;

    if (isManagerMode && weekParticipantSessions.length > 0) {
      if (canAccessCorporateView) {
        return getCorporateSupervisedSessions(weekParticipantSessions).filter(
          (session) =>
            session.employee?.employeeId !== currentUser.employeeId,
        );
      }
      return weekParticipantSessions;
    }

    // Super admins, DCEO and SMEAL share corporate-supervised groups, not division team groups.
    if (canAccessCorporateView) {
      const selectedWeekKey = getCheckinoutSessionWeekKey(currentSession);
      return leadershipSessions.filter(
        (candidate) =>
          getCheckinoutSessionWeekKey(candidate) === selectedWeekKey,
      );
    }

    // If not the supervisor, only show own session (employee view)
    if (!isCurrentSessionSupervisor) {
      const myOwnSession = employeeSessions.find(
        (s: any) => s.checkinoutSessionId === currentSession.checkinoutSessionId
      );
      return myOwnSession ? [myOwnSession] : [];
    }

    // Fallback while the week-scoped query is still loading.
    const selectedWeekKey = getCheckinoutSessionWeekKey(currentSession);
    return supervisedSessions.filter(
      (session: any) =>
        getCheckinoutSessionWeekKey(session) === selectedWeekKey,
    );
  }, [
    supervisedSessions,
    employeeSessions,
    currentSession,
    currentUser,
    isManagerMode,
    canAccessCorporateView,
    leadershipSessions,
    weekParticipantSessions,
  ]);

  const teamSessionIdsKey = useMemo(
    () =>
      teamSessions
        .map((session) => session.checkinoutSessionId)
        .filter(Boolean)
        .sort()
        .join("|"),
    [teamSessions],
  );

  const loadWeekTaskTypeSummary = useCallback(async () => {
    if (!isManagerMode || !currentUser?.employeeId || !teamSessions.length) {
      setWeekTaskTypeSummary(null);
      return;
    }

    try {
      const results = await Promise.all(
        teamSessions.map((session) =>
          apolloClient.query({
            query: GET_CHECKINOUT_TASKS,
            variables: {
              sessionId: session.checkinoutSessionId,
              limit: 100,
              page: 1,
            },
            fetchPolicy: "network-only",
          }),
        ),
      );

      const visibleTasks = results.flatMap((result, index) => {
        const session = teamSessions[index];
        const items = result.data?.checkinoutTasks?.items || [];
        return items.filter(
          (task: { submissionStatus?: string | null }) =>
            session.employee?.employeeId === currentUser.employeeId ||
            isOfficialTaskStatus(task.submissionStatus),
        );
      });

      setWeekTaskTypeSummary(
        summarizeTaskTypes(
          visibleTasks.map(
            (task: {
              taskLinkType?: string | null;
              logbookStatus?: string | null;
            }) => ({
              taskType: task.taskLinkType,
              logbookStatus: task.logbookStatus,
            }),
          ),
        ),
      );
    } catch {
      // Keep the previous summary if a refresh fails; cards still load on expand.
    }
  }, [apolloClient, currentUser?.employeeId, isManagerMode, teamSessions]);

  useEffect(() => {
    void loadWeekTaskTypeSummary();
  }, [loadWeekTaskTypeSummary, teamSessionIdsKey]);

  const selectableSessionGroups = useMemo(
    () =>
      groupCheckinoutSessionsByWeek(
        isManagerMode
          ? canAccessCorporateView
            ? leadershipSessions
            : supervisedSessions
          : employeeSessions,
      ),
    [
      employeeSessions,
      isManagerMode,
      canAccessCorporateView,
      leadershipSessions,
      supervisedSessions,
    ],
  );

  useEffect(() => {
    const activeSessionIds = new Set(
      teamSessions.map((s: any) => s.checkinoutSessionId).filter(Boolean),
    );
    setTeamTaskSummaries((prev) => {
      const next: Record<string, TaskTypeSummary> = {};
      for (const [sessionId, summary] of Object.entries(prev)) {
        if (activeSessionIds.has(sessionId)) next[sessionId] = summary;
      }
      
      // Only update if there's an actual change
      const prevKeys = Object.keys(prev).sort();
      const nextKeys = Object.keys(next).sort();
      if (
        prevKeys.length === nextKeys.length &&
        prevKeys.every((key, i) => key === nextKeys[i])
      ) {
        return prev; // No change, return previous state to avoid re-render
      }
      
      return next;
    });
  }, [teamSessions]);

  // Get the manager's own session ID for this week to allow "Add My Task"
  const mySessionId = useMemo(() => {
    if (!currentSession || !currentUser || !employeeSessions.length)
      return null;

    const weekStart = normalizeDate(currentSession.weekStartDate);

    const mySession = employeeSessions.find(
      (s: any) => normalizeDate(s.weekStartDate) === weekStart,
    );

    return mySession?.checkinoutSessionId || null;
  }, [employeeSessions, currentSession, currentUser]);

  // Group tasks by session (employee)
  const [expandedSessions, setExpandedSessions] = useState<
    Record<string, boolean>
  >({});

  const toggleSession = (sessionId: string) => {
    setExpandedSessions((prev) => ({
      ...prev,
      [sessionId]: !prev[sessionId],
    }));
  };

  // Get current week's check-in data (legacy support for single view)
  const currentWeekData = useMemo(() => {
    if (!currentSession) return null;

    return {
      id: currentSession.checkinoutSessionId,
      createdAt: currentSession.weekStartDate,
      endDate: currentSession.weekEndDate,
      status: currentSession.overallStatus,
      tasks: [], // Tasks will be loaded separately
    };
  }, [currentSession]);

  // Fetch tasks for all team sessions
  // In a real app, we'd use a separate component for each card to fetch its own tasks
  // For now, let's keep it simple and fetch the selected one, plus provide a way to see others.

  // Actually, let's create a sub-component for the Employee Card to handle its own task fetching.

  // Update refetch to handle both
  const refetchAll = async () => {
    console.log("🔄 [CHECKIN PAGE] refetchAll() called - refetching sessions...");
    try {
      const employeeResult = await refetchEmployeeSessions();
      console.log("✅ [CHECKIN PAGE] Employee sessions refetched:", employeeResult.data?.checkinoutSessions?.items?.length || 0);
      
      const supervisorResult = await refetchSupervisorSessions();
      console.log("✅ [CHECKIN PAGE] Supervisor sessions refetched:", supervisorResult.data?.checkinoutSessions?.items?.length || 0);
      if (canAccessCorporateView) await refetchAllSessions();
      if (canLoadWeekParticipants) await refetchWeekSessions();
      if (isManagerMode) await loadWeekTaskTypeSummary();
    } catch (error) {
      console.error("❌ [CHECKIN PAGE] Error during refetchAll:", error);
    }
  };

  // Get tasks for the current session
  const {
    data: tasksData,
    loading: tasksLoading,
    refetch: refetchTasks,
  } = useQuery(GET_CHECKINOUT_TASKS, {
    variables: {
      sessionId: currentWeekData?.id,
      limit: 100,
      page: 1,
    },
    skip: !currentWeekData?.id || isManagerMode,
    fetchPolicy: "cache-and-network",
    nextFetchPolicy: "cache-first",
  });

  // Map tasks to frontend format
  const tasks = useMemo(() => {
    if (!tasksData?.checkinoutTasks?.items) return [];
    return tasksData.checkinoutTasks.items.map(mapTaskToFrontend);
  }, [tasksData]);

  // Update currentWeekData with tasks
  const currentWeekDataWithTasks = useMemo(() => {
    if (!currentWeekData) return null;
    return {
      ...currentWeekData,
      tasks,
    };
  }, [currentWeekData, tasks]);

  const {
    data: poolSummaryData,
    loading: poolSummaryLoading,
    refetch: refetchPoolSummary,
  } = useQuery(GET_TASK_POOL_SUMMARY, {
    variables: { sessionId: currentWeekData?.id },
    skip: !currentWeekData?.id || isManagerMode,
    fetchPolicy: "cache-and-network",
    nextFetchPolicy: "cache-first",
    onError: (error) => {
      toast.error(error.message || "Could not load the weekly task pool.");
    },
  });

  const handleSyncCheckin = async () => {
    await Promise.allSettled([
      refetchAll(),
      refetchTasks(),
      refetchPoolSummary(),
    ]);
  };

  const [submitWeeklyTasks, { loading: submittingWeeklyTasks }] = useMutation(
    SUBMIT_WEEKLY_TASKS,
    { errorPolicy: "none" },
  );
  const [submitTaskForApproval, { loading: submittingSingleTask }] = useMutation(
    SUBMIT_TASK_FOR_PLANNING_APPROVAL,
    {
      errorPolicy: "none",
      update: (cache, { data }) => {
        const task = data?.submitTaskForPlanningApproval;
        const taskSessionId = task?.session?.checkinoutSessionId;
        if (task && taskSessionId) upsertCheckinTask(cache, taskSessionId, task);
      },
    },
  );

  const poolSummary = poolSummaryData?.taskPoolSummary;
  const alreadySubmitted =
    !isManagerMode &&
    tasks.some((task: any) => Boolean(task.submissionBatchId));

  const sessionReadOnly =
    Boolean(currentSession?.isLocked) ||
    (currentSession ? isClosedCheckinoutSession(currentSession) : false);

  const maximumSubmissionCount =
    poolSummary?.maximumSubmissionCount ?? 10;
  const requiresKpiFulfilled = poolSummary?.requiresKpiFulfilled ?? true;
  const eligibleDraftTasks = useMemo(
    () =>
      tasks.filter(
        (task: any) =>
          task.submissionStatus === "DRAFT" && !Boolean(task.isMidWeekTask),
      ),
    [tasks],
  );
  const bulkDraftTaskIds = useMemo(
    () =>
      getBulkDraftTaskIds(
        eligibleDraftTasks,
        maximumSubmissionCount,
        requiresKpiFulfilled,
      ),
    [eligibleDraftTasks, maximumSubmissionCount, requiresKpiFulfilled],
  );
  const requiredCarryoverTaskIds = useMemo(
    () =>
      eligibleDraftTasks
        .filter((task: any) => (task.carryoverGeneration ?? 0) > 0)
        .map((task: any) => task.id),
    [eligibleDraftTasks],
  );

  const validSelectedTaskIds = useMemo(() => {
    if (alreadySubmitted) return new Set<string>();
    const draftIds = new Set(
      eligibleDraftTasks.map((task: any) => task.id),
    );
    const selected = new Set(
      [...selectedTaskIds].filter((taskId) => draftIds.has(taskId)),
    );
    requiredCarryoverTaskIds.forEach((taskId: string) => selected.add(taskId));
    return selected;
  }, [
    alreadySubmitted,
    eligibleDraftTasks,
    requiredCarryoverTaskIds,
    selectedTaskIds,
  ]);

  const allBulkDraftsSelected =
    bulkDraftTaskIds.length > 0 &&
    bulkDraftTaskIds.every((taskId) => validSelectedTaskIds.has(taskId));

  const selectedKpiFulfilledCount = useMemo(
    () =>
      tasks.filter(
        (task: any) =>
          validSelectedTaskIds.has(task.id) &&
          task.taskType === "KPI_FULFILLED",
      ).length,
    [tasks, validSelectedTaskIds],
  );
  const selectedNewKpiFulfilledCount = useMemo(
    () =>
      tasks.filter(
        (task: any) =>
          validSelectedTaskIds.has(task.id) &&
          task.taskType === "KPI_FULFILLED" &&
          (task.carryoverGeneration ?? 0) === 0,
      ).length,
    [tasks, validSelectedTaskIds],
  );
  const carriedOverKpiFulfilledCount = useMemo(
    () =>
      eligibleDraftTasks.filter(
        (task: any) =>
          task.taskType === "KPI_FULFILLED" &&
          (task.carryoverGeneration ?? 0) > 0,
      ).length,
    [eligibleDraftTasks],
  );

  const handleTaskSelectionChange = (taskId: string, selected: boolean) => {
    if (alreadySubmitted || sessionReadOnly) return;
    const task = tasks.find((candidate: any) => candidate.id === taskId);
    if (task?.submissionStatus !== "DRAFT" || task.isMidWeekTask) return;
    if (!selected && (task.carryoverGeneration ?? 0) > 0) {
      toast.error(
        "Carried-over tasks are required in this week's official submission.",
      );
      return;
    }

    setSelectedTaskIds((previous) => {
      const next = new Set(previous);
      if (selected) next.add(taskId);
      else next.delete(taskId);
      return next;
    });
  };

  const handleToggleAllDrafts = () => {
    if (alreadySubmitted || sessionReadOnly) return;
    setSelectedTaskIds(
      allBulkDraftsSelected ? new Set() : new Set(bulkDraftTaskIds),
    );
  };

  const handleWeeklySubmission = async () => {
    const sessionId = currentWeekData?.id;
    const minimum = poolSummary?.minimumSubmissionCount ?? 6;
    const maximum = poolSummary?.maximumSubmissionCount ?? 10;

    if (!sessionId) {
      toast.error("Could not determine the session to submit.");
      return;
    }
    if (
      alreadySubmitted ||
      sessionReadOnly ||
      !canSubmitWeeklyTasks(
        validSelectedTaskIds.size,
        selectedNewKpiFulfilledCount,
        minimum,
        maximum,
        requiresKpiFulfilled,
      )
    ) {
      toast.error(
        sessionReadOnly
          ? "This session is locked or closed and cannot be submitted."
          : requiresKpiFulfilled
            ? `Select between ${minimum} and ${maximum} draft tasks, including at least one KPI_FULFILLED task.`
            : `Select between ${minimum} and ${maximum} draft tasks.`,
      );
      return;
    }

    try {
      const result = await submitWeeklyTasks({
        variables: {
          sessionId,
          taskIds: [...validSelectedTaskIds],
        },
      });
      if (!result.data?.submitWeeklyTasks) {
        throw new Error("The server did not confirm the weekly submission.");
      }
      await Promise.all([
        refetchTasks(),
        refetchPoolSummary(),
        refetchEmployeeSessions(),
      ]);
      setSelectedTaskIds(new Set());
      const submittedCount =
        result.data.submitWeeklyTasks.submittedTaskCount;
      toast.success(
        `${submittedCount} weekly tasks sent for supervisor approval. They are pending and not yet official.`, 
      );
    } catch (error: any) {
      toast.error(error?.message || "Weekly task submission failed. Try again.");
    }
  };

  const handleSingleTaskSubmission = async (taskId: string) => {
    const task = tasks.find((candidate: any) => candidate.id === taskId);
    if (
      !task ||
      sessionReadOnly ||
      (task.submissionStatus !== "DRAFT" &&
        task.submissionStatus !== "PERSONAL_TODO")
    ) {
      return;
    }
    try {
      const result = await submitTaskForApproval({ variables: { taskId } });
      if (!result.data?.submitTaskForPlanningApproval) {
        throw new Error("The server did not confirm the planning submission.");
      }
      await Promise.all([refetchTasks(), refetchPoolSummary()]);
      toast.success(
        `Task submitted for planning approval (revision ${result.data.submitTaskForPlanningApproval.planningRevision}).`,
      );
    } catch (error: any) {
      toast.error(error?.message || "Could not submit task for planning approval.");
    }
  };

  // After the initial weekly batch (6–10), employees may add up to 3
  // additional tasks for approval via the midweek / individual-submit path.
  const canAddMidWeekTask = useMemo(() => {
    if (!currentWeekDataWithTasks || sessionReadOnly) return false;

    const midWeekCount =
      currentWeekDataWithTasks.tasks?.filter((task: any) => task.isMidWeekTask)
        .length || 0;
    if (midWeekCount >= 3) return false;

    // Once the weekly batch exists, allow additional tasks any day of the week.
    if (alreadySubmitted) return true;

    // Before the first batch, midweek creates are blocked by the API anyway.
    const createdDate = new Date(currentWeekDataWithTasks.createdAt);
    const today = new Date();
    const createdDay = createdDate.getDay();
    const currentDay = today.getDay();
    return currentDay !== createdDay && currentDay !== 6;
  }, [alreadySubmitted, currentWeekDataWithTasks, sessionReadOnly]);

  // Show the additional-task CTA after the first weekly submit, or on midweek days.
  const showMidWeekButton = useMemo(() => {
    if (!currentWeekDataWithTasks || sessionReadOnly) return false;
    if (alreadySubmitted) return true;

    const createdDate = new Date(currentWeekDataWithTasks.createdAt);
    const today = new Date();
    const createdDay = createdDate.getDay();
    const currentDay = today.getDay();
    return currentDay !== createdDay && currentDay !== 6;
  }, [alreadySubmitted, currentWeekDataWithTasks, sessionReadOnly]);

  // Calculate team-wide statistics for managers
  const teamStatistics = useMemo(() => {
    if (!isManagerMode || !teamSessions.length) return null;

    let completedSessions = 0;

    // Note: This only counts sessions, not individual tasks because tasks are loaded in cards
    // To get real task counts, we'd need to fetch all tasks for the week
    teamSessions.forEach((s: any) => {
      if (s.overallStatus === "COMPLETED") completedSessions++;
    });

    return {
      teamSize: teamSessions.length,
      completedSessions,
      completionRate: Math.round(
        (completedSessions / teamSessions.length) * 100,
      ),
    };
  }, [isManagerMode, teamSessions]);

  const statistics = useMemo(() => {
    if (isManagerMode) {
      return (
        weekTaskTypeSummary || {
          totalTasks: 0,
          totalKpiTasks: 0,
          nonKpiTasks: 0,
          kpiFulfilled: 0,
          kpiUnmet: 0,
          overdueKpiFulfilled: 0,
          kpiFulfilledPercentage: 0,
          kpiUnmetPercentage: 0,
        }
      );
    }
    return summarizeTaskTypes(currentWeekDataWithTasks?.tasks || []);
  }, [currentWeekDataWithTasks, isManagerMode, weekTaskTypeSummary]);

  // Force open the add task modal with a specific session ID
  const handleOpenAddTask = (sessionId: string | null) => {
    if (!sessionId) {
      toast.error("Could not determine the session for this task.");
      return;
    }
    setAddAsMidWeekTask(false);
    setTargetSessionId(sessionId);
    setIsAddTaskOpen(true);
  };

  const handleAddMyTaskClick = async () => {
    if (mySessionId) {
      handleOpenAddTask(mySessionId);
      return;
    }

    const employeeId = currentUser?.employeeId;
    const strategicPeriodId =
      currentSession?.strategicPeriod?.strategicPeriodId;
    const weekStartDate = currentSession?.weekStartDate;
    const weekEndDate = currentSession?.weekEndDate;

    if (!employeeId || !strategicPeriodId || !weekStartDate || !weekEndDate) {
      toast.error("Could not determine the session for this task.");
      return;
    }

    try {
      const weekStart = normalizeDate(weekStartDate);
      const preflight = await refetchEmployeeSessions();
      const preflightItems = preflight.data?.checkinoutSessions?.items || [];
      const existingSessionId =
        preflightItems.find(
          (s: any) => normalizeDate(s.weekStartDate) === weekStart,
        )?.checkinoutSessionId || null;

      if (existingSessionId) {
        handleOpenAddTask(existingSessionId);
        return;
      }

      await createMySession({
        variables: {
          input: {
            employeeUserId: employeeId,
            supervisorUserId: employeeId,
            strategicPeriodId,
            weekStartDate,
            weekEndDate,
            title: currentSession?.title || undefined,
          },
        },
      });

      const refreshed = await refetchEmployeeSessions();
      const refreshedItems = refreshed.data?.checkinoutSessions?.items || [];
      const createdSessionId =
        refreshedItems.find(
          (s: any) => normalizeDate(s.weekStartDate) === weekStart,
        )?.checkinoutSessionId || null;

      if (!createdSessionId) {
        toast.error("Could not determine the session for this task.");
        return;
      }

      handleOpenAddTask(createdSessionId);
    } catch (error: any) {
      const refreshed = await refetchEmployeeSessions();
      const refreshedItems = refreshed.data?.checkinoutSessions?.items || [];
      const weekStart = normalizeDate(weekStartDate);
      const existingSessionId =
        refreshedItems.find(
          (s: any) => normalizeDate(s.weekStartDate) === weekStart,
        )?.checkinoutSessionId || null;

      if (existingSessionId) {
        handleOpenAddTask(existingSessionId);
        return;
      }

      const message = error?.message || "Failed to create your session.";
      toast.error(message);
    }
  };

  const hasCheckins =
    currentWeekDataWithTasks && currentWeekDataWithTasks.tasks?.length > 0;
  const midWeekTaskCount =
    currentWeekDataWithTasks?.tasks?.filter((task: any) => task.isMidWeekTask)
      .length || 0;

  // Count active filters
  const activeFiltersCount = [
    filters.objective,
    filters.startDate,
    filters.endDate,
    filters.attachment !== "all",
    filters.checkoutStatus.length > 0,
  ].filter(Boolean).length;

  const handleApplyFilters = (newFilters: FilterState) => {
    setFilters(newFilters);
  };

  const handleSelectSession = (sessionId: string) => {
    const session = allSessions.find(
      (candidate) => candidate.checkinoutSessionId === sessionId,
    );
    const today = new Date();
    const todayKey = [
      today.getFullYear(),
      String(today.getMonth() + 1).padStart(2, "0"),
      String(today.getDate()).padStart(2, "0"),
    ].join("-");
    const isOtherEmployeesFutureDraft =
      session?.employee?.employeeId !== currentUser?.employeeId &&
      session?.overallStatus === "DRAFT" &&
      Boolean(session.weekStartDate && session.weekStartDate.slice(0, 10) > todayKey);

    if (isOtherEmployeesFutureDraft) {
      toast.info(
        "Future draft tasks are private to the employee until they are submitted.",
      );
      return;
    }

    setSelectedTaskIds(new Set());
    setSelectedSessionId(sessionId);
    setView("detail");
  };

  const handleBackToList = () => {
    setSelectedTaskIds(new Set());
    setView("list");
    setSelectedSessionId(null);
  };

  // Show session list view
  const isOffboarded = currentUser?.status === "DISABLED";

  if (view === "list") {
    return (
      <div className="h-full">
        {isOffboarded && (
          <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900 shadow-2xs dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
            <strong>Account Offboarded:</strong> Historical check-in sessions and completed tasks are preserved for your records. Check-in submissions and new task planning are closed.
          </div>
        )}
        <div className="flex justify-end mb-4">
          <SyncButton onSync={handleSyncCheckin} label="Sync" />
        </div>
        <ScheduleCalendar
          currentUser={currentUser}
          onSelectSession={handleSelectSession}
        />
        <SessionListView
          currentUser={currentUser}
          onCreateSession={() => setIsCreateSessionOpen(true)}
          onSelectSession={handleSelectSession}
        />

        {/* Create Session Dialog */}
        <CreateSessionDialog
          open={isCreateSessionOpen}
          onOpenChange={setIsCreateSessionOpen}
          currentUserId={currentUser?.employeeId ?? ""}
          onSuccess={() => {
            refetchAll();
          }}
        />
      </div>
    );
  }

  // Show session detail view (existing check-in page)
  return (
    <div className="h-full flex flex-col">
      {/* Header with Back Button and Session Selector */}
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
          <Button
            variant="ghost"
            size="sm"
            onClick={handleBackToList}
            className="w-fit gap-2"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Sessions
          </Button>

          {selectableSessionGroups.length > 1 && (
            <Select
              value={currentSession?.checkinoutSessionId || ""}
              onValueChange={(value) => {
                setSelectedTaskIds(new Set());
                setSelectedSessionId(value);
              }}
            >
              <SelectTrigger className="w-full sm:w-72">
                <SelectValue placeholder="Select week..." />
              </SelectTrigger>
              <SelectContent>
                {selectableSessionGroups.map((group) => {
                  const session = group.representativeSession;
                  return (
                    <SelectItem
                      key={group.key}
                      value={session.checkinoutSessionId}
                    >
                      {session.title || "Week of"}{" "}
                      {new Date(session.weekStartDate).toLocaleDateString()}
                      {isManagerMode &&
                        ` · ${group.participantSessions.length} people`}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          )}
        </div>

        <div className="flex items-center gap-2">
          <SyncButton onSync={handleSyncCheckin} label="Sync" />
          {isManagerMode && (
          <Button
            onClick={handleAddMyTaskClick}
            disabled={creatingMySession || sessionReadOnly}
            className="w-full gap-2 bg-[#3838EC] shadow-sm hover:bg-[#2d2dbd] sm:w-auto"
          >
            <PlusIcon className="h-4 w-4" />
            {creatingMySession ? "Preparing..." : "Add My Task"}
          </Button>
        )}
        </div>
      </div>

      {/* Original Header */}
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-2 text-xl font-bold text-gray-900 dark:text-white sm:gap-3 sm:text-2xl">
            <span>Check In/Out - Current Week(Active)</span>
            {isManagerMode && (
              <Badge className="gap-1 border-[#3838EC]/20 bg-[#3838EC]/10 text-[#3838EC]">
                <Users className="h-3 w-3" /> Team View
              </Badge>
            )}
          </h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {currentSession && (
              <>
                Week:{" "}
                {new Date(currentSession.weekStartDate).toLocaleDateString()} -{" "}
                {new Date(currentSession.weekEndDate).toLocaleDateString()}
              </>
            )}
          </p>
        </div>
        <div className="shrink-0 self-start">
          <TaskColorLegend />
        </div>
      </div>

      {employeeLoading || supervisorLoading || (canAccessCorporateView && allSessionsLoading) ? (
        <div className="flex-1 flex items-center justify-center">
          <div className="text-gray-500">Loading...</div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col">
          {/* Enhanced Statistics Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
            {/* Card 1: Total Tasks / Team Progress */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 p-6 shadow-sm hover:shadow-md transition-all duration-300 group">
              <div className="flex items-center justify-between mb-4">
                <div className="p-3 bg-blue-50 dark:bg-blue-900/20 rounded-xl group-hover:bg-[#3838EC] group-hover:text-white transition-colors duration-300">
                  <Target className="w-6 h-6 text-[#3838EC] group-hover:text-white" />
                </div>
                <Badge
                  variant="outline"
                  className="bg-blue-50/50 text-[#3838EC] border-blue-100"
                >
                  {isManagerMode ? "Team Overview" : "Personal"}
                </Badge>
              </div>
              <div>
                <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
                  {isManagerMode ? "Total Team Tasks" : "Total Tasks"}
                </p>
                <div className="flex items-baseline gap-2">
                  <h3 className="text-3xl font-bold text-gray-900 dark:text-white tracking-tight">
                    {statistics.totalTasks}
                  </h3>
                  <span className="text-sm font-semibold text-green-600 flex items-center gap-0.5">
                    <TrendingUp className="w-3.5 h-3.5" />
                    Live
                  </span>
                </div>
              </div>
              <div className="mt-4 pt-4 border-t border-gray-50 dark:border-gray-700/50 flex items-center justify-between text-xs text-gray-400">
                <span className="flex items-center gap-2">
                  <Calendar className="w-3.5 h-3.5" />
                  Current Sprint Activity
                </span>
                {isManagerMode && teamStatistics && (
                  <span className="font-bold text-[#3838EC]">
                    {teamStatistics.teamSize} Members
                  </span>
                )}
              </div>
            </div>

            {/* Card 2: KPI Met / Completion Rate */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 p-6 shadow-sm hover:shadow-md transition-all duration-300 group">
              <div className="flex items-center justify-between mb-4">
                <div className="p-3 bg-green-50 dark:bg-green-900/20 rounded-xl group-hover:bg-green-600 group-hover:text-white transition-colors duration-300">
                  <CheckCircle2 className="w-6 h-6 text-green-600 group-hover:text-white" />
                </div>
                <div className="flex flex-col items-end">
                  <span className="text-2xl font-bold text-green-600">
                    {statistics.kpiFulfilledPercentage}%
                  </span>
                </div>
              </div>
              <div>
                <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
                  KPIs Fulfilled
                </p>
                <div className="flex items-baseline gap-2">
                  <h3 className="text-3xl font-bold text-gray-900 dark:text-white tracking-tight">
                    {statistics.kpiFulfilled}
                  </h3>
                  <div className="flex-1 h-2 bg-gray-100 dark:bg-gray-700 rounded-full overflow-hidden max-w-[80px]">
                    <div
                      className="h-full bg-green-500 transition-all duration-500"
                      style={{ width: `${statistics.kpiFulfilledPercentage}%` }}
                    />
                  </div>
                </div>
              </div>
              <div className="mt-4 pt-4 border-t border-gray-50 dark:border-gray-700/50 flex items-center justify-between gap-2 text-xs text-gray-400 font-medium">
                <span>{statistics.totalKpiTasks} KPI Tasks</span>
                {statistics.overdueKpiFulfilled > 0 ? (
                  <span className="font-bold text-red-600">
                    {statistics.overdueKpiFulfilled} achievement issue{statistics.overdueKpiFulfilled === 1 ? "" : "s"} — action required
                  </span>
                ) : (
                  <span>{statistics.nonKpiTasks} Non-KPI Excluded</span>
                )}
              </div>
            </div>

            {/* Card 3: Remaining / In Progress */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 p-6 shadow-sm hover:shadow-md transition-all duration-300 group">
              <div className="flex items-center justify-between mb-4">
                <div className="p-3 bg-amber-50 dark:bg-amber-900/20 rounded-xl group-hover:bg-amber-500 group-hover:text-white transition-colors duration-300">
                  <AlertCircle className="w-6 h-6 text-amber-500 group-hover:text-white" />
                </div>
                <div className="flex flex-col items-end">
                  <span className="text-2xl font-bold text-amber-500">
                    {statistics.kpiUnmetPercentage}%
                  </span>
                </div>
              </div>
              <div>
                <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
                  KPIs Unmet
                </p>
                <div className="flex items-baseline gap-2">
                  <h3 className="text-3xl font-bold text-gray-900 dark:text-white tracking-tight">
                    {statistics.kpiUnmet}
                  </h3>
                  <div className="flex-1 h-2 bg-gray-100 dark:bg-gray-700 rounded-full overflow-hidden max-w-[80px]">
                    <div
                      className="h-full bg-amber-400 transition-all duration-500"
                      style={{ width: `${statistics.kpiUnmetPercentage}%` }}
                    />
                  </div>
                </div>
              </div>
              <div className="mt-4 pt-4 border-t border-gray-50 dark:border-gray-700/50 flex items-center justify-between text-xs text-gray-400">
                <span>Based on KPI task type</span>
                <span className="text-amber-500 font-bold">Action Required</span>
              </div>
            </div>
          </div>

          {!isManagerMode &&
            (currentWeekDataWithTasks?.tasks || []).some(
              (task: any) =>
                task.taskType === "KPI_FULFILLED" &&
                (task.isApprovalOverdue || Boolean(task.approvalEscalatedAt)),
            ) && (
              <div
                role="alert"
                className="mb-6 rounded-xl border border-red-300 bg-red-50 p-4 text-red-900 shadow-sm dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-100"
              >
                <div className="flex items-start gap-3">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="text-sm font-semibold">
                      Flagged KPI Fulfilled Tasks: Awaiting Immediate Manager
                      Approval for 2+ Weeks
                    </p>
                    <p className="text-xs text-red-800 dark:text-red-200">
                      The following KPI Fulfilled tasks remain{" "}
                      <strong>Done Pending</strong> for two weeks or longer
                      without immediate manager approval:
                    </p>
                    <ul className="list-disc space-y-1 pl-4 text-xs">
                      {(currentWeekDataWithTasks?.tasks || [])
                        .filter(
                          (task: any) =>
                            task.taskType === "KPI_FULFILLED" &&
                            (task.isApprovalOverdue ||
                              Boolean(task.approvalEscalatedAt)),
                        )
                        .map((flaggedTask: any) => (
                          <li key={flaggedTask.id}>
                            <span className="font-semibold">
                              {flaggedTask.task}
                            </span>
                            {flaggedTask.linkedKpiName
                              ? ` (${flaggedTask.linkedKpiName})`
                              : ""}
                            {flaggedTask.approvalEscalatedAt
                              ? ` — flagged ${new Date(
                                  flaggedTask.approvalEscalatedAt,
                                ).toLocaleDateString()}`
                              : ""}
                          </li>
                        ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}

          {!isManagerMode && (
            <WeeklySubmissionPanel
              summary={poolSummary}
              selectedCount={validSelectedTaskIds.size}
              selectedKpiFulfilledCount={selectedKpiFulfilledCount}
              selectedNewKpiFulfilledCount={selectedNewKpiFulfilledCount}
              carriedOverKpiFulfilledCount={carriedOverKpiFulfilledCount}
              draftTaskCount={eligibleDraftTasks.length}
              bulkSelectableCount={bulkDraftTaskIds.length}
              requiredCarryoverCount={requiredCarryoverTaskIds.length}
              allBulkDraftsSelected={allBulkDraftsSelected}
              alreadySubmitted={alreadySubmitted}
              sessionReadOnly={sessionReadOnly}
              loading={poolSummaryLoading}
              submitting={submittingWeeklyTasks}
              onToggleAllDrafts={handleToggleAllDrafts}
              onSubmit={handleWeeklySubmission}
            />
          )}

          {isManagerMode ? (
            <div className="flex-1 flex flex-col">
              {/* Team View Search and Filter */}
              <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative w-full sm:max-w-xs sm:flex-1">
                  <SearchIcon className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <Input
                    placeholder="Search name, major task..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="h-9 pl-10"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                  <Button
                    onClick={handleAddMyTaskClick}
                    disabled={creatingMySession || sessionReadOnly}
                    className="flex h-9 flex-1 items-center gap-2 rounded-lg bg-[#3838EC] px-4 text-white shadow-sm hover:bg-[#2d2dbd] sm:flex-none"
                  >
                    <PlusIcon className="h-4 w-4" />
                    {creatingMySession ? "Preparing..." : "Add My Task"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="relative h-9 gap-2"
                    onClick={() => setIsFilterOpen(true)}
                  >
                    <FilterIcon className="h-4 w-4" />
                    Filter
                    {activeFiltersCount > 0 && (
                      <Badge className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-[#3838EC] p-0 text-xs text-white">
                        {activeFiltersCount}
                      </Badge>
                    )}
                  </Button>
                </div>
              </div>

              {/* Employee Cards */}
              <div className="space-y-4">
                {teamSessions.map((session: any) => (
                  <EmployeeTaskCard
                    key={session.checkinoutSessionId}
                    session={session}
                    isExpanded={
                      expandedSessions[session.checkinoutSessionId] ??
                      session.employee?.employeeId === currentUser?.employeeId
                    }
                    onToggle={() => toggleSession(session.checkinoutSessionId)}
                    onEditTask={handleEditTask}
                    onAddTask={(sid: string) => handleOpenAddTask(sid)}
                    onTasksSummary={handleTasksSummary}
                    currentUser={currentUser}
                    searchQuery={searchQuery}
                    filters={filters}
                  />
                ))}
              </div>
            </div>
          ) : !hasCheckins ? (
            <div className="flex-1 flex flex-col items-center justify-center">
              {/* Empty State Illustration */}
              <div className="mb-8">
                <svg
                  width="300"
                  height="300"
                  viewBox="0 0 300 300"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="h-auto w-full max-w-[240px] opacity-80 sm:max-w-[300px]"
                >
                  <circle cx="150" cy="120" r="40" fill="#E0E7FF" />
                  <circle cx="140" cy="115" r="5" fill="#3838EC" />
                  <circle cx="160" cy="115" r="5" fill="#3838EC" />
                  <path
                    d="M140 130 Q150 135 160 130"
                    stroke="#3838EC"
                    strokeWidth="2"
                    fill="none"
                  />
                  <rect
                    x="120"
                    y="160"
                    width="60"
                    height="80"
                    rx="5"
                    fill="#5B5BF7"
                  />
                  <rect
                    x="110"
                    y="180"
                    width="20"
                    height="60"
                    rx="5"
                    fill="#5B5BF7"
                  />
                  <rect
                    x="170"
                    y="180"
                    width="20"
                    height="60"
                    rx="5"
                    fill="#5B5BF7"
                  />
                  <text x="100" y="100" fontSize="30" fill="#BDBDBD">
                    ?
                  </text>
                  <text x="190" y="100" fontSize="30" fill="#BDBDBD">
                    ?
                  </text>
                  <rect
                    x="50"
                    y="220"
                    width="30"
                    height="40"
                    rx="3"
                    fill="#4ADE80"
                  />
                  <ellipse cx="65" cy="210" rx="15" ry="20" fill="#22C55E" />
                  <rect
                    x="200"
                    y="200"
                    width="50"
                    height="30"
                    rx="3"
                    fill="#E5E7EB"
                  />
                  <rect
                    x="210"
                    y="190"
                    width="10"
                    height="15"
                    rx="2"
                    fill="#9CA3AF"
                  />
                </svg>
              </div>

              <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">
                It seems you don't have added any check in/out
              </h2>
              <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-4">
                tasks yet
              </h2>
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-8">
                Start adding tasks with the button below
              </p>

              <Button
                onClick={() => {
                  setAddAsMidWeekTask(false);
                  setTargetSessionId(
                    currentSession?.checkinoutSessionId || null,
                  );
                  setIsAddTaskOpen(true);
                }}
                disabled={sessionReadOnly}
                className="bg-[#3838EC] hover:bg-[#2d2dbd] text-white px-6 py-2 rounded-lg flex items-center gap-2 shadow-lg"
              >
                <PlusIcon className="w-4 h-4" />
                Add a Task
              </Button>
            </div>
          ) : (
            <div className="flex-1 flex flex-col">
              {/* Tasks Header with Search and Filter */}
              <div className="bg-white dark:bg-gray-800 rounded-t-lg border border-gray-200 dark:border-gray-700 p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
                      Tasks
                    </h2>
                    <span className="text-sm text-gray-500">
                      Session Overview
                    </span>
                  </div>

                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <div className="relative w-full sm:w-64">
                      <SearchIcon className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                      <Input
                        placeholder="Search name, major task..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="h-9 pl-10"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                    <Button
                      onClick={() => {
                        // After the first weekly batch, new approval tasks must
                        // be midweek drafts (max 3). Never create PERSONAL_TODO
                        // from this CTA — leftovers already show Submit.
                        if (alreadySubmitted && !canAddMidWeekTask) {
                          toast.error(
                            "You can add at most 3 additional tasks for approval this week.",
                          );
                          return;
                        }
                        setAddAsMidWeekTask(Boolean(alreadySubmitted));
                        setTargetSessionId(
                          currentSession?.checkinoutSessionId || null,
                        );
                        setIsAddTaskOpen(true);
                      }}
                      disabled={sessionReadOnly}
                      className="flex h-9 flex-1 items-center gap-2 rounded-lg bg-[#3838EC] px-4 text-white shadow-sm hover:bg-[#2d2dbd] sm:flex-none"
                    >
                      <PlusIcon className="h-4 w-4" />
                      Add a Task
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="relative h-9 gap-2"
                      onClick={() => setIsFilterOpen(true)}
                    >
                      <FilterIcon className="h-4 w-4" />
                      Filter
                      {activeFiltersCount > 0 && (
                        <Badge className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-[#3838EC] p-0 text-xs text-white">
                          {activeFiltersCount}
                        </Badge>
                      )}
                    </Button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Tasks Table */}
              <CheckInTable
                tasks={currentWeekDataWithTasks?.tasks || []}
                createdDate={
                  new Date(
                    currentWeekDataWithTasks?.createdAt ||
                      currentSession?.weekStartDate ||
                      new Date().toISOString(),
                  )
                }
                endDate={
                  currentSession?.weekEndDate
                    ? new Date(currentSession.weekEndDate)
                    : undefined
                }
                searchQuery={searchQuery}
                onRefetch={() => {
                  console.log("🔄 [CHECKIN PAGE] onRefetch triggered from CheckInTable");
                  console.log("🔄 [CHECKIN PAGE] Calling refetchAll and refetchTasks...");
                  refetchAll();
                  refetchTasks();
                  refetchPoolSummary();
                }}
                onEditTask={handleEditTask}
                filters={filters}
                isEditable={!sessionReadOnly}
                isSelectionEnabled={!alreadySubmitted && !sessionReadOnly}
                selectedTaskIds={validSelectedTaskIds}
                onSelectionChange={handleTaskSelectionChange}
                onSubmitForApproval={handleSingleTaskSubmission}
                submittingTaskForApproval={submittingSingleTask}
              />

              {/* Task Planning Approval Queue for Supervisors */}
              <TaskPlanningApprovalQueue
                sessionId={currentSession?.checkinoutSessionId || ""}
                canReview={Boolean(
                  currentUser?.employeeId &&
                  (canAccessCorporateView ||
                   currentUser?.role === "ADMIN" ||
                   (currentSession?.supervisor?.employeeId === currentUser?.employeeId))
                )}
                onReviewComplete={() => {
                  void loadWeekTaskTypeSummary();
                }}
              />

              {/* Additional tasks for approval (after initial weekly batch, max 3) */}
              {showMidWeekButton && (
                <div className="mt-4 flex flex-col items-center gap-2">
                  <Button
                    onClick={() => {
                      setAddAsMidWeekTask(true);
                      setTargetSessionId(
                        currentSession?.checkinoutSessionId || null,
                      );
                      setIsAddTaskOpen(true);
                    }}
                    disabled={!canAddMidWeekTask || sessionReadOnly}
                    className="bg-white dark:bg-gray-800 border-2 border-dashed border-[#3838EC] text-[#3838EC] hover:bg-[#ECECFF] dark:hover:bg-[#3838EC]/10 px-6 py-2 rounded-lg flex items-center gap-2"
                  >
                    <PlusIcon className="w-4 h-4" />
                    {alreadySubmitted
                      ? `Add additional task for approval (${midWeekTaskCount}/3)`
                      : `Add a Mid Week Task (${midWeekTaskCount}/3)`}
                  </Button>
                  {alreadySubmitted && (
                    <p className="max-w-md text-center text-xs text-gray-500 dark:text-gray-400">
                      After the first weekly batch of 6–10, you can send up to 3
                      more tasks. Use <span className="font-semibold">Submit</span>{" "}
                      on each draft row to send it for approval.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Add Task Dialog */}
      <AddTaskDialog
        key={`${targetSessionId || "none"}-${editingTask?.id || "new"}-${addAsMidWeekTask ? "midweek" : "standard"}`}
        open={isAddTaskOpen}
        onOpenChange={(open) => {
          console.log("🔔 [CHECKIN PAGE] AddTaskDialog open state changed:", open);
          setIsAddTaskOpen(open);
          if (!open) {
            setEditingTask(null);
            setTargetSessionId(null);
            setAddAsMidWeekTask(false);
          }
        }}
        onSuccess={() => {
          setIsAddTaskOpen(false);
          setEditingTask(null);
          setTargetSessionId(null);
          setAddAsMidWeekTask(false);
        }}
        sessionId={targetSessionId || undefined}
        editingTask={editingTask}
        session={allSessions.find((s: any) => s.checkinoutSessionId === targetSessionId)}
        initialIsMidWeek={addAsMidWeekTask}
      />

      {/* Filter Dialog */}
      <FilterDialog
        open={isFilterOpen}
        onOpenChange={setIsFilterOpen}
        onApplyFilters={handleApplyFilters}
        currentFilters={filters}
      />
    </div>
  );
}
