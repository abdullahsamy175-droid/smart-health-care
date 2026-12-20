import { graphql } from '../gql';

/* The hospital staff's queries and changes. Finding patients and their records is shared with doctors (record/documents.ts). */

/** The lab's queue at this hospital: ordered, not yet resulted, oldest first. */
export const HospitalLabOrdersQuery = graphql(`
  query HospitalLabOrders {
    hospitalLabOrders {
      patientName
      orderedBy
      labReport {
        id
        patientId
        testName
        status
        orderedAt
        hospitalName
      }
    }
  }
`);

export const RegisterAtIntakeMutation = graphql(`
  mutation RegisterAtIntake($input: IntakeInput!) {
    registerPatientAtIntake(input: $input) {
      patientId
      firstName
      lastName
    }
  }
`);

export const UpdatePatientDetailsMutation = graphql(`
  mutation UpdatePatientDetails($patientId: ID!, $input: PatientDetailsInput!) {
    updatePatientDemographics(patientId: $patientId, input: $input) {
      ...RecordDemographicsFields
    }
  }
`);

export const RecordLabResultsMutation = graphql(`
  mutation RecordLabResults($input: RecordLabResultsInput!) {
    recordLabResults(input: $input) {
      id
      testName
      status
    }
  }
`);
