# Smart HealthCare – Demo data and the first admin

## Demo data (development only)

```powershell
cd backend
npm run db:migrate
npm run db:seed
```

This fills an **empty** development database with synthetic data for building the frontend and for
demos. Everything is made up: the names, licence numbers, clinical history and National IDs. The
National IDs only follow the 14-digit format so the app accepts them, and their sequence digits
start at 9. The lab report PDF says on its face that it is synthetic.

The seed goes through the same services as the API rather than writing to tables directly. So the
data behaves like real use: every step is in the audit chain (`npm run audit:verify` passes),
National IDs are encrypted, prescriptions are signed, patients get notifications, and the consent
rules are enforced as the data is created.

The seed refuses to run:
- in production (`NODE_ENV=production`)
- on a database that already has users or hospitals

### Accounts

Every demo account signs in with the password **`Demo-Health-2026`**.

| Role | Email | Who |
|---|---|---|
| Admin | `admin@demo.test` | Hana Mostafa |
| Doctor | `dr.amal@demo.test` | Dr Amal Hassan, Internal Medicine, Nile Valley and Delta University |
| Doctor | `dr.karim@demo.test` | Dr Karim Fathy, Cardiology, Nile Valley |
| Doctor | `dr.laila@demo.test` | Dr Laila Nasser, Family Medicine, Alexandria Coastal |
| Doctor | `dr.tarek@demo.test` | Dr Tarek Saleh, Endocrinology, private clinic (no hospital) |
| Doctor | `dr.nour@demo.test` | Dr Nour Ibrahim, Emergency Medicine, Nile Valley |
| Doctor (invited) | `dr.hany@demo.test` | Dr Hany Samir, Paediatrics, Delta University. Invited by the admin but not activated, so he can't sign in; the admin console shows him as Invited |
| Hospital staff | `mona.records@demo.test` | Mona Records, records and intake, Nile Valley |
| Hospital staff | `ahmed.lab@demo.test` | Ahmed Lab, laboratory, Nile Valley |
| Hospital staff | `rania.desk@demo.test` | Rania Desk, reception, Alexandria Coastal |
| Pharmacist | `omar.pharm@demo.test` | Omar Farouk, Lotus Pharmacy (Cairo) |
| Pharmacist | `yasmin.pharm@demo.test` | Yasmin Adel, Sea Breeze Pharmacy (Alexandria) |
| Patient | `sara.ali@demo.test` | Sara Ali |
| Patient | `youssef.adel@demo.test` | Youssef Adel |
| Patient | `mariam.khaled@demo.test` | Mariam Khaled |
| Patient | `mahmoud.ibrahim@demo.test` | Mahmoud Ibrahim |
| Patient | `fatma.hassan@demo.test` | Fatma Hassan |
| Patient | `omar.sherif@demo.test` | Omar Sherif |
| Patient | `hoda.samir@demo.test` | Hoda Samir |

Ali Mostafa is a ninth person in the data. He was registered at the Nile Valley desk and has no
app account.

### What each patient shows

| Patient | Shows |
|---|---|
| Sara Ali | Asthma; severe amoxicillin allergy; shares her record with Nile Valley and part of it with Dr Karim; one prescription dispensed, one ready; a blood count and thyroid test ordered by Dr Karim, waiting in the Nile Valley lab's queue. Her emergency card is on and shows everything (blood type unrecorded, so the card leaves it out). She has asked Dr Karim at Nile Valley for an appointment in 3 days at 10:00, waiting for a reply, and has paracetamol reminders at 06:00, 14:00 and 22:00 (Cairo time) |
| Youssef Adel | Diabetes and hypertension; a lab report with a PDF and flagged results; a prescription partly dispensed (one medicine out of stock). He asked Dr Tarek's private clinic for an appointment in 5 days at 18:00; Dr Tarek confirmed the next day at 17:30 instead, with a note saying why |
| Mariam Khaled | Bronchitis; a prescription cancelled for a wrong dose and reissued |
| Mahmoud Ibrahim | Atrial fibrillation on warfarin; ibuprofen allergy. Brought unconscious to Nile Valley, where Dr Nour used emergency access. The admin reviewed it as justified, and Mahmoud sees it in his access log and notifications. His follow-up with Dr Karim at Nile Valley in 2 days at 11:30 was confirmed by Mona at the desk |
| Fatma Hassan | Gave Dr Karim access, then revoked it. Dr Karim then used emergency access when she fainted in the cardiology waiting area; it is waiting for the admin's review |
| Omar Sherif | A new account with an empty record |
| Hoda Samir | Registered at the Alexandria desk first, then signed up with the same National ID, so her account was linked to that record |
| Ali Mostafa (no account) | Chest pain at the emergency department. He has a life-threatening aspirin allergy, and Dr Nour overrode the safety warning with a reason; the pharmacist sees the allergy alert. A repeat troponin test is waiting in the Nile Valley lab's queue |

