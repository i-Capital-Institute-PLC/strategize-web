import { gql } from "@apollo/client";

/**
 * Logbook Queries
 * Matches backend schema exactly
 */

const LOGBOOK_FORMULA_CONTEXT_FIELDS = gql`
  fragment LogbookFormulaContextFields on KpiFormulaDefinition {
    id
    organizationId
    kpiId
    calculationType
    expressionTerms {
      id
      position
      side
      operator
      sourceType
      metricDefinitionId
      metricDefinition {
        id
        organizationId
        code
        name
        description
        unitType
        measurementUnit
        temporalRollupMethod
        isActive
        createdAt
        updatedAt
      }
      sourceKpiId
      sourceKpi {
        kpiId
        name
        description
        unitType
        measurementUnit
        isActive
      }
      constantValueExact
      factorExact
    }
    components {
      id
      organizationId
      formulaDefinitionId
      position
      sourceType
      metricDefinitionId
      metricDefinition {
        id
        organizationId
        code
        name
        description
        unitType
        measurementUnit
        temporalRollupMethod
        isActive
        createdAt
        updatedAt
      }
      sourceKpiId
      sourceKpi {
        kpiId
        name
        description
        unitType
        measurementUnit
        isActive
      }
      weight
      createdAt
    }
    numeratorSourceType
    numeratorMetricDefinitionId
    numeratorMetricDefinition {
      id
      organizationId
      code
      name
      description
      unitType
      measurementUnit
      temporalRollupMethod
      isActive
      createdAt
      updatedAt
    }
    numeratorKpiId
    numeratorKpi {
      kpiId
      name
      description
      unitType
      measurementUnit
      isActive
    }
    denominatorSourceType
    denominatorMetricDefinitionId
    denominatorMetricDefinition {
      id
      organizationId
      code
      name
      description
      unitType
      measurementUnit
      temporalRollupMethod
      isActive
      createdAt
      updatedAt
    }
    denominatorKpiId
    denominatorKpi {
      kpiId
      name
      description
      unitType
      measurementUnit
      isActive
    }
    multiplier
    temporalRollupMethod
    zeroDenominatorPolicy
    resultDirection
    status
    version
    effectiveFrom
    effectiveTo
    createdById
    approvedById
    approvedAt
    createdAt
    updatedAt
  }
`;

export const GET_LOGBOOK_FORMULA_FOR_CONTEXT = gql`
  ${LOGBOOK_FORMULA_CONTEXT_FIELDS}
  query GetLogbookFormulaForContext(
    $organizationId: ID!
    $kpiId: ID!
    $entryDate: String!
    $strategicPeriodId: ID
  ) {
    logbookFormulaForContext(
      organizationId: $organizationId
      kpiId: $kpiId
      entryDate: $entryDate
      strategicPeriodId: $strategicPeriodId
    ) {
      ...LogbookFormulaContextFields
    }
  }
`;

export const GET_KPI_RESULT_ENTRY_CONTEXT = gql`
  query GetKpiResultEntryContext($kpiId: ID!, $entryDate: String!, $strategicPeriodId: ID) {
    kpiResultEntryContext(kpiId: $kpiId, entryDate: $entryDate, strategicPeriodId: $strategicPeriodId) {
      quarterPlanId
      quarterNumber
      actualBasisSource
      numeratorLabel
      denominatorLabel
      basisUnitType
      approvedBasisExact
      linkedBasisKpiId
      linkedBasisKpiName
      linkedActualBasisExact
      resolvedBasisExact
      basisAvailable
      message
      isRetiredForQuarter
      lockedFormulaDenominatorMetricId
      lockedFormulaDenominatorExact
    }
  }
`;

