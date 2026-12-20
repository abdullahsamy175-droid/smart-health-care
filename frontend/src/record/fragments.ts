import { graphql } from '../gql';

/*
 * The parts of a record that both the patient's own view and a clinician's view show.
 * Pages spread these into their queries, so the shared tables in RecordSections get the same shape.
 */

export const RecordDemographicsFields = graphql(`
  fragment RecordDemographicsFields on Demographics {
    patientId
    firstName
    lastName
    dateOfBirth
    gender
    bloodType
    governorate
    address
    phone
    nationalIdMasked
    hasAccount
    emergencyContact {
      name
      phone
      relation
    }
    updatedAt
  }
`);

export const RecordEncounterFields = graphql(`
  fragment RecordEncounterFields on Encounter {
    id
    type
    occurredAt
    chiefComplaint
    notes
    doctorName
    hospitalName
  }
`);

export const RecordDiagnosisFields = graphql(`
  fragment RecordDiagnosisFields on Diagnosis {
    id
    encounterId
    description
    icd10Code
    status
    diagnosedAt
    doctorName
    notes
  }
`);

export const RecordAllergyFields = graphql(`
  fragment RecordAllergyFields on Allergy {
    id
    allergen
    medicationId
    medicationName
    severity
    reaction
    isActive
    createdAt
  }
`);

export const RecordConditionFields = graphql(`
  fragment RecordConditionFields on ChronicCondition {
    id
    conditionName
    icd10Code
    diagnosedOn
    isActive
    notes
  }
`);

export const RecordLabFields = graphql(`
  fragment RecordLabFields on LabReport {
    id
    testName
    status
    orderedAt
    resultedAt
    summary
    hospitalName
    fileId
    results {
      id
      analyte
      value
      unit
      referenceRange
      flag
    }
  }
`);

export const RecordFileFields = graphql(`
  fragment RecordFileFields on FileInfo {
    id
    category
    originalName
    mimeType
    sizeBytes
    createdAt
    uploadedBy
    downloadUrl
  }
`);

export const RecordPrescriptionFields = graphql(`
  fragment RecordPrescriptionFields on Prescription {
    id
    publicCode
    status
    issuedAt
    expiresAt
    doctorName
    notes
    cancelReason
    items {
      id
      medicationId
      genericName
      brandName
      strength
      form
      dosage
      frequency
      route
      durationDays
      instructions
      quantity
      dispensedQuantity
    }
  }
`);

/*
 * What only the history (timeline) needs on top of the parts above: where a diagnosis or
 * prescription was made, and each pharmacy handover. Kept apart so pharmacy screens don't ask for it.
 */
export const TimelineDiagnosisFields = graphql(`
  fragment TimelineDiagnosisFields on Diagnosis {
    hospitalName
  }
`);

export const TimelinePrescriptionFields = graphql(`
  fragment TimelinePrescriptionFields on Prescription {
    hospitalName
    dispensations {
      id
      dispensedAt
      pharmacyName
      items {
        prescriptionItemId
        genericName
        strength
        quantity
      }
    }
  }
`);
