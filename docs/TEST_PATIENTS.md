# Smart HealthCare – 100 test patients

Synthetic patients for testing search, lists and records at volume. **None of them is a real person**:
names come from fixed lists, and each National ID only follows the 14-digit format (birth date,
governorate, a 9xx sequence number, the sex digit, and a fixed last digit 7 that is not a real check
digit). Phone numbers are `0100000xxxx`.

Add them to a database that already has the demo world:

```powershell
cd backend
npm run db:seed:patients
```

It only adds the ones that are missing, so running it again changes nothing, and it never deletes
anything. It refuses in production and on a database without the demo world. It is separate from
`npm run db:seed`, so the demo seed and the automated tests stay fast.

Every one signs in with the demo password **`Demo-Health-2026`**.

What they have:
- **All:** an account, phone and governorate; two in three have an emergency contact.
- **Shares with Nile Valley** (patients 1, 4, 7 … 100, every third, 34 in all): Mona recorded a blood type; Dr Amal recorded a visit and a diagnosis; long-term conditions are added to the record; every second one has an allergy, and four in five have a prescription (not yet collected). Their visits are spread over the last 10 months.
- **Shares with Dr Karim** (every fourth, 25): personal details, diagnoses, prescriptions, allergies and conditions.
- **Shares with Alexandria Coastal** (every fifth, 20): everything except labs and files.
- The rest share with nobody: a doctor who searches for them is offered emergency access.

Sharing notifies the doctor or hospital; this command marks those staff notifications as read so
the demo staff's own notifications stay visible.