// Get paginated logbook entries
export const GET_LOGBOOK_ENTRIES = gql`
  query GetLogbookEntries(
    $entryStatus: LogbookEntryStatus
    $limit: Int!
    $ownerUserId: ID
    $strategicPeriodId: ID
    $divisionId: ID
    $departmentId: ID
    $unitId: ID
    $page: Int!
    $approverUserId: ID
  ) {
    logbookEntries(
      entryStatus: $entryStatus
      limit: $limit
      ownerUserId: $ownerUserId
      strategicPeriodId: $strategicPeriodId
      divisionId: $divisionId
      departmentId: $departmentId
      unitId: $unitId
      page: $page
      approverUserId: $approverUserId
    ) {
      items {
        logbookEntryId
        entryDate
        activityDescription
        entryStatus
        linkedKpiId
        linkedKpi {
          kpiId
          name
          targetValue
          unitType
          measurementUnit
          calculationType
          kpiMode
          isSupervisoryMode
          managerRetentionPercent
          zeroDenominatorPolicy
          calculationBasisSource
          actualBasisSource
          directBasisValue
          numeratorLabel
          denominatorLabel
          basisUnitType
        }
        quarterPlan {
          kpiQuarterPlanId
          quarterNumber
          timeline
          status
        }
        metricObservations {
          id
          metricDefinitionId
          value
          observedAt
          metricDefinition {
            id
            code
            name
            unitType
            measurementUnit
            temporalRollupMethod
          }
        }
        kpiTargetValue
        kpiAchievedValue
        kpiActualDenominator
        kpiResultInputMode
        kpiActualNumeratorExact
        kpiActualRateExact
        kpiActualBasisExact
        kpiCompletionPercent
        contributionUnit
        evidenceUrl
        evidenceItems {
          type
          value
          name
          mimeType
          size
        }
        evidenceDescription
        decisionsMade
        risksIssues
        lessonsLearned
        submittedAt
        approvedAt
        rejectionReason
        evidenceApprovalRequired
        evidenceApprovalStatus
        evidenceApproverId
        evidenceApprovalRevision
        evidenceCurrentStage
        evidenceTotalStages
        evidenceReviewedAt
        evidenceRejectionReason
        isHistoricalReadOnly
        evidenceApprover {
          employeeId
          fullName
          title
        }
        createdAt
        updatedAt
        owner {
          employeeId
          managerId
          fullName
          email
          title
          role
          departments {
            departmentId
            name
            head {
              employeeId
            }
            division {
              divisionId
              name
              head {
                employeeId
              }
            }
          }
        }
        approvedBy {
          employeeId
          fullName
        }
        strategicPeriod {
          strategicPeriodId
          name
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

/**
 * Minimal fields for sidebar/topbar pending-approval badges.
 */
export const GET_LOGBOOK_PENDING_BADGE = gql`
  query GetLogbookPendingBadge(
    $approverUserId: ID
    $entryStatus: LogbookEntryStatus
    $limit: Int!
    $page: Int!
  ) {
    logbookEntries(
      entryStatus: $entryStatus
      approverUserId: $approverUserId
      limit: $limit
      page: $page
    ) {
      items {
        logbookEntryId
        entryStatus
        owner {
          employeeId
        }
      }
      meta {
        totalItems
      }
    }
  }
