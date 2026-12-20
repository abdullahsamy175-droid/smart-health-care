# Smart HealthCare – Demo script (about 10 minutes)

A walkthrough for presenting the prototype: one patient's record moving between a doctor, a
pharmacy, a hospital desk and the administrator, with the privacy rules visible at each step.

Everything shown is synthetic. The names, National IDs and medical history were generated for the
demo; none belong to a real person.

## Before you start

1. Start the app (see the [README](../README.md#run-it)):

   ```powershell
   npm run dev
   ```

2. Open <http://localhost:5173>. Every demo account uses the password **`Demo-Health-2026`**.
   On the sign-in page, **Demo accounts** fills in the form for you: pick a person, then press
   Enter.
3. Keep this page open for the National IDs below.

The demo changes the data (a prescription gets dispensed, an appointment gets answered). To run it
again from the start, stop the app with Ctrl+C and run `npm run demo:reset`. It asks before it
deletes anything.

| Who | Email | National ID |
|---|---|---|
| Sara Ali (patient) | `sara.ali@demo.test` | 29003140190127 |
| Mahmoud Ibrahim (patient) | – | 25801091290417 |
| Dr Karim Fathy (doctor, Nile Valley) | `dr.karim@demo.test` | – |
| Omar Farouk (pharmacist, Lotus Pharmacy) | `omar.pharm@demo.test` | – |
| Mona Records (hospital desk, Nile Valley) | `mona.records@demo.test` | – |
| Hana Mostafa (administrator) | `admin@demo.test` | – |

More accounts: [SEED.md](SEED.md). The 100 test patients: [TEST_PATIENTS.md](TEST_PATIENTS.md).

## 1. The patient owns the record (2½ min) – Sara Ali

Sign in as **Sara Ali**.

- **My record.** The card at the top reads her National ID: century, birth date, governorate and
  sex. Next to it, her severe amoxicillin allergy and her asthma are pinned where nobody can miss
  them. Below that are the at-a-glance cards: her next appointment (waiting for Dr Karim's reply),
  one prescription ready to collect, and her medicine reminders. The **History** tab puts every
  visit, diagnosis, prescription and lab test on one timeline.
- **Prescriptions.** One prescription is **ready to collect**. Its code, like `RX-XXXX-XXXX-XXXX`,
  is what she shows at a pharmacy. **Write it down for step 3.** Codes are new on every reset.
- **Sharing.** She decides who sees what: her whole record with Nile Valley General Hospital, only
  some sections with Dr Karim. Each share can have an end date and can be withdrawn at any time.
- **Sharing › Emergency card.** A QR code for paramedics. Whoever scans it sees, without signing
  in, only what she ticked: name, age and sex, blood type, allergies, long-term conditions and an
  emergency contact. Never her National ID or the rest of her record. She can replace the code or
  turn the card off at any time.
- **Sharing › Who viewed.** Every time someone else opens or adds to her record, it is
  listed here, with what allowed it (her sharing, a prescription code she showed, or emergency
  access).

Sign out (menu at the top right).

## 2. The doctor and the safety check (3 min) – Dr Karim Fathy

Sign in as **Dr Karim Fathy**.

- **Patients.** The cards show one appointment request waiting for a reply, his next booked
  appointment, and how many patients share their record with him.
- **Find a patient** by National ID **29003140190127**. Sara's name, age and the sections she
  shares with him appear. Every search is recorded. Choose **Open record**.
- **Write a prescription.** Search `amox` and choose **Amoxicillin 500 mg**. A red warning appears
  at once: *Recorded severe allergy to Amoxicillin*. Fill in a dose (1 capsule), how often (every 8
  hours) and a quantity (21), then **Issue prescription**. It is refused with a *Serious safety
  warning*. It can only be issued with a clinical reason, which is recorded and reviewed. Choose
  **Cancel**: the point is made.
- **Find a patient** by National ID **25801091290417** (Mahmoud Ibrahim). He doesn't share his
  record with Dr Karim, so it stays closed. The only way in is **emergency access**: up to 4 hours,
  with a reason, the patient told at once, and every use reviewed by an administrator. (The demo
  data already has one: Dr Nour used it for Mahmoud when he was brought in unconscious.)
- **Appointments.** Sara's request is waiting. **Confirm** it, and Sara is notified.

Sign out.

## 3. The pharmacy sees one prescription, nothing else (1½ min) – Omar Farouk

Sign in as **Omar Farouk**.

- **Dispense.** The counter explains the three steps. Type Sara's code from step 1 and choose
  **Find**.
- The pharmacist sees this prescription only: the medicines, the doctor, the patient's name and
  age to check, and any allergy alert. Not the rest of her record.
- Tick **I've checked the patient's name and age**, then **Dispense all**. Sara is notified. A
  prescription can also be dispensed in part, and the patient collects the rest later with the same
  code.
- **History** is the pharmacy's register of what it dispensed.

Sign out.

## 4. The hospital desk (1 min) – Mona Records

Sign in as **Mona Records**.

- **Intake.** Find a patient by National ID. Someone who isn't registered yet can be registered
  here, with their agreement. Their record then exists before they ever install the app.
- **Appointments.** Requests and bookings for the doctors at Nile Valley. The desk can confirm,
  suggest another time with a note, or decline.
- **Patients** lists everyone who shares their record with the hospital. **Lab results** is the
  laboratory queue (Sara's blood count and thyroid test are waiting there).

Sign out.

## 5. The administrator and the audit trail (1½ min) – Hana Mostafa

Sign in as **Hana Mostafa**.

- **Staff.** Doctors, hospital staff and pharmacists are invited by the administrator; patients
  sign up themselves. A banner says one emergency access is waiting for review.
- **Emergency review.** Dr Karim opened Fatma Hassan's record in an emergency after she had
  withdrawn his access. The administrator reads his reason and marks it **Justified** or **Not
  justified** (which needs a note for the record).
- **Audit log.** Everything from this demo is here: the searches, the refused prescription, the
  dispensing. **Check the log is intact** verifies the chain: each entry is linked to the one before
  it, so an edited or deleted entry is detected.

## 6. Back to the patient (30 s) – Sara Ali

Sign in as **Sara Ali** again.

- **Notifications** (the bell): her appointment was confirmed and her prescription was dispensed.
- **Sharing › Who viewed:** Dr Karim viewing her record (allowed by her sharing) and
  Omar Farouk viewing and dispensing her prescription (allowed by the code she showed), each with the date
  and time.

The patient can see who looked at her record, when, and why they were allowed to. That closes the
demo.

## If something goes wrong

| Problem | What to do |
|---|---|
| "No prescription with this code" | Codes change on every reset. Copy it again from Sara's **Prescriptions** page. |
| "Already fully dispensed" | It was dispensed in an earlier run. Run `npm run demo:reset`. |
| The app says a port is in use | Another copy is already running. Stop it with Ctrl+C in its window, then run `npm run dev` again. |
| Sign-in codes by "email" | There is no real email in the prototype. Codes appear in the terminal running `npm run dev`, marked `[api]`. |
