import { graphql } from '../gql';

export const PharmacyPrescriptionFields = graphql(`
  fragment PharmacyPrescriptionFields on PharmacyPrescription {
    signatureValid
    patient {
      firstName
      lastName
      age
      gender
    }
    allergyAlerts {
      medicationId
      medication
      severity
    }
    prescription {
      ...RecordPrescriptionFields
    }
    dispensations {
      id
      dispensedAt
      pharmacyName
      byYourPharmacy
      dispensedBy
      notes
      items {
        prescriptionItemId
        genericName
        strength
        quantity
      }
    }
  }
`);

export const PrescriptionByCodeQuery = graphql(`
  query PrescriptionByCode($code: String!) {
    prescriptionByCode(code: $code) {
      ...PharmacyPrescriptionFields
    }
  }
`);

export const DispensePrescriptionMutation = graphql(`
  mutation DispensePrescription($code: String!, $items: [DispenseItemInput!]!, $notes: String) {
    dispensePrescription(code: $code, items: $items, notes: $notes) {
      ...PharmacyPrescriptionFields
    }
  }
`);

export const PharmacyDispensationsQuery = graphql(`
  query PharmacyDispensations($paging: Paging) {
    pharmacyDispensations(paging: $paging) {
      id
      dispensedAt
      dispensedBy
      publicCode
      patientName
      prescriptionStatus
      notes
      items {
        prescriptionItemId
        genericName
        strength
        quantity
      }
    }
  }
`);

const CODE_CHARS = /^[0-9A-HJKMNP-TV-Z]{12}$/;

/**
 * The same reading of a typed code as the server's: any case, spaces or dashes, O for 0 and
 * I or L for 1. Null when it can't be a code.
 */
export function normalizeCode(input: string): string | null {
  let s = input.toUpperCase().replace(/[\s-]/g, '');
  if (s.startsWith('RX')) s = s.slice(2);
  s = s.replace(/O/g, '0').replace(/[IL]/g, '1');
  if (!CODE_CHARS.test(s)) return null;
  return `RX-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}
