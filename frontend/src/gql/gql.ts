/* eslint-disable */
import * as types from './graphql';
import type { TypedDocumentNode as DocumentNode } from '@graphql-typed-document-node/core';

/**
 * Map of all GraphQL operations in the project.
 *
 * This map has several performance disadvantages:
 * 1. It is not tree-shakeable, so it will include all operations in the project.
 * 2. It is not minifiable, so the string of a GraphQL query will be multiple times inside the bundle.
 * 3. It does not support dead code elimination, so it will add unused operations.
 *
 * Therefore it is highly recommended to use the babel or swc plugin for production.
 * Learn more about it here: https://the-guild.dev/graphql/codegen/plugins/presets/preset-client#reducing-bundle-size
 */
type Documents = {
    "\n  fragment StaffAccountFields on StaffAccount {\n    id\n    fullName\n    email\n    phone\n    role\n    status\n    createdAt\n    lastLoginAt\n    doctorId\n    specialty\n    licenseNumber\n    jobTitle\n    hospitals {\n      id\n      name\n    }\n    pharmacy {\n      id\n      name\n    }\n  }\n": typeof types.StaffAccountFieldsFragmentDoc,
    "\n  query StaffAccounts {\n    staffAccounts(filter: { limit: 200 }) {\n      ...StaffAccountFields\n    }\n  }\n": typeof types.StaffAccountsDocument,
    "\n  query PendingReviews {\n    breakGlassAccesses(unreviewedOnly: true, paging: { limit: 200 }) {\n      id\n    }\n  }\n": typeof types.PendingReviewsDocument,
    "\n  mutation CreateStaffAccount($input: CreateStaffAccountInput!) {\n    createStaffAccount(input: $input) {\n      id\n      email\n    }\n  }\n": typeof types.CreateStaffAccountDocument,
    "\n  mutation SetUserStatus($userId: ID!, $status: SettableAccountStatus!) {\n    setUserStatus(userId: $userId, status: $status) {\n      id\n      status\n    }\n  }\n": typeof types.SetUserStatusDocument,
    "\n  mutation ResendInvitation($userId: ID!) {\n    resendStaffInvitation(userId: $userId)\n  }\n": typeof types.ResendInvitationDocument,
    "\n  mutation AddDoctorToHospital($doctorId: ID!, $hospitalId: ID!) {\n    addDoctorToHospital(doctorId: $doctorId, hospitalId: $hospitalId)\n  }\n": typeof types.AddDoctorToHospitalDocument,
    "\n  mutation RemoveDoctorFromHospital($doctorId: ID!, $hospitalId: ID!) {\n    removeDoctorFromHospital(doctorId: $doctorId, hospitalId: $hospitalId)\n  }\n": typeof types.RemoveDoctorFromHospitalDocument,
    "\n  query Facilities {\n    hospitals(filter: { limit: 200 }) {\n      id\n      name\n      licenseNumber\n      governorate\n      city\n      address\n      phone\n      email\n      departments {\n        id\n        name\n      }\n    }\n    pharmacies(filter: { limit: 200 }) {\n      id\n      name\n      licenseNumber\n      governorate\n      city\n      address\n      phone\n    }\n  }\n": typeof types.FacilitiesDocument,
    "\n  mutation CreateHospital($input: CreateHospitalInput!) {\n    createHospital(input: $input) {\n      id\n      name\n    }\n  }\n": typeof types.CreateHospitalDocument,
    "\n  mutation CreatePharmacy($input: CreatePharmacyInput!) {\n    createPharmacy(input: $input) {\n      id\n      name\n    }\n  }\n": typeof types.CreatePharmacyDocument,
    "\n  mutation CreateDepartment($hospitalId: ID!, $name: String!) {\n    createDepartment(hospitalId: $hospitalId, name: $name) {\n      id\n      name\n    }\n  }\n": typeof types.CreateDepartmentDocument,
    "\n  query AuditEvents($filter: AuditFilter) {\n    auditEvents(filter: $filter) {\n      id\n      occurredAt\n      actorUserId\n      actorRole\n      actorName\n      action\n      entityType\n      entityId\n      patientId\n      details\n    }\n  }\n": typeof types.AuditEventsDocument,
    "\n  query VerifyAuditChain {\n    verifyAuditChain {\n      valid\n      checkedRows\n      verifiedAt\n      problem {\n        kind\n        detail\n      }\n    }\n  }\n": typeof types.VerifyAuditChainDocument,
    "\n  query BreakGlassAccesses {\n    breakGlassAccesses(unreviewedOnly: false, paging: { limit: 200 }) {\n      id\n      patientId\n      doctorUserId\n      doctorName\n      reason\n      startedAt\n      expiresAt\n      reviewedAt\n      outcome\n      reviewNotes\n      reviewedByName\n    }\n  }\n": typeof types.BreakGlassAccessesDocument,
    "\n  mutation ReviewBreakGlass($id: ID!, $outcome: BreakGlassOutcome!, $notes: String) {\n    reviewBreakGlass(id: $id, outcome: $outcome, notes: $notes) {\n      id\n      reviewedAt\n      outcome\n      reviewNotes\n      reviewedByName\n    }\n  }\n": typeof types.ReviewBreakGlassDocument,
    "\n  fragment AppointmentFields on Appointment {\n    id\n    status\n    start\n    end\n    requestedStart\n    reason\n    responseNote\n    cancelledByPatient\n    patientId\n    patientName\n    patientAge\n    doctorId\n    doctorName\n    doctorSpecialty\n    hospitalId\n    hospitalName\n    createdAt\n  }\n": typeof types.AppointmentFieldsFragmentDoc,
    "\n  query MyAppointments {\n    myAppointments {\n      ...AppointmentFields\n    }\n  }\n": typeof types.MyAppointmentsDocument,
    "\n  mutation RequestAppointment($input: RequestAppointmentInput!) {\n    requestAppointment(input: $input) {\n      ...AppointmentFields\n    }\n  }\n": typeof types.RequestAppointmentDocument,
    "\n  mutation CancelMyAppointment($id: ID!) {\n    cancelMyAppointment(id: $id) {\n      ...AppointmentFields\n    }\n  }\n": typeof types.CancelMyAppointmentDocument,
    "\n  query ClinicAppointments($past: Boolean!) {\n    clinicAppointments(past: $past) {\n      ...AppointmentFields\n    }\n  }\n": typeof types.ClinicAppointmentsDocument,
    "\n  mutation ConfirmAppointment($id: ID!, $input: ConfirmAppointmentInput) {\n    confirmAppointment(id: $id, input: $input) {\n      ...AppointmentFields\n    }\n  }\n": typeof types.ConfirmAppointmentDocument,
    "\n  mutation DeclineAppointment($id: ID!, $note: String!) {\n    declineAppointment(id: $id, note: $note) {\n      ...AppointmentFields\n    }\n  }\n": typeof types.DeclineAppointmentDocument,
    "\n  mutation RecordAppointmentOutcome($id: ID!, $outcome: AppointmentOutcome!) {\n    recordAppointmentOutcome(id: $id, outcome: $outcome) {\n      ...AppointmentFields\n    }\n  }\n": typeof types.RecordAppointmentOutcomeDocument,
    "\n  fragment AuthPayloadFields on AuthPayload {\n    accessToken\n    accessTokenExpiresAt\n    user {\n      id\n      email\n      fullName\n      role\n      permissions\n    }\n  }\n": typeof types.AuthPayloadFieldsFragmentDoc,
    "\n  mutation Login($email: String!, $password: String!) {\n    login(email: $email, password: $password) {\n      ...AuthPayloadFields\n    }\n  }\n": typeof types.LoginDocument,
    "\n  mutation RefreshSession {\n    refreshSession {\n      ...AuthPayloadFields\n    }\n  }\n": typeof types.RefreshSessionDocument,
    "\n  mutation Logout {\n    logout\n  }\n": typeof types.LogoutDocument,
    "\n  mutation RegisterPatient($input: RegisterPatientInput!) {\n    registerPatient(input: $input) {\n      userId\n      status\n      message\n    }\n  }\n": typeof types.RegisterPatientDocument,
    "\n  mutation VerifyEmail($email: String!, $code: String!) {\n    verifyEmail(email: $email, code: $code) {\n      ...AuthPayloadFields\n    }\n  }\n": typeof types.VerifyEmailDocument,
    "\n  mutation ResendVerificationCode($email: String!) {\n    resendVerificationCode(email: $email)\n  }\n": typeof types.ResendVerificationCodeDocument,
    "\n  mutation ActivateAccount($email: String!, $code: String!, $password: String!) {\n    activateAccount(email: $email, code: $code, password: $password) {\n      ...AuthPayloadFields\n    }\n  }\n": typeof types.ActivateAccountDocument,
    "\n  mutation CreatePrescription($input: CreatePrescriptionInput!) {\n    createPrescription(input: $input) {\n      prescription {\n        ...RecordPrescriptionFields\n        mine\n      }\n      warnings {\n        type\n        severity\n        medication\n        message\n      }\n    }\n  }\n": typeof types.CreatePrescriptionDocument,
    "\n  mutation BreakGlass($patientId: ID!, $reason: String!, $durationMinutes: Int) {\n    breakGlass(patientId: $patientId, reason: $reason, durationMinutes: $durationMinutes) {\n      id\n      patientId\n      expiresAt\n    }\n  }\n": typeof types.BreakGlassDocument,
    "\n  query MyEmergencyAccesses {\n    myEmergencyAccesses(paging: { limit: 100 }) {\n      id\n      patientId\n      patientName\n      reason\n      startedAt\n      expiresAt\n      active\n      reviewedAt\n      reviewOutcome\n    }\n  }\n": typeof types.MyEmergencyAccessesDocument,
    "\n  query MyIssuedPrescriptions {\n    myIssuedPrescriptions(paging: { limit: 200 }) {\n      patientName\n      prescription {\n        ...RecordPrescriptionFields\n        patientId\n        mine\n      }\n    }\n  }\n": typeof types.MyIssuedPrescriptionsDocument,
    "\n  query HospitalLabOrders {\n    hospitalLabOrders {\n      patientName\n      orderedBy\n      labReport {\n        id\n        patientId\n        testName\n        status\n        orderedAt\n        hospitalName\n      }\n    }\n  }\n": typeof types.HospitalLabOrdersDocument,
    "\n  mutation RegisterAtIntake($input: IntakeInput!) {\n    registerPatientAtIntake(input: $input) {\n      patientId\n      firstName\n      lastName\n    }\n  }\n": typeof types.RegisterAtIntakeDocument,
    "\n  mutation UpdatePatientDetails($patientId: ID!, $input: PatientDetailsInput!) {\n    updatePatientDemographics(patientId: $patientId, input: $input) {\n      ...RecordDemographicsFields\n    }\n  }\n": typeof types.UpdatePatientDetailsDocument,
    "\n  mutation RecordLabResults($input: RecordLabResultsInput!) {\n    recordLabResults(input: $input) {\n      id\n      testName\n      status\n    }\n  }\n": typeof types.RecordLabResultsDocument,
    "\n  query LinkTestMe {\n    me {\n      id\n    }\n  }\n": typeof types.LinkTestMeDocument,
    "\n  query MyNotifications {\n    myNotifications(paging: { limit: 100 }) {\n      id\n      type\n      title\n      body\n      data\n      readAt\n      createdAt\n    }\n  }\n": typeof types.MyNotificationsDocument,
    "\n  query UnreadNotifications {\n    myNotifications(unreadOnly: true, paging: { limit: 100 }) {\n      id\n    }\n  }\n": typeof types.UnreadNotificationsDocument,
    "\n  mutation MarkNotificationsRead($ids: [ID!]!) {\n    markNotificationsRead(ids: $ids)\n  }\n": typeof types.MarkNotificationsReadDocument,
    "\n  query Health {\n    health {\n      status\n      database\n    }\n  }\n": typeof types.HealthDocument,
    "\n  query MyRecord {\n    myRecord {\n      patientId\n      demographics {\n        ...RecordDemographicsFields\n      }\n      allergies {\n        ...RecordAllergyFields\n      }\n      chronicConditions {\n        ...RecordConditionFields\n      }\n      encounters(paging: { limit: 200 }) {\n        ...RecordEncounterFields\n      }\n      diagnoses(paging: { limit: 200 }) {\n        ...RecordDiagnosisFields\n        ...TimelineDiagnosisFields\n      }\n      labReports(paging: { limit: 200 }) {\n        ...RecordLabFields\n      }\n      documents(paging: { limit: 200 }) {\n        ...RecordFileFields\n      }\n      prescriptions(paging: { limit: 200 }) {\n        ...RecordPrescriptionFields\n        ...TimelinePrescriptionFields\n      }\n    }\n  }\n": typeof types.MyRecordDocument,
    "\n  mutation UpdateMyProfile($input: ContactDetailsInput!) {\n    updateMyProfile(input: $input) {\n      patientId\n      phone\n      address\n      governorate\n      emergencyContact {\n        name\n        phone\n        relation\n      }\n      updatedAt\n    }\n  }\n": typeof types.UpdateMyProfileDocument,
    "\n  fragment ConsentFields on Consent {\n    id\n    granteeType\n    granteeId\n    granteeName\n    scopes\n    status\n    grantedAt\n    expiresAt\n    revokedAt\n    grantedByPatient\n  }\n": typeof types.ConsentFieldsFragmentDoc,
    "\n  query MyConsents {\n    myConsents(includeInactive: true) {\n      ...ConsentFields\n    }\n  }\n": typeof types.MyConsentsDocument,
    "\n  mutation GrantConsent($input: GrantConsentInput!) {\n    grantConsent(input: $input) {\n      ...ConsentFields\n    }\n  }\n": typeof types.GrantConsentDocument,
    "\n  mutation ChangeConsent($id: ID!, $scopes: [RecordCategory!]!, $expiresAt: DateTime) {\n    changeConsent(id: $id, scopes: $scopes, expiresAt: $expiresAt) {\n      ...ConsentFields\n    }\n  }\n": typeof types.ChangeConsentDocument,
    "\n  mutation RevokeConsent($id: ID!) {\n    revokeConsent(id: $id) {\n      ...ConsentFields\n    }\n  }\n": typeof types.RevokeConsentDocument,
    "\n  query Directory($search: String!, $doctors: Boolean!, $hospitals: Boolean!, $pharmacies: Boolean!) {\n    doctors(filter: { search: $search, limit: 20 }) @include(if: $doctors) {\n      id\n      fullName\n      specialty\n      hospitals {\n        id\n        name\n      }\n    }\n    hospitals(filter: { search: $search, limit: 20 }) @include(if: $hospitals) {\n      id\n      name\n      city\n      governorate\n    }\n    pharmacies(filter: { search: $search, limit: 20 }) @include(if: $pharmacies) {\n      id\n      name\n      city\n      governorate\n    }\n  }\n": typeof types.DirectoryDocument,
    "\n  query MyAccessLog($limit: Int!, $offset: Int!) {\n    myAccessLog(paging: { limit: $limit, offset: $offset }) {\n      id\n      occurredAt\n      action\n      entityType\n      section\n      basis\n      actorName\n      actorRole\n    }\n  }\n": typeof types.MyAccessLogDocument,
    "\n  fragment EmergencyCardFields on EmergencyCard {\n    id\n    shows\n    createdAt\n    lastUsedAt\n    token\n  }\n": typeof types.EmergencyCardFieldsFragmentDoc,
    "\n  query MyEmergencyCard {\n    myEmergencyCard {\n      ...EmergencyCardFields\n    }\n    myRecord {\n      patientId\n      demographics {\n        patientId\n        firstName\n        lastName\n        dateOfBirth\n        gender\n        bloodType\n        emergencyContact {\n          name\n          phone\n          relation\n        }\n      }\n      allergies {\n        id\n        allergen\n        medicationName\n        severity\n        isActive\n      }\n      chronicConditions {\n        id\n        conditionName\n        isActive\n      }\n    }\n  }\n": typeof types.MyEmergencyCardDocument,
    "\n  mutation CreateEmergencyCard($shows: [EmergencyCardField!]!) {\n    createEmergencyCard(shows: $shows) {\n      ...EmergencyCardFields\n    }\n  }\n": typeof types.CreateEmergencyCardDocument,
    "\n  mutation UpdateEmergencyCard($shows: [EmergencyCardField!]!) {\n    updateEmergencyCard(shows: $shows) {\n      ...EmergencyCardFields\n    }\n  }\n": typeof types.UpdateEmergencyCardDocument,
    "\n  mutation RevokeEmergencyCard {\n    revokeEmergencyCard\n  }\n": typeof types.RevokeEmergencyCardDocument,
    "\n  query EmergencyCardScan($token: String!) {\n    emergencyCard(token: $token) {\n      shows\n      firstName\n      lastName\n      age\n      gender\n      bloodType\n      allergies {\n        name\n        severity\n        reaction\n      }\n      conditions {\n        name\n        icd10Code\n      }\n      emergencyContact {\n        name\n        phone\n        relation\n      }\n    }\n  }\n": typeof types.EmergencyCardScanDocument,
    "\n  fragment ReminderFields on MedicineReminder {\n    id\n    prescriptionItemId\n    prescriptionId\n    medicine\n    strength\n    dosage\n    frequency\n    times\n    timeZone\n    startsOn\n    endsOn\n  }\n": typeof types.ReminderFieldsFragmentDoc,
    "\n  query MyReminders {\n    myReminders {\n      ...ReminderFields\n    }\n  }\n": typeof types.MyRemindersDocument,
    "\n  mutation SetReminder($input: SetReminderInput!) {\n    setReminder(input: $input) {\n      ...ReminderFields\n    }\n  }\n": typeof types.SetReminderDocument,
    "\n  mutation StopReminder($id: ID!) {\n    stopReminder(id: $id)\n  }\n": typeof types.StopReminderDocument,
    "\n  fragment PharmacyPrescriptionFields on PharmacyPrescription {\n    signatureValid\n    patient {\n      firstName\n      lastName\n      age\n      gender\n    }\n    allergyAlerts {\n      medicationId\n      medication\n      severity\n    }\n    prescription {\n      ...RecordPrescriptionFields\n    }\n    dispensations {\n      id\n      dispensedAt\n      pharmacyName\n      byYourPharmacy\n      dispensedBy\n      notes\n      items {\n        prescriptionItemId\n        genericName\n        strength\n        quantity\n      }\n    }\n  }\n": typeof types.PharmacyPrescriptionFieldsFragmentDoc,
    "\n  query PrescriptionByCode($code: String!) {\n    prescriptionByCode(code: $code) {\n      ...PharmacyPrescriptionFields\n    }\n  }\n": typeof types.PrescriptionByCodeDocument,
    "\n  mutation DispensePrescription($code: String!, $items: [DispenseItemInput!]!, $notes: String) {\n    dispensePrescription(code: $code, items: $items, notes: $notes) {\n      ...PharmacyPrescriptionFields\n    }\n  }\n": typeof types.DispensePrescriptionDocument,
    "\n  query PharmacyDispensations($paging: Paging) {\n    pharmacyDispensations(paging: $paging) {\n      id\n      dispensedAt\n      dispensedBy\n      publicCode\n      patientName\n      prescriptionStatus\n      notes\n      items {\n        prescriptionItemId\n        genericName\n        strength\n        quantity\n      }\n    }\n  }\n": typeof types.PharmacyDispensationsDocument,
    "\n  query FindPatient($nationalId: String!) {\n    findPatient(nationalId: $nationalId) {\n      found\n      patientId\n      hasAccount\n      accessibleSections\n      emergencyAccessUntil\n      demographics {\n        patientId\n        firstName\n        lastName\n        dateOfBirth\n        gender\n        nationalIdMasked\n      }\n    }\n  }\n": typeof types.FindPatientDocument,
    "\n  query SharedWithMe {\n    patientsSharedWithMe {\n      patientId\n      displayName\n      sections\n      expiresAt\n    }\n  }\n": typeof types.SharedWithMeDocument,
    "\n  query PatientAccess($patientId: ID!) {\n    patientRecord(patientId: $patientId) {\n      patientId\n      accessibleSections\n      emergencyAccessUntil\n    }\n    patientsSharedWithMe {\n      patientId\n      expiresAt\n    }\n  }\n": typeof types.PatientAccessDocument,
    "\n  query PatientRecord(\n    $patientId: ID!\n    $demographics: Boolean!\n    $encounters: Boolean!\n    $diagnoses: Boolean!\n    $prescriptions: Boolean!\n    $labs: Boolean!\n    $allergies: Boolean!\n    $conditions: Boolean!\n    $documents: Boolean!\n  ) {\n    patientRecord(patientId: $patientId) {\n      patientId\n      demographics @include(if: $demographics) {\n        ...RecordDemographicsFields\n      }\n      encounters(paging: { limit: 200 }) @include(if: $encounters) {\n        ...RecordEncounterFields\n      }\n      diagnoses(paging: { limit: 200 }) @include(if: $diagnoses) {\n        ...RecordDiagnosisFields\n        ...TimelineDiagnosisFields\n        mine\n      }\n      prescriptions(paging: { limit: 200 }) @include(if: $prescriptions) {\n        ...RecordPrescriptionFields\n        ...TimelinePrescriptionFields\n        mine\n      }\n      labReports(paging: { limit: 200 }) @include(if: $labs) {\n        ...RecordLabFields\n      }\n      allergies @include(if: $allergies) {\n        ...RecordAllergyFields\n      }\n      chronicConditions @include(if: $conditions) {\n        ...RecordConditionFields\n      }\n      documents(paging: { limit: 200 }) @include(if: $documents) {\n        ...RecordFileFields\n      }\n    }\n  }\n": typeof types.PatientRecordDocument,
    "\n  query MyHospitals {\n    myHospitals {\n      id\n      name\n    }\n  }\n": typeof types.MyHospitalsDocument,
    "\n  query Medications($search: String!) {\n    medications(filter: { search: $search, limit: 20 }) {\n      id\n      genericName\n      brandName\n      form\n      strength\n    }\n  }\n": typeof types.MedicationsDocument,
    "\n  mutation CreateEncounter($input: CreateEncounterInput!) {\n    createEncounter(input: $input) {\n      ...RecordEncounterFields\n    }\n  }\n": typeof types.CreateEncounterDocument,
    "\n  mutation AddDiagnosis($input: AddDiagnosisInput!) {\n    addDiagnosis(input: $input) {\n      ...RecordDiagnosisFields\n      mine\n    }\n  }\n": typeof types.AddDiagnosisDocument,
    "\n  mutation UpdateDiagnosisStatus($id: ID!, $status: DiagnosisStatus!, $notes: String) {\n    updateDiagnosisStatus(id: $id, status: $status, notes: $notes) {\n      ...RecordDiagnosisFields\n      mine\n    }\n  }\n": typeof types.UpdateDiagnosisStatusDocument,
    "\n  mutation CancelPrescription($id: ID!, $reason: String!) {\n    cancelPrescription(id: $id, reason: $reason) {\n      ...RecordPrescriptionFields\n      mine\n    }\n  }\n": typeof types.CancelPrescriptionDocument,
    "\n  query HospitalDoctors($hospitalId: ID!) {\n    doctors(filter: { hospitalId: $hospitalId, limit: 200 }) {\n      id\n      fullName\n      specialty\n    }\n  }\n": typeof types.HospitalDoctorsDocument,
    "\n  fragment RecordDemographicsFields on Demographics {\n    patientId\n    firstName\n    lastName\n    dateOfBirth\n    gender\n    bloodType\n    governorate\n    address\n    phone\n    nationalIdMasked\n    hasAccount\n    emergencyContact {\n      name\n      phone\n      relation\n    }\n    updatedAt\n  }\n": typeof types.RecordDemographicsFieldsFragmentDoc,
    "\n  fragment RecordEncounterFields on Encounter {\n    id\n    type\n    occurredAt\n    chiefComplaint\n    notes\n    doctorName\n    hospitalName\n  }\n": typeof types.RecordEncounterFieldsFragmentDoc,
    "\n  fragment RecordDiagnosisFields on Diagnosis {\n    id\n    encounterId\n    description\n    icd10Code\n    status\n    diagnosedAt\n    doctorName\n    notes\n  }\n": typeof types.RecordDiagnosisFieldsFragmentDoc,
    "\n  fragment RecordAllergyFields on Allergy {\n    id\n    allergen\n    medicationId\n    medicationName\n    severity\n    reaction\n    isActive\n    createdAt\n  }\n": typeof types.RecordAllergyFieldsFragmentDoc,
    "\n  fragment RecordConditionFields on ChronicCondition {\n    id\n    conditionName\n    icd10Code\n    diagnosedOn\n    isActive\n    notes\n  }\n": typeof types.RecordConditionFieldsFragmentDoc,
    "\n  fragment RecordLabFields on LabReport {\n    id\n    testName\n    status\n    orderedAt\n    resultedAt\n    summary\n    hospitalName\n    fileId\n    results {\n      id\n      analyte\n      value\n      unit\n      referenceRange\n      flag\n    }\n  }\n": typeof types.RecordLabFieldsFragmentDoc,
    "\n  fragment RecordFileFields on FileInfo {\n    id\n    category\n    originalName\n    mimeType\n    sizeBytes\n    createdAt\n    uploadedBy\n    downloadUrl\n  }\n": typeof types.RecordFileFieldsFragmentDoc,
    "\n  fragment RecordPrescriptionFields on Prescription {\n    id\n    publicCode\n    status\n    issuedAt\n    expiresAt\n    doctorName\n    notes\n    cancelReason\n    items {\n      id\n      medicationId\n      genericName\n      brandName\n      strength\n      form\n      dosage\n      frequency\n      route\n      durationDays\n      instructions\n      quantity\n      dispensedQuantity\n    }\n  }\n": typeof types.RecordPrescriptionFieldsFragmentDoc,
    "\n  fragment TimelineDiagnosisFields on Diagnosis {\n    hospitalName\n  }\n": typeof types.TimelineDiagnosisFieldsFragmentDoc,
    "\n  fragment TimelinePrescriptionFields on Prescription {\n    hospitalName\n    dispensations {\n      id\n      dispensedAt\n      pharmacyName\n      items {\n        prescriptionItemId\n        genericName\n        strength\n        quantity\n      }\n    }\n  }\n": typeof types.TimelinePrescriptionFieldsFragmentDoc,
};
const documents: Documents = {
    "\n  fragment StaffAccountFields on StaffAccount {\n    id\n    fullName\n    email\n    phone\n    role\n    status\n    createdAt\n    lastLoginAt\n    doctorId\n    specialty\n    licenseNumber\n    jobTitle\n    hospitals {\n      id\n      name\n    }\n    pharmacy {\n      id\n      name\n    }\n  }\n": types.StaffAccountFieldsFragmentDoc,
    "\n  query StaffAccounts {\n    staffAccounts(filter: { limit: 200 }) {\n      ...StaffAccountFields\n    }\n  }\n": types.StaffAccountsDocument,
    "\n  query PendingReviews {\n    breakGlassAccesses(unreviewedOnly: true, paging: { limit: 200 }) {\n      id\n    }\n  }\n": types.PendingReviewsDocument,
    "\n  mutation CreateStaffAccount($input: CreateStaffAccountInput!) {\n    createStaffAccount(input: $input) {\n      id\n      email\n    }\n  }\n": types.CreateStaffAccountDocument,
    "\n  mutation SetUserStatus($userId: ID!, $status: SettableAccountStatus!) {\n    setUserStatus(userId: $userId, status: $status) {\n      id\n      status\n    }\n  }\n": types.SetUserStatusDocument,
    "\n  mutation ResendInvitation($userId: ID!) {\n    resendStaffInvitation(userId: $userId)\n  }\n": types.ResendInvitationDocument,
    "\n  mutation AddDoctorToHospital($doctorId: ID!, $hospitalId: ID!) {\n    addDoctorToHospital(doctorId: $doctorId, hospitalId: $hospitalId)\n  }\n": types.AddDoctorToHospitalDocument,
    "\n  mutation RemoveDoctorFromHospital($doctorId: ID!, $hospitalId: ID!) {\n    removeDoctorFromHospital(doctorId: $doctorId, hospitalId: $hospitalId)\n  }\n": types.RemoveDoctorFromHospitalDocument,
    "\n  query Facilities {\n    hospitals(filter: { limit: 200 }) {\n      id\n      name\n      licenseNumber\n      governorate\n      city\n      address\n      phone\n      email\n      departments {\n        id\n        name\n      }\n    }\n    pharmacies(filter: { limit: 200 }) {\n      id\n      name\n      licenseNumber\n      governorate\n      city\n      address\n      phone\n    }\n  }\n": types.FacilitiesDocument,
    "\n  mutation CreateHospital($input: CreateHospitalInput!) {\n    createHospital(input: $input) {\n      id\n      name\n    }\n  }\n": types.CreateHospitalDocument,
    "\n  mutation CreatePharmacy($input: CreatePharmacyInput!) {\n    createPharmacy(input: $input) {\n      id\n      name\n    }\n  }\n": types.CreatePharmacyDocument,
    "\n  mutation CreateDepartment($hospitalId: ID!, $name: String!) {\n    createDepartment(hospitalId: $hospitalId, name: $name) {\n      id\n      name\n    }\n  }\n": types.CreateDepartmentDocument,
    "\n  query AuditEvents($filter: AuditFilter) {\n    auditEvents(filter: $filter) {\n      id\n      occurredAt\n      actorUserId\n      actorRole\n      actorName\n      action\n      entityType\n      entityId\n      patientId\n      details\n    }\n  }\n": types.AuditEventsDocument,
    "\n  query VerifyAuditChain {\n    verifyAuditChain {\n      valid\n      checkedRows\n      verifiedAt\n      problem {\n        kind\n        detail\n      }\n    }\n  }\n": types.VerifyAuditChainDocument,
    "\n  query BreakGlassAccesses {\n    breakGlassAccesses(unreviewedOnly: false, paging: { limit: 200 }) {\n      id\n      patientId\n      doctorUserId\n      doctorName\n      reason\n      startedAt\n      expiresAt\n      reviewedAt\n      outcome\n      reviewNotes\n      reviewedByName\n    }\n  }\n": types.BreakGlassAccessesDocument,
    "\n  mutation ReviewBreakGlass($id: ID!, $outcome: BreakGlassOutcome!, $notes: String) {\n    reviewBreakGlass(id: $id, outcome: $outcome, notes: $notes) {\n      id\n      reviewedAt\n      outcome\n      reviewNotes\n      reviewedByName\n    }\n  }\n": types.ReviewBreakGlassDocument,
    "\n  fragment AppointmentFields on Appointment {\n    id\n    status\n    start\n    end\n    requestedStart\n    reason\n    responseNote\n    cancelledByPatient\n    patientId\n    patientName\n    patientAge\n    doctorId\n    doctorName\n    doctorSpecialty\n    hospitalId\n    hospitalName\n    createdAt\n  }\n": types.AppointmentFieldsFragmentDoc,
    "\n  query MyAppointments {\n    myAppointments {\n      ...AppointmentFields\n    }\n  }\n": types.MyAppointmentsDocument,
    "\n  mutation RequestAppointment($input: RequestAppointmentInput!) {\n    requestAppointment(input: $input) {\n      ...AppointmentFields\n    }\n  }\n": types.RequestAppointmentDocument,
    "\n  mutation CancelMyAppointment($id: ID!) {\n    cancelMyAppointment(id: $id) {\n      ...AppointmentFields\n    }\n  }\n": types.CancelMyAppointmentDocument,
    "\n  query ClinicAppointments($past: Boolean!) {\n    clinicAppointments(past: $past) {\n      ...AppointmentFields\n    }\n  }\n": types.ClinicAppointmentsDocument,
    "\n  mutation ConfirmAppointment($id: ID!, $input: ConfirmAppointmentInput) {\n    confirmAppointment(id: $id, input: $input) {\n      ...AppointmentFields\n    }\n  }\n": types.ConfirmAppointmentDocument,
    "\n  mutation DeclineAppointment($id: ID!, $note: String!) {\n    declineAppointment(id: $id, note: $note) {\n      ...AppointmentFields\n    }\n  }\n": types.DeclineAppointmentDocument,
    "\n  mutation RecordAppointmentOutcome($id: ID!, $outcome: AppointmentOutcome!) {\n    recordAppointmentOutcome(id: $id, outcome: $outcome) {\n      ...AppointmentFields\n    }\n  }\n": types.RecordAppointmentOutcomeDocument,
    "\n  fragment AuthPayloadFields on AuthPayload {\n    accessToken\n    accessTokenExpiresAt\n    user {\n      id\n      email\n      fullName\n      role\n      permissions\n    }\n  }\n": types.AuthPayloadFieldsFragmentDoc,
    "\n  mutation Login($email: String!, $password: String!) {\n    login(email: $email, password: $password) {\n      ...AuthPayloadFields\n    }\n  }\n": types.LoginDocument,
    "\n  mutation RefreshSession {\n    refreshSession {\n      ...AuthPayloadFields\n    }\n  }\n": types.RefreshSessionDocument,
    "\n  mutation Logout {\n    logout\n  }\n": types.LogoutDocument,
    "\n  mutation RegisterPatient($input: RegisterPatientInput!) {\n    registerPatient(input: $input) {\n      userId\n      status\n      message\n    }\n  }\n": types.RegisterPatientDocument,
    "\n  mutation VerifyEmail($email: String!, $code: String!) {\n    verifyEmail(email: $email, code: $code) {\n      ...AuthPayloadFields\n    }\n  }\n": types.VerifyEmailDocument,
    "\n  mutation ResendVerificationCode($email: String!) {\n    resendVerificationCode(email: $email)\n  }\n": types.ResendVerificationCodeDocument,
    "\n  mutation ActivateAccount($email: String!, $code: String!, $password: String!) {\n    activateAccount(email: $email, code: $code, password: $password) {\n      ...AuthPayloadFields\n    }\n  }\n": types.ActivateAccountDocument,
    "\n  mutation CreatePrescription($input: CreatePrescriptionInput!) {\n    createPrescription(input: $input) {\n      prescription {\n        ...RecordPrescriptionFields\n        mine\n      }\n      warnings {\n        type\n        severity\n        medication\n        message\n      }\n    }\n  }\n": types.CreatePrescriptionDocument,
    "\n  mutation BreakGlass($patientId: ID!, $reason: String!, $durationMinutes: Int) {\n    breakGlass(patientId: $patientId, reason: $reason, durationMinutes: $durationMinutes) {\n      id\n      patientId\n      expiresAt\n    }\n  }\n": types.BreakGlassDocument,
    "\n  query MyEmergencyAccesses {\n    myEmergencyAccesses(paging: { limit: 100 }) {\n      id\n      patientId\n      patientName\n      reason\n      startedAt\n      expiresAt\n      active\n      reviewedAt\n      reviewOutcome\n    }\n  }\n": types.MyEmergencyAccessesDocument,
    "\n  query MyIssuedPrescriptions {\n    myIssuedPrescriptions(paging: { limit: 200 }) {\n      patientName\n      prescription {\n        ...RecordPrescriptionFields\n        patientId\n        mine\n      }\n    }\n  }\n": types.MyIssuedPrescriptionsDocument,
    "\n  query HospitalLabOrders {\n    hospitalLabOrders {\n      patientName\n      orderedBy\n      labReport {\n        id\n        patientId\n        testName\n        status\n        orderedAt\n        hospitalName\n      }\n    }\n  }\n": types.HospitalLabOrdersDocument,
    "\n  mutation RegisterAtIntake($input: IntakeInput!) {\n    registerPatientAtIntake(input: $input) {\n      patientId\n      firstName\n      lastName\n    }\n  }\n": types.RegisterAtIntakeDocument,
    "\n  mutation UpdatePatientDetails($patientId: ID!, $input: PatientDetailsInput!) {\n    updatePatientDemographics(patientId: $patientId, input: $input) {\n      ...RecordDemographicsFields\n    }\n  }\n": types.UpdatePatientDetailsDocument,
    "\n  mutation RecordLabResults($input: RecordLabResultsInput!) {\n    recordLabResults(input: $input) {\n      id\n      testName\n      status\n    }\n  }\n": types.RecordLabResultsDocument,
    "\n  query LinkTestMe {\n    me {\n      id\n    }\n  }\n": types.LinkTestMeDocument,
    "\n  query MyNotifications {\n    myNotifications(paging: { limit: 100 }) {\n      id\n      type\n      title\n      body\n      data\n      readAt\n      createdAt\n    }\n  }\n": types.MyNotificationsDocument,
    "\n  query UnreadNotifications {\n    myNotifications(unreadOnly: true, paging: { limit: 100 }) {\n      id\n    }\n  }\n": types.UnreadNotificationsDocument,
    "\n  mutation MarkNotificationsRead($ids: [ID!]!) {\n    markNotificationsRead(ids: $ids)\n  }\n": types.MarkNotificationsReadDocument,
    "\n  query Health {\n    health {\n      status\n      database\n    }\n  }\n": types.HealthDocument,
    "\n  query MyRecord {\n    myRecord {\n      patientId\n      demographics {\n        ...RecordDemographicsFields\n      }\n      allergies {\n        ...RecordAllergyFields\n      }\n      chronicConditions {\n        ...RecordConditionFields\n      }\n      encounters(paging: { limit: 200 }) {\n        ...RecordEncounterFields\n      }\n      diagnoses(paging: { limit: 200 }) {\n        ...RecordDiagnosisFields\n        ...TimelineDiagnosisFields\n      }\n      labReports(paging: { limit: 200 }) {\n        ...RecordLabFields\n      }\n      documents(paging: { limit: 200 }) {\n        ...RecordFileFields\n      }\n      prescriptions(paging: { limit: 200 }) {\n        ...RecordPrescriptionFields\n        ...TimelinePrescriptionFields\n      }\n    }\n  }\n": types.MyRecordDocument,
    "\n  mutation UpdateMyProfile($input: ContactDetailsInput!) {\n    updateMyProfile(input: $input) {\n      patientId\n      phone\n      address\n      governorate\n      emergencyContact {\n        name\n        phone\n        relation\n      }\n      updatedAt\n    }\n  }\n": types.UpdateMyProfileDocument,
    "\n  fragment ConsentFields on Consent {\n    id\n    granteeType\n    granteeId\n    granteeName\n    scopes\n    status\n    grantedAt\n    expiresAt\n    revokedAt\n    grantedByPatient\n  }\n": types.ConsentFieldsFragmentDoc,
    "\n  query MyConsents {\n    myConsents(includeInactive: true) {\n      ...ConsentFields\n    }\n  }\n": types.MyConsentsDocument,
    "\n  mutation GrantConsent($input: GrantConsentInput!) {\n    grantConsent(input: $input) {\n      ...ConsentFields\n    }\n  }\n": types.GrantConsentDocument,
    "\n  mutation ChangeConsent($id: ID!, $scopes: [RecordCategory!]!, $expiresAt: DateTime) {\n    changeConsent(id: $id, scopes: $scopes, expiresAt: $expiresAt) {\n      ...ConsentFields\n    }\n  }\n": types.ChangeConsentDocument,
    "\n  mutation RevokeConsent($id: ID!) {\n    revokeConsent(id: $id) {\n      ...ConsentFields\n    }\n  }\n": types.RevokeConsentDocument,
    "\n  query Directory($search: String!, $doctors: Boolean!, $hospitals: Boolean!, $pharmacies: Boolean!) {\n    doctors(filter: { search: $search, limit: 20 }) @include(if: $doctors) {\n      id\n      fullName\n      specialty\n      hospitals {\n        id\n        name\n      }\n    }\n    hospitals(filter: { search: $search, limit: 20 }) @include(if: $hospitals) {\n      id\n      name\n      city\n      governorate\n    }\n    pharmacies(filter: { search: $search, limit: 20 }) @include(if: $pharmacies) {\n      id\n      name\n      city\n      governorate\n    }\n  }\n": types.DirectoryDocument,
    "\n  query MyAccessLog($limit: Int!, $offset: Int!) {\n    myAccessLog(paging: { limit: $limit, offset: $offset }) {\n      id\n      occurredAt\n      action\n      entityType\n      section\n      basis\n      actorName\n      actorRole\n    }\n  }\n": types.MyAccessLogDocument,
    "\n  fragment EmergencyCardFields on EmergencyCard {\n    id\n    shows\n    createdAt\n    lastUsedAt\n    token\n  }\n": types.EmergencyCardFieldsFragmentDoc,
    "\n  query MyEmergencyCard {\n    myEmergencyCard {\n      ...EmergencyCardFields\n    }\n    myRecord {\n      patientId\n      demographics {\n        patientId\n        firstName\n        lastName\n        dateOfBirth\n        gender\n        bloodType\n        emergencyContact {\n          name\n          phone\n          relation\n        }\n      }\n      allergies {\n        id\n        allergen\n        medicationName\n        severity\n        isActive\n      }\n      chronicConditions {\n        id\n        conditionName\n        isActive\n      }\n    }\n  }\n": types.MyEmergencyCardDocument,
    "\n  mutation CreateEmergencyCard($shows: [EmergencyCardField!]!) {\n    createEmergencyCard(shows: $shows) {\n      ...EmergencyCardFields\n    }\n  }\n": types.CreateEmergencyCardDocument,
    "\n  mutation UpdateEmergencyCard($shows: [EmergencyCardField!]!) {\n    updateEmergencyCard(shows: $shows) {\n      ...EmergencyCardFields\n    }\n  }\n": types.UpdateEmergencyCardDocument,
    "\n  mutation RevokeEmergencyCard {\n    revokeEmergencyCard\n  }\n": types.RevokeEmergencyCardDocument,
    "\n  query EmergencyCardScan($token: String!) {\n    emergencyCard(token: $token) {\n      shows\n      firstName\n      lastName\n      age\n      gender\n      bloodType\n      allergies {\n        name\n        severity\n        reaction\n      }\n      conditions {\n        name\n        icd10Code\n      }\n      emergencyContact {\n        name\n        phone\n        relation\n      }\n    }\n  }\n": types.EmergencyCardScanDocument,
    "\n  fragment ReminderFields on MedicineReminder {\n    id\n    prescriptionItemId\n    prescriptionId\n    medicine\n    strength\n    dosage\n    frequency\n    times\n    timeZone\n    startsOn\n    endsOn\n  }\n": types.ReminderFieldsFragmentDoc,
    "\n  query MyReminders {\n    myReminders {\n      ...ReminderFields\n    }\n  }\n": types.MyRemindersDocument,
    "\n  mutation SetReminder($input: SetReminderInput!) {\n    setReminder(input: $input) {\n      ...ReminderFields\n    }\n  }\n": types.SetReminderDocument,
    "\n  mutation StopReminder($id: ID!) {\n    stopReminder(id: $id)\n  }\n": types.StopReminderDocument,
    "\n  fragment PharmacyPrescriptionFields on PharmacyPrescription {\n    signatureValid\n    patient {\n      firstName\n      lastName\n      age\n      gender\n    }\n    allergyAlerts {\n      medicationId\n      medication\n      severity\n    }\n    prescription {\n      ...RecordPrescriptionFields\n    }\n    dispensations {\n      id\n      dispensedAt\n      pharmacyName\n      byYourPharmacy\n      dispensedBy\n      notes\n      items {\n        prescriptionItemId\n        genericName\n        strength\n        quantity\n      }\n    }\n  }\n": types.PharmacyPrescriptionFieldsFragmentDoc,
    "\n  query PrescriptionByCode($code: String!) {\n    prescriptionByCode(code: $code) {\n      ...PharmacyPrescriptionFields\n    }\n  }\n": types.PrescriptionByCodeDocument,
    "\n  mutation DispensePrescription($code: String!, $items: [DispenseItemInput!]!, $notes: String) {\n    dispensePrescription(code: $code, items: $items, notes: $notes) {\n      ...PharmacyPrescriptionFields\n    }\n  }\n": types.DispensePrescriptionDocument,
    "\n  query PharmacyDispensations($paging: Paging) {\n    pharmacyDispensations(paging: $paging) {\n      id\n      dispensedAt\n      dispensedBy\n      publicCode\n      patientName\n      prescriptionStatus\n      notes\n      items {\n        prescriptionItemId\n        genericName\n        strength\n        quantity\n      }\n    }\n  }\n": types.PharmacyDispensationsDocument,
    "\n  query FindPatient($nationalId: String!) {\n    findPatient(nationalId: $nationalId) {\n      found\n      patientId\n      hasAccount\n      accessibleSections\n      emergencyAccessUntil\n      demographics {\n        patientId\n        firstName\n        lastName\n        dateOfBirth\n        gender\n        nationalIdMasked\n      }\n    }\n  }\n": types.FindPatientDocument,
    "\n  query SharedWithMe {\n    patientsSharedWithMe {\n      patientId\n      displayName\n      sections\n      expiresAt\n    }\n  }\n": types.SharedWithMeDocument,
    "\n  query PatientAccess($patientId: ID!) {\n    patientRecord(patientId: $patientId) {\n      patientId\n      accessibleSections\n      emergencyAccessUntil\n    }\n    patientsSharedWithMe {\n      patientId\n      expiresAt\n    }\n  }\n": types.PatientAccessDocument,
    "\n  query PatientRecord(\n    $patientId: ID!\n    $demographics: Boolean!\n    $encounters: Boolean!\n    $diagnoses: Boolean!\n    $prescriptions: Boolean!\n    $labs: Boolean!\n    $allergies: Boolean!\n    $conditions: Boolean!\n    $documents: Boolean!\n  ) {\n    patientRecord(patientId: $patientId) {\n      patientId\n      demographics @include(if: $demographics) {\n        ...RecordDemographicsFields\n      }\n      encounters(paging: { limit: 200 }) @include(if: $encounters) {\n        ...RecordEncounterFields\n      }\n      diagnoses(paging: { limit: 200 }) @include(if: $diagnoses) {\n        ...RecordDiagnosisFields\n        ...TimelineDiagnosisFields\n        mine\n      }\n      prescriptions(paging: { limit: 200 }) @include(if: $prescriptions) {\n        ...RecordPrescriptionFields\n        ...TimelinePrescriptionFields\n        mine\n      }\n      labReports(paging: { limit: 200 }) @include(if: $labs) {\n        ...RecordLabFields\n      }\n      allergies @include(if: $allergies) {\n        ...RecordAllergyFields\n      }\n      chronicConditions @include(if: $conditions) {\n        ...RecordConditionFields\n      }\n      documents(paging: { limit: 200 }) @include(if: $documents) {\n        ...RecordFileFields\n      }\n    }\n  }\n": types.PatientRecordDocument,
    "\n  query MyHospitals {\n    myHospitals {\n      id\n      name\n    }\n  }\n": types.MyHospitalsDocument,
    "\n  query Medications($search: String!) {\n    medications(filter: { search: $search, limit: 20 }) {\n      id\n      genericName\n      brandName\n      form\n      strength\n    }\n  }\n": types.MedicationsDocument,
    "\n  mutation CreateEncounter($input: CreateEncounterInput!) {\n    createEncounter(input: $input) {\n      ...RecordEncounterFields\n    }\n  }\n": types.CreateEncounterDocument,
    "\n  mutation AddDiagnosis($input: AddDiagnosisInput!) {\n    addDiagnosis(input: $input) {\n      ...RecordDiagnosisFields\n      mine\n    }\n  }\n": types.AddDiagnosisDocument,
    "\n  mutation UpdateDiagnosisStatus($id: ID!, $status: DiagnosisStatus!, $notes: String) {\n    updateDiagnosisStatus(id: $id, status: $status, notes: $notes) {\n      ...RecordDiagnosisFields\n      mine\n    }\n  }\n": types.UpdateDiagnosisStatusDocument,
    "\n  mutation CancelPrescription($id: ID!, $reason: String!) {\n    cancelPrescription(id: $id, reason: $reason) {\n      ...RecordPrescriptionFields\n      mine\n    }\n  }\n": types.CancelPrescriptionDocument,
    "\n  query HospitalDoctors($hospitalId: ID!) {\n    doctors(filter: { hospitalId: $hospitalId, limit: 200 }) {\n      id\n      fullName\n      specialty\n    }\n  }\n": types.HospitalDoctorsDocument,
    "\n  fragment RecordDemographicsFields on Demographics {\n    patientId\n    firstName\n    lastName\n    dateOfBirth\n    gender\n    bloodType\n    governorate\n    address\n    phone\n    nationalIdMasked\n    hasAccount\n    emergencyContact {\n      name\n      phone\n      relation\n    }\n    updatedAt\n  }\n": types.RecordDemographicsFieldsFragmentDoc,
    "\n  fragment RecordEncounterFields on Encounter {\n    id\n    type\n    occurredAt\n    chiefComplaint\n    notes\n    doctorName\n    hospitalName\n  }\n": types.RecordEncounterFieldsFragmentDoc,
    "\n  fragment RecordDiagnosisFields on Diagnosis {\n    id\n    encounterId\n    description\n    icd10Code\n    status\n    diagnosedAt\n    doctorName\n    notes\n  }\n": types.RecordDiagnosisFieldsFragmentDoc,
    "\n  fragment RecordAllergyFields on Allergy {\n    id\n    allergen\n    medicationId\n    medicationName\n    severity\n    reaction\n    isActive\n    createdAt\n  }\n": types.RecordAllergyFieldsFragmentDoc,
    "\n  fragment RecordConditionFields on ChronicCondition {\n    id\n    conditionName\n    icd10Code\n    diagnosedOn\n    isActive\n    notes\n  }\n": types.RecordConditionFieldsFragmentDoc,
    "\n  fragment RecordLabFields on LabReport {\n    id\n    testName\n    status\n    orderedAt\n    resultedAt\n    summary\n    hospitalName\n    fileId\n    results {\n      id\n      analyte\n      value\n      unit\n      referenceRange\n      flag\n    }\n  }\n": types.RecordLabFieldsFragmentDoc,
    "\n  fragment RecordFileFields on FileInfo {\n    id\n    category\n    originalName\n    mimeType\n    sizeBytes\n    createdAt\n    uploadedBy\n    downloadUrl\n  }\n": types.RecordFileFieldsFragmentDoc,
    "\n  fragment RecordPrescriptionFields on Prescription {\n    id\n    publicCode\n    status\n    issuedAt\n    expiresAt\n    doctorName\n    notes\n    cancelReason\n    items {\n      id\n      medicationId\n      genericName\n      brandName\n      strength\n      form\n      dosage\n      frequency\n      route\n      durationDays\n      instructions\n      quantity\n      dispensedQuantity\n    }\n  }\n": types.RecordPrescriptionFieldsFragmentDoc,
    "\n  fragment TimelineDiagnosisFields on Diagnosis {\n    hospitalName\n  }\n": types.TimelineDiagnosisFieldsFragmentDoc,
    "\n  fragment TimelinePrescriptionFields on Prescription {\n    hospitalName\n    dispensations {\n      id\n      dispensedAt\n      pharmacyName\n      items {\n        prescriptionItemId\n        genericName\n        strength\n        quantity\n      }\n    }\n  }\n": types.TimelinePrescriptionFieldsFragmentDoc,
};

