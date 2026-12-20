import { graphql } from '../gql';

/* Documents shared by the doctor's and the hospital staff's pages. */

/** Exact lookup by National ID; every search is audited on the server. */
export const FindPatientQuery = graphql(`
  query FindPatient($nationalId: String!) {
    findPatient(nationalId: $nationalId) {
      found
      patientId
      hasAccount
      accessibleSections
      emergencyAccessUntil
      demographics {
        patientId
        firstName
        lastName
        dateOfBirth
        gender
        nationalIdMasked
      }
    }
  }
`);

export const SharedWithMeQuery = graphql(`
  query SharedWithMe {
    patientsSharedWithMe {
      patientId
      displayName
      sections
      expiresAt
    }
  }
`);

/** What this doctor may see of a patient right now: asked first, so the record query asks only for that. */
export const PatientAccessQuery = graphql(`
  query PatientAccess($patientId: ID!) {
    patientRecord(patientId: $patientId) {
      patientId
      accessibleSections
      emergencyAccessUntil
    }
    patientsSharedWithMe {
      patientId
      expiresAt
    }
  }
`);

export const PatientRecordQuery = graphql(`
  query PatientRecord(
    $patientId: ID!
    $demographics: Boolean!
    $encounters: Boolean!
    $diagnoses: Boolean!
    $prescriptions: Boolean!
    $labs: Boolean!
    $allergies: Boolean!
    $conditions: Boolean!
    $documents: Boolean!
  ) {
    patientRecord(patientId: $patientId) {
      patientId
      demographics @include(if: $demographics) {
        ...RecordDemographicsFields
      }
      encounters(paging: { limit: 200 }) @include(if: $encounters) {
        ...RecordEncounterFields
      }
      diagnoses(paging: { limit: 200 }) @include(if: $diagnoses) {
        ...RecordDiagnosisFields
        ...TimelineDiagnosisFields
        mine
      }
      prescriptions(paging: { limit: 200 }) @include(if: $prescriptions) {
        ...RecordPrescriptionFields
        ...TimelinePrescriptionFields
        mine
      }
      labReports(paging: { limit: 200 }) @include(if: $labs) {
        ...RecordLabFields
      }
      allergies @include(if: $allergies) {
        ...RecordAllergyFields
      }
      chronicConditions @include(if: $conditions) {
        ...RecordConditionFields
      }
      documents(paging: { limit: 200 }) @include(if: $documents) {
        ...RecordFileFields
      }
    }
  }
`);

export const MyHospitalsQuery = graphql(`
  query MyHospitals {
    myHospitals {
      id
      name
    }
  }
`);

export const MedicationsQuery = graphql(`
  query Medications($search: String!) {
    medications(filter: { search: $search, limit: 20 }) {
      id
      genericName
      brandName
      form
      strength
    }
  }
`);

export const CreateEncounterMutation = graphql(`
  mutation CreateEncounter($input: CreateEncounterInput!) {
    createEncounter(input: $input) {
      ...RecordEncounterFields
    }
  }
`);

export const AddDiagnosisMutation = graphql(`
  mutation AddDiagnosis($input: AddDiagnosisInput!) {
    addDiagnosis(input: $input) {
      ...RecordDiagnosisFields
      mine
    }
  }
`);

export const UpdateDiagnosisStatusMutation = graphql(`
  mutation UpdateDiagnosisStatus($id: ID!, $status: DiagnosisStatus!, $notes: String) {
    updateDiagnosisStatus(id: $id, status: $status, notes: $notes) {
      ...RecordDiagnosisFields
      mine
    }
  }
`);

export const CancelPrescriptionMutation = graphql(`
  mutation CancelPrescription($id: ID!, $reason: String!) {
    cancelPrescription(id: $id, reason: $reason) {
      ...RecordPrescriptionFields
      mine
    }
  }
`);

/** Doctors who work at a hospital: the attending doctor for a visit recorded at the desk. */
export const HospitalDoctorsQuery = graphql(`
  query HospitalDoctors($hospitalId: ID!) {
    doctors(filter: { hospitalId: $hospitalId, limit: 200 }) {
      id
      fullName
      specialty
    }
  }
`);
