import type { MockLink } from '@apollo/client/testing';
import type { ConsentFieldsFragment, MyAccessLogQuery, MyRecordQuery as MyRecordResult } from '../gql/graphql';
import { MyAccessLogQuery as AccessLogDoc, MyConsentsQuery, MyRecordQuery } from '../patient/documents';
import { MyAppointmentsQuery } from '../appointments/documents';
import { MyEmergencyCardQuery } from '../patient/emergency';
import { MyRemindersQuery } from '../patient/reminders';

/** Sara Ali's record as backend/src/seed/demo.ts creates it (dates relative to now, as there). */
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const daysAhead = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

export const SARA_KARIM_CONSENT = 'consent-karim';
export const SARA_NILE_CONSENT = 'consent-nile';

export function saraRecord(): MyRecordResult {
  return {
    myRecord: {
      __typename: 'PatientRecord',
      patientId: 'patient-sara',
      demographics: {
        __typename: 'Demographics',
        patientId: 'patient-sara',
        firstName: 'Sara',
        lastName: 'Ali',
        dateOfBirth: '1990-03-14',
        gender: 'female',
        bloodType: 'unknown',
        governorate: 'Cairo',
        address: null,
        phone: null,
        nationalIdMasked: '*******0190127',
        hasAccount: true,
        emergencyContact: { __typename: 'EmergencyContact', name: 'Ali Mahmoud', phone: null, relation: 'Father' }, // the seed gives no phone
        updatedAt: daysAgo(120),
      },
      allergies: [
        { __typename: 'Allergy', id: 'allergy-amox', allergen: 'Amoxicillin', medicationId: 'med-amoxicillin', medicationName: 'Amoxicillin', severity: 'severe', reaction: 'Hives and lip swelling (2019)', isActive: true, createdAt: daysAgo(120) },
        { __typename: 'Allergy', id: 'allergy-dust', allergen: 'House dust mite', medicationId: null, medicationName: null, severity: 'mild', reaction: 'Sneezing', isActive: true, createdAt: daysAgo(120) },
      ],
      chronicConditions: [
        { __typename: 'ChronicCondition', id: 'cc-asthma', conditionName: 'Asthma', icd10Code: 'J45.40', diagnosedOn: daysAgo(120).slice(0, 10), isActive: true, notes: null },
      ],
      encounters: [
        { __typename: 'Encounter', id: 'enc-karim', type: 'follow_up', occurredAt: daysAgo(9), chiefComplaint: 'Palpitations after starting inhaler', notes: null, doctorName: 'Dr Karim Fathy', hospitalName: 'Nile Valley General Hospital' },
        { __typename: 'Encounter', id: 'enc-amal', type: 'outpatient', occurredAt: daysAgo(120), chiefComplaint: 'Wheezing and night cough for 3 weeks', notes: 'Expiratory wheeze both lungs.', doctorName: 'Dr Amal Hassan', hospitalName: 'Nile Valley General Hospital' },
      ],
      diagnoses: [
        { __typename: 'Diagnosis', id: 'dx-asthma', encounterId: 'enc-amal', description: 'Moderate persistent asthma', icd10Code: 'J45.40', status: 'confirmed', diagnosedAt: daysAgo(120), doctorName: 'Dr Amal Hassan', notes: null, hospitalName: 'Nile Valley General Hospital' },
      ],
      // Ordered by Dr Karim at Nile Valley when the seed runs; waiting in the hospital lab's queue.
      labReports: [
        {
          __typename: 'LabReport',
          id: 'lab-sara-cbc',
          testName: 'Complete blood count and thyroid function',
          status: 'ordered',
          orderedAt: daysAgo(0),
          resultedAt: null,
          summary: null,
          hospitalName: 'Nile Valley General Hospital',
          fileId: null,
          results: [],
        },
      ],
      documents: [],
      prescriptions: [
        {
          __typename: 'Prescription',
          id: 'rx-paracetamol',
          publicCode: 'RX-121B-R427-SBNY',
          status: 'issued',
          issuedAt: daysAgo(1),
          expiresAt: daysAhead(29),
          doctorName: 'Dr Karim Fathy',
          notes: null,
          cancelReason: null,
          // Written outside a visit, so no hospital; not collected yet.
          hospitalName: null,
          dispensations: [],
          items: [
            { __typename: 'PrescriptionItem', id: 'item-para', medicationId: 'med-paracetamol', genericName: 'Paracetamol', brandName: null, strength: '500 mg', form: 'tablet', dosage: '1 tablet', frequency: 'every 8 hours if fever', route: null, durationDays: 5, instructions: null, quantity: 20, dispensedQuantity: 0 },
          ],
        },
        {
          __typename: 'Prescription',
          id: 'rx-salbutamol',
          publicCode: 'RX-7Q2M-K9TD-AA41',
          status: 'dispensed',
          issuedAt: daysAgo(120),
          expiresAt: daysAgo(90),
          doctorName: 'Dr Amal Hassan',
          notes: null,
          cancelReason: null,
          // Written in the Nile Valley visit; Omar handed it over at Lotus Pharmacy.
          hospitalName: 'Nile Valley General Hospital',
          dispensations: [
            {
              __typename: 'Dispensation',
              id: 'disp-salb',
              dispensedAt: daysAgo(120),
              pharmacyName: 'Lotus Pharmacy',
              items: [{ __typename: 'DispensedItem', prescriptionItemId: 'item-salb', genericName: 'Salbutamol', strength: '100 mcg/dose', quantity: 1 }],
            },
          ],
          items: [
            { __typename: 'PrescriptionItem', id: 'item-salb', medicationId: 'med-salbutamol', genericName: 'Salbutamol', brandName: null, strength: '100 mcg/dose', form: 'inhaler', dosage: '2 puffs', frequency: 'when needed, up to 4 times a day', route: 'inhaled', durationDays: null, instructions: null, quantity: 1, dispensedQuantity: 1 },
          ],
        },
      ],
    },
  } as unknown as MyRecordResult;
}