/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 *
 *
 * @example
 * ```ts
 * const query = graphql(`query GetUser($id: ID!) { user(id: $id) { name } }`);
 * ```
 *
 * The query argument is unknown!
 * Please regenerate the types.
 */
export function graphql(source: string): unknown;

/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment StaffAccountFields on StaffAccount {\n    id\n    fullName\n    email\n    phone\n    role\n    status\n    createdAt\n    lastLoginAt\n    doctorId\n    specialty\n    licenseNumber\n    jobTitle\n    hospitals {\n      id\n      name\n    }\n    pharmacy {\n      id\n      name\n    }\n  }\n"): (typeof documents)["\n  fragment StaffAccountFields on StaffAccount {\n    id\n    fullName\n    email\n    phone\n    role\n    status\n    createdAt\n    lastLoginAt\n    doctorId\n    specialty\n    licenseNumber\n    jobTitle\n    hospitals {\n      id\n      name\n    }\n    pharmacy {\n      id\n      name\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query StaffAccounts {\n    staffAccounts(filter: { limit: 200 }) {\n      ...StaffAccountFields\n    }\n  }\n"): (typeof documents)["\n  query StaffAccounts {\n    staffAccounts(filter: { limit: 200 }) {\n      ...StaffAccountFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query PendingReviews {\n    breakGlassAccesses(unreviewedOnly: true, paging: { limit: 200 }) {\n      id\n    }\n  }\n"): (typeof documents)["\n  query PendingReviews {\n    breakGlassAccesses(unreviewedOnly: true, paging: { limit: 200 }) {\n      id\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateStaffAccount($input: CreateStaffAccountInput!) {\n    createStaffAccount(input: $input) {\n      id\n      email\n    }\n  }\n"): (typeof documents)["\n  mutation CreateStaffAccount($input: CreateStaffAccountInput!) {\n    createStaffAccount(input: $input) {\n      id\n      email\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetUserStatus($userId: ID!, $status: SettableAccountStatus!) {\n    setUserStatus(userId: $userId, status: $status) {\n      id\n      status\n    }\n  }\n"): (typeof documents)["\n  mutation SetUserStatus($userId: ID!, $status: SettableAccountStatus!) {\n    setUserStatus(userId: $userId, status: $status) {\n      id\n      status\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ResendInvitation($userId: ID!) {\n    resendStaffInvitation(userId: $userId)\n  }\n"): (typeof documents)["\n  mutation ResendInvitation($userId: ID!) {\n    resendStaffInvitation(userId: $userId)\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AddDoctorToHospital($doctorId: ID!, $hospitalId: ID!) {\n    addDoctorToHospital(doctorId: $doctorId, hospitalId: $hospitalId)\n  }\n"): (typeof documents)["\n  mutation AddDoctorToHospital($doctorId: ID!, $hospitalId: ID!) {\n    addDoctorToHospital(doctorId: $doctorId, hospitalId: $hospitalId)\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RemoveDoctorFromHospital($doctorId: ID!, $hospitalId: ID!) {\n    removeDoctorFromHospital(doctorId: $doctorId, hospitalId: $hospitalId)\n  }\n"): (typeof documents)["\n  mutation RemoveDoctorFromHospital($doctorId: ID!, $hospitalId: ID!) {\n    removeDoctorFromHospital(doctorId: $doctorId, hospitalId: $hospitalId)\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Facilities {\n    hospitals(filter: { limit: 200 }) {\n      id\n      name\n      licenseNumber\n      governorate\n      city\n      address\n      phone\n      email\n      departments {\n        id\n        name\n      }\n    }\n    pharmacies(filter: { limit: 200 }) {\n      id\n      name\n      licenseNumber\n      governorate\n      city\n      address\n      phone\n    }\n  }\n"): (typeof documents)["\n  query Facilities {\n    hospitals(filter: { limit: 200 }) {\n      id\n      name\n      licenseNumber\n      governorate\n      city\n      address\n      phone\n      email\n      departments {\n        id\n        name\n      }\n    }\n    pharmacies(filter: { limit: 200 }) {\n      id\n      name\n      licenseNumber\n      governorate\n      city\n      address\n      phone\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateHospital($input: CreateHospitalInput!) {\n    createHospital(input: $input) {\n      id\n      name\n    }\n  }\n"): (typeof documents)["\n  mutation CreateHospital($input: CreateHospitalInput!) {\n    createHospital(input: $input) {\n      id\n      name\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreatePharmacy($input: CreatePharmacyInput!) {\n    createPharmacy(input: $input) {\n      id\n      name\n    }\n  }\n"): (typeof documents)["\n  mutation CreatePharmacy($input: CreatePharmacyInput!) {\n    createPharmacy(input: $input) {\n      id\n      name\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateDepartment($hospitalId: ID!, $name: String!) {\n    createDepartment(hospitalId: $hospitalId, name: $name) {\n      id\n      name\n    }\n  }\n"): (typeof documents)["\n  mutation CreateDepartment($hospitalId: ID!, $name: String!) {\n    createDepartment(hospitalId: $hospitalId, name: $name) {\n      id\n      name\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query AuditEvents($filter: AuditFilter) {\n    auditEvents(filter: $filter) {\n      id\n      occurredAt\n      actorUserId\n      actorRole\n      actorName\n      action\n      entityType\n      entityId\n      patientId\n      details\n    }\n  }\n"): (typeof documents)["\n  query AuditEvents($filter: AuditFilter) {\n    auditEvents(filter: $filter) {\n      id\n      occurredAt\n      actorUserId\n      actorRole\n      actorName\n      action\n      entityType\n      entityId\n      patientId\n      details\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query VerifyAuditChain {\n    verifyAuditChain {\n      valid\n      checkedRows\n      verifiedAt\n      problem {\n        kind\n        detail\n      }\n    }\n  }\n"): (typeof documents)["\n  query VerifyAuditChain {\n    verifyAuditChain {\n      valid\n      checkedRows\n      verifiedAt\n      problem {\n        kind\n        detail\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query BreakGlassAccesses {\n    breakGlassAccesses(unreviewedOnly: false, paging: { limit: 200 }) {\n      id\n      patientId\n      doctorUserId\n      doctorName\n      reason\n      startedAt\n      expiresAt\n      reviewedAt\n      outcome\n      reviewNotes\n      reviewedByName\n    }\n  }\n"): (typeof documents)["\n  query BreakGlassAccesses {\n    breakGlassAccesses(unreviewedOnly: false, paging: { limit: 200 }) {\n      id\n      patientId\n      doctorUserId\n      doctorName\n      reason\n      startedAt\n      expiresAt\n      reviewedAt\n      outcome\n      reviewNotes\n      reviewedByName\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ReviewBreakGlass($id: ID!, $outcome: BreakGlassOutcome!, $notes: String) {\n    reviewBreakGlass(id: $id, outcome: $outcome, notes: $notes) {\n      id\n      reviewedAt\n      outcome\n      reviewNotes\n      reviewedByName\n    }\n  }\n"): (typeof documents)["\n  mutation ReviewBreakGlass($id: ID!, $outcome: BreakGlassOutcome!, $notes: String) {\n    reviewBreakGlass(id: $id, outcome: $outcome, notes: $notes) {\n      id\n      reviewedAt\n      outcome\n      reviewNotes\n      reviewedByName\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment AppointmentFields on Appointment {\n    id\n    status\n    start\n    end\n    requestedStart\n    reason\n    responseNote\n    cancelledByPatient\n    patientId\n    patientName\n    patientAge\n    doctorId\n    doctorName\n    doctorSpecialty\n    hospitalId\n    hospitalName\n    createdAt\n  }\n"): (typeof documents)["\n  fragment AppointmentFields on Appointment {\n    id\n    status\n    start\n    end\n    requestedStart\n    reason\n    responseNote\n    cancelledByPatient\n    patientId\n    patientName\n    patientAge\n    doctorId\n    doctorName\n    doctorSpecialty\n    hospitalId\n    hospitalName\n    createdAt\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query MyAppointments {\n    myAppointments {\n      ...AppointmentFields\n    }\n  }\n"): (typeof documents)["\n  query MyAppointments {\n    myAppointments {\n      ...AppointmentFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RequestAppointment($input: RequestAppointmentInput!) {\n    requestAppointment(input: $input) {\n      ...AppointmentFields\n    }\n  }\n"): (typeof documents)["\n  mutation RequestAppointment($input: RequestAppointmentInput!) {\n    requestAppointment(input: $input) {\n      ...AppointmentFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CancelMyAppointment($id: ID!) {\n    cancelMyAppointment(id: $id) {\n      ...AppointmentFields\n    }\n  }\n"): (typeof documents)["\n  mutation CancelMyAppointment($id: ID!) {\n    cancelMyAppointment(id: $id) {\n      ...AppointmentFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ClinicAppointments($past: Boolean!) {\n    clinicAppointments(past: $past) {\n      ...AppointmentFields\n    }\n  }\n"): (typeof documents)["\n  query ClinicAppointments($past: Boolean!) {\n    clinicAppointments(past: $past) {\n      ...AppointmentFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ConfirmAppointment($id: ID!, $input: ConfirmAppointmentInput) {\n    confirmAppointment(id: $id, input: $input) {\n      ...AppointmentFields\n    }\n  }\n"): (typeof documents)["\n  mutation ConfirmAppointment($id: ID!, $input: ConfirmAppointmentInput) {\n    confirmAppointment(id: $id, input: $input) {\n      ...AppointmentFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeclineAppointment($id: ID!, $note: String!) {\n    declineAppointment(id: $id, note: $note) {\n      ...AppointmentFields\n    }\n  }\n"): (typeof documents)["\n  mutation DeclineAppointment($id: ID!, $note: String!) {\n    declineAppointment(id: $id, note: $note) {\n      ...AppointmentFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RecordAppointmentOutcome($id: ID!, $outcome: AppointmentOutcome!) {\n    recordAppointmentOutcome(id: $id, outcome: $outcome) {\n      ...AppointmentFields\n    }\n  }\n"): (typeof documents)["\n  mutation RecordAppointmentOutcome($id: ID!, $outcome: AppointmentOutcome!) {\n    recordAppointmentOutcome(id: $id, outcome: $outcome) {\n      ...AppointmentFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment AuthPayloadFields on AuthPayload {\n    accessToken\n    accessTokenExpiresAt\n    user {\n      id\n      email\n      fullName\n      role\n      permissions\n    }\n  }\n"): (typeof documents)["\n  fragment AuthPayloadFields on AuthPayload {\n    accessToken\n    accessTokenExpiresAt\n    user {\n      id\n      email\n      fullName\n      role\n      permissions\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation Login($email: String!, $password: String!) {\n    login(email: $email, password: $password) {\n      ...AuthPayloadFields\n    }\n  }\n"): (typeof documents)["\n  mutation Login($email: String!, $password: String!) {\n    login(email: $email, password: $password) {\n      ...AuthPayloadFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RefreshSession {\n    refreshSession {\n      ...AuthPayloadFields\n    }\n  }\n"): (typeof documents)["\n  mutation RefreshSession {\n    refreshSession {\n      ...AuthPayloadFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation Logout {\n    logout\n  }\n"): (typeof documents)["\n  mutation Logout {\n    logout\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RegisterPatient($input: RegisterPatientInput!) {\n    registerPatient(input: $input) {\n      userId\n      status\n      message\n    }\n  }\n"): (typeof documents)["\n  mutation RegisterPatient($input: RegisterPatientInput!) {\n    registerPatient(input: $input) {\n      userId\n      status\n      message\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation VerifyEmail($email: String!, $code: String!) {\n    verifyEmail(email: $email, code: $code) {\n      ...AuthPayloadFields\n    }\n  }\n"): (typeof documents)["\n  mutation VerifyEmail($email: String!, $code: String!) {\n    verifyEmail(email: $email, code: $code) {\n      ...AuthPayloadFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ResendVerificationCode($email: String!) {\n    resendVerificationCode(email: $email)\n  }\n"): (typeof documents)["\n  mutation ResendVerificationCode($email: String!) {\n    resendVerificationCode(email: $email)\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ActivateAccount($email: String!, $code: String!, $password: String!) {\n    activateAccount(email: $email, code: $code, password: $password) {\n      ...AuthPayloadFields\n    }\n  }\n"): (typeof documents)["\n  mutation ActivateAccount($email: String!, $code: String!, $password: String!) {\n    activateAccount(email: $email, code: $code, password: $password) {\n      ...AuthPayloadFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreatePrescription($input: CreatePrescriptionInput!) {\n    createPrescription(input: $input) {\n      prescription {\n        ...RecordPrescriptionFields\n        mine\n      }\n      warnings {\n        type\n        severity\n        medication\n        message\n      }\n    }\n  }\n"): (typeof documents)["\n  mutation CreatePrescription($input: CreatePrescriptionInput!) {\n    createPrescription(input: $input) {\n      prescription {\n        ...RecordPrescriptionFields\n        mine\n      }\n      warnings {\n        type\n        severity\n        medication\n        message\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation BreakGlass($patientId: ID!, $reason: String!, $durationMinutes: Int) {\n    breakGlass(patientId: $patientId, reason: $reason, durationMinutes: $durationMinutes) {\n      id\n      patientId\n      expiresAt\n    }\n  }\n"): (typeof documents)["\n  mutation BreakGlass($patientId: ID!, $reason: String!, $durationMinutes: Int) {\n    breakGlass(patientId: $patientId, reason: $reason, durationMinutes: $durationMinutes) {\n      id\n      patientId\n      expiresAt\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query MyEmergencyAccesses {\n    myEmergencyAccesses(paging: { limit: 100 }) {\n      id\n      patientId\n      patientName\n      reason\n      startedAt\n      expiresAt\n      active\n      reviewedAt\n      reviewOutcome\n    }\n  }\n"): (typeof documents)["\n  query MyEmergencyAccesses {\n    myEmergencyAccesses(paging: { limit: 100 }) {\n      id\n      patientId\n      patientName\n      reason\n      startedAt\n      expiresAt\n      active\n      reviewedAt\n      reviewOutcome\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query MyIssuedPrescriptions {\n    myIssuedPrescriptions(paging: { limit: 200 }) {\n      patientName\n      prescription {\n        ...RecordPrescriptionFields\n        patientId\n        mine\n      }\n    }\n  }\n"): (typeof documents)["\n  query MyIssuedPrescriptions {\n    myIssuedPrescriptions(paging: { limit: 200 }) {\n      patientName\n      prescription {\n        ...RecordPrescriptionFields\n        patientId\n        mine\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query HospitalLabOrders {\n    hospitalLabOrders {\n      patientName\n      orderedBy\n      labReport {\n        id\n        patientId\n        testName\n        status\n        orderedAt\n        hospitalName\n      }\n    }\n  }\n"): (typeof documents)["\n  query HospitalLabOrders {\n    hospitalLabOrders {\n      patientName\n      orderedBy\n      labReport {\n        id\n        patientId\n        testName\n        status\n        orderedAt\n        hospitalName\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RegisterAtIntake($input: IntakeInput!) {\n    registerPatientAtIntake(input: $input) {\n      patientId\n      firstName\n      lastName\n    }\n  }\n"): (typeof documents)["\n  mutation RegisterAtIntake($input: IntakeInput!) {\n    registerPatientAtIntake(input: $input) {\n      patientId\n      firstName\n      lastName\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdatePatientDetails($patientId: ID!, $input: PatientDetailsInput!) {\n    updatePatientDemographics(patientId: $patientId, input: $input) {\n      ...RecordDemographicsFields\n    }\n  }\n"): (typeof documents)["\n  mutation UpdatePatientDetails($patientId: ID!, $input: PatientDetailsInput!) {\n    updatePatientDemographics(patientId: $patientId, input: $input) {\n      ...RecordDemographicsFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RecordLabResults($input: RecordLabResultsInput!) {\n    recordLabResults(input: $input) {\n      id\n      testName\n      status\n    }\n  }\n"): (typeof documents)["\n  mutation RecordLabResults($input: RecordLabResultsInput!) {\n    recordLabResults(input: $input) {\n      id\n      testName\n      status\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query LinkTestMe {\n    me {\n      id\n    }\n  }\n"): (typeof documents)["\n  query LinkTestMe {\n    me {\n      id\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query MyNotifications {\n    myNotifications(paging: { limit: 100 }) {\n      id\n      type\n      title\n      body\n      data\n      readAt\n      createdAt\n    }\n  }\n"): (typeof documents)["\n  query MyNotifications {\n    myNotifications(paging: { limit: 100 }) {\n      id\n      type\n      title\n      body\n      data\n      readAt\n      createdAt\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query UnreadNotifications {\n    myNotifications(unreadOnly: true, paging: { limit: 100 }) {\n      id\n    }\n  }\n"): (typeof documents)["\n  query UnreadNotifications {\n    myNotifications(unreadOnly: true, paging: { limit: 100 }) {\n      id\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MarkNotificationsRead($ids: [ID!]!) {\n    markNotificationsRead(ids: $ids)\n  }\n"): (typeof documents)["\n  mutation MarkNotificationsRead($ids: [ID!]!) {\n    markNotificationsRead(ids: $ids)\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Health {\n    health {\n      status\n      database\n    }\n  }\n"): (typeof documents)["\n  query Health {\n    health {\n      status\n      database\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query MyRecord {\n    myRecord {\n      patientId\n      demographics {\n        ...RecordDemographicsFields\n      }\n      allergies {\n        ...RecordAllergyFields\n      }\n      chronicConditions {\n        ...RecordConditionFields\n      }\n      encounters(paging: { limit: 200 }) {\n        ...RecordEncounterFields\n      }\n      diagnoses(paging: { limit: 200 }) {\n        ...RecordDiagnosisFields\n        ...TimelineDiagnosisFields\n      }\n      labReports(paging: { limit: 200 }) {\n        ...RecordLabFields\n      }\n      documents(paging: { limit: 200 }) {\n        ...RecordFileFields\n      }\n      prescriptions(paging: { limit: 200 }) {\n        ...RecordPrescriptionFields\n        ...TimelinePrescriptionFields\n      }\n    }\n  }\n"): (typeof documents)["\n  query MyRecord {\n    myRecord {\n      patientId\n      demographics {\n        ...RecordDemographicsFields\n      }\n      allergies {\n        ...RecordAllergyFields\n      }\n      chronicConditions {\n        ...RecordConditionFields\n      }\n      encounters(paging: { limit: 200 }) {\n        ...RecordEncounterFields\n      }\n      diagnoses(paging: { limit: 200 }) {\n        ...RecordDiagnosisFields\n        ...TimelineDiagnosisFields\n      }\n      labReports(paging: { limit: 200 }) {\n        ...RecordLabFields\n      }\n      documents(paging: { limit: 200 }) {\n        ...RecordFileFields\n      }\n      prescriptions(paging: { limit: 200 }) {\n        ...RecordPrescriptionFields\n        ...TimelinePrescriptionFields\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateMyProfile($input: ContactDetailsInput!) {\n    updateMyProfile(input: $input) {\n      patientId\n      phone\n      address\n      governorate\n      emergencyContact {\n        name\n        phone\n        relation\n      }\n      updatedAt\n    }\n  }\n"): (typeof documents)["\n  mutation UpdateMyProfile($input: ContactDetailsInput!) {\n    updateMyProfile(input: $input) {\n      patientId\n      phone\n      address\n      governorate\n      emergencyContact {\n        name\n        phone\n        relation\n      }\n      updatedAt\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment ConsentFields on Consent {\n    id\n    granteeType\n    granteeId\n    granteeName\n    scopes\n    status\n    grantedAt\n    expiresAt\n    revokedAt\n    grantedByPatient\n  }\n"): (typeof documents)["\n  fragment ConsentFields on Consent {\n    id\n    granteeType\n    granteeId\n    granteeName\n    scopes\n    status\n    grantedAt\n    expiresAt\n    revokedAt\n    grantedByPatient\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query MyConsents {\n    myConsents(includeInactive: true) {\n      ...ConsentFields\n    }\n  }\n"): (typeof documents)["\n  query MyConsents {\n    myConsents(includeInactive: true) {\n      ...ConsentFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation GrantConsent($input: GrantConsentInput!) {\n    grantConsent(input: $input) {\n      ...ConsentFields\n    }\n  }\n"): (typeof documents)["\n  mutation GrantConsent($input: GrantConsentInput!) {\n    grantConsent(input: $input) {\n      ...ConsentFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ChangeConsent($id: ID!, $scopes: [RecordCategory!]!, $expiresAt: DateTime) {\n    changeConsent(id: $id, scopes: $scopes, expiresAt: $expiresAt) {\n      ...ConsentFields\n    }\n  }\n"): (typeof documents)["\n  mutation ChangeConsent($id: ID!, $scopes: [RecordCategory!]!, $expiresAt: DateTime) {\n    changeConsent(id: $id, scopes: $scopes, expiresAt: $expiresAt) {\n      ...ConsentFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RevokeConsent($id: ID!) {\n    revokeConsent(id: $id) {\n      ...ConsentFields\n    }\n  }\n"): (typeof documents)["\n  mutation RevokeConsent($id: ID!) {\n    revokeConsent(id: $id) {\n      ...ConsentFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Directory($search: String!, $doctors: Boolean!, $hospitals: Boolean!, $pharmacies: Boolean!) {\n    doctors(filter: { search: $search, limit: 20 }) @include(if: $doctors) {\n      id\n      fullName\n      specialty\n      hospitals {\n        id\n        name\n      }\n    }\n    hospitals(filter: { search: $search, limit: 20 }) @include(if: $hospitals) {\n      id\n      name\n      city\n      governorate\n    }\n    pharmacies(filter: { search: $search, limit: 20 }) @include(if: $pharmacies) {\n      id\n      name\n      city\n      governorate\n    }\n  }\n"): (typeof documents)["\n  query Directory($search: String!, $doctors: Boolean!, $hospitals: Boolean!, $pharmacies: Boolean!) {\n    doctors(filter: { search: $search, limit: 20 }) @include(if: $doctors) {\n      id\n      fullName\n      specialty\n      hospitals {\n        id\n        name\n      }\n    }\n    hospitals(filter: { search: $search, limit: 20 }) @include(if: $hospitals) {\n      id\n      name\n      city\n      governorate\n    }\n    pharmacies(filter: { search: $search, limit: 20 }) @include(if: $pharmacies) {\n      id\n      name\n      city\n      governorate\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query MyAccessLog($limit: Int!, $offset: Int!) {\n    myAccessLog(paging: { limit: $limit, offset: $offset }) {\n      id\n      occurredAt\n      action\n      entityType\n      section\n      basis\n      actorName\n      actorRole\n    }\n  }\n"): (typeof documents)["\n  query MyAccessLog($limit: Int!, $offset: Int!) {\n    myAccessLog(paging: { limit: $limit, offset: $offset }) {\n      id\n      occurredAt\n      action\n      entityType\n      section\n      basis\n      actorName\n      actorRole\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment EmergencyCardFields on EmergencyCard {\n    id\n    shows\n    createdAt\n    lastUsedAt\n    token\n  }\n"): (typeof documents)["\n  fragment EmergencyCardFields on EmergencyCard {\n    id\n    shows\n    createdAt\n    lastUsedAt\n    token\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query MyEmergencyCard {\n    myEmergencyCard {\n      ...EmergencyCardFields\n    }\n    myRecord {\n      patientId\n      demographics {\n        patientId\n        firstName\n        lastName\n        dateOfBirth\n        gender\n        bloodType\n        emergencyContact {\n          name\n          phone\n          relation\n        }\n      }\n      allergies {\n        id\n        allergen\n        medicationName\n        severity\n        isActive\n      }\n      chronicConditions {\n        id\n        conditionName\n        isActive\n      }\n    }\n  }\n"): (typeof documents)["\n  query MyEmergencyCard {\n    myEmergencyCard {\n      ...EmergencyCardFields\n    }\n    myRecord {\n      patientId\n      demographics {\n        patientId\n        firstName\n        lastName\n        dateOfBirth\n        gender\n        bloodType\n        emergencyContact {\n          name\n          phone\n          relation\n        }\n      }\n      allergies {\n        id\n        allergen\n        medicationName\n        severity\n        isActive\n      }\n      chronicConditions {\n        id\n        conditionName\n        isActive\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateEmergencyCard($shows: [EmergencyCardField!]!) {\n    createEmergencyCard(shows: $shows) {\n      ...EmergencyCardFields\n    }\n  }\n"): (typeof documents)["\n  mutation CreateEmergencyCard($shows: [EmergencyCardField!]!) {\n    createEmergencyCard(shows: $shows) {\n      ...EmergencyCardFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateEmergencyCard($shows: [EmergencyCardField!]!) {\n    updateEmergencyCard(shows: $shows) {\n      ...EmergencyCardFields\n    }\n  }\n"): (typeof documents)["\n  mutation UpdateEmergencyCard($shows: [EmergencyCardField!]!) {\n    updateEmergencyCard(shows: $shows) {\n      ...EmergencyCardFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RevokeEmergencyCard {\n    revokeEmergencyCard\n  }\n"): (typeof documents)["\n  mutation RevokeEmergencyCard {\n    revokeEmergencyCard\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query EmergencyCardScan($token: String!) {\n    emergencyCard(token: $token) {\n      shows\n      firstName\n      lastName\n      age\n      gender\n      bloodType\n      allergies {\n        name\n        severity\n        reaction\n      }\n      conditions {\n        name\n        icd10Code\n      }\n      emergencyContact {\n        name\n        phone\n        relation\n      }\n    }\n  }\n"): (typeof documents)["\n  query EmergencyCardScan($token: String!) {\n    emergencyCard(token: $token) {\n      shows\n      firstName\n      lastName\n      age\n      gender\n      bloodType\n      allergies {\n        name\n        severity\n        reaction\n      }\n      conditions {\n        name\n        icd10Code\n      }\n      emergencyContact {\n        name\n        phone\n        relation\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment ReminderFields on MedicineReminder {\n    id\n    prescriptionItemId\n    prescriptionId\n    medicine\n    strength\n    dosage\n    frequency\n    times\n    timeZone\n    startsOn\n    endsOn\n  }\n"): (typeof documents)["\n  fragment ReminderFields on MedicineReminder {\n    id\n    prescriptionItemId\n    prescriptionId\n    medicine\n    strength\n    dosage\n    frequency\n    times\n    timeZone\n    startsOn\n    endsOn\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query MyReminders {\n    myReminders {\n      ...ReminderFields\n    }\n  }\n"): (typeof documents)["\n  query MyReminders {\n    myReminders {\n      ...ReminderFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SetReminder($input: SetReminderInput!) {\n    setReminder(input: $input) {\n      ...ReminderFields\n    }\n  }\n"): (typeof documents)["\n  mutation SetReminder($input: SetReminderInput!) {\n    setReminder(input: $input) {\n      ...ReminderFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation StopReminder($id: ID!) {\n    stopReminder(id: $id)\n  }\n"): (typeof documents)["\n  mutation StopReminder($id: ID!) {\n    stopReminder(id: $id)\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment PharmacyPrescriptionFields on PharmacyPrescription {\n    signatureValid\n    patient {\n      firstName\n      lastName\n      age\n      gender\n    }\n    allergyAlerts {\n      medicationId\n      medication\n      severity\n    }\n    prescription {\n      ...RecordPrescriptionFields\n    }\n    dispensations {\n      id\n      dispensedAt\n      pharmacyName\n      byYourPharmacy\n      dispensedBy\n      notes\n      items {\n        prescriptionItemId\n        genericName\n        strength\n        quantity\n      }\n    }\n  }\n"): (typeof documents)["\n  fragment PharmacyPrescriptionFields on PharmacyPrescription {\n    signatureValid\n    patient {\n      firstName\n      lastName\n      age\n      gender\n    }\n    allergyAlerts {\n      medicationId\n      medication\n      severity\n    }\n    prescription {\n      ...RecordPrescriptionFields\n    }\n    dispensations {\n      id\n      dispensedAt\n      pharmacyName\n      byYourPharmacy\n      dispensedBy\n      notes\n      items {\n        prescriptionItemId\n        genericName\n        strength\n        quantity\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query PrescriptionByCode($code: String!) {\n    prescriptionByCode(code: $code) {\n      ...PharmacyPrescriptionFields\n    }\n  }\n"): (typeof documents)["\n  query PrescriptionByCode($code: String!) {\n    prescriptionByCode(code: $code) {\n      ...PharmacyPrescriptionFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DispensePrescription($code: String!, $items: [DispenseItemInput!]!, $notes: String) {\n    dispensePrescription(code: $code, items: $items, notes: $notes) {\n      ...PharmacyPrescriptionFields\n    }\n  }\n"): (typeof documents)["\n  mutation DispensePrescription($code: String!, $items: [DispenseItemInput!]!, $notes: String) {\n    dispensePrescription(code: $code, items: $items, notes: $notes) {\n      ...PharmacyPrescriptionFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query PharmacyDispensations($paging: Paging) {\n    pharmacyDispensations(paging: $paging) {\n      id\n      dispensedAt\n      dispensedBy\n      publicCode\n      patientName\n      prescriptionStatus\n      notes\n      items {\n        prescriptionItemId\n        genericName\n        strength\n        quantity\n      }\n    }\n  }\n"): (typeof documents)["\n  query PharmacyDispensations($paging: Paging) {\n    pharmacyDispensations(paging: $paging) {\n      id\n      dispensedAt\n      dispensedBy\n      publicCode\n      patientName\n      prescriptionStatus\n      notes\n      items {\n        prescriptionItemId\n        genericName\n        strength\n        quantity\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query FindPatient($nationalId: String!) {\n    findPatient(nationalId: $nationalId) {\n      found\n      patientId\n      hasAccount\n      accessibleSections\n      emergencyAccessUntil\n      demographics {\n        patientId\n        firstName\n        lastName\n        dateOfBirth\n        gender\n        nationalIdMasked\n      }\n    }\n  }\n"): (typeof documents)["\n  query FindPatient($nationalId: String!) {\n    findPatient(nationalId: $nationalId) {\n      found\n      patientId\n      hasAccount\n      accessibleSections\n      emergencyAccessUntil\n      demographics {\n        patientId\n        firstName\n        lastName\n        dateOfBirth\n        gender\n        nationalIdMasked\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query SharedWithMe {\n    patientsSharedWithMe {\n      patientId\n      displayName\n      sections\n      expiresAt\n    }\n  }\n"): (typeof documents)["\n  query SharedWithMe {\n    patientsSharedWithMe {\n      patientId\n      displayName\n      sections\n      expiresAt\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query PatientAccess($patientId: ID!) {\n    patientRecord(patientId: $patientId) {\n      patientId\n      accessibleSections\n      emergencyAccessUntil\n    }\n    patientsSharedWithMe {\n      patientId\n      expiresAt\n    }\n  }\n"): (typeof documents)["\n  query PatientAccess($patientId: ID!) {\n    patientRecord(patientId: $patientId) {\n      patientId\n      accessibleSections\n      emergencyAccessUntil\n    }\n    patientsSharedWithMe {\n      patientId\n      expiresAt\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query PatientRecord(\n    $patientId: ID!\n    $demographics: Boolean!\n    $encounters: Boolean!\n    $diagnoses: Boolean!\n    $prescriptions: Boolean!\n    $labs: Boolean!\n    $allergies: Boolean!\n    $conditions: Boolean!\n    $documents: Boolean!\n  ) {\n    patientRecord(patientId: $patientId) {\n      patientId\n      demographics @include(if: $demographics) {\n        ...RecordDemographicsFields\n      }\n      encounters(paging: { limit: 200 }) @include(if: $encounters) {\n        ...RecordEncounterFields\n      }\n      diagnoses(paging: { limit: 200 }) @include(if: $diagnoses) {\n        ...RecordDiagnosisFields\n        ...TimelineDiagnosisFields\n        mine\n      }\n      prescriptions(paging: { limit: 200 }) @include(if: $prescriptions) {\n        ...RecordPrescriptionFields\n        ...TimelinePrescriptionFields\n        mine\n      }\n      labReports(paging: { limit: 200 }) @include(if: $labs) {\n        ...RecordLabFields\n      }\n      allergies @include(if: $allergies) {\n        ...RecordAllergyFields\n      }\n      chronicConditions @include(if: $conditions) {\n        ...RecordConditionFields\n      }\n      documents(paging: { limit: 200 }) @include(if: $documents) {\n        ...RecordFileFields\n      }\n    }\n  }\n"): (typeof documents)["\n  query PatientRecord(\n    $patientId: ID!\n    $demographics: Boolean!\n    $encounters: Boolean!\n    $diagnoses: Boolean!\n    $prescriptions: Boolean!\n    $labs: Boolean!\n    $allergies: Boolean!\n    $conditions: Boolean!\n    $documents: Boolean!\n  ) {\n    patientRecord(patientId: $patientId) {\n      patientId\n      demographics @include(if: $demographics) {\n        ...RecordDemographicsFields\n      }\n      encounters(paging: { limit: 200 }) @include(if: $encounters) {\n        ...RecordEncounterFields\n      }\n      diagnoses(paging: { limit: 200 }) @include(if: $diagnoses) {\n        ...RecordDiagnosisFields\n        ...TimelineDiagnosisFields\n        mine\n      }\n      prescriptions(paging: { limit: 200 }) @include(if: $prescriptions) {\n        ...RecordPrescriptionFields\n        ...TimelinePrescriptionFields\n        mine\n      }\n      labReports(paging: { limit: 200 }) @include(if: $labs) {\n        ...RecordLabFields\n      }\n      allergies @include(if: $allergies) {\n        ...RecordAllergyFields\n      }\n      chronicConditions @include(if: $conditions) {\n        ...RecordConditionFields\n      }\n      documents(paging: { limit: 200 }) @include(if: $documents) {\n        ...RecordFileFields\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query MyHospitals {\n    myHospitals {\n      id\n      name\n    }\n  }\n"): (typeof documents)["\n  query MyHospitals {\n    myHospitals {\n      id\n      name\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Medications($search: String!) {\n    medications(filter: { search: $search, limit: 20 }) {\n      id\n      genericName\n      brandName\n      form\n      strength\n    }\n  }\n"): (typeof documents)["\n  query Medications($search: String!) {\n    medications(filter: { search: $search, limit: 20 }) {\n      id\n      genericName\n      brandName\n      form\n      strength\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateEncounter($input: CreateEncounterInput!) {\n    createEncounter(input: $input) {\n      ...RecordEncounterFields\n    }\n  }\n"): (typeof documents)["\n  mutation CreateEncounter($input: CreateEncounterInput!) {\n    createEncounter(input: $input) {\n      ...RecordEncounterFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AddDiagnosis($input: AddDiagnosisInput!) {\n    addDiagnosis(input: $input) {\n      ...RecordDiagnosisFields\n      mine\n    }\n  }\n"): (typeof documents)["\n  mutation AddDiagnosis($input: AddDiagnosisInput!) {\n    addDiagnosis(input: $input) {\n      ...RecordDiagnosisFields\n      mine\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateDiagnosisStatus($id: ID!, $status: DiagnosisStatus!, $notes: String) {\n    updateDiagnosisStatus(id: $id, status: $status, notes: $notes) {\n      ...RecordDiagnosisFields\n      mine\n    }\n  }\n"): (typeof documents)["\n  mutation UpdateDiagnosisStatus($id: ID!, $status: DiagnosisStatus!, $notes: String) {\n    updateDiagnosisStatus(id: $id, status: $status, notes: $notes) {\n      ...RecordDiagnosisFields\n      mine\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CancelPrescription($id: ID!, $reason: String!) {\n    cancelPrescription(id: $id, reason: $reason) {\n      ...RecordPrescriptionFields\n      mine\n    }\n  }\n"): (typeof documents)["\n  mutation CancelPrescription($id: ID!, $reason: String!) {\n    cancelPrescription(id: $id, reason: $reason) {\n      ...RecordPrescriptionFields\n      mine\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query HospitalDoctors($hospitalId: ID!) {\n    doctors(filter: { hospitalId: $hospitalId, limit: 200 }) {\n      id\n      fullName\n      specialty\n    }\n  }\n"): (typeof documents)["\n  query HospitalDoctors($hospitalId: ID!) {\n    doctors(filter: { hospitalId: $hospitalId, limit: 200 }) {\n      id\n      fullName\n      specialty\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment RecordDemographicsFields on Demographics {\n    patientId\n    firstName\n    lastName\n    dateOfBirth\n    gender\n    bloodType\n    governorate\n    address\n    phone\n    nationalIdMasked\n    hasAccount\n    emergencyContact {\n      name\n      phone\n      relation\n    }\n    updatedAt\n  }\n"): (typeof documents)["\n  fragment RecordDemographicsFields on Demographics {\n    patientId\n    firstName\n    lastName\n    dateOfBirth\n    gender\n    bloodType\n    governorate\n    address\n    phone\n    nationalIdMasked\n    hasAccount\n    emergencyContact {\n      name\n      phone\n      relation\n    }\n    updatedAt\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment RecordEncounterFields on Encounter {\n    id\n    type\n    occurredAt\n    chiefComplaint\n    notes\n    doctorName\n    hospitalName\n  }\n"): (typeof documents)["\n  fragment RecordEncounterFields on Encounter {\n    id\n    type\n    occurredAt\n    chiefComplaint\n    notes\n    doctorName\n    hospitalName\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment RecordDiagnosisFields on Diagnosis {\n    id\n    encounterId\n    description\n    icd10Code\n    status\n    diagnosedAt\n    doctorName\n    notes\n  }\n"): (typeof documents)["\n  fragment RecordDiagnosisFields on Diagnosis {\n    id\n    encounterId\n    description\n    icd10Code\n    status\n    diagnosedAt\n    doctorName\n    notes\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment RecordAllergyFields on Allergy {\n    id\n    allergen\n    medicationId\n    medicationName\n    severity\n    reaction\n    isActive\n    createdAt\n  }\n"): (typeof documents)["\n  fragment RecordAllergyFields on Allergy {\n    id\n    allergen\n    medicationId\n    medicationName\n    severity\n    reaction\n    isActive\n    createdAt\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment RecordConditionFields on ChronicCondition {\n    id\n    conditionName\n    icd10Code\n    diagnosedOn\n    isActive\n    notes\n  }\n"): (typeof documents)["\n  fragment RecordConditionFields on ChronicCondition {\n    id\n    conditionName\n    icd10Code\n    diagnosedOn\n    isActive\n    notes\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment RecordLabFields on LabReport {\n    id\n    testName\n    status\n    orderedAt\n    resultedAt\n    summary\n    hospitalName\n    fileId\n    results {\n      id\n      analyte\n      value\n      unit\n      referenceRange\n      flag\n    }\n  }\n"): (typeof documents)["\n  fragment RecordLabFields on LabReport {\n    id\n    testName\n    status\n    orderedAt\n    resultedAt\n    summary\n    hospitalName\n    fileId\n    results {\n      id\n      analyte\n      value\n      unit\n      referenceRange\n      flag\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment RecordFileFields on FileInfo {\n    id\n    category\n    originalName\n    mimeType\n    sizeBytes\n    createdAt\n    uploadedBy\n    downloadUrl\n  }\n"): (typeof documents)["\n  fragment RecordFileFields on FileInfo {\n    id\n    category\n    originalName\n    mimeType\n    sizeBytes\n    createdAt\n    uploadedBy\n    downloadUrl\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment RecordPrescriptionFields on Prescription {\n    id\n    publicCode\n    status\n    issuedAt\n    expiresAt\n    doctorName\n    notes\n    cancelReason\n    items {\n      id\n      medicationId\n      genericName\n      brandName\n      strength\n      form\n      dosage\n      frequency\n      route\n      durationDays\n      instructions\n      quantity\n      dispensedQuantity\n    }\n  }\n"): (typeof documents)["\n  fragment RecordPrescriptionFields on Prescription {\n    id\n    publicCode\n    status\n    issuedAt\n    expiresAt\n    doctorName\n    notes\n    cancelReason\n    items {\n      id\n      medicationId\n      genericName\n      brandName\n      strength\n      form\n      dosage\n      frequency\n      route\n      durationDays\n      instructions\n      quantity\n      dispensedQuantity\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment TimelineDiagnosisFields on Diagnosis {\n    hospitalName\n  }\n"): (typeof documents)["\n  fragment TimelineDiagnosisFields on Diagnosis {\n    hospitalName\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment TimelinePrescriptionFields on Prescription {\n    hospitalName\n    dispensations {\n      id\n      dispensedAt\n      pharmacyName\n      items {\n        prescriptionItemId\n        genericName\n        strength\n        quantity\n      }\n    }\n  }\n"): (typeof documents)["\n  fragment TimelinePrescriptionFields on Prescription {\n    hospitalName\n    dispensations {\n      id\n      dispensedAt\n      pharmacyName\n      items {\n        prescriptionItemId\n        genericName\n        strength\n        quantity\n      }\n    }\n  }\n"];

export function graphql(source: string) {
  return (documents as any)[source] ?? {};
}

export type DocumentType<TDocumentNode extends DocumentNode<any, any>> = TDocumentNode extends DocumentNode<  infer TType,  any>  ? TType  : never;