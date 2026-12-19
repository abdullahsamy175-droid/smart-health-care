---
version: 1
slug: "frontend-src-main-tsx"
primary_target: "frontend/src/main.tsx"
related_targets: []
---

# Surface brief: web app shell and design system (all five dashboards)

Scope: the shared visual system, core components and the app shell for the patient, doctor,
pharmacy, hospital staff and admin dashboards. Visitor mode: Operate. Build path: code-led.
Patients mostly on phones; staff and admins mostly at desk computers. English first; Arabic
(right-to-left) must work without redesign.

## Direction contract

THESIS: Every record carries the authority of the card it is keyed to: the Egyptian National ID.
Refuses the white-and-teal clinic dashboard and the cluttered government portal.

OWN-WORLD: Deep ID green for the shell bar; pale security-print green-grey ground; white working
surfaces; green-black ink. Guilloche line work, drawn as exact SVG geometry, appears only in the
patient identity band. One bilingual workhorse sans (Noto Sans + Noto Sans Arabic, self-hosted)
with tabular figures; 1px rules, small radii, dense tables. Red and amber only for clinical meaning.

STORY: A clinician knows whose record this is within a second, sees critical facts first, and sees
exactly what the patient has let them see. A patient sees their own card and who can see what.

FIRST VIEWPORT: Green top bar: wordmark, role navigation, National ID search, user menu. Below,
the identity band: name, the 14-digit ID set as labelled segments (century, birth date,
governorate, serial, sex, check) over guilloche, critical facts beside it. Then tabs and tables.

FORM: National ID card, position 1 of 7 on the ordered list (chosen by the user over the rolled
Mashrabiya); seed: 180172803aa183d3. Signature move: the decoded National ID credential.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Unresolved
- Arabic strings are not written yet; only the direction support is built.
