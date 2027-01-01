"use client";
import Logo from "@/components/Logo";
import {
  canCeoAccessRoute,
  canDceoAccessRoute,
  canSmealManagerAccessRoute,
} from "@/lib/rbac/routePolicy";
import { isSmealManagerPortalSession } from "@/lib/auth-utils";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useUIStore } from "@/stores";
import { usePermissions } from "@/hooks/permissions/usePermissions";

import Image from "next/image";
import type { Permission } from "@/lib/rbac/permissions";
import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useAuthStore } from "@/stores";
import { usePendingApprovalsBadge } from "@/providers/PendingApprovalsProvider";
import { useFlaggedKpiCount } from "@/hooks/kpis/useFlaggedKpiCount";
import { usePendingTaskCollaborationCount } from "@/hooks/tasks/usePendingTaskCollaborationCount";
import {
  useEffectivePolicies,
  parseStringArrayPolicy,
} from "@/hooks/useEffectivePolicies";
import { useQuery } from "@apollo/client";
import {
  GET_EVIDENCE_APPROVAL_INBOX,
  GET_MY_EVIDENCE_APPROVER_AUTHORIZATION,
  IS_MATRIX_EVIDENCE_VERIFIER,
} from "@/lib/graphql/queries/logbook";

interface NavLink {
  label: string;
  href: string;
  icon: React.ReactNode;
  permission: Permission;
  /** Optional portal module policy key (`portal.visibleModules`) */
  moduleKey?: string;
  /** Optional dashboard widget policy key (`dashboard.visibleWidgets`) */
  widgetKey?: string;
  /** Shown only for division/department managers (not corporate admins) */
  managerOnly?: boolean;
  /** Shown only for specific roles */
  rolesOnly?: string[];
  /** Shown only to users explicitly authorized to review logbook evidence. */
  evidenceApproverOnly?: boolean;
  /** Shown only to employees granted the read-only Corporate Performance view. */
  corporatePerformanceOnly?: boolean;
}

interface NavCategory {
  label: string;
  icon: React.ReactNode;
  permission: Permission;
  links: NavLink[];
}