`;

// Get single logbook entry
export const GET_LOGBOOK_ENTRY = gql`
  query GetLogbookEntry($logbookEntryId: ID!) {
    logbookEntry(logbookEntryId: $logbookEntryId) {
      logbookEntryId
      entryDate
      activityDescription
      entryStatus
      linkedKpiId
      linkedKpi {
        kpiId
        name
        targetValue
        unitType
        measurementUnit
        calculationType
        kpiMode
        isSupervisoryMode
        managerRetentionPercent
        calculationBasisSource
        actualBasisSource
        directBasisValue
        numeratorLabel
        denominatorLabel
        basisUnitType
      }
      quarterPlan {
        kpiQuarterPlanId
        quarterNumber
        timeline
        status
      }
      metricObservations {
        id
        metricDefinitionId
        value
        observedAt
        metricDefinition {
          id
          code
          name
          unitType
          measurementUnit
          temporalRollupMethod
        }
      }
      kpiTargetValue
      kpiAchievedValue
      kpiActualDenominator
      kpiResultInputMode
      kpiActualNumeratorExact
      kpiActualRateExact
      kpiActualBasisExact
      kpiCompletionPercent
      contributionUnit
      evidenceUrl
      evidenceDescription
      decisionsMade
      risksIssues
      lessonsLearned
      submittedAt
      approvedAt
      rejectionReason
      evidenceApprovalRequired
      evidenceApprovalStatus
      evidenceApproverId
      evidenceApprovalRevision
      evidenceCurrentStage
      evidenceTotalStages
      evidenceReviewedAt
      evidenceRejectionReason
      evidenceApprover {
        employeeId
        fullName
        title
      }
      createdAt
      updatedAt
      owner {
        employeeId
        fullName
        email
        title
        role
        departments {
          departmentId
          name
          head {
            employeeId
          }
          division {
            divisionId
            name
            head {
              employeeId
            }
          }
        }
      }
      approvedBy {
        employeeId
        fullName
      }
      strategicPeriod {
        strategicPeriodId
        name
      }
    }
  }
`;

export const GET_ELIGIBLE_EVIDENCE_APPROVERS = gql`
  query GetEligibleEvidenceApprovers {
    eligibleEvidenceApprovers {
      evidenceApproverAuthorizationId
      isActive
      employee {
        employeeId
        fullName
        email
        title
        role
      }
    }
  }
`;

export const GET_EVIDENCE_APPROVER_AUTHORIZATIONS = gql`
  query GetEvidenceApproverAuthorizations {
    evidenceApproverAuthorizations {
      evidenceApproverAuthorizationId
      isActive
      revokedAt
      createdAt
      updatedAt
      employee {
        employeeId
        fullName
        email
        title
        role
      }
      configuredBy {
        employeeId
        fullName
      }
    }
  }
`;

export const GET_MY_EVIDENCE_APPROVER_AUTHORIZATION = gql`
  query GetMyEvidenceApproverAuthorization {
    myEvidenceApproverAuthorization {
      evidenceApproverAuthorizationId
      isActive
    }
  }
`;

export const IS_MATRIX_EVIDENCE_VERIFIER = gql`
  query IsMatrixEvidenceVerifier {
    isMatrixEvidenceVerifier
  }
`;

export const RESOLVE_LOGBOOK_EVIDENCE_PLAN = gql`
  query ResolveLogbookEvidencePlan($kpiId: ID!) {
    resolveLogbookEvidencePlan(kpiId: $kpiId) {
      governedByMatrix
      matchedRuleName
      ownerUnitLabel
      stages {
        stageOrder
        stageLabel
        selectionMode
        minSelections
        fixedApprovers {
          employeeId
          fullName
          title
          unitLabel
        }
        selectableApprovers {
          employeeId
          fullName
          title
          unitLabel
        }
      }
    }
  }
`;

export const GET_EVIDENCE_APPROVAL_INBOX = gql`
  query GetEvidenceApprovalInbox(
    $page: Int!
    $limit: Int!
    $status: EvidenceApprovalStatus
  ) {
    evidenceApprovalInbox(page: $page, limit: $limit, status: $status) {
      items {
        logbookEvidenceApprovalId
        revision
        stageOrder
        totalStages
        stageLabel
        status
        rejectionReason
        evidenceDescriptionSnapshot
        evidenceUrlSnapshot
        evidenceItemsSnapshot {
          type
          value
          name
          mimeType
          size
        }
        submittedAt
        reviewedAt
        submittedBy {
          employeeId
          fullName
          title
        }
        assignedApprover {
          employeeId
          fullName
        }
        reviewedBy {
          employeeId
          fullName
        }
        logbookEntry {
          logbookEntryId
          entryDate
          activityDescription
          decisionsMade
          entryStatus
          linkedKpi {
            kpiId
            name
            kpiMode
            isSupervisoryMode
            managerRetentionPercent
          }
          owner {
            employeeId
            fullName
            email
            title
          }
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
