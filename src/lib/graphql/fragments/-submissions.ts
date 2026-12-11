import { gql } from "@apollo/client";

const submissionReviewKpi = gql`
  fragment SubmissionReviewKpi on Kpi {
    kpiId
    name
    status
    assigneeType
    assigneeId
    weight
    baseline
    targetValue
    unitType
    quarterlyAggregationMethod
    kpiMode
    managerRetentionPercent
    isSupervisoryMode
    parent {
      kpiId
      name
      targetValue
      unitType
      quarterlyAggregationMethod
      kpiMode
      isSupervisoryMode
      managerRetentionPercent
    }
    targets {
      timeline
      target
      isApplicable
    }
    quarterPlans {
      kpiQuarterPlanId
      quarterNumber
      timeline
      originalTarget
      carryIn
      effectiveTarget
      status
      version
      isApplicable
    }
  }
`;

/**
 * Submissions fragment
 * Contains all common fields for submissions
 */
export const SubmissionsFragment = gql`
  fragment SubmissionsFragment on Submission {
    submissionId
    type
    level
    approvalDepartmentId
    unitApprovalApproverId
    status
    reason
    createdAt
    updatedAt
    submittedBy {
      employeeId
      fullName
      email
      managerId
      manager {
        employeeId
        role
      }
      departments {
        departmentId
        name
        head {
          employeeId
          role
        }
      }
    }
    actionedBy {
      employeeId
      fullName
      email
    }
    kpi {
      ...SubmissionReviewKpi
      objective {
        objectiveId
        title
        type
        status
        assigneeType
        assigneeId
        parent {
          objectiveId
          title
          assigneeType
          assigneeId
          type
        }
      }
    }
    objective {
      objectiveId
      title
      type
      status
      assigneeType
      assigneeId
      kpis {
        ...SubmissionReviewKpi
      }
      parent {
        objectiveId
        title
        assigneeType
        assigneeId
        type
      }
    }
  }
  ${submissionReviewKpi}
`;
