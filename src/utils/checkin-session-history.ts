import type { CheckinoutSessionLike } from "./checkin-session-groups";

const calendarDateValue = (value: string | Date): number | null => {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return Date.UTC(value.getFullYear(), value.getMonth(), value.getDate());
  }

  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return date.getTime();
};

export const isClosedCheckinoutSession = (
  session: Pick<CheckinoutSessionLike, "overallStatus">,
): boolean => session.overallStatus?.toUpperCase() === "CLOSED";

/**
 * Single display status for UI. Locked and Open must never appear together —
 * a soft-locked OPEN session shows as LOCKED.
 */
export const getEffectiveCheckinoutSessionStatus = (session: {
  overallStatus?: string | null;
  isLocked?: boolean | null;
}): string => {
  const status = String(session.overallStatus || "OPEN").toUpperCase();
  if (status === "CLOSED") return "CLOSED";
  if (session.isLocked) return "LOCKED";
  return status || "OPEN";
};

export const isExpiredCheckinoutSession = (
  session: Pick<CheckinoutSessionLike, "weekEndDate">,
  today: Date = new Date(),
): boolean => {
  const endDate = calendarDateValue(session.weekEndDate);
  const todayDate = calendarDateValue(today);
  return endDate !== null && todayDate !== null && todayDate > endDate;
};

export const isHistoricalCheckinoutSession = (
  session: Pick<CheckinoutSessionLike, "overallStatus" | "weekEndDate">,
  today: Date = new Date(),
): boolean =>
  isClosedCheckinoutSession(session) ||
  isExpiredCheckinoutSession(session, today);

export const deduplicateCheckinoutSessions = <T extends CheckinoutSessionLike>(
  sessions: T[],
): T[] => {
  const sessionsById = new Map<string, T>();
  for (const session of sessions) {
    if (session?.checkinoutSessionId) {
      sessionsById.set(session.checkinoutSessionId, session);
    }
  }
  return Array.from(sessionsById.values());
};

/**
 * Returns only the historical check-in/out sessions permitted in the History tab:
 * organization-wide history is limited to SUPER_ADMIN; all other roles see only
 * their own and directly supervised sessions.
 */
export const selectHistoricalScopedSessions = <
  T extends CheckinoutSessionLike,
>({
  isSuperAdmin,
  allSessions,
  teamSessions,
  ownSessions,
  today = new Date(),
}: {
  isSuperAdmin: boolean;
  allSessions: T[];
  teamSessions: T[];
  ownSessions: T[];
  today?: Date;
}): T[] => {
  const scopedSessions = isSuperAdmin
    ? [...allSessions, ...teamSessions, ...ownSessions]
    : [...teamSessions, ...ownSessions];
  return deduplicateCheckinoutSessions(scopedSessions).filter((session) =>
    isHistoricalCheckinoutSession(session, today),
  );
};
