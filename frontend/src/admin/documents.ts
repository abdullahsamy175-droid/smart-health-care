import { graphql } from '../gql';

export const StaffAccountFields = graphql(`
  fragment StaffAccountFields on StaffAccount {
    id
    fullName
    email
    phone
    role
    status
    createdAt
    lastLoginAt
    doctorId
    specialty
    licenseNumber
    jobTitle
    hospitals {
      id
      name
    }
    pharmacy {
      id
      name
    }
  }
`);

export const StaffAccountsQuery = graphql(`
  query StaffAccounts {
    staffAccounts(filter: { limit: 200 }) {
      ...StaffAccountFields
    }
  }
`);

export const PendingReviewsQuery = graphql(`
  query PendingReviews {
    breakGlassAccesses(unreviewedOnly: true, paging: { limit: 200 }) {
      id
    }
  }
`);

export const CreateStaffAccountMutation = graphql(`
  mutation CreateStaffAccount($input: CreateStaffAccountInput!) {
    createStaffAccount(input: $input) {
      id
      email
    }
  }
`);

export const SetUserStatusMutation = graphql(`
  mutation SetUserStatus($userId: ID!, $status: SettableAccountStatus!) {
    setUserStatus(userId: $userId, status: $status) {
      id
      status
    }
  }
`);

export const ResendInvitationMutation = graphql(`
  mutation ResendInvitation($userId: ID!) {
    resendStaffInvitation(userId: $userId)
  }
`);

export const AddDoctorToHospitalMutation = graphql(`
  mutation AddDoctorToHospital($doctorId: ID!, $hospitalId: ID!) {
    addDoctorToHospital(doctorId: $doctorId, hospitalId: $hospitalId)
  }
`);

export const RemoveDoctorFromHospitalMutation = graphql(`
  mutation RemoveDoctorFromHospital($doctorId: ID!, $hospitalId: ID!) {
    removeDoctorFromHospital(doctorId: $doctorId, hospitalId: $hospitalId)
  }
`);

export const FacilitiesQuery = graphql(`
  query Facilities {
    hospitals(filter: { limit: 200 }) {
      id
      name
      licenseNumber
      governorate
      city
      address
      phone
      email
      departments {
        id
        name
      }
    }
    pharmacies(filter: { limit: 200 }) {
      id
      name
      licenseNumber
      governorate
      city
      address
      phone
    }
  }
`);

export const CreateHospitalMutation = graphql(`
  mutation CreateHospital($input: CreateHospitalInput!) {
    createHospital(input: $input) {
      id
      name
    }
  }
`);

export const CreatePharmacyMutation = graphql(`
  mutation CreatePharmacy($input: CreatePharmacyInput!) {
    createPharmacy(input: $input) {
      id
      name
    }
  }
`);

export const CreateDepartmentMutation = graphql(`
  mutation CreateDepartment($hospitalId: ID!, $name: String!) {
    createDepartment(hospitalId: $hospitalId, name: $name) {
      id
      name
    }
  }
`);

export const AuditEventsQuery = graphql(`
  query AuditEvents($filter: AuditFilter) {
    auditEvents(filter: $filter) {
      id
      occurredAt
      actorUserId
      actorRole
      actorName
      action
      entityType
      entityId
      patientId
      details
    }
  }
`);

export const VerifyAuditChainQuery = graphql(`
  query VerifyAuditChain {
    verifyAuditChain {
      valid
      checkedRows
      verifiedAt
      problem {
        kind
        detail
      }
    }
  }
`);

export const BreakGlassAccessesQuery = graphql(`
  query BreakGlassAccesses {
    breakGlassAccesses(unreviewedOnly: false, paging: { limit: 200 }) {
      id
      patientId
      doctorUserId
      doctorName
      reason
      startedAt
      expiresAt
      reviewedAt
      outcome
      reviewNotes
      reviewedByName
    }
  }
`);

export const ReviewBreakGlassMutation = graphql(`
  mutation ReviewBreakGlass($id: ID!, $outcome: BreakGlassOutcome!, $notes: String) {
    reviewBreakGlass(id: $id, outcome: $outcome, notes: $notes) {
      id
      reviewedAt
      outcome
      reviewNotes
      reviewedByName
    }
  }
`);
