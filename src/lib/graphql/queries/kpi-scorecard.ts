import { gql } from "@apollo/client";

/**
 * KPI Scorecard Queries
 */

export const GET_REALTIME_INDIVIDUAL_SCORECARD = gql`
  query GetRealtimeIndividualScorecard(
    $employeeId: ID!
    $periodId: ID!
    $capFinalScore: Boolean
    $historicalDepartmentId: ID
  ) {
    realtimeIndividualScorecard(
      employeeId: $employeeId
      periodId: $periodId
      capFinalScore: $capFinalScore
      historicalDepartmentId: $historicalDepartmentId
    ) {
      totalScore
      uncappedTotalScore
      maxPossibleScore
      finalScoreCapApplied
      percentageAchieved
      displayAchievement
      bonusEligiblePercentage
      isBonusEligible
      kpiScores {
        aggregatedKpiScoreId
        kpi {
          kpiId
          name
          description
          kpiMode
          managerRetentionPercent
          isSupervisoryMode
          quarterPlans {
            kpiQuarterPlanId
            quarterNumber
            originalTarget
            carryIn
            effectiveTarget
          directBasisTarget
            status
            isApplicable
          }
          quarterResults {
            kpiQuarterResultId
            quarterPlanId
            calculationMode
            calculationStatus
            directActual
            aggregateActual
            rollupNumeratorExact
          rollupDenominatorExact
          finalActual
            finalAchievementRate
            weightedScore
            carryOut
            managerCarryOut
            teamCarryOut
            status
            calculatedAt
            finalizedAt
          }
        }
        level
        actualValue
        actualAvailable
        resultAvailable
        targetValue
        weight
        cap
        achievementRate
        cappedRate
        score
        calculatedAt
        managerActual
        managerTarget
        teamActual
        teamTarget
        managerAchievementRate
        teamAchievementRate
      }
    }
  }
`;

const REALTIME_HIERARCHICAL_SCORECARD_FIELDS = gql`
  fragment RealtimeHierarchicalScorecardFields on TotalScorecardResult {
    totalScore
    uncappedTotalScore
    maxPossibleScore
    finalScoreCapApplied
    percentageAchieved
    displayAchievement
    bonusEligiblePercentage
    isBonusEligible
    kpiScores {
      aggregatedKpiScoreId
      kpi {
        kpiId
        name
        description
        kpiMode
        managerRetentionPercent
        isSupervisoryMode
        quarterPlans {
          kpiQuarterPlanId
          quarterNumber
          originalTarget
          carryIn
          effectiveTarget
          directBasisTarget
          status
          isApplicable
        }
        quarterResults {
          kpiQuarterResultId
          quarterPlanId
          calculationMode
          calculationStatus
          directActual
          aggregateActual
          rollupNumeratorExact
          rollupDenominatorExact
          finalActual
          finalAchievementRate
          weightedScore
          carryOut
          managerCarryOut
          teamCarryOut
          status
          calculatedAt
          finalizedAt
        }
      }
      level
      actualValue
      actualAvailable
      resultAvailable
      isNotDue
      reportingBasis
      targetValue
      weight
      cap
      achievementRate
      cappedRate
      score
      calculatedAt
      managerActual
      managerTarget
      teamActual
      teamTarget
      managerAchievementRate
      teamAchievementRate
    }
  }
`;

export const GET_REALTIME_DEPARTMENT_SCORECARD = gql`
  query GetRealtimeDepartmentScorecard(
    $departmentId: ID!
    $periodId: ID!
    $capFinalScore: Boolean
  ) {
    realtimeDepartmentScorecard(
      departmentId: $departmentId
      periodId: $periodId
      capFinalScore: $capFinalScore
    ) {
      ...RealtimeHierarchicalScorecardFields
    }
  }
  ${REALTIME_HIERARCHICAL_SCORECARD_FIELDS}
`;

export const GET_REALTIME_DIVISION_SCORECARD = gql`
  query GetRealtimeDivisionScorecard(
    $divisionId: ID!
    $periodId: ID!
    $capFinalScore: Boolean
  ) {
    realtimeDivisionScorecard(
      divisionId: $divisionId
      periodId: $periodId
      capFinalScore: $capFinalScore
    ) {
      ...RealtimeHierarchicalScorecardFields
    }
  }
  ${REALTIME_HIERARCHICAL_SCORECARD_FIELDS}
`;

export const GET_REALTIME_CORPORATE_SCORECARD = gql`
  query GetRealtimeCorporateScorecard(
    $organizationId: ID!
    $periodId: ID!
    $capFinalScore: Boolean
  ) {
    realtimeCorporateScorecard(
      organizationId: $organizationId
      periodId: $periodId
      capFinalScore: $capFinalScore
    ) {
      ...RealtimeHierarchicalScorecardFields
    }
  }
  ${REALTIME_HIERARCHICAL_SCORECARD_FIELDS}
`;

