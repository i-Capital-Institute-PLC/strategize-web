/**
 * Submission Types
 * Centralized type definitions for submission-related functionality
 */

import type {
  Kpi,
  KpiQuarterPlan,
  KpiTarget,
  KpiQuarterlyAggregationMethod,
  KpiUnitType,
  SubmissionStatus,
} from "@/types/graphql";

export type SubmissionLevel = "DEPARTMENT" | "DIVISION" | "UNIT" | "PERSONNEL";
export type SubmissionType = "OBJECTIVE" | "KPI";
export type ApproverRole = "CORPORATE" | "DIVISION" | "DEPARTMENT";
/** Inbound = approve items from below; outbound = track what you submitted upward */
export type SubmissionListMode = "inbound" | "outbound";
export type AssigneeType = "DIVISION" | "DEPARTMENT" | "UNIT" | "PERSONNEL";

export interface SubmissionAssignee {
  assigneeId?: string;
  assigneeType?: AssigneeType;
}

export interface SubmissionKpi extends SubmissionAssignee {
  kpiId: string;
  name?: string;
  status?: string;
  weight?: number;
  baseline?: number;
  targetValue?: number | string;
  unitType?: KpiUnitType;
  quarterlyAggregationMethod?: KpiQuarterlyAggregationMethod;
  kpiMode?: string;
  managerRetentionPercent?: number | null;
  isSupervisoryMode?: boolean | null;
  targets?: KpiTarget[];
  parent?: (Pick<Kpi, "kpiId" | "name"> & Partial<Pick<Kpi,
    "targetValue" | "unitType" | "quarterlyAggregationMethod" | "kpiMode" |
    "isSupervisoryMode" | "managerRetentionPercent">>) | null;
  quarterPlans?: KpiQuarterPlan[];
  objective?: SubmissionObjective | null;
}

export interface SubmissionObjective extends SubmissionAssignee {
  objectiveId: string;
  title?: string;
  name?: string;
  type?: string;
  status?: string;
  parent?: {
    objectiveId: string;
    title?: string;
    name?: string;
    type?: string;
    assigneeId?: string;
    assigneeType?: string;
  } | null;
  kpis?: Array<SubmissionKpi>;
}

export interface MinimalSubmission {
  submissionId: string;
  type: SubmissionType;
  level: SubmissionLevel;
  status: SubmissionStatus;
  approvalDepartmentId?: string | null;
  unitApprovalApproverId?: string | null;
  reason?: string;
  submittedBy: {
    employeeId?: string;
    fullName: string;
    managerId?: string | null;
    manager?: { employeeId?: string; role?: string } | null;
    departments?: Array<{
      departmentId: string;
      name: string;
      head?: { employeeId?: string; role?: string } | null;
    }>;
  };
  objective?: SubmissionObjective | null;
  kpi?: SubmissionKpi | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface GroupedSubmission extends MinimalSubmission {
  associatedKpiSubmissions: MinimalSubmission[];
  kpiSubmissionCount: number;
}

export interface SubmissionApprovalsOptions {
  page?: number;
  limit?: number;
  approverRole: ApproverRole;
  status?: SubmissionStatus;
  listMode?: SubmissionListMode;
  submitterEmployeeId?: string;
}

export interface SubmissionMeta {
  currentPage: number;
  itemCount: number;
  itemsPerPage: number;
  totalItems: number;
  totalPages: number;
}
