import { gql } from "@apollo/client";

export const GET_LEADERSHIP_TASK_CATALOG = gql`
  query LeadershipTaskCatalog {
    leadershipTaskCatalog {
      isLeader
      unitCodes
      kpis {
        leadershipKpiTemplateId
        code
        name
        definition
        sortOrder
        nameKeywords
        logbookTriggerStage
        logbookInitiator
        logbookVerifiers
        logbookApprover
        tasks {
          leadershipTaskTemplateId
          code
          stageNo
          pathway
          titleTemplate
          descriptionTemplate
          ownerUnits
          supportUnits
          isLogbookTrigger
          logbookNote
          handoverNote
          version
          placeholders {
            key
            label
            hint
            type
            prefill
            fillAt
            required
          }
          defaultCollaborator {
            employeeId
            fullName
            unitCode
          }
        }
      }
    }
  }
`;