export const recordMock = (): MockLink.MockedResponse => ({ request: { query: MyRecordQuery }, result: { data: saraRecord() } });

export function saraConsents(): ConsentFieldsFragment[] {
  return [
    {
      __typename: 'Consent',
      id: SARA_KARIM_CONSENT,
      granteeType: 'doctor',
      granteeId: 'doctor-karim',
      granteeName: 'Dr Karim Fathy',
      scopes: ['demographics', 'diagnoses', 'prescriptions', 'allergies', 'chronic_conditions'],
      status: 'active',
      grantedAt: daysAgo(120),
      expiresAt: null,
      revokedAt: null,
      grantedByPatient: true,
    },
    {
      __typename: 'Consent',
      id: SARA_NILE_CONSENT,
      granteeType: 'hospital',
      granteeId: 'hospital-nile',
      granteeName: 'Nile Valley General Hospital',
      scopes: ['demographics', 'encounters', 'diagnoses', 'prescriptions', 'labs', 'allergies', 'chronic_conditions', 'documents'],
      status: 'active',
      grantedAt: daysAgo(120),
      expiresAt: null,
      revokedAt: null,
      grantedByPatient: true,
    },
  ] as unknown as ConsentFieldsFragment[];
}

export const consentsMock = (consents = saraConsents()): MockLink.MockedResponse => ({ request: { query: MyConsentsQuery }, result: { data: { myConsents: consents } } });

type Entry = MyAccessLogQuery['myAccessLog'][number];
export const entry = (id: string, e: Partial<Entry>): Entry => ({ __typename: 'AccessLogEntry', id, occurredAt: daysAgo(9), action: 'create', entityType: 'encounter', section: 'encounters', basis: 'consent', actorName: 'Dr Karim Fathy', actorRole: 'doctor', ...e }) as Entry;

