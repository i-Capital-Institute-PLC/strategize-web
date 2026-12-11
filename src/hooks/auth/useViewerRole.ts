"use client";

import { usePathname } from "next/navigation";
import { useAuthStore } from "@/stores/authStore";

export const CORPORATE_PERFORMANCE_PATH = "/dashboard/corporate-performance";

/** True on the Corporate Performance pages for an employee granted that view. */
export function isCorporateViewPath(
  pathname: string | null | undefined,
  granted: boolean | undefined,
): boolean {
  return (
    granted === true &&
    !!pathname &&
    (pathname === CORPORATE_PERFORMANCE_PATH ||
      pathname.startsWith(`${CORPORATE_PERFORMANCE_PATH}/`))
  );
}

/**
 * The role the read-only report screens should render for. A granted employee
 * is shown the super-admin (organization-wide) view only on the Corporate
 * Performance pages; the API still authorizes by the real account.
 */
export function useViewerRole(): string | undefined {
  const pathname = usePathname();
  const user = useAuthStore((state) => state.user);
  return isCorporateViewPath(pathname, user?.canViewCorporatePerformance)
    ? "SUPER_ADMIN"
    : user?.role;
}

/** Base path for report links: stays inside the corporate section when in it. */
export function useReportsPath(): string {
  const pathname = usePathname();
  const user = useAuthStore((state) => state.user);
  return isCorporateViewPath(pathname, user?.canViewCorporatePerformance)
    ? `${CORPORATE_PERFORMANCE_PATH}/reports`
    : "/dashboard/reports";
}
