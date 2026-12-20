import { graphql } from '../gql';

export const EmergencyCardFields = graphql(`
  fragment EmergencyCardFields on EmergencyCard {
    id
    shows
    createdAt
    lastUsedAt
    token
  }
`);

export const MyEmergencyCardQuery = graphql(`
  query MyEmergencyCard {
    myEmergencyCard {
      ...EmergencyCardFields
    }
    myRecord {
      patientId
      demographics {
        patientId
        firstName
        lastName
        dateOfBirth
        gender
        bloodType
        emergencyContact {
          name
          phone
          relation
        }
      }
      allergies {
        id
        allergen
        medicationName
        severity
        isActive
      }
      chronicConditions {
        id
        conditionName
        isActive
      }
    }
  }
`);

export const CreateEmergencyCardMutation = graphql(`
  mutation CreateEmergencyCard($shows: [EmergencyCardField!]!) {
    createEmergencyCard(shows: $shows) {
      ...EmergencyCardFields
    }
  }
`);

export const UpdateEmergencyCardMutation = graphql(`
  mutation UpdateEmergencyCard($shows: [EmergencyCardField!]!) {
    updateEmergencyCard(shows: $shows) {
      ...EmergencyCardFields
    }
  }
`);

export const RevokeEmergencyCardMutation = graphql(`
  mutation RevokeEmergencyCard {
    revokeEmergencyCard
  }
`);

/** The public scan: no sign-in needed. */
export const EmergencyCardScanQuery = graphql(`
  query EmergencyCardScan($token: String!) {
    emergencyCard(token: $token) {
      shows
      firstName
      lastName
      age
      gender
      bloodType
      allergies {
        name
        severity
        reaction
      }
      conditions {
        name
        icd10Code
      }
      emergencyContact {
        name
        phone
        relation
      }
    }
  }
`);