export function accessLogMock(entries: Entry[] = saraAccessLog()): MockLink.MockedResponse {
  return { request: { query: AccessLogDoc, variables: { limit: 50, offset: 0 } }, result: { data: { myAccessLog: entries } } };
}

export const saraAccessLog = (): Entry[] => [
  entry('log-1', {}),
  entry('log-2', { action: 'dispense', entityType: 'prescription', section: null, basis: null, actorName: 'Omar Farouk', actorRole: 'pharmacist' }),
  entry('log-3', { action: 'read', section: 'allergies', actorName: 'Dr Amal Hassan' }),
];
export const breakGlassEntry = () => entry('log-bg', { action: 'break_glass', entityType: 'patient', section: null, basis: 'break_glass', actorName: 'Dr Nour Ibrahim' });

/** Phase 4 seed: Sara's emergency card, her request to Dr Karim, and her paracetamol reminders. */
export const SARA_CARD_TOKEN = 'dGVzdC10b2tlbi1mb3Itc2FyYXMtY2FyZC0xMjM0NTY'; // 43 characters, like a real one

export function emergencyCardMock(on = true, shows = ['name_age', 'blood_type', 'allergies', 'conditions', 'emergency_contact']): MockLink.MockedResponse {
  const record = saraRecord().myRecord;
  return {
    request: { query: MyEmergencyCardQuery },
    result: {
      data: {
        myEmergencyCard: on ? { __typename: 'EmergencyCard', id: 'card-sara', shows, createdAt: daysAgo(1), lastUsedAt: null, token: SARA_CARD_TOKEN } : null,
        myRecord: {
          __typename: 'PatientRecord',
          patientId: record.patientId,
          demographics: record.demographics,
          allergies: record.allergies!.map(({ id, allergen, medicationName, severity, isActive }) => ({ __typename: 'Allergy', id, allergen, medicationName, severity, isActive })),
          chronicConditions: record.chronicConditions!.map(({ id, conditionName, isActive }) => ({ __typename: 'ChronicCondition', id, conditionName, isActive })),
        },
      },
    },
  };
}

/** Three days ahead at 10:00 local time, as the seed asks for (in Cairo time). */
export const inDaysAt = (days: number, hour: number, minute = 0) => {
  const d = new Date(Date.now() + days * 86_400_000);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
};

export function saraAppointment(over: Record<string, unknown> = {}) {
  const start = inDaysAt(3, 10);
  return {
    __typename: 'Appointment' as const,
    id: 'appt-sara',
    status: 'requested',
    start,
    end: new Date(Date.parse(start) + 30 * 60_000).toISOString(),
    requestedStart: start,
    reason: 'Follow-up on palpitations and blood test results',
    responseNote: null,
    cancelledByPatient: null,
    patientId: 'patient-sara',
    patientName: 'Sara Ali',
    patientAge: 36,
    doctorId: 'doctor-karim',
    doctorName: 'Dr Karim Fathy',
    doctorSpecialty: 'Cardiology',
    hospitalId: 'hospital-nile',
    hospitalName: 'Nile Valley General Hospital',
    createdAt: daysAgo(0),
    ...over,
  };
}

export const appointmentsMock = (list = [saraAppointment()]): MockLink.MockedResponse => ({ request: { query: MyAppointmentsQuery }, result: { data: { myAppointments: list } } });

export const saraReminder = {
  __typename: 'MedicineReminder' as const,
  id: 'reminder-para',
  prescriptionItemId: 'item-para',
  prescriptionId: 'rx-paracetamol',
  medicine: 'Paracetamol',
  strength: '500 mg',
  dosage: '1 tablet',
  frequency: 'every 8 hours if fever',
  times: ['06:00', '14:00', '22:00'],
  timeZone: 'Africa/Cairo',
  startsOn: daysAgo(0).slice(0, 10),
  endsOn: daysAhead(4).slice(0, 10),
};

export const remindersMock = (list = [saraReminder]): MockLink.MockedResponse => ({ request: { query: MyRemindersQuery }, result: { data: { myReminders: list } } });
