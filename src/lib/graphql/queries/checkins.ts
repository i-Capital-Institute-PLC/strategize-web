import { gql } from "@apollo/client";

/**
 * Check-In/Out Queries
 * Matches backend schema exactly
 */

// Get paginated check-in sessions
export const GET_CHECKINOUT_SESSIONS = gql`
  query GetCheckinoutSessions(
    $employeeUserId: ID
    $limit: Int!
    $overallStatus: CheckinoutStatus
    $page: Int!
    $strategicPeriodId: ID
    $supervisorUserId: ID
    $corporateOnly: Boolean
  ) {
    checkinoutSessions(
      employeeUserId: $employeeUserId
      limit: $limit
      overallStatus: $overallStatus
      page: $page
      strategicPeriodId: $strategicPeriodId
      supervisorUserId: $supervisorUserId
      corporateOnly: $corporateOnly
    ) {
      items {
        checkinoutSessionId
        title
        weekStartDate
        weekEndDate
        overallStatus
        checkinSubmittedAt
        checkoutSubmittedAt
        overallRating
        supervisorComment
        supervisorReviewAt
        isLocked
        hasApprovedTasks
        scheduleWeekId
        createdAt
        updatedAt
        employee {
          employeeId
          fullName
          email
          title
          role
        }
        supervisor {
          employeeId
          role
          fullName
          email
          role
        }
        strategicPeriod {
          strategicPeriodId
          name
          startDate
          endDate
        }
      }
      meta {
        currentPage
        totalPages
        totalItems
        itemsPerPage
        itemCount
      }
    }
  }
`;

export const GET_SUPER_ADMIN_CHECKINOUT_SESSION_CANDIDATES = gql`
  query SuperAdminCheckinoutSessionCandidates {
    superAdminCheckinoutSessionCandidates {
      employeeId
      managerId
      fullName
      email
      title
      role
      status
      picture
      departments {
        departmentId
        name
        division {
          divisionId
          name
        }
      }
    }
  }
`;

export const GET_MANAGER_CHECKINOUT_SESSION_CANDIDATES = gql`
  query ManagerCheckinoutSessionCandidates {
    managerCheckinoutSessionCandidates {
      employeeId
      managerId
      fullName
      email
      title
      role
      status
      picture
      departments {
        departmentId
        name
        division {
          divisionId
          name
        }
      }
    }
  }
`;

export const GET_CHECKINOUT_SESSION_CONFLICTS = gql`
  query CheckinoutSessionConflicts(
    $employeeIds: [ID!]!
    $weekStartDate: String!
    $weekEndDate: String!
  ) {
    checkinoutSessionConflicts(
      employeeIds: $employeeIds
      weekStartDate: $weekStartDate
      weekEndDate: $weekEndDate
    ) {
      employeeId
      existingSessionId
      weekStartDate
      weekEndDate
      supervisorId
      supervisorName
    }
  }
`;

// Get single check-in session
export const GET_CHECKINOUT_SESSION = gql`
  query GetCheckinoutSession($checkinoutSessionId: ID!) {
    checkinoutSession(checkinoutSessionId: $checkinoutSessionId) {
      checkinoutSessionId
      weekStartDate
      weekEndDate
      overallStatus
      checkinSubmittedAt
      checkoutSubmittedAt
      overallRating
      supervisorComment
      supervisorReviewAt
      isLocked
      hasApprovedTasks
      scheduleWeekId
      createdAt
      updatedAt
      employee {
        employeeId
        fullName
        email
        title
      }
      supervisor {
        employeeId
        role
        fullName
        email
      }
      strategicPeriod {
        strategicPeriodId
        name
      }
    }
  }
`;

// Get tasks for a session
export const GET_CHECKINOUT_TASKS = gql`
  query GetCheckinoutTasks(
    $sessionId: ID
    $limit: Int!
    $page: Int!
    $taskStatus: TaskStatus
  ) {
    checkinoutTasks(
      sessionId: $sessionId
      limit: $limit
      page: $page
      taskStatus: $taskStatus
    ) {
      items {
        checkinoutTaskId
        taskTitle
        taskLinkType
        linkedKpiId
        linkedKpi {
          kpiId
          name
        }
        linkedInitiativeId
        linkedInitiative {
          initiativeId
          title
        }
        plannedDescription
        leadershipTaskTemplateId
        leadershipTemplateValues
        achievedDescription
        taskStatus
        evidenceUrl
        challenges
        nextSteps
        requiresApproval
        isMidWeekTask
        logbookStatus
        submissionStatus
        submittedAt
        planningRevision
        planningReviewHistory {
          planningReviewId
          revision
          decision
          rejectionReason
          isInitialWeeklySelection
          submittedAt
          reviewedAt
          submittedBy {
            employeeId
            fullName
          }
          reviewedBy {
            employeeId
            fullName
          }
        }
        submissionBatchId
        isCollaborativeTask
        collaborationRequestId
        taskStartDate
        taskEndDate
        approvedAt
        autoRejectedAt
        carryoverRootTaskId
        carryoverPredecessorTaskId
        carryoverGeneration
        isCarryoverOverdue
        carryoverEscalatedAt
        isApprovalOverdue
        approvalEscalatedAt
        createdAt
        updatedAt
        approvedBy {
          employeeId
          fullName
        }
        relatedTo {
          employeeId
          fullName
        }
        session {
          checkinoutSessionId
          weekStartDate
          weekEndDate
        }
      }
      meta {
        currentPage
        totalPages
        totalItems
        itemsPerPage
        itemCount
      }
    }
  }
`;

