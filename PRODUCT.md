# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Patients** in Egypt, mostly on their phones. They register with their National ID, see their
  whole medical history in one place, and decide which doctors, hospitals and pharmacies may see
  which parts of it.
- **Doctors**, mostly at a desk computer in a clinic or hospital. They find a patient by National
  ID, read the unified record, record visits and diagnoses, and prescribe. In an emergency they can
  open a record without consent (break-glass), which is logged and reviewed.
- **Pharmacists**, at a desk computer. They look up a prescription by its code, check it is
  genuine and current, and dispense it fully or in part.
- **Hospital staff** (records, reception, lab), at a desk computer. They register patients at
  intake, order and record lab results, and upload files.
- **Administrators**, at a desk computer. They invite staff, manage accounts, hospitals and
  pharmacies, search the audit log and review emergency access.

## Product Purpose

Medical data in Egypt is fragmented across hospitals, clinics and pharmacies, which leads to
repeated tests, delayed treatment and misdiagnosis, especially when a patient sees a new doctor or
arrives at an emergency room. Smart HealthCare links one record to the patient's National ID and
shares it only with the people the patient chooses. Success means a clinician with the right access
sees the patient's full history at once, and a patient always knows and controls who can see what.

This is a graduation project (Faculty of Computer Science and Artificial Intelligence). It is
demonstrated to a supervisor and committee with synthetic data.

## Positioning

The patient's consent decides access, per section of the record (diagnoses, prescriptions, lab
results, files and so on), per doctor, hospital or pharmacy, and with an expiry. Every view and
change is written to a tamper-evident audit log the patient can read ("who viewed my record").
Emergency access exists but is always visible to the patient and reviewed by an administrator.

## Operating Context

- Five role-specific dashboards in one web app: patient, doctor, pharmacy, hospital staff, admin.
- Patient screens are used mainly on phones; staff and admin screens mainly at desk computers.
  Every screen must still work on both.
- Sessions end after 30 minutes without activity; staff accounts are created by invitation and
  activated with an emailed code.
- Prescriptions carry a code (`RX-XXXX-XXXX-XXXX`) that the patient gives to the pharmacy.
- Prescribing runs safety checks (allergy, duplicate, already prescribed); serious warnings need a
  written reason to override.
- A separate mobile app comes in a later phase; the web app comes first.

## Capabilities and Constraints

- Backend done: GraphQL API (`backend/schema.graphql`), REST file upload/download at `/api/files`.
  See `docs/API.md`, `docs/AUTH.md`, `docs/PERMISSIONS.md`, `docs/AUDIT.md`.
- Frontend stack: React 19, TypeScript, Vite, Tailwind 4 with the project's own components (no
  component library), Apollo Client, React Router.
- Language: English now; every string goes through translation so Arabic (right-to-left) can be
  added without rewriting screens. Layout must use direction-neutral properties.
- National IDs are shown masked except where the role needs them in full.
- Built in Phase 4: a unified history of each record, an emergency QR card that opens without
  signing in, appointments asked for by the patient and confirmed by the clinic, and in-app medicine
  reminders.
- Planned later, not built: AI features (symptom checker, drug-interaction checks, Egyptian-Arabic
  voice assistant); email and SMS delivery of reminders and appointment updates.

## Brand Commitments

None. There is no logo or required palette; the presentation uses PowerPoint's default theme and
can be updated to match the app.

## Evidence on Hand

- Synthetic demo world from `npm run db:seed` (`docs/SEED.md`): 18 accounts across all roles, 9
  patients, 8 prescriptions, consents, a revoked consent, an emergency access, a lab PDF, an
  emergency card, three appointments and a medicine reminder.
- No real patients, testimonials, partner hospitals or statistics exist. Never invent them; all
  people and National IDs shown must be synthetic.

## Product Principles

1. The patient is in control: who can see what is always visible and changeable by the patient.
2. Show access, never hide it: every emergency access, view and change is traceable.
3. Critical facts first: allergies, chronic conditions and safety warnings are never buried.
4. Calm and precise over impressive: clinicians work fast and patients may be anxious.
5. Same product in Arabic: nothing may depend on left-to-right layout or English-only wording.

## Accessibility & Inclusion

WCAG 2.1 AA: full keyboard use, screen-reader labels, sufficient contrast, visible focus, usable at
200% zoom, no information conveyed by colour alone.
