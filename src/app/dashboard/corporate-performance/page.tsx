"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2 } from "lucide-react";
import { useAuthStore } from "@/stores";
import DashboardOverview from "@/components/dashboard/DashboardOverview";

/**
 * Read-only, organization-wide view (corporate, division, department and
 * personnel achievement, scorecards and KPIs) for employees granted
 * `canViewCorporatePerformance`. The API enforces the same grant.
 */
export default function CorporatePerformancePage() {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const isLoading = useAuthStore((state) => state.isLoading);
  const allowed = user?.canViewCorporatePerformance === true;

  useEffect(() => {
    if (!isLoading && user && !allowed) router.replace("/dashboard");
  }, [isLoading, user, allowed, router]);

  if (!allowed) return null;

  return (
    <div className="mx-auto max-w-[1600px] space-y-5">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-400">
          <Building2 className="h-5 w-5" />
        </span>
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-zinc-100">
            Corporate Performance
          </h1>
          <p className="text-xs text-slate-500 dark:text-zinc-400 sm:text-sm">
            Read-only view of corporate, division, department and personnel
            achievement, scorecards and KPIs.
          </p>
        </div>
        <nav className="ml-auto flex flex-wrap gap-2 text-sm">
          {[
            ["Detailed reports", "/dashboard/corporate-performance/reports"],
            ["KPI scorecards", "/dashboard/corporate-performance/kpi-scorecard"],
            ["Performance", "/dashboard/corporate-performance/performance"],
          ].map(([label, href]) => (
            <Link
              key={href}
              href={href}
              className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              {label}
            </Link>
          ))}
        </nav>
      </div>
      <DashboardOverview corporateView />
    </div>
  );
}
