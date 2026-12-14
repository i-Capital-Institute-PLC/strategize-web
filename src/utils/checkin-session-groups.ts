export type CheckinoutSessionLike = {
  checkinoutSessionId: string;
  title?: string | null;
  weekStartDate: string;
  weekEndDate: string;
  overallStatus?: string | null;
  isLocked?: boolean | null;
  hasApprovedTasks?: boolean | null;
  scheduleWeekId?: string | null;
  employee?: {
    employeeId?: string | null;
    fullName?: string | null;
    role?: string | null;
  } | null;
  supervisor?: {
    employeeId?: string | null;
    fullName?: string | null;
    role?: string | null;
  } | null;
  strategicPeriod?: {
    strategicPeriodId?: string | null;
    name?: string | null;
  } | null;
};

export type CheckinoutSessionWeekGroup<T extends CheckinoutSessionLike> = {
  key: string;
  representativeSession: T;
  participantSessions: T[];
};

/**
 * Page size for supervisor-scoped check-in session lists so multi-week
 * generated schedules (e.g. 52 weeks x team size) are not truncated.
 */
export const CHECKIN_SUPERVISED_SESSIONS_LIMIT = 1000;

/**
 * Variables for loading every participant in an opened check-in week. Only
 * corporate-portal viewers (SUPER_ADMIN / SMEAL) restrict to corporate heads;
 * department/division managers must load all direct team sessions.
 */
export const buildWeekParticipantsQueryVariables = (
  weekScope: { supervisorUserId: string; strategicPeriodId: string } | null,
  hasSuperAdminAccess: boolean,
) => ({
  supervisorUserId: weekScope?.supervisorUserId,
  strategicPeriodId: weekScope?.strategicPeriodId,
  page: 1,
  limit: CHECKIN_SUPERVISED_SESSIONS_LIMIT,
  corporateOnly: hasSuperAdminAccess,
});

/**
 * Whether a user has Super Admin-level access to Check-In/Out controls,
 * schedules, week activation, rescheduling, locking, and planning review.
 */
export const hasCheckinSuperAdminAccess = (
  role?: string | null,
): boolean => role === "SUPER_ADMIN" || role === "SMEAL";

/**
 * Corporate check-in (unit heads directly under the CEO office) is created,
 * drafted and activated by the Deputy CEO and super admins. They use the
 * server-built corporate candidate list; the API enforces the same rule.
 */
export const hasCorporateCheckinAccess = (role?: string | null): boolean =>
  role === "DCEO" || role === "SUPER_ADMIN";

/**
 * Heuristic for a corporate week (includes division directors). The API is the
 * authority: it filters corporate schedules and enforces who may manage them.
 */
export const isCorporateScheduleWeek = (week: {
  sessions?: Array<{ employee?: { role?: string | null } | null }> | null;
}): boolean =>
  (week.sessions ?? []).some(
    (session) => String(session.employee?.role || "").toUpperCase() === "DIRECTOR",
  );

/**
 * Super Admin sees the full shared session list (all users), same as ADMIN.
 * Kept as a named helper so call sites stay explicit about the role path.
 */
export const getSuperAdminCheckinoutSessions = <
  T extends CheckinoutSessionLike,
>(
  sessions: T[],
  _viewerId?: string | null,
): T[] => sessions;

/**
 * "My Team" for super admin / Deputy CEO: only sessions they (or another
 * super admin / Deputy CEO) created and supervise. Division and department
 * level sessions, supervised by managers/directors, never belong here.
 */
export const getCorporateSupervisedSessions = <T extends CheckinoutSessionLike>(
  sessions: T[],
): T[] =>
  sessions.filter((session) =>
    ["SUPER_ADMIN", "DCEO"].includes(
      String(session.supervisor?.role || "").toUpperCase(),
    ),
  );

export const getLeadershipCheckinoutSessions = <
  T extends CheckinoutSessionLike,
>(
  sessions: T[],
): T[] => {
  const sessionsById = new Map<string, T>();
  for (const session of sessions) {
    if (
      session?.checkinoutSessionId &&
      ["MANAGER", "DIRECTOR"].includes(
        String(session.employee?.role || "").toUpperCase(),
      )
    ) {
      sessionsById.set(session.checkinoutSessionId, session);
    }
  }
  return Array.from(sessionsById.values());
};

export const getCheckinoutSessionWeekKey = (
  session: CheckinoutSessionLike,
): string =>
  [
    session.supervisor?.employeeId ?? "",
    session.scheduleWeekId ?? "standalone",
    session.strategicPeriod?.strategicPeriodId ?? "",
    session.weekStartDate,
    session.weekEndDate,
  ].join("|");

export const groupCheckinoutSessionsByWeek = <T extends CheckinoutSessionLike>(
  sessions: T[],
): CheckinoutSessionWeekGroup<T>[] => {
  const groups = new Map<string, CheckinoutSessionWeekGroup<T>>();

  for (const session of sessions) {
    if (!session?.checkinoutSessionId) continue;

    const key = getCheckinoutSessionWeekKey(session);
    const existing = groups.get(key);
    if (existing) {
      if (
        !existing.participantSessions.some(
          (participant) =>
            participant.checkinoutSessionId === session.checkinoutSessionId,
        )
      ) {
        existing.participantSessions.push(session);
      }
      continue;
    }

    groups.set(key, {
      key,
      representativeSession: session,
      participantSessions: [session],
    });
  }

  return Array.from(groups.values()).map((group) => ({
    ...group,
    participantSessions: [...group.participantSessions].sort((a, b) =>
      (a.employee?.fullName ?? "").localeCompare(b.employee?.fullName ?? ""),
    ),
  }));
};