| # | Name | Sex | Born | Governorate | National ID | Email | Shares with | Diagnosis |
|---|---|---|---|---|---|---|---|---|
| 001 | Aya Abdelrahman | F | 1940-01-01 | Cairo | 24001010190027 | `patient001@demo.test` | Nile Valley (all) | Essential hypertension |
| 002 | Ahmed Zaki | M | 1957-06-12 | Suez | 25706120490117 | `patient002@demo.test` | Nobody | — |
| 003 | Nada Kamel | F | 1974-11-23 | Sharqia | 27411231390227 | `patient003@demo.test` | Nobody | — |
| 004 | Mohamed Youssef | M | 1991-04-06 | Gharbia | 29104061690317 | `patient004@demo.test` | Nile Valley (all), Dr Karim (part) | Hypothyroidism |
| 005 | Salma Emam | F | 1940-09-17 | Ismailia | 24009171990427 | `patient005@demo.test` | Alexandria Coastal (part) | — |
| 006 | Mostafa Ragab | M | 1957-02-28 | Fayoum | 25702282390517 | `patient006@demo.test` | Nobody | — |
| 007 | Habiba Badawy | F | 1974-07-11 | Sohag | 27407112690627 | `patient007@demo.test` | Nile Valley (all) | Acute bronchitis |
| 008 | Khaled Rizk | M | 1991-12-22 | Luxor | 29112222990717 | `patient008@demo.test` | Dr Karim (part) | — |
| 009 | Malak Gamal | F | 1940-05-05 | Born abroad | 24005058890827 | `patient009@demo.test` | Nobody | — |
| 010 | Hassan Saeed | M | 1957-10-16 | Port Said | 25710160390917 | `patient010@demo.test` | Nile Valley (all), Alexandria Coastal (part) | Viral infection |
| 011 | Rana Naguib | F | 1974-03-27 | Dakahlia | 27403271291027 | `patient011@demo.test` | Nobody | — |
| 012 | Amr Morsy | M | 1991-08-10 | Kafr El Sheikh | 29108101591117 | `patient012@demo.test` | Dr Karim (part) | — |
| 013 | Dina Zidan | F | 1940-01-21 | Beheira | 24001211891227 | `patient013@demo.test` | Nile Valley (all) | Asthma |
| 014 | Karim Farag | M | 1957-06-04 | Beni Suef | 25706042291317 | `patient014@demo.test` | Nobody | — |
| 015 | Heba Shalaby | F | 1974-11-15 | Assiut | 27411152591427 | `patient015@demo.test` | Alexandria Coastal (part) | — |
| 016 | Tamer Gaber | M | 1991-04-26 | Aswan | 29104262891517 | `patient016@demo.test` | Nile Valley (all), Dr Karim (part) | Gastro-oesophageal reflux |
| 017 | Noha Tawfik | F | 1940-09-09 | Matrouh | 24009093391627 | `patient017@demo.test` | Nobody | — |
| 018 | Sherif Atef | M | 1957-02-20 | Alexandria | 25702200291717 | `patient018@demo.test` | Nobody | — |
| 019 | Reem Mansour | F | 1974-07-03 | Damietta | 27407031191827 | `patient019@demo.test` | Nile Valley (all) | Urinary tract infection |
| 020 | Hany Soliman | M | 1991-12-14 | Qalyubia | 29112141491917 | `patient020@demo.test` | Dr Karim (part), Alexandria Coastal (part) | — |
| 021 | Shaimaa Nassar | F | 1940-05-25 | Monufia | 24005251792027 | `patient021@demo.test` | Nobody | — |
| 022 | Walid Fahmy | M | 1957-10-08 | Giza | 25710082192117 | `patient022@demo.test` | Nile Valley (all) | Type 2 diabetes |
| 023 | Yara Ghoneim | F | 1974-03-19 | Minya | 27403192492227 | `patient023@demo.test` | Nobody | — |
| 024 | Ayman Hegazy | M | 1991-08-02 | Qena | 29108022792317 | `patient024@demo.test` | Dr Karim (part) | — |
| 025 | Esraa Helmy | F | 1940-01-13 | Red Sea | 24001133192427 | `patient025@demo.test` | Nile Valley (all), Alexandria Coastal (part) | Hyperlipidaemia |
| 026 | Islam Wahba | M | 1957-06-24 | Cairo | 25706240192517 | `patient026@demo.test` | Nobody | — |
| 027 | Nourhan Darwish | F | 1974-11-07 | Suez | 27411070492627 | `patient027@demo.test` | Nobody | — |
| 028 | Ziad Fouad | M | 1991-04-18 | Sharqia | 29104181392717 | `patient028@demo.test` | Nile Valley (all), Dr Karim (part) | Allergic rhinitis |
| 029 | Amira Lotfy | F | 1940-09-01 | Gharbia | 24009011692827 | `patient029@demo.test` | Nobody | — |
| 030 | Omar Osman | M | 1957-02-12 | Ismailia | 25702121992917 | `patient030@demo.test` | Alexandria Coastal (part) | — |
| 031 | Doaa Shoukry | F | 1974-07-23 | Fayoum | 27407232393027 | `patient031@demo.test` | Nile Valley (all) | Essential hypertension |
| 032 | Yehia Abdelrahman | M | 1991-12-06 | Sohag | 29112062693117 | `patient032@demo.test` | Dr Karim (part) | — |
| 033 | Marwa Zaki | F | 1940-05-17 | Luxor | 24005172993227 | `patient033@demo.test` | Nobody | — |
| 034 | Bassem Kamel | M | 1957-10-28 | Born abroad | 25710288893317 | `patient034@demo.test` | Nile Valley (all) | Hypothyroidism |
| 035 | Samar Youssef | F | 1974-03-11 | Port Said | 27403110393427 | `patient035@demo.test` | Alexandria Coastal (part) | — |
| 036 | Ramy Emam | M | 1991-08-22 | Dakahlia | 29108221293517 | `patient036@demo.test` | Dr Karim (part) | — |
| 037 | Laila Ragab | F | 1940-01-05 | Kafr El Sheikh | 24001051593627 | `patient037@demo.test` | Nile Valley (all) | Acute bronchitis |
| 038 | Sameh Badawy | M | 1957-06-16 | Beheira | 25706161893717 | `patient038@demo.test` | Nobody | — |
| 039 | Mai Rizk | F | 1974-11-27 | Beni Suef | 27411272293827 | `patient039@demo.test` | Nobody | — |
| 040 | Adel Gamal | M | 1991-04-10 | Assiut | 29104102593917 | `patient040@demo.test` | Nile Valley (all), Dr Karim (part), Alexandria Coastal (part) | Viral infection |
| 041 | Nermeen Saeed | F | 1940-09-21 | Aswan | 24009212894027 | `patient041@demo.test` | Nobody | — |
| 042 | Hossam Naguib | M | 1957-02-04 | Matrouh | 25702043394117 | `patient042@demo.test` | Nobody | — |
| 043 | Rehab Morsy | F | 1974-07-15 | Alexandria | 27407150294227 | `patient043@demo.test` | Nile Valley (all) | Asthma |
| 044 | Ehab Zidan | M | 1991-12-26 | Damietta | 29112261194317 | `patient044@demo.test` | Dr Karim (part) | — |
| 045 | Sohaila Farag | F | 1940-05-09 | Qalyubia | 24005091494427 | `patient045@demo.test` | Alexandria Coastal (part) | — |
| 046 | Mahmoud Shalaby | M | 1957-10-20 | Monufia | 25710201794517 | `patient046@demo.test` | Nile Valley (all) | Gastro-oesophageal reflux |
| 047 | Zeinab Gaber | F | 1974-03-03 | Giza | 27403032194627 | `patient047@demo.test` | Nobody | — |
| 048 | Nader Tawfik | M | 1991-08-14 | Minya | 29108142494717 | `patient048@demo.test` | Dr Karim (part) | — |
| 049 | Ghada Atef | F | 1940-01-25 | Qena | 24001252794827 | `patient049@demo.test` | Nile Valley (all) | Urinary tract infection |
| 050 | Fady Mansour | M | 1957-06-08 | Red Sea | 25706083194917 | `patient050@demo.test` | Alexandria Coastal (part) | — |
| 051 | Aya Soliman | F | 1974-11-19 | Cairo | 27411190195027 | `patient051@demo.test` | Nobody | — |
| 052 | Ahmed Nassar | M | 1991-04-02 | Suez | 29104020495117 | `patient052@demo.test` | Nile Valley (all), Dr Karim (part) | Type 2 diabetes |
| 053 | Nada Fahmy | F | 1940-09-13 | Sharqia | 24009131395227 | `patient053@demo.test` | Nobody | — |
| 054 | Mohamed Ghoneim | M | 1957-02-24 | Gharbia | 25702241695317 | `patient054@demo.test` | Nobody | — |
| 055 | Salma Hegazy | F | 1974-07-07 | Ismailia | 27407071995427 | `patient055@demo.test` | Nile Valley (all), Alexandria Coastal (part) | Hyperlipidaemia |
| 056 | Mostafa Helmy | M | 1991-12-18 | Fayoum | 29112182395517 | `patient056@demo.test` | Dr Karim (part) | — |
| 057 | Habiba Wahba | F | 1940-05-01 | Sohag | 24005012695627 | `patient057@demo.test` | Nobody | — |
| 058 | Khaled Darwish | M | 1957-10-12 | Luxor | 25710122995717 | `patient058@demo.test` | Nile Valley (all) | Allergic rhinitis |
| 059 | Malak Fouad | F | 1974-03-23 | Born abroad | 27403238895827 | `patient059@demo.test` | Nobody | — |
| 060 | Hassan Lotfy | M | 1991-08-06 | Port Said | 29108060395917 | `patient060@demo.test` | Dr Karim (part), Alexandria Coastal (part) | — |
| 061 | Rana Osman | F | 1940-01-17 | Dakahlia | 24001171296027 | `patient061@demo.test` | Nile Valley (all) | Essential hypertension |
| 062 | Amr Shoukry | M | 1957-06-28 | Kafr El Sheikh | 25706281596117 | `patient062@demo.test` | Nobody | — |
| 063 | Dina Abdelrahman | F | 1974-11-11 | Beheira | 27411111896227 | `patient063@demo.test` | Nobody | — |
| 064 | Karim Zaki | M | 1991-04-22 | Beni Suef | 29104222296317 | `patient064@demo.test` | Nile Valley (all), Dr Karim (part) | Hypothyroidism |
| 065 | Heba Kamel | F | 1940-09-05 | Assiut | 24009052596427 | `patient065@demo.test` | Alexandria Coastal (part) | — |
| 066 | Tamer Youssef | M | 1957-02-16 | Aswan | 25702162896517 | `patient066@demo.test` | Nobody | — |
| 067 | Noha Emam | F | 1974-07-27 | Matrouh | 27407273396627 | `patient067@demo.test` | Nile Valley (all) | Acute bronchitis |
| 068 | Sherif Ragab | M | 1991-12-10 | Alexandria | 29112100296717 | `patient068@demo.test` | Dr Karim (part) | — |
| 069 | Reem Badawy | F | 1940-05-21 | Damietta | 24005211196827 | `patient069@demo.test` | Nobody | — |
| 070 | Hany Rizk | M | 1957-10-04 | Qalyubia | 25710041496917 | `patient070@demo.test` | Nile Valley (all), Alexandria Coastal (part) | Viral infection |
| 071 | Shaimaa Gamal | F | 1974-03-15 | Monufia | 27403151797027 | `patient071@demo.test` | Nobody | — |
| 072 | Walid Saeed | M | 1991-08-26 | Giza | 29108262197117 | `patient072@demo.test` | Dr Karim (part) | — |
| 073 | Yara Naguib | F | 1940-01-09 | Minya | 24001092497227 | `patient073@demo.test` | Nile Valley (all) | Asthma |
| 074 | Ayman Morsy | M | 1957-06-20 | Qena | 25706202797317 | `patient074@demo.test` | Nobody | — |
| 075 | Esraa Zidan | F | 1974-11-03 | Red Sea | 27411033197427 | `patient075@demo.test` | Alexandria Coastal (part) | — |
| 076 | Islam Farag | M | 1991-04-14 | Cairo | 29104140197517 | `patient076@demo.test` | Nile Valley (all), Dr Karim (part) | Gastro-oesophageal reflux |
| 077 | Nourhan Shalaby | F | 1940-09-25 | Suez | 24009250497627 | `patient077@demo.test` | Nobody | — |
| 078 | Ziad Gaber | M | 1957-02-08 | Sharqia | 25702081397717 | `patient078@demo.test` | Nobody | — |
| 079 | Amira Tawfik | F | 1974-07-19 | Gharbia | 27407191697827 | `patient079@demo.test` | Nile Valley (all) | Urinary tract infection |
| 080 | Omar Atef | M | 1991-12-02 | Ismailia | 29112021997917 | `patient080@demo.test` | Dr Karim (part), Alexandria Coastal (part) | — |
| 081 | Doaa Mansour | F | 1940-05-13 | Fayoum | 24005132398027 | `patient081@demo.test` | Nobody | — |
| 082 | Yehia Soliman | M | 1957-10-24 | Sohag | 25710242698117 | `patient082@demo.test` | Nile Valley (all) | Type 2 diabetes |
| 083 | Marwa Nassar | F | 1974-03-07 | Luxor | 27403072998227 | `patient083@demo.test` | Nobody | — |
| 084 | Bassem Fahmy | M | 1991-08-18 | Born abroad | 29108188898317 | `patient084@demo.test` | Dr Karim (part) | — |
| 085 | Samar Ghoneim | F | 1940-01-01 | Port Said | 24001010398427 | `patient085@demo.test` | Nile Valley (all), Alexandria Coastal (part) | Hyperlipidaemia |
| 086 | Ramy Hegazy | M | 1957-06-12 | Dakahlia | 25706121298517 | `patient086@demo.test` | Nobody | — |
| 087 | Laila Helmy | F | 1974-11-23 | Kafr El Sheikh | 27411231598627 | `patient087@demo.test` | Nobody | — |
| 088 | Sameh Wahba | M | 1991-04-06 | Beheira | 29104061898717 | `patient088@demo.test` | Nile Valley (all), Dr Karim (part) | Allergic rhinitis |
| 089 | Mai Darwish | F | 1940-09-17 | Beni Suef | 24009172298827 | `patient089@demo.test` | Nobody | — |
| 090 | Adel Fouad | M | 1957-02-28 | Assiut | 25702282598917 | `patient090@demo.test` | Alexandria Coastal (part) | — |
| 091 | Nermeen Lotfy | F | 1974-07-11 | Aswan | 27407112899027 | `patient091@demo.test` | Nile Valley (all) | Essential hypertension |
| 092 | Hossam Osman | M | 1991-12-22 | Matrouh | 29112223399117 | `patient092@demo.test` | Dr Karim (part) | — |
| 093 | Rehab Shoukry | F | 1940-05-05 | Alexandria | 24005050299227 | `patient093@demo.test` | Nobody | — |
| 094 | Ehab Abdelrahman | M | 1957-10-16 | Damietta | 25710161199317 | `patient094@demo.test` | Nile Valley (all) | Hypothyroidism |
| 095 | Sohaila Zaki | F | 1974-03-27 | Qalyubia | 27403271499427 | `patient095@demo.test` | Alexandria Coastal (part) | — |
| 096 | Mahmoud Kamel | M | 1991-08-10 | Monufia | 29108101799517 | `patient096@demo.test` | Dr Karim (part) | — |
| 097 | Zeinab Youssef | F | 1940-01-21 | Giza | 24001212199627 | `patient097@demo.test` | Nile Valley (all) | Acute bronchitis |
| 098 | Nader Emam | M | 1957-06-04 | Minya | 25706042499717 | `patient098@demo.test` | Nobody | — |
| 099 | Ghada Ragab | F | 1974-11-15 | Qena | 27411152799827 | `patient099@demo.test` | Nobody | — |
| 100 | Fady Badawy | M | 1991-04-26 | Red Sea | 29104263199917 | `patient100@demo.test` | Nile Valley (all), Dr Karim (part), Alexandria Coastal (part) | Viral infection |