export const FINALIZE_KPI_QUARTER = gql`
  mutation FinalizeKpiQuarter($kpiId: ID!, $quarterNumber: Int!) {
    finalizeKpiQuarter(kpiId: $kpiId, quarterNumber: $quarterNumber) {
      kpiQuarterResultId
      quarterPlanId
      status
      rollupNumeratorExact
      rollupDenominatorExact
      finalActual
      finalAchievementRate
      weightedScore
      carryOut
      managerCarryOut
      teamCarryOut
      finalizedAt
    }
  }
`;

export const GET_KPI_ASSIGNMENT_EMPLOYEE_WITH_WEIGHTS = gql`
  query GetKpiAssignmentEmployee($employeeId: ID!, $periodId: ID!) {
    kpiAssignmentEmployees(
      filters: { employeeId: $employeeId, strategicPeriodId: $periodId }
    ) {
      items {
        kpiAssignmentEmployeeId
        kpi {
          kpiId
          name
          description
        }
        targetValue
        weight
        parentWeightAllocation
        cap
      }
    }
  }
`;

export const GET_TOTAL_SCORECARD_SCORE = gql`
  query GetTotalScorecardScore(
    $level: ScorecardLevel!
    $entityId: ID!
    $periodId: ID!
    $capFinalScore: Boolean
  ) {
    totalScorecardScore(
      level: $level
      entityId: $entityId
      periodId: $periodId
      capFinalScore: $capFinalScore
    ) {
      totalScore
      uncappedTotalScore
      maxPossibleScore
      finalScoreCapApplied
      percentageAchieved
      displayAchievement
      bonusEligiblePercentage
      isBonusEligible
      kpiScores {
        aggregatedKpiScoreId
        kpi {
          kpiId
          name
          description
          kpiMode
          managerRetentionPercent
          isSupervisoryMode
          quarterPlans {
            kpiQuarterPlanId
            quarterNumber
            originalTarget
            carryIn
            effectiveTarget
          directBasisTarget
            status
            isApplicable
          }
          quarterResults {
            kpiQuarterResultId
            quarterPlanId
            calculationMode
            calculationStatus
            directActual
            aggregateActual
            rollupNumeratorExact
          rollupDenominatorExact
          finalActual
            finalAchievementRate
            weightedScore
            carryOut
            managerCarryOut
            teamCarryOut
            status
            calculatedAt
            finalizedAt
          }
        }
        level
        actualValue
        targetValue
        weight
        cap
        achievementRate
        cappedRate
        score
        calculatedAt
        managerActual
        managerTarget
        teamActual
        teamTarget
        managerAchievementRate
        teamAchievementRate
      }
    }
  }
`;

export const GET_KPI_SCORES_BY_ENTITY = gql`
  query GetKpiScoresByEntity(
    $level: ScorecardLevel!
    $entityId: ID!
    $periodId: ID!
  ) {
    kpiScoresByEntity(level: $level, entityId: $entityId, periodId: $periodId) {
      aggregatedKpiScoreId
      kpi {
        kpiId
        name
        description
        measurementUnit
        kpiMode
        managerRetentionPercent
        isSupervisoryMode
        quarterPlans {
          kpiQuarterPlanId
          quarterNumber
          originalTarget
          carryIn
          effectiveTarget
          directBasisTarget
          status
          isApplicable
        }
        quarterResults {
          kpiQuarterResultId
          quarterPlanId
          calculationMode
          calculationStatus
          directActual
          aggregateActual
          rollupNumeratorExact
          rollupDenominatorExact
          finalActual
          finalAchievementRate
          weightedScore
          carryOut
          managerCarryOut
          teamCarryOut
          status
          calculatedAt
          finalizedAt
        }
      }
      level
      actualValue
      targetValue
      weight
      cap
      achievementRate
      cappedRate
      score
      calculatedAt
      managerActual
      managerTarget
      teamActual
      teamTarget
      managerAchievementRate
      teamAchievementRate
    }
  }
`;

export const GET_CASCADE_MAPPINGS_BY_PERIOD = gql`
  query GetCascadeMappingsByPeriod($periodId: ID!) {
    cascadeMappingsByPeriod(periodId: $periodId) {
      kpiCascadeMappingId
      sourceKpi {
        kpiId
        name
      }
      sourceLevel
      targetKpi {
        kpiId
        name
      }
      targetLevel
      isActive
      createdAt
    }
  }
`;