// Standalone links (not in categories)
const standaloneLinks: NavLink[] = [
  {
    label: "Corporate Performance",
    href: "/dashboard/corporate-performance",
    permission: "nav:dashboard",
    corporatePerformanceOnly: true,
    icon: (
      <svg width="16" height="16" viewBox="0 0 20 20" fill="none" className="text-current">
        <path d="M3 17V8l7-5 7 5v9" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M7 17v-5h2v5M11 17V9.5h2V17" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    label: "Dashboard",
    href: "/dashboard",
    permission: "nav:dashboard",
    icon: (
      <Image
        src="/images/dashboard/sidebar/dashboard.png"
        alt="dashboard"
        width={20}
        height={20}
        className="sidebar-icon-filter"
      />
    ),
  },
];

// Categorized navigation
const navCategories: NavCategory[] = [
  {
    label: "Strategy",
    icon: (
      <svg
        width="20"
        height="20"
        viewBox="0 0 20 20"
        fill="none"
        className="text-current"
      >
        <path
          d="M9 3L16 10L9 17"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M16 10H3"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
    permission: "nav:dashboard",
    links: [
      {
        label: "Strategic Plans",
        href: "/dashboard/strategic-plans",
        permission: "nav:dashboard",
        icon: (
          <svg
            width="16"
            height="16"
            viewBox="0 0 20 20"
            fill="none"
            className="text-current"
          >
            <path
              d="M9 3L16 10L9 17"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ),
      },
      {
        label: "Objectives",
        href: "/dashboard/objectives",
        permission: "nav:objectives",
        moduleKey: "objectives",
        icon: (
          <Image
            src="/images/dashboard/sidebar/objective.png"
            alt="objective"
            width={16}
            height={16}
            className="sidebar-icon-filter"
          />
        ),
      },
      {
        label: "Initiatives",
        href: "/dashboard/initiatives",
        permission: "nav:objectives",
        moduleKey: "initiatives",
        icon: (
          <svg
            width="16"
            height="16"
            viewBox="0 0 20 20"
            fill="none"
            className="text-current"
          >
            <path
              d="M10 2L10 18M10 2L6 6M10 2L14 6"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ),
      },
    ],
  },
  {
    label: "Organization",
    icon: (
      <svg
        width="20"
        height="20"
        viewBox="0 0 20 20"
        fill="none"
        className="text-current"
      >
        <path
          d="M3 6C3 4.89543 3.89543 4 5 4H15C16.1046 4 17 4.89543 17 6V14C17 15.1046 16.1046 16 15 16H5C3.89543 16 3 15.1046 3 14V6Z"
          stroke="currentColor"
          strokeWidth="1.5"
        />
      </svg>
    ),
    permission: "nav:dashboard",
    links: [
      {
        label: "Structure",
        href: "/dashboard/structure",
        permission: "nav:dashboard",
        icon: (
          <svg
            width="16"
            height="16"
            viewBox="0 0 20 20"
            fill="none"
            className="text-current"
          >
            <path
              d="M3 6C3 4.89543 3.89543 4 5 4H15C16.1046 4 17 4.89543 17 6V14C17 15.1046 16.1046 16 15 16H5C3.89543 16 3 15.1046 3 14V6Z"
              stroke="currentColor"
              strokeWidth="1.5"
            />
          </svg>
        ),
      },
      {
        label: "Divisions",
        href: "/dashboard/divisions",
        permission: "nav:divisions",
        icon: (
          <Image
            src="/images/dashboard/sidebar/divisions.png"
            alt="division"
            width={16}
            height={16}
            className="sidebar-icon-filter"
          />
        ),
      },
      {
        label: "Departments",
        href: "/dashboard/departments",
        permission: "nav:departments",
        icon: (
          <Image
            src="/images/dashboard/sidebar/departments.png"
            alt="department"
            width={16}
            height={16}
            className="sidebar-icon-filter"
          />
        ),
      },
      {
        label: "Units",
        href: "/dashboard/units",
        permission: "nav:departments",
        icon: (
          <svg
            width="16"
            height="16"
            viewBox="0 0 20 20"
            fill="none"
            className="text-current"
          >
            <path
              d="M3 4C3 3.44772 3.44772 3 4 3H8C8.55228 3 9 3.44772 9 4V8C9 8.55228 8.55228 9 8 9H4C3.44772 9 3 8.55228 3 8V4Z"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <path
              d="M11 4C11 3.44772 11.4477 3 12 3H16C16.5523 3 17 3.44772 17 4V8C17 8.55228 16.5523 9 16 9H12C11.4477 9 11 8.55228 11 8V4Z"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <path
              d="M7 12C7 11.4477 7.44772 11 8 11H12C12.5523 11 13 11.4477 13 12V16C13 16.5523 12.5523 17 12 17H8C7.44772 17 7 16.5523 7 16V12Z"
              stroke="currentColor"
              strokeWidth="1.5"
            />
          </svg>
        ),
      },
      {
        label: "Positions",
        href: "/dashboard/positions",
        permission: "nav:dashboard",
        rolesOnly: ["HR", "SUPER_ADMIN"],
        icon: (
          <svg
            width="16"
            height="16"
            viewBox="0 0 20 20"
            fill="none"
            className="text-current"
          >
            <rect
              x="3"
              y="4"
              width="14"
              height="12"
              rx="2"
              stroke="currentColor"
              strokeWidth="1.5"
            />
          </svg>
        ),
      },
    ],
  },
  {
    label: "People",
    icon: (
      <svg
        width="20"
        height="20"
        viewBox="0 0 20 20"
        fill="none"
        className="text-current"
      >
        <path
          d="M13 7C13 8.65685 11.6569 10 10 10C8.34315 10 7 8.65685 7 7C7 5.34315 8.34315 4 10 4C11.6569 4 13 5.34315 13 7Z"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <path
          d="M5 16C5 13.7909 6.79086 12 9 12H11C13.2091 12 15 13.7909 15 16"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    ),
    permission: "nav:employees",
    links: [
      {
        label: "Employees",
        href: "/dashboard/employees",
        permission: "nav:employees",
        icon: (
          <Image
            src="/images/dashboard/sidebar/employees.png"
            alt="employee"
            width={16}
            height={16}
            className="sidebar-icon-filter"
          />
        ),
      },
      {
        label: "Teams",
        href: "/dashboard/teams",
        permission: "nav:employees",
        rolesOnly: ["HR", "SUPER_ADMIN"],
        icon: (
          <svg
            width="16"
            height="16"
            viewBox="0 0 20 20"
            fill="none"
            className="text-current"
          >
            <path
              d="M13 7C13 8.65685 11.6569 10 10 10C8.34315 10 7 8.65685 7 7C7 5.34315 8.34315 4 10 4C11.6569 4 13 5.34315 13 7Z"
              stroke="currentColor"
              strokeWidth="1.5"
            />
          </svg>
        ),
      },
    ],
  },
  {
    label: "Performance",
    icon: (
      <svg
        width="20"
        height="20"
        viewBox="0 0 20 20"
        fill="none"
        className="text-current"
      >
        <path
          d="M10 2L12.5 7.5L18 8.5L14 12.5L15 18L10 15.5L5 18L6 12.5L2 8.5L7.5 7.5L10 2Z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>
    ),
    permission: "nav:dashboard",
    links: [
      {
        label: "Check-In/Out",
        href: "/dashboard/checkin",
        permission: "nav:checkin",
        moduleKey: "checkin",
        icon: (
          <svg
            width="16"
            height="16"
            viewBox="0 0 20 20"
            fill="none"
            className="text-current"
          >
            <path
              d="M10 2C5.58172 2 2 5.58172 2 10C2 14.4183 5.58172 18 10 18C14.4183 18 18 14.4183 18 10C18 5.58172 14.4183 2 10 2Z"
              stroke="currentColor"
              strokeWidth="1.5"
            />
          </svg>
        ),
      },
      {
        label: "Task Requests",
        href: "/dashboard/task-requests",
        permission: "nav:dashboard", // Changed from nav:checkin - everyone should see collaboration requests
        moduleKey: "checkin",
        icon: (
          <svg
            width="16"
            height="16"
            viewBox="0 0 20 20"
            fill="none"
            className="text-current"
          >
            <path
              d="M4 5H16M4 10H12M4 15H9"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <path
              d="M14 13L16 15L19 11"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ),
      },
      {
        label: "Task Completion",
        href: "/dashboard/task-completion",
        permission: "nav:checkin",
        widgetKey: "task_completion",
        icon: (
          <svg
            width="16"
            height="16"
            viewBox="0 0 20 20"
            fill="none"
            className="text-current"
          >
            <path
              d="M3 17V11M10 17V7M17 17V3"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        ),
      },
      {
        label: "Logbook",
        href: "/dashboard/logbook",
        permission: "nav:logbook",
        moduleKey: "logbook",
        icon: (
          <svg
            width="16"
            height="16"
            viewBox="0 0 20 20"
            fill="none"
            className="text-current"
          >
            <path
              d="M4 4C4 2.89543 4.89543 2 6 2H14C15.1046 2 16 2.89543 16 4V16C16 17.1046 15.1046 18 14 18H6C4.89543 18 4 17.1046 4 16V4Z"
              stroke="currentColor"
              strokeWidth="1.5"
            />
          </svg>
        ),
      },
      {
        label: "Evidence Requests",
        href: "/dashboard/evidence-requests",
        permission: "nav:dashboard",
        moduleKey: "logbook",
        evidenceApproverOnly: true,
        icon: (
          <svg width="16" height="16" viewBox="0 0 20 20" fill="none" className="text-current">
            <path d="M6 2.5H14A1.5 1.5 0 0115.5 4v12A1.5 1.5 0 0114 17.5H6A1.5 1.5 0 014.5 16V4A1.5 1.5 0 016 2.5Z" stroke="currentColor" strokeWidth="1.5" />
            <path d="M7 7h6M7 10h3M8 14l1.3 1.3L12.5 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ),
      },
      {
        label: "Evaluate",
        href: "/dashboard/evaluations",
        permission: "nav:dashboard",
        moduleKey: "evaluations",
        icon: (
          <svg
            width="16"
            height="16"
            viewBox="0 0 20 20"
            fill="none"
            className="text-current"
          >
            <path
              d="M10 2L12.5 7.5L18 8.5L14 12.5L15 18L10 15.5L5 18L6 12.5L2 8.5L7.5 7.5L10 2Z"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </svg>
        ),
      },
      {
        label: "KPI Scorecard",
        href: "/dashboard/kpi-scorecard",
        permission: "nav:dashboard",
        moduleKey: "kpis",
        icon: (
          <svg
            width="16"
            height="16"
            viewBox="0 0 20 20"
            fill="none"
            className="text-current"
          >
            <path
              d="M3 17V11M10 17V7M17 17V3"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ),
      },
      {
        label: "KPI Weight Achievement",
        href: "/dashboard/kpi-weight",
        permission: "nav:dashboard",
        moduleKey: "kpis",
        icon: (
          <svg
            width="16"
            height="16"
            viewBox="0 0 20 20"
            fill="none"
            className="text-current"
          >
            <path
              d="M10 3L12.5 7.5L18 8.5L14 12.5L15 18L10 15.5L5 18L6 12.5L2 8.5L7.5 7.5L10 2Z"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinejoin="round"
              fill="currentColor"
              fillOpacity="0.2"
            />
          </svg>
        ),
      },
      {
        label: "Performance",
        href: "/dashboard/performance",
        permission: "nav:reports",
        icon: (
          <svg
            width="16"
            height="16"
            viewBox="0 0 20 20"
            fill="none"
            className="text-current"
          >
            <path
              d="M3 17V11M10 17V7M17 17V3"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ),
      },
      {
        label: "Flagged KPIs",
        href: "/dashboard/flagged-kpis",
        permission: "nav:dashboard",
        moduleKey: "kpis",
        icon: (
          <svg
            width="16"
            height="16"
            viewBox="0 0 20 20"
            fill="none"
            className="text-current"
          >
            <path
              d="M10 2L12.5 7.5L18 8.5L14 12.5L15 18L10 15.5L5 18L6 12.5L2 8.5L7.5 7.5L10 2Z"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <circle cx="10" cy="10" r="2" fill="currentColor" />
          </svg>
        ),
      },
    ],
  },
  {
    label: "Reports",
    icon: (
      <svg
        width="20"
        height="20"
        viewBox="0 0 20 20"
        fill="none"
        className="text-current"
      >
        <path
          d="M4 4C4 2.89543 4.89543 2 6 2H14C15.1046 2 16 2.89543 16 4V16C16 17.1046 15.1046 18 14 18H6C4.89543 18 4 17.1046 4 16V4Z"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <path
          d="M7 6H13M7 10H13M7 14H10"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    ),
    permission: "nav:reports",
    links: [
      {
        label: "Quarterly Performance",
        href: "/dashboard/reports?tab=quarterly",
        permission: "nav:reports",
        moduleKey: "reports",
        icon: (
          <Image
            src="/images/dashboard/sidebar/reports.png"
            alt="quarterly performance"
            width={16}
            height={16}
            className="sidebar-icon-filter"
          />
        ),
      },
      {
        label: "Performance Reports",
        href: "/dashboard/reports?tab=performance",
        permission: "nav:reports",
        moduleKey: "reports",
        icon: (
          <Image
            src="/images/dashboard/sidebar/reports.png"
            alt="report"
            width={16}
            height={16}
            className="sidebar-icon-filter"
          />
        ),
      },
      {
        label: "Semi-Annual Report",
        href: "/dashboard/semi-annual-report",
        permission: "nav:reports",
        moduleKey: "reports",
        rolesOnly: ["SUPER_ADMIN", "HR", "SMEAL"],
        icon: (
          <svg
            width="16"
            height="16"
            viewBox="0 0 20 20"
            fill="none"
            className="text-current"
          >
            <path
              d="M4 4C4 2.89543 4.89543 2 6 2H14C15.1046 2 16 2.89543 16 4V16C16 17.1046 15.1046 18 14 18H6C4.89543 18 4 17.1046 4 16V4Z"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <path
              d="M7 6H13M7 10H10M7 14H13"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        ),
      },
      {
        label: "My Submissions",
        href: "/dashboard/reports?tab=submissions",
        permission: "nav:reports",
        moduleKey: "reports",
        icon: (
          <Image
            src="/images/dashboard/sidebar/approvals.png"
            alt="my submissions"
            width={16}
            height={16}
            className="sidebar-icon-filter"
          />
        ),
      },
      {
        label: "Approve Requests",
        href: "/dashboard/approvals",
        permission: "nav:approvals",
        moduleKey: "approvals",
        icon: (
          <Image
            src="/images/dashboard/sidebar/approvals.png"
            alt="approval"
            width={16}
            height={16}
            className="sidebar-icon-filter"
          />
        ),
      },
    ],
  },
  {
    label: "Administration",
    icon: (
      <Image
        src="/images/dashboard/sidebar/admin-panel.png"
        alt="admin"
        width={20}
        height={20}
        className="sidebar-icon-filter"
      />
    ),
    permission: "nav:admin",
    links: [
      {
        label: "Admin Panel",
        href: "/dashboard/admin",
        permission: "nav:admin",
        icon: (
          <Image
            src="/images/dashboard/sidebar/admin-panel.png"
            alt="admin"
            width={16}
            height={16}
            className="sidebar-icon-filter"
          />
        ),
      },
      {
        label: "KPI Formulas",
        href: "/dashboard/admin/kpi-formulas",
        permission: "kpis:create_corporate",
        icon: (
          <svg
            width="16"
            height="16"
            viewBox="0 0 20 20"
            fill="none"
            className="text-current"
          >
            <rect x="3" y="2.5" width="14" height="15" rx="2" stroke="currentColor" strokeWidth="1.5" />
            <path d="M6 6H14M6 10H8M10 10H12M14 10H14.01M6 14H8M10 14H12M14 14H14.01" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        ),
      },
      {
        label: "Evidence Approvers",
        href: "/dashboard/admin/evidence-approvers",
        permission: "nav:admin",
        rolesOnly: ["SUPER_ADMIN"],
        icon: (
          <svg width="16" height="16" viewBox="0 0 20 20" fill="none" className="text-current">
            <path d="M10 10a3 3 0 100-6 3 3 0 000 6ZM4 17a6 6 0 0112 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <path d="m13.5 12.5 1.2 1.2 2.3-2.7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ),
      },
      {
        label: "Semi-Annual Config",
        href: "/dashboard/semi-annual-config",
        permission: "kpis:create_corporate",
        icon: (
          <svg
            width="16"
            height="16"
            viewBox="0 0 20 20"
            fill="none"
            className="text-current"
          >
            <path
              d="M10 2L12.5 7.5L18 8.5L14 12.5L15 18L10 15.5L5 18L6 12.5L2 8.5L7.5 7.5L10 2Z"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <circle cx="10" cy="10" r="3" fill="currentColor" fillOpacity="0.2" />
          </svg>
        ),
      },
      {
        label: "System Logs",
        href: "/dashboard/admin/logs",
        permission: "nav:admin",
        icon: (
          <svg
            width="16"
            height="16"
            viewBox="0 0 20 20"
            fill="none"
            className="text-current"
          >
            <path
              d="M9 5H7C5.89543 5 5 5.89543 5 7V15C5 16.1046 5.89543 17 7 17H13C14.1046 17 15 16.1046 15 15V13"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ),
      },
      {
        label: "Settings",
        href: "/dashboard/settings",
        permission: "nav:settings",
        icon: (
          <Image
            src="/images/dashboard/sidebar/settings.png"
            alt="settings"
            width={16}
            height={16}
            className="sidebar-icon-filter"
          />
        ),
      },
    ],
  },
];

function CollapsibleCategory({
  category,
  open: sidebarOpen,
  onLinkClick,
  badgeCounts,
  pathname,
  currentSearch,
  can,
  userRole,
  isSmealManagerPortal,
  isEvidenceApprover,
  visibleModules,
  visibleWidgets,
  openSidebar,
}: {
  category: NavCategory;
  open: boolean;
  onLinkClick?: () => void;
  badgeCounts?: Record<string, number>;
  pathname: string;
  currentSearch: string;
  can: (permission: Permission) => boolean;
  userRole?: string;
  isSmealManagerPortal: boolean;
  isEvidenceApprover: boolean;
  visibleModules: Set<string> | null;
  visibleWidgets: Set<string> | null;
  openSidebar: () => void;
}) {
  const searchParams = new URLSearchParams(currentSearch);
  const isManagerRole = userRole === "DIRECTOR" || userRole === "MANAGER";

  // Filter links based on permissions & admin visibility policies
  const filteredLinks = category.links
    .filter((link) => {
      if (userRole === 'CEO' && !canCeoAccessRoute(link.href)) return false;
      if (userRole === 'DCEO' && !canDceoAccessRoute(link.href)) return false;
      if (isSmealManagerPortal && !canSmealManagerAccessRoute(link.href)) return false;
      if (!can(link.permission)) return false;
      if (link.moduleKey && visibleModules && !visibleModules.has(link.moduleKey)) return false;
      if (link.widgetKey && visibleWidgets && !visibleWidgets.has(link.widgetKey)) return false;
      if (link.managerOnly && !isManagerRole) return false;
      if (link.rolesOnly && !link.rolesOnly.includes(userRole || "")) return false;
      if (link.evidenceApproverOnly && !isEvidenceApprover && userRole !== "CEO" && userRole !== "DCEO") return false;
      return true;
    })
    .map((link) =>
      link.href === '/dashboard/approvals' && userRole === 'CEO'
        ? { ...link, label: 'Leadership Logbook Approvals' }
        :
      link.href === "/dashboard/approvals" &&
      (userRole === "ADMIN" || userRole === "SUPER_ADMIN")
        ? { ...link, label: "Approvals" }
        : link,
    );

  const isLinkActive = (linkHref: string) => {
    const url = new URL(linkHref, "http://localhost");
    const linkPath = url.pathname;
    const linkTab = url.searchParams.get("tab");

    if (linkPath === "/dashboard") return pathname === "/dashboard";
    if (linkPath === "/dashboard/admin") return pathname === "/dashboard/admin";

    const isPathMatch = pathname.startsWith(linkPath);
    if (!isPathMatch) return false;

    // If link has a tab requirement, check if it matches current searchParams
    if (linkTab) {
      return searchParams.get("tab") === linkTab;
    }

    return true;
  };

  const isCategoryActive = filteredLinks.some((link) =>
    isLinkActive(link.href),
  );

  const [isExpanded, setIsExpanded] = useState(isCategoryActive);
  const categoryExpanded = isExpanded || isCategoryActive;

  if (filteredLinks.length === 0) return null;

  const handleCategoryClick = () => {
    if (!sidebarOpen) {
      openSidebar();
      setIsExpanded(true);
    } else {
      setIsExpanded((expanded) => !expanded);
    }
  };

  return (
    <div className="w-full">
      <button
        onClick={handleCategoryClick}
        className={`
          w-full flex items-center rounded-lg font-medium transition-all duration-300 text-base hover:bg-[#F4F6FA] dark:hover:bg-gray-800
          ${isCategoryActive ? "text-indigo-600 bg-indigo-50 dark:bg-indigo-900/20" : "text-gray-600 dark:text-gray-400"}
          ${sidebarOpen ? "px-4 py-3" : "h-12 w-12 mx-auto justify-center"}
        `}
      >
        <span className={`${sidebarOpen ? "mr-3" : ""}`}>{category.icon}</span>
        {sidebarOpen && (
          <>
            <span className="flex-1 text-left">{category.label}</span>
            {categoryExpanded ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
          </>
        )}
      </button>

      {sidebarOpen && categoryExpanded && (
        <div className="mt-1 ml-4 pl-4 border-l border-gray-100 dark:border-gray-800 space-y-1">
          {filteredLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={onLinkClick}
              className={`
                flex items-center px-4 py-2 rounded-lg text-sm transition-all duration-300
                ${
                  isLinkActive(link.href)
                    ? "text-indigo-600 font-bold bg-indigo-50/50 dark:bg-indigo-900/10"
                    : "text-gray-500 hover:text-indigo-600 hover:bg-gray-50 dark:hover:bg-gray-800/50"
                }
              `}
            >
              <span className="mr-3">{link.icon}</span>
              <span className="flex-1">{link.label}</span>
              {badgeCounts?.[link.href] != null && badgeCounts[link.href] > 0 && (
                <span className="ml-auto inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-indigo-600 text-white text-[11px] font-bold leading-none">
                  {badgeCounts[link.href] > 99 ? "99+" : badgeCounts[link.href]}
                </span>
              )}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Sidebar({
  onLinkClick,
  forceExpanded = false,
}: {
  onLinkClick?: () => void;
  /** When true (mobile drawer), always show labels — ignore collapse state */
  forceExpanded?: boolean;
}) {
  const pathname = usePathname();
  const currentSearch = useSearchParams().toString();
  const storeSidebarOpen = useUIStore((state) => state.sidebarOpen);
  const sidebarOpen = forceExpanded || storeSidebarOpen;
  const openSidebar = useUIStore((state) => state.openSidebar);
  const { can } = usePermissions();
  const userRole = useAuthStore((state) => state.user?.role);
  const employeeId = useAuthStore((state) => state.user?.employeeId);
  const effectivePolicies = useEffectivePolicies(employeeId);
  const visibleModulesList = parseStringArrayPolicy(
    effectivePolicies,
    "portal.visibleModules",
  );
  const visibleWidgetsList = parseStringArrayPolicy(
    effectivePolicies,
    "dashboard.visibleWidgets",
  );
  const visibleModules = visibleModulesList ? new Set(visibleModulesList) : null;
  const visibleWidgets = visibleWidgetsList ? new Set(visibleWidgetsList) : null;
  const canViewCorporatePerformance = useAuthStore(
    (state) => state.user?.canViewCorporatePerformance === true,
  );
  const isSmealManagerPortal = isSmealManagerPortalSession();
  const { count: pendingApprovalsCount } = usePendingApprovalsBadge();
  const { count: flaggedKpiCount } = useFlaggedKpiCount({ skip: isSmealManagerPortal });
  const { pendingCount: pendingTaskRequestCount } =
    usePendingTaskCollaborationCount({ skip: !userRole || isSmealManagerPortal });
  const { data: evidenceAuthorizationData } = useQuery(
    GET_MY_EVIDENCE_APPROVER_AUTHORIZATION,
    { skip: !userRole, fetchPolicy: "cache-and-network" },
  );
  const { data: matrixVerifierData } = useQuery(IS_MATRIX_EVIDENCE_VERIFIER, {
    skip: !userRole,
    fetchPolicy: "cache-and-network",
  });
  const isEvidenceApprover =
    userRole === "CEO" ||
    userRole === "DCEO" ||
    Boolean(matrixVerifierData?.isMatrixEvidenceVerifier) ||
    Boolean(
      evidenceAuthorizationData?.myEvidenceApproverAuthorization?.isActive,
    );
  const { data: evidenceInboxData } = useQuery(GET_EVIDENCE_APPROVAL_INBOX, {
    variables: { page: 1, limit: 1, status: "PENDING" },
    skip: !isEvidenceApprover,
    fetchPolicy: "cache-and-network",
  });

  const badgeCounts: Record<string, number> = {
    "/dashboard/approvals": pendingApprovalsCount,
    "/dashboard/flagged-kpis": flaggedKpiCount,
    "/dashboard/task-requests": pendingTaskRequestCount,
    "/dashboard/evidence-requests":
      evidenceInboxData?.evidenceApprovalInbox?.meta?.totalItems || 0,
  };

  const isLinkActive = (href: string) => {
    if (href === "/dashboard") return pathname === "/dashboard";
    return pathname.startsWith(href);
  };

  return (
    <div
      className={`
        flex flex-col h-full bg-white dark:bg-gray-900 border-r border-gray-100 dark:border-gray-800 transition-all duration-300
        ${forceExpanded ? "w-full border-r-0" : sidebarOpen ? "w-64" : "w-20"}
      `}
    >
      <div className={`p-6 mb-2 ${!sidebarOpen && "flex justify-center"}`}>
        <Logo className={sidebarOpen ? "w-40" : "w-10"} />
      </div>

      <div className="flex-1 overflow-y-auto overflow-x-hidden custom-scrollbar px-3 space-y-1">
        {/* Standalone Links */}
        {standaloneLinks
          .filter((link) => can(link.permission))
          .filter(
            (link) => !link.corporatePerformanceOnly || canViewCorporatePerformance,
          )
          .map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={onLinkClick}
              className={`
                flex items-center rounded-lg font-medium transition-all duration-300 text-base
                ${
                  isLinkActive(link.href)
                    ? "text-indigo-600 bg-indigo-50 dark:bg-indigo-900/20"
                    : "text-gray-600 dark:text-gray-400 hover:bg-[#F4F6FA] dark:hover:bg-gray-800"
                }
                ${sidebarOpen ? "px-4 py-3" : "h-12 w-12 mx-auto justify-center mb-1"}
              `}
            >
              <span className={`${sidebarOpen ? "mr-3" : ""}`}>
                {link.icon}
              </span>
              {sidebarOpen && link.label}
            </Link>
          ))}

        {/* Categorized Links */}
        {navCategories.map((category) => (
          <CollapsibleCategory
            key={category.label}
            category={category}
            open={sidebarOpen}
            onLinkClick={onLinkClick}
            badgeCounts={badgeCounts}
            pathname={pathname}
            currentSearch={currentSearch}
            can={can}
            userRole={userRole}
            isSmealManagerPortal={isSmealManagerPortal}
            isEvidenceApprover={isEvidenceApprover}
            visibleModules={visibleModules}
            visibleWidgets={visibleWidgets}
            openSidebar={openSidebar}
          />
        ))}
      </div>

      {/* Powered by iCapital Africa */}
      <div className="p-4 mt-auto border-t border-gray-50 dark:border-gray-800">
        <div
          className={`flex items-center ${sidebarOpen ? "gap-2" : "justify-center"}`}
        >
          <p className="text-[10px] text-gray-400 font-medium whitespace-nowrap">
            {sidebarOpen ? "Powered by" : ""}{" "}
            <span className="text-indigo-600 font-bold">
              {sidebarOpen ? "iCapital Africa" : "iCA"}
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}
