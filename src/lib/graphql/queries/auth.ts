import { gql } from '@apollo/client';

/**
 * Authentication Queries
 * Matches backend schema exactly
 */

// Get current user
export const GET_ME = gql`
  query GetMe {
    me {
      employeeId
      organizationId
      fullName
      email
      role
      status
      title
      phoneNumber
      picture
      startDate
      isFirstLogin
      mustChangePassword
      departments {
        departmentId
        name
      }
      managedDepartmentIds
      smealManagedUnitIds
      organizationalUnit
      canViewCorporatePerformance
      createdAt
      updatedAt
    }
  }
`;