// Get single task
export const GET_CHECKINOUT_TASK = gql`
  query GetCheckinoutTask($checkinoutTaskId: ID!) {
    checkinoutTask(checkinoutTaskId: $checkinoutTaskId) {
      checkinoutTaskId
      taskTitle
      taskLinkType
      linkedKpiId
      linkedKpi {
        kpiId
        name
      }
      linkedInitiativeId
      linkedInitiative {
        initiativeId
        title
      }
      plannedDescription
      leadershipTaskTemplateId
      leadershipTemplateValues
      achievedDescription
      taskStatus
      evidenceUrl
      challenges
      nextSteps
      requiresApproval
      isMidWeekTask
      logbookStatus
      submissionStatus
      submittedAt
      planningRevision
      planningReviewHistory {
        planningReviewId
        revision
        decision
        rejectionReason
        isInitialWeeklySelection
        submittedAt
        reviewedAt
        submittedBy {
          employeeId
          fullName
        }
        reviewedBy {
          employeeId
          fullName
        }
      }
      submissionBatchId
      isCollaborativeTask
      collaborationRequestId
      taskStartDate
      taskEndDate
      approvedAt
      autoRejectedAt
      carryoverRootTaskId
      carryoverPredecessorTaskId
      carryoverGeneration
      isCarryoverOverdue
      carryoverEscalatedAt
      isApprovalOverdue
      approvalEscalatedAt
      createdAt
      updatedAt
      approvedBy {
        employeeId
        fullName
      }
      relatedTo {
        employeeId
        fullName
      }
    }
  }
`;

export const GET_PENDING_TASK_PLANNING_APPROVALS = gql`
  query PendingTaskPlanningApprovals($sessionId: ID) {
    pendingTaskPlanningApprovals(sessionId: $sessionId) {
      checkinoutTaskId
      taskTitle
      taskLinkType
      plannedDescription
      leadershipTaskTemplateId
      leadershipTemplateValues
      taskStatus
      submissionStatus
      createdAt
      submittedAt
      planningRevision
      isMidWeekTask
      taskStartDate
      taskEndDate
      linkedKpiId
      linkedKpi {
        kpiId
        name
      }
      linkedInitiativeId
      linkedInitiative {
        initiativeId
        title
      }
      carryoverRootTaskId
      carryoverPredecessorTaskId
      carryoverGeneration
      isCarryoverOverdue
      carryoverEscalatedAt
      isApprovalOverdue
      approvalEscalatedAt
      relatedTo {
        employeeId
        fullName
      }
      session {
        checkinoutSessionId
        weekStartDate
        weekEndDate
        employee {
          employeeId
          fullName
        }
      }
      planningReviewHistory {
        planningReviewId
        revision
        decision
        rejectionReason
        isInitialWeeklySelection
        submittedAt
        reviewedAt
        submittedBy {
          employeeId
          fullName
        }
        reviewedBy {
          employeeId
          fullName
        }
      }
    }
  }
`;

export const GET_TASK_PLANNING_REVIEW_HISTORY = gql`
  query TaskPlanningReviewHistory($taskId: ID!) {
    taskPlanningReviewHistory(taskId: $taskId) {
      planningReviewId
      taskId
      revision
      decision
      rejectionReason
      isInitialWeeklySelection
      submittedAt
      reviewedAt
      createdAt
      submittedBy {
        employeeId
        fullName
      }
      reviewedBy {
        employeeId
        fullName
      }
    }
  }
`;

export const GET_TASK_POOL_SUMMARY = gql`
  query TaskPoolSummary($sessionId: ID!) {
    taskPoolSummary(sessionId: $sessionId) {
      sessionId
      draftCount
      submittedCount
      pendingApprovalCount
      approvedCount
      approvedInitialCount
      initialWeeklyApprovalCompliant
      personalTodoCount
      activeCount
      remainingCapacity
      minimumSubmissionCount
      maximumSubmissionCount
      maximumActiveTaskCount
      requiresKpiFulfilled
    }
  }
`;

export const GET_CHECKINOUT_WEEK_TASK_TYPE_SUMMARY = gql`
  query CheckinoutWeekTaskTypeSummary(
    $supervisorUserId: ID!
    $strategicPeriodId: ID!
    $weekStartDate: String!
    $weekEndDate: String!
  ) {
    checkinoutWeekTaskTypeSummary(
      supervisorUserId: $supervisorUserId
      strategicPeriodId: $strategicPeriodId
      weekStartDate: $weekStartDate
      weekEndDate: $weekEndDate
    ) {
      totalTasks
      totalKpiTasks
      nonKpiTasks
      kpiFulfilled
      kpiUnmet
      overdueKpiFulfilled
      kpiFulfilledPercentage
      kpiUnmetPercentage
    }
  }
`;
