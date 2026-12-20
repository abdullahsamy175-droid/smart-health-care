import { graphql } from '../gql';

/** Exact lookup by National ID; every search is audited on the server. */
export * from '../record/documents';

export const CreatePrescriptionMutation = graphql(`
  mutation CreatePrescription($input: CreatePrescriptionInput!) {
    createPrescription(input: $input) {
      prescription {
        ...RecordPrescriptionFields
        mine
      }
      warnings {
        type
        severity
        medication
        message
      }
    }
  }
`);

export const BreakGlassMutation = graphql(`
  mutation BreakGlass($patientId: ID!, $reason: String!, $durationMinutes: Int) {
    breakGlass(patientId: $patientId, reason: $reason, durationMinutes: $durationMinutes) {
      id
      patientId
      expiresAt
    }
  }
`);

export const MyEmergencyAccessesQuery = graphql(`
  query MyEmergencyAccesses {
    myEmergencyAccesses(paging: { limit: 100 }) {
      id
      patientId
      patientName
      reason
      startedAt
      expiresAt
      active
      reviewedAt
      reviewOutcome
    }
  }
`);

export const MyIssuedPrescriptionsQuery = graphql(`
  query MyIssuedPrescriptions {
    myIssuedPrescriptions(paging: { limit: 200 }) {
      patientName
      prescription {
        ...RecordPrescriptionFields
        patientId
        mine
      }
    }
  }
`);
