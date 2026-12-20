import type { MockLink } from '@apollo/client/testing';
import { DispensePrescriptionMutation, PharmacyDispensationsQuery, PrescriptionByCodeQuery } from '../pharmacy/documents';

/*
 * What Omar Farouk (Lotus Pharmacy) sees in backend/src/seed/demo.ts. Codes are random on every
 * seed; these stand in for them.
 */

export const YOUSSEF_CODE = 'RX-7K2M-9QXD-4HTW';
export const ALI_CODE = 'RX-3PWA-8N2C-K6RT';
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

interface ItemSpec {
  id: string;
  medicationId: string;
  genericName: string;
  strength: string;
  form?: string;
  dosage: string;
  frequency: string;
  quantity: number;
  dispensedQuantity?: number;
  durationDays?: number | null;
}

const item = (i: ItemSpec) => ({
  __typename: 'PrescriptionItem',
  brandName: null,
  form: 'tablet',
  route: null,
  durationDays: null,
  instructions: null,
  dispensedQuantity: 0,
  ...i,
});

/** Youssef's prescription from Dr Tarek: metformin and amlodipine given, atorvastatin out of stock. */
export function youssefAtCounter(atorvastatinGiven = 0) {
  const items = [
    item({ id: 'item-metformin', medicationId: 'med-metformin', genericName: 'Metformin', strength: '500 mg', dosage: '1 tablet', frequency: 'twice daily with meals', quantity: 60, dispensedQuantity: 60, durationDays: 30 }),
    item({ id: 'item-amlodipine', medicationId: 'med-amlodipine', genericName: 'Amlodipine', strength: '5 mg', dosage: '1 tablet', frequency: 'once daily', quantity: 30, dispensedQuantity: 30, durationDays: 30 }),
    item({ id: 'item-atorvastatin', medicationId: 'med-atorvastatin', genericName: 'Atorvastatin', strength: '20 mg', dosage: '1 tablet', frequency: 'once daily at night', quantity: 30, dispensedQuantity: atorvastatinGiven, durationDays: 30 }),
  ];
  const dispensations = [
    {
      __typename: 'Dispensation',
      id: 'disp-1',
      dispensedAt: daysAgo(170),
      pharmacyName: 'Lotus Pharmacy',
      byYourPharmacy: true,
      dispensedBy: 'Omar Farouk',
      notes: 'Atorvastatin out of stock; patient will return.',
      items: [
        { __typename: 'DispensedItem', prescriptionItemId: 'item-metformin', genericName: 'Metformin', strength: '500 mg', quantity: 60 },
        { __typename: 'DispensedItem', prescriptionItemId: 'item-amlodipine', genericName: 'Amlodipine', strength: '5 mg', quantity: 30 },
      ],
    },
  ];
  if (atorvastatinGiven) {
    dispensations.push({
      __typename: 'Dispensation',
      id: 'disp-2',
      dispensedAt: new Date().toISOString(),
      pharmacyName: 'Lotus Pharmacy',
      byYourPharmacy: true,
      dispensedBy: 'Omar Farouk',
      notes: null as unknown as string,
      items: [{ __typename: 'DispensedItem', prescriptionItemId: 'item-atorvastatin', genericName: 'Atorvastatin', strength: '20 mg', quantity: atorvastatinGiven }],
    });
  }
  return {
    __typename: 'PharmacyPrescription',
    signatureValid: true,
    patient: { __typename: 'PharmacyPatient', firstName: 'Youssef', lastName: 'Adel', age: 41, gender: 'male' },
    allergyAlerts: [],
    prescription: {
      __typename: 'Prescription',
      id: 'rx-youssef',
      publicCode: YOUSSEF_CODE,
      status: atorvastatinGiven === 30 ? 'dispensed' : 'partially_dispensed',
      issuedAt: daysAgo(170),
      expiresAt: inDays(20),
      doctorName: 'Dr Tarek Saleh',
      notes: 'Review HbA1c in 3 months.',
      cancelReason: null,
      items,
    },
    dispensations,
  };
}

/** Ali Mostafa's aspirin from Dr Nour, issued over his recorded life-threatening allergy. */
export function aliAtCounter(given = 0) {
  return {
    __typename: 'PharmacyPrescription',
    signatureValid: true,
    patient: { __typename: 'PharmacyPatient', firstName: 'Ali', lastName: 'Mostafa', age: 60, gender: 'male' },
    allergyAlerts: [{ __typename: 'AllergyAlert', medicationId: 'med-aspirin', medication: 'Acetylsalicylic acid', severity: 'life_threatening' }],
    prescription: {
      __typename: 'Prescription',
      id: 'rx-ali',
      publicCode: ALI_CODE,
      status: given ? 'partially_dispensed' : 'issued',
      issuedAt: daysAgo(1),
      expiresAt: inDays(29),
      doctorName: 'Dr Nour Ibrahim',
      notes: null,
      cancelReason: null,
      items: [item({ id: 'item-aspirin', medicationId: 'med-aspirin', genericName: 'Acetylsalicylic acid', strength: '75 mg', dosage: '1 tablet', frequency: 'once daily', quantity: 30, dispensedQuantity: given })],
    },
    dispensations: [],
  };
}

export const lookupMock = (code: string, result: ReturnType<typeof youssefAtCounter> | ReturnType<typeof aliAtCounter>): MockLink.MockedResponse => ({
  request: { query: PrescriptionByCodeQuery, variables: { code } },
  result: { data: { prescriptionByCode: result } },
});

export const notFoundMock = (code: string): MockLink.MockedResponse => ({
  request: { query: PrescriptionByCodeQuery, variables: { code } },
  result: { errors: [{ message: 'Prescription not found.', extensions: { code: 'NOT_FOUND' } }] },
});

export const dispenseMock = (code: string, items: { prescriptionItemId: string; quantity: number }[], notes: string | null, result: unknown): MockLink.MockedResponse => ({
  request: { query: DispensePrescriptionMutation, variables: { code, items, notes } },
  result: { data: { dispensePrescription: result } },
});

export const registerMock = (): MockLink.MockedResponse => ({
  request: { query: PharmacyDispensationsQuery, variables: { paging: { limit: 200 } } },
  result: {
    data: {
      pharmacyDispensations: [
        {
          __typename: 'PharmacyDispensation',
          id: 'disp-1',
          dispensedAt: daysAgo(170),
          dispensedBy: 'Omar Farouk',
          publicCode: YOUSSEF_CODE,
          patientName: 'Youssef Adel',
          prescriptionStatus: 'partially_dispensed',
          notes: 'Atorvastatin out of stock; patient will return.',
          items: [
            { __typename: 'DispensedItem', prescriptionItemId: 'item-metformin', genericName: 'Metformin', strength: '500 mg', quantity: 60 },
            { __typename: 'DispensedItem', prescriptionItemId: 'item-amlodipine', genericName: 'Amlodipine', strength: '5 mg', quantity: 30 },
          ],
        },
      ],
    },
  },
});
