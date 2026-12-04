import { gql } from "@apollo/client";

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
        kpiId
        name
        status
        weight
        baseline
        targetValue
        unitType
        quarterlyAggregationMethod
        kpiMode
        managerRetentionPercent
        isSupervisoryMode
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
      parent {
        objectiveId
        title
        assigneeType
        assigneeId
        type
      }
    }
  }
`;
