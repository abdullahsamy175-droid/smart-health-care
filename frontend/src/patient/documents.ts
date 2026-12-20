import { graphql } from '../gql';

export const MyRecordQuery = graphql(`
  query MyRecord {
    myRecord {
      patientId
      demographics {
        ...RecordDemographicsFields
      }
      allergies {
        ...RecordAllergyFields
      }
      chronicConditions {
        ...RecordConditionFields
      }
      encounters(paging: { limit: 200 }) {
        ...RecordEncounterFields
      }
      diagnoses(paging: { limit: 200 }) {
        ...RecordDiagnosisFields
        ...TimelineDiagnosisFields
      }
      labReports(paging: { limit: 200 }) {
        ...RecordLabFields
      }
      documents(paging: { limit: 200 }) {
        ...RecordFileFields
      }
      prescriptions(paging: { limit: 200 }) {
        ...RecordPrescriptionFields
        ...TimelinePrescriptionFields
      }
    }
  }
`);

export const UpdateMyProfileMutation = graphql(`
  mutation UpdateMyProfile($input: ContactDetailsInput!) {
    updateMyProfile(input: $input) {
      patientId
      phone
      address
      governorate
      emergencyContact {
        name
        phone
        relation
      }
      updatedAt
    }
  }
`);

export const ConsentFields = graphql(`
  fragment ConsentFields on Consent {
    id
    granteeType
    granteeId
    granteeName
    scopes
    status
    grantedAt
    expiresAt
    revokedAt
    grantedByPatient
  }
`);

export const MyConsentsQuery = graphql(`
  query MyConsents {
    myConsents(includeInactive: true) {
      ...ConsentFields
    }
  }
`);

export const GrantConsentMutation = graphql(`
  mutation GrantConsent($input: GrantConsentInput!) {
    grantConsent(input: $input) {
      ...ConsentFields
    }
  }
`);

export const ChangeConsentMutation = graphql(`
  mutation ChangeConsent($id: ID!, $scopes: [RecordCategory!]!, $expiresAt: DateTime) {
    changeConsent(id: $id, scopes: $scopes, expiresAt: $expiresAt) {
      ...ConsentFields
    }
  }
`);

export const RevokeConsentMutation = graphql(`
  mutation RevokeConsent($id: ID!) {
    revokeConsent(id: $id) {
      ...ConsentFields
    }
  }
`);

export const DirectoryQuery = graphql(`
  query Directory($search: String!, $doctors: Boolean!, $hospitals: Boolean!, $pharmacies: Boolean!) {
    doctors(filter: { search: $search, limit: 20 }) @include(if: $doctors) {
      id
      fullName
      specialty
      hospitals {
        id
        name
      }
    }
    hospitals(filter: { search: $search, limit: 20 }) @include(if: $hospitals) {
      id
      name
      city
      governorate
    }
    pharmacies(filter: { search: $search, limit: 20 }) @include(if: $pharmacies) {
      id
      name
      city
      governorate
    }
  }
`);

export const MyAccessLogQuery = graphql(`
  query MyAccessLog($limit: Int!, $offset: Int!) {
    myAccessLog(paging: { limit: $limit, offset: $offset }) {
      id
      occurredAt
      action
      entityType
      section
      basis
      actorName
      actorRole
    }
  }
`);
