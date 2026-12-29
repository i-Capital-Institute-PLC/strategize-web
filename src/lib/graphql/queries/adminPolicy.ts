import { gql } from "@apollo/client";

export const GET_EFFECTIVE_POLICIES = gql`
  query GetEffectivePolicies($employeeId: ID, $kpiId: ID) {
    effectivePolicies(employeeId: $employeeId, kpiId: $kpiId) {
      policyKey
      module
      label
      valueType
      valueJson
      sourceScope
      matchedScopeType
      matchedRuleId
    }
  }
`;

export const GET_EFFECTIVE_USER_PERMISSIONS = gql`
  query GetEffectiveUserPermissions($userId: ID) {
    effectiveUserPermissions(userId: $userId) {
      employeeId
      baseRole
      assignedRoleNames
      grantedOverrides
      deniedOverrides
      effectivePermissions
    }
  }
`;