### National IDs to search

Generated, not real: century, birth date, birth governorate, a 9xx serial, the sex digit, and a
fixed last digit 7 (not a real check digit). They stay the same on every seed.

| Patient | National ID |
|---|---|
| Sara Ali | 29003140190127 |
| Youssef Adel | 28507022190217 |
| Mariam Khaled | 29811200290327 |
| Mahmoud Ibrahim | 25801091290417 |
| Fatma Hassan | 27205300190527 |
| Omar Sherif | 30109172190617 |
| Ali Mostafa | 26612050190717 |
| Hoda Samir | 28004220290827 |

As Dr Karim: Sara, Youssef, Fatma and Ali Mostafa are shared with him (Fatma and Ali through Nile
Valley); Mahmoud is not, so searching for him offers emergency access.

### Prescription codes

Codes are random, so they differ on every seed. `npm run db:seed` prints the ones worth trying at
the pharmacy:
- ready to dispense
- partly dispensed
- with an allergy alert
- cancelled (refused)

Appointment times are counted from the day of seeding, in Cairo time, so they are always ahead.

### Seeding again

The seed only fills an empty database.

**With the root `npm run dev`** (the built-in database): stop the app, then run this in the
project folder. It asks before deleting anything, then rebuilds the demo data and the 100 test
patients.

```powershell
npm run demo:reset
```

**With Docker** (`npm run dev:docker`, or the backend run on its own): delete the development
database and recreate it. This deletes all development data. Never do it on a shared or
production server.

```powershell
docker exec smart-healthcare-db dropdb -U postgres --force smart_healthcare
docker exec smart-healthcare-db createdb -U postgres smart_healthcare
Remove-Item -Recurse -Force backend\uploads -ErrorAction SilentlyContinue
cd backend
npm run db:migrate
npm run db:seed
```

### 100 more test patients

For testing lists, search and sharing with more people, add 100 synthetic patients on top of the
demo data:

```powershell
cd backend
npm run db:seed:patients
```

It needs the demo data first (it uses Dr Amal, Dr Karim, Mona and the demo hospitals), and it can be
run again: patients that are already there are skipped. They sign in as `patient001@demo.test` to
`patient100@demo.test` with the same password, `Demo-Health-2026`. Their National IDs are generated:
they follow the 14-digit format and match each birth date and sex, with sequence numbers 900–999
and a fixed last digit 7 (not a real check digit). Every third one shares their whole record with
Nile Valley and has a diagnosis there, with some allergies and prescriptions; others share part of
it with Dr Karim or Alexandria Coastal, and 40 share with nobody. The full list, with every National ID, is in
[TEST_PATIENTS.md](TEST_PATIENTS.md).

The staff's share notifications from this command are marked read, so their bells aren't flooded.
The demo seed and the automated tests don't include these patients.

## The first admin (real deployments)

A real installation starts with no accounts, and only an admin can create staff. Create the first
admin on the server:

```powershell
cd backend
npm run admin:create -- --email admin@your-hospital.example --name "Full Name"
```

1. The command prints a 6-digit code, valid for 10 minutes.
2. Give the code only to that person.
3. They activate the account and choose their own password with
   `activateAccount(email, code, password)`, or later with the app's activation screen.

No password is typed on the command line or known to whoever ran it. If the code expires, run the
same command again to get a new one. Once an admin is active, the command refuses: further admins
and all staff are invited from the app (`createStaffAccount`). The account's creation is recorded in
the audit chain with no acting user (`details.event = bootstrap_admin_created`).
