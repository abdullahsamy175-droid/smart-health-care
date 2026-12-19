---
name: Smart HealthCare
description: One medical record, keyed to the Egyptian National ID and shared only with the people the patient chooses.
colors:
  id-950: "#0a332f"
  id-900: "#0f4c45"
  id-800: "#155e55"
  id-700: "#1b6e64"
  id-200: "#b9d3cc"
  id-100: "#dcebe7"
  id-50: "#eaf1ef"
  ground: "#f4f7f6"
  surface: "#ffffff"
  line: "#d6e3df"
  line-strong: "#b5c9c3"
  control-line: "#788e89"
  ink: "#13201e"
  ink-muted: "#3e5a55"
  ink-faint: "#56706b"
  on-bar: "#ffffff"
  on-bar-muted: "#c3dcd6"
  critical-50: "#fdf0ee"
  critical-200: "#eeb3ab"
  critical-700: "#b42318"
  critical-900: "#7a1a10"
  warning-50: "#fff6e8"
  warning-200: "#ebc68e"
  warning-700: "#a15c07"
  warning-900: "#6a3d06"
  success-50: "#e8f5ee"
  success-200: "#a8d5bb"
  success-900: "#14532d"
  info-50: "#ecf2fb"
  info-200: "#b5cbea"
  info-900: "#1e4580"
  focus: "#c25e0c"
  focus-on-bar: "#ffd59e"
typography:
  display:
    fontFamily: "Noto Sans Variable, Noto Sans Arabic Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.015em"
  headline:
    fontFamily: "Noto Sans Variable, Noto Sans Arabic Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.333
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Noto Sans Variable, Noto Sans Arabic Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.556
    letterSpacing: "-0.01em"
  heading:
    fontFamily: "Noto Sans Variable, Noto Sans Arabic Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.5
  body:
    fontFamily: "Noto Sans Variable, Noto Sans Arabic Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  body-dense:
    fontFamily: "Noto Sans Variable, Noto Sans Arabic Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Noto Sans Variable, Noto Sans Arabic Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 500
    lineHeight: 1.5
  small:
    fontFamily: "Noto Sans Variable, Noto Sans Arabic Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
  caption:
    fontFamily: "Noto Sans Variable, Noto Sans Arabic Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.5
  micro:
    fontFamily: "Noto Sans Variable, Noto Sans Arabic Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.333
  id-digits:
    fontFamily: "Noto Sans Variable, Noto Sans Arabic Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1
    fontFeature: "\"tnum\""
rounded:
  sm: "4px"
  md: "6px"
  lg: "10px"
  full: "9999px"
spacing:
  "1": "4px"
  "1.5": "6px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "8": "32px"
  "12": "48px"
components:
  button-primary:
    backgroundColor: "{colors.id-700}"
    textColor: "{colors.on-bar}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "40px"
  button-primary-hover:
    backgroundColor: "{colors.id-800}"
  button-primary-active:
    backgroundColor: "{colors.id-900}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "40px"
  button-secondary-hover:
    backgroundColor: "{colors.id-50}"
  button-secondary-active:
    backgroundColor: "{colors.id-100}"
  button-ghost:
    textColor: "{colors.id-800}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "40px"
  button-ghost-hover:
    backgroundColor: "{colors.id-50}"
  button-danger:
    backgroundColor: "{colors.critical-700}"
    textColor: "{colors.on-bar}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "40px"
  button-danger-hover:
    backgroundColor: "{colors.critical-900}"
  button-sm:
    typography: "{typography.small}"
    padding: "0 12px"
    height: "32px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "44px"
  input-disabled:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink-faint}"
  badge-neutral:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink-muted}"
    typography: "{typography.caption}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
  badge-id:
    backgroundColor: "{colors.id-50}"
    textColor: "{colors.id-800}"
    typography: "{typography.caption}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
  badge-success:
    backgroundColor: "{colors.success-50}"
    textColor: "{colors.success-900}"
    typography: "{typography.caption}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
  badge-warning:
    backgroundColor: "{colors.warning-50}"
    textColor: "{colors.warning-900}"
    typography: "{typography.caption}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
  badge-critical:
    backgroundColor: "{colors.critical-50}"
    textColor: "{colors.critical-900}"
    typography: "{typography.caption}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
  badge-info:
    backgroundColor: "{colors.info-50}"
    textColor: "{colors.info-900}"
    typography: "{typography.caption}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
  alert-critical:
    backgroundColor: "{colors.critical-50}"
    textColor: "{colors.critical-900}"
    rounded: "{rounded.md}"
    padding: "14px"
  alert-warning:
    backgroundColor: "{colors.warning-50}"
    textColor: "{colors.warning-900}"
    rounded: "{rounded.md}"
    padding: "14px"
  alert-success:
    backgroundColor: "{colors.success-50}"
    textColor: "{colors.success-900}"
    rounded: "{rounded.md}"
    padding: "14px"
  alert-info:
    backgroundColor: "{colors.info-50}"
    textColor: "{colors.info-900}"
    rounded: "{rounded.md}"
    padding: "14px"
  tab:
    textColor: "{colors.ink-muted}"
    typography: "{typography.body-dense}"
    padding: "10px 12px"
  tab-selected:
    textColor: "{colors.id-800}"
  shell-bar:
    backgroundColor: "{colors.id-900}"
    textColor: "{colors.on-bar}"
    height: "56px"
  shell-nav-item:
    textColor: "{colors.on-bar-muted}"
    typography: "{typography.body-dense}"
    padding: "0 12px"
  shell-nav-item-hover:
    backgroundColor: "{colors.id-800}"
    textColor: "{colors.on-bar}"
  bottom-bar:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink-muted}"
    typography: "{typography.micro}"
    height: "56px"
  bottom-bar-item-active:
    textColor: "{colors.id-800}"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "20px"
  identity-band:
    backgroundColor: "{colors.id-50}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "24px"
  table-header:
    textColor: "{colors.ink-muted}"
    typography: "{typography.caption}"
    padding: "8px 12px"
  table-cell:
    textColor: "{colors.ink}"
    typography: "{typography.body-dense}"
    padding: "10px 12px"
  dialog:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    width: "min(32rem, calc(100vw - 2rem))"
---

# Design System: Smart HealthCare

This file describes the design system as it is built in `frontend/src/styles.css`, `frontend/src/ui/` and `frontend/src/app/`. The token values at the top of this file are the source of truth for tools. The live reference is the dev gallery at `frontend/src/pages/DesignPage.tsx`. If this file and the code disagree, the code wins and this file should be updated.

## Overview

**Creative North Star: "The Card Behind Every Record"**

Smart HealthCare looks like the document every record is keyed to: the Egyptian National ID card. The top bar is the card's deep green. The page is a pale security-print grey-green. Work happens on white surfaces in green-black ink. Two details of the card come along, but only where they mean something: the guilloche line work sits behind the patient's name, and the 14-digit ID is printed as its labelled parts, like the line on the card.

The system is calm, dense and precise. Clinicians work fast and patients may be anxious, so nothing is decoration. Hierarchy comes from size, weight and thin 1px rules, not from colour or shadow. Red and amber are kept for clinical meaning. Every state is said in words and shown with an icon as well as a colour. One bilingual typeface carries English and Arabic, and every layout mirrors for right-to-left without a redesign.

The system refuses two looks: the white-and-teal clinic dashboard, and the cluttered government portal. Staff screens are dense desktop tools. Patient screens use the same components on a phone, with tables that stack and navigation in a bottom bar.

**Key Characteristics:**
- Deep ID green shell, pale green-grey ground, white working surfaces, green-black ink.
- One typeface family (Noto Sans and Noto Sans Arabic), weights 400, 500 and 600 only, tabular figures for codes, IDs and dates.
- 1px rules and small radii (4px, 6px, 10px). Flat surfaces; shadows only on things that float.
- Red and amber only for clinical meaning, always with an icon and words.
- The decoded National ID and the guilloche identity band are the signature.
- Mirrors for Arabic through `dir="rtl"`; no left or right anywhere in the layout code.
- WCAG 2.1 AA, checked by tests.

## Colors

A single green family taken from the ID card, quiet green-tinted neutrals, and four clinical state families that only appear when they mean something.

### Primary
- **Card Night Green** (#0a332f, `id-950`): The darkest green. Used for the dialog backdrop (at 45% opacity). Rarely used directly.
- **Card Green** (#0f4c45, `id-900`): The top bar. Also the pressed state of the primary button.
- **Deep ID Green** (#155e55, `id-800`): Hover on the primary button and bar items, text of ghost buttons, selected tabs, active bottom-bar items and the `id` status tag.
- **Stamp Green** (#1b6e64, `id-700`): The primary button, the selected-tab underline, the bottom-bar active marker, the access shield icon, and the guilloche line colour. The main action colour.
- **Security Print Rule** (#b9d3cc, `id-200`): The border of the identity band, the dividers between National ID parts, and the border of the `id` status tag.
- **Security Tint** (#dcebe7, `id-100`): Text selection, and the pressed state of secondary and ghost buttons.
- **Security Print Ground** (#eaf1ef, `id-50`): The identity band background, hover on secondary and ghost buttons, the `id` status tag, and loading skeletons.

### Neutral
- **Pale Security Grey** (#f4f7f6, `ground`): The page background. Also table row hover and disabled inputs.
- **Working White** (#ffffff, `surface`): Cards, tables, inputs, dialogs, menus and the phone bottom bar.
- **Hairline** (#d6e3df, `line`): Card borders, table row rules, dialog dividers, the tab baseline.
- **Strong Hairline** (#b5c9c3, `line-strong`): The rule under table headers and the hover underline on tabs. Decorative only (1.4:1), never the only edge of a control.
- **Control Edge** (#788e89, `control-line`): The border of inputs, selects and secondary buttons. It reaches 3:1 so people can see where a control is.
- **Green-Black Ink** (#13201e, `ink`): All main text.
- **Muted Ink** (#3e5a55, `ink-muted`): Secondary text: hints, metadata, table headers, unselected tabs, captions.
- **Faint Ink** (#56706b, `ink-faint`): Placeholders, disabled text, the "Optional" marker, empty-state icons. Still 4.5:1 on white and ground.
- **On-Bar White** (#ffffff, `on-bar`): Text and active items on the green bar, and text on filled buttons.
- **On-Bar Mist** (#c3dcd6, `on-bar-muted`): Unselected nav items and icons on the green bar.

### Clinical States

Each state has a tint (background), a rule (border) and a text colour. The words and the icon carry the meaning; the colour helps.

| State | Tint | Rule | Text | Strong / icon | Icon shape | Used for |
|---|---|---|---|---|---|---|
| Critical | #fdf0ee | #eeb3ab | #7a1a10 | #b42318 | Octagon with "!" | Severe allergies, safety conflicts, field errors, the danger button |
| Warning | #fff6e8 | #ebc68e | #6a3d06 | #a15c07 | Triangle with "!" | Chronic conditions, emergency access notices, partial dispensing |
| Success | #e8f5ee | #a8d5bb | #14532d | #14532d | Circle with tick | Dispensed, done, saved |
| Info | #ecf2fb | #b5cbea | #1e4580 | #1e4580 | Circle with "i" | Notes, sections not shared, sharing details |

### Focus
- **Signal Amber** (#c25e0c, `focus`): The 2px keyboard focus ring on white and ground. It is the one orange that is not a clinical state, and it never fills a surface.
- **Pale Amber** (#ffd59e, `focus-on-bar`): The focus ring on the green bar.

### Named Rules

**The Clinical Meaning Rule.** Red and the warning amber appear only when they carry clinical meaning: an allergy, a safety warning, an emergency access, or an action that removes something. They are never used for branding, emphasis or decoration. The focus ring is the only other orange, and it only ever outlines.

**The Never Colour Alone Rule.** Every state pairs a tint, a rule and a text colour with its own icon shape and words. Alerts also say their tone ("Critical", "Warning", "Done", "Note") to screen readers.

**The Tested Pair Rule.** Every text and background pair is listed in `frontend/src/ui/contrast.test.ts` (27 pairs today). Text needs 4.5:1. Control edges and focus rings need 3:1. A new pair gets a new line in that test.

## Typography

**Display Font:** Noto Sans Variable (with Noto Sans Arabic Variable, then the system sans)
**Body Font:** the same family
**Label/Mono Font:** the same family, with tabular figures for numbers

**Character:** One bilingual workhorse sans, self-hosted. It reads the same in English and Arabic, so the product feels like one thing in both languages. Hierarchy comes from size and weight, never from a second typeface.

### Hierarchy

| Role | Size | Weight | Line height | Where |
|---|---|---|---|---|
| Display | 28px (1.75rem), tracking -0.015em | 600 | 1.25 | The patient's name in the identity band |
| Headline | 24px (1.5rem), tracking -0.015em | 600 | 1.33 | Page titles |
| Title | 18px (1.125rem), tracking -0.01em | 600 | 1.56 | Dialog titles |
| Heading | 16px (1rem) | 600 | 1.5 | Section headings, table captions |
| Body | 16px (1rem) | 400 | 1.5 | Running text and every input |
| Dense body | 15px (0.9375rem) | 400 | 1.5 | Tables, tabs, alert details, nav items, staff screens |
| Label | 15px (0.9375rem) | 500 | 1.5 | Field labels and button text |
| Small | 14px (0.875rem) | 400 | 1.43 | Field hints, error messages (500), the access summary, small buttons |
| Caption | 13px (0.8125rem) | 400 to 600 | 1.5 | Table headers (600), status tags (500), stacked-row labels |
| Micro | 12px (0.75rem) | 400 | 1.33 | National ID part labels, bottom-bar labels, the role under the user's name |
| ID digits | 24px (20px on phones; 16px small size) | 600, tabular | 1 | The National ID digits |

Paragraphs of explanation are kept to about 68 characters wide.

### Named Rules

**The One Family Rule.** Only Noto Sans and Noto Sans Arabic, at weights 400, 500 and 600. No second display face and no bold 700. If something needs more weight, it probably needs more size or more space.

**The 16px Floor Rule.** Running text and all inputs are 16px, because patients read on phones and phones zoom into smaller inputs. 15px is for dense interface text such as tables, tabs and buttons. 13px and 12px are for labels only, never for paragraphs.

**The Tabular Figures Rule.** Tables and anything with the `tabular` class use tabular figures, so codes (`RX-7Q2K-4M9D-X8TP`), IDs, dates and quantities line up. Code, ID and date columns do not wrap.

## Layout

The layout is a full-width app shell: a sticky green bar on top, a centred content area, and (on phones and tablets) a bottom navigation bar. Content is capped at 1440px (90rem) wide.

| Width | What changes |
|---|---|
| Under 640px (phones) | Tables turn into stacked lists. The user's name is hidden in the bar (icon only). Page padding 16px. |
| 640px and up | Tables are real tables. Name and role show beside the user icon. National ID digits grow from 20px to 24px. |
| 768px and up | Page padding 24px. Identity band padding 24px. |
| 1024px and up | Navigation moves from the bottom bar into the green top bar. The identity band splits into two columns: identity on the start side, critical facts in a 24rem column on the end side. Page padding 32px. |
| 1280px and up | The National ID search sits in the bar (22rem wide). Below this it is a search button that opens a panel under the bar. |

**Spacing rhythm.** Spacing follows Tailwind's 4px steps, and only a few are used:

| Step | Value | Typical use |
|---|---|---|
| 1.5 | 6px | Label to control, icon to text |
| 2 | 8px | Between critical facts, between footer buttons |
| 3 | 12px | Table cell sides, input sides, alert icon gap |
| 4 | 16px | Phone page padding, button sides, dialog header |
| 5 | 20px | Card padding, dialog sides, space above a tab panel |
| 6 | 24px | Tablet page padding, identity band padding |
| 8 | 32px | Desktop page padding |
| 12 | 48px | Between page sections |

Patients mostly use phones and staff mostly use desktops, but every screen must work on both. On phones the main area keeps 112px of space at the bottom so the bottom bar never covers content.

### Named Rules

**The Logical Direction Rule.** Layout code never says left or right. Use logical utilities: `ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`, `text-start`, `border-s`, `rounded-s`. Arabic then mirrors through `dir="rtl"` with no extra work. `frontend/src/ui/direction.test.ts` fails the build on `ml-`, `pr-`, `left-`, `text-left`, `rounded-l`, `border-r` and the like. Digits of IDs and codes stay left-to-right inside Arabic text, and short facts such as "O+" sit in `<bdi>` so they keep their shape.

**The Thumb Reach Rule.** Below 1024px, navigation is a bottom bar within thumb reach. Each role has at most four sections so labels fit at 390px without shrinking. Notifications are a bell in the top bar, not a section.

## Elevation & Depth

The system is flat. Depth comes from tone and rules: a pale ground, white surfaces with a 1px hairline, and the green bar. Shadows appear only on things that float above the page and must be dismissed: the dialog and the user menu.

### Shadow Vocabulary
- **Overlay** (`box-shadow: 0 12px 32px rgb(10 51 47 / 0.18), 0 2px 6px rgb(10 51 47 / 0.1)`): Dialogs and dropdown panels. The shadow is tinted with the card's dark green, not black.

### Motion

There is one motion grammar for the whole app. Transitions take 180ms with an ease-out curve (`cubic-bezier(0.16, 1, 0.3, 1)`). Things that appear (dialogs, menus) fade in and rise 6px. Hover changes colour only; nothing moves or grows on hover. When the user asks for reduced motion, every animation and transition drops to 1ms.

### Named Rules

**The Flat Working Surface Rule.** Cards, tables, the identity band and the bars have no shadow at rest. A shadow means "this is floating and will go away". If it doesn't float, it doesn't get a shadow.

## Shapes

Small, quiet corners and thin straight lines, like a printed card.

| Radius | Value | Used on |
|---|---|---|
| Small | 4px | Focus rings, skeleton bars, sort buttons, the wordmark link |
| Medium | 6px | Buttons, inputs, selects, alerts, icon buttons, the table scroll area |
| Large | 10px | Cards, the identity band, dialogs, the user menu |
| Full | 9999px | Status tags only |

Lines are 1px almost everywhere. Two heavier marks show "you are here": a 2px underline on the selected tab, and a 3px bar on the active navigation item (at the bottom of the item in the top bar, at the top of the item in the bottom bar).

## Components

All components live in `frontend/src/ui/` and are built with Tailwind utilities on top of the tokens. Icons come from Lucide (SVG, drawn at 16px in buttons and 20px in bars and alerts). Every visible string goes through translation (`frontend/src/i18n/en.ts`).

### Buttons
Solid and direct, with a clear difference between doing, sharing and removing.
- **Shape:** gently rounded (6px). Medium is 40px tall with 16px sides and 15px medium text. Small is 32px tall with 12px sides and 14px text. An optional 16px icon sits before the label.
- **Primary:** Stamp Green fill with white text. Hover Deep ID Green, pressed Card Green. Use for the main action on a screen (Prescribe, Dispense, Save).
- **Secondary:** white with a Control Edge border and ink text. Hover Security Print Ground, pressed Security Tint. Use for other actions (Share record, Print receipt, Cancel).
- **Ghost:** no fill, Deep ID Green text, tinted on hover. Use for light actions inside content (View history).
- **Danger:** critical red fill with white text, darker red on hover. Only for actions that remove access or data (Revoke access, Stop sharing).
- **Loading:** a spinner replaces the icon, the label stays, and clicks are blocked.
- **Disabled:** 55% opacity and a not-allowed cursor.
- **Focus:** the global 2px Signal Amber ring with a 2px gap.

### Status Tags (badges)
Short statuses in words: Issued, Dispensed, Partly dispensed, Expired, Cancelled.
- **Style:** pill shape, 1px border, 2px by 8px padding, 13px medium text. Optional 14px icon.
- **Tones:** neutral (ground, muted ink), id (green tint, for normal active states like Issued or Confirmed), success, warning, critical, info. The word carries the meaning; the colour helps.

### Cards / Containers
- **Corner Style:** large (10px).
- **Background:** Working White on the Pale Security Grey ground.
- **Shadow Strategy:** none (see the Flat Working Surface Rule).
- **Border:** 1px Hairline.
- **Internal Padding:** 20px.

### Inputs / Fields
Clear and forgiving, with the label always visible.
- **Style:** 44px tall, white, 1px Control Edge border, 6px corners, 16px text, 12px sides. The label (15px medium) sits above. An optional hint (14px muted) sits between the label and the control.
- **Required by default:** fields are required unless marked optional, and optional ones say "Optional" in faint text after the label.
- **Hover:** the border darkens to Muted Ink.
- **Focus:** the global Signal Amber ring.
- **Error:** the border turns critical red, and a 14px medium red message with an octagon icon appears below. The message is linked to the input for screen readers.
- **Disabled:** ground background and faint text.
- **Select:** the same box, with a chevron on the end side.

### Alerts
Used for critical facts and for the result of an action.
- **Style:** tint background, 1px rule, 6px corners, 14px padding. A 20px icon on the start side, a semibold title, and optional 15px detail. An optional action (such as a small button) sits on the end side.
- **Announce:** results of an action are announced to screen readers (critical and warning as alerts, the others as status). Alerts that are part of the page on arrival, such as allergies, are not announced.

### Tabs
- **Style:** 15px text with 10px by 12px padding over a 1px Hairline baseline. The selected tab is semibold Deep ID Green with a 2px Stamp Green underline. Others are Muted Ink and show a Strong Hairline underline on hover.
- **Locked tabs:** sections the patient hasn't shared show a 14px lock icon. They stay selectable, and their panel explains that only the patient can change it.
- **Overflow:** on narrow screens the tabs scroll sideways and the edge with more tabs fades out over 2.5rem. The fade follows reading direction.
- **Keyboard:** arrow keys follow reading direction, so they flip in Arabic. Home and End jump to the ends.

### Data Table
Dense and readable, built for staff at desks but usable on phones.
- **Wide (640px and up):** 15px text. Headers are 13px semibold Muted Ink above a 1px Strong Hairline. Rows have 1px Hairline rules and turn Pale Security Grey on hover. Cells have 12px sides and 10px top and bottom; the first and last cells sit flush with the card edge. Sortable headers are buttons with a small arrow icon.
- **Phones (under 640px):** each row becomes a stacked item. One column is the title (semibold), and the others are labelled lines (13px muted label, value beside it).
- **Empty:** an inbox icon and a short message, centred.
- **Loading:** three pulsing skeleton rows in Security Print Ground.

### Dialog
For tasks that must interrupt, such as confirming a revocation or giving an override reason. Never for content that could sit on the page.
- **Style:** white, 1px Hairline, 10px corners, the Overlay shadow, up to 32rem wide. The backdrop is Card Night Green at 45%.
- **Layout:** a header with an 18px title, an optional muted description and a close button. A body with 20px sides. A footer with buttons at the end, above a 1px rule.
- **Behaviour:** built on the native `<dialog>`, so focus is trapped, Escape closes it and focus returns to the opener. It fades in and rises 6px.

### Navigation
- **Top bar:** Card Green, 56px tall, sticky. The wordmark (semibold, with an ID card icon) sits at the start. From 1024px the role's sections sit beside it: 15px On-Bar Mist text with a 16px icon, Deep ID Green on hover. The active item is semibold white with a 3px white bar along its bottom.
- **Search:** the National ID search sits in the bar from 1280px. Below that, a 36px search button opens it in a panel under the bar; Escape closes it.
- **Bell and user menu:** 36px icon buttons. The user menu shows the user's name (14px medium white) and role (12px) wherever there is room, because every view of a record is audited and the person acting should always be visible. Its panel is white, 288px wide, with the Overlay shadow, and holds a Sign out button.
- **Bottom bar (under 1024px):** white with a 1px top rule, fixed to the bottom, safe-area aware. Each item is at least 56px tall with a 20px icon and a 12px label. The active item is semibold Deep ID Green with a 3px Stamp Green bar along its top.
- **Skip link:** "Skip to main content" appears on focus at the top start corner.

### Identity Band (signature component)
The patient's card at the top of every record. A clinician knows whose record this is within a second.
- **Container:** Security Print Ground with a Security Print Rule border, 10px corners, 20px padding (24px from 768px).
- **Identity column:** the patient's name in Display type, then a muted line of facts (sex, age, residence, blood type) separated by middle dots. Then the National ID. For staff, an Access Summary sits under a Security Print Rule divider.
- **Critical facts column:** allergies and chronic conditions as Alerts, and minor facts as neutral Status Tags. Beside the identity from 1024px, below it on smaller screens.
- **Heading level:** the name is an `h1` on a patient's own page and a lower level when the band sits inside another page.

### National ID (signature component)
The 14-digit Egyptian National ID, set as its six labelled parts like the printed line on the card: century (1), birth date (6), governorate (2), serial (3), sex (1), check (1).
- **Style:** each part is a column of semibold tabular digits, a 12px muted label, and (when it can be decoded) a 13px medium meaning such as "Cairo" or "Female". Parts are separated by 1px Security Print Rule lines. Hidden digits are drawn as short faint dashes.
- **Direction:** the digits always read left to right, also in Arabic.
- **Screen readers:** get one sentence instead ("National ID ending in 0127").
- **The masking rule:** a part is explained only from digits the viewer can see. Staff get the last four digits, so only the sex digit is explained for them. Hidden digits are never rebuilt from other details, such as the date of birth, because that would undo the masking.

### Guilloche (signature detail)
The fine interlaced line work printed on ID cards and banknotes.
- **Style:** a rosette and phase-shifted waves, drawn as exact SVG geometry in Stamp Green at 28% opacity with 0.8px lines that stay thin at any size. It is never a raster image.
- **Placement:** only behind patient identity. It sits behind the name and National ID on the start side and fades out before the critical facts, which stay on a plain ground. It mirrors for Arabic.

### Access Summary
What a staff member has been allowed to see, and for how long: the consent behind the screen.
- **Style:** 14px Muted Ink. A Stamp Green shield icon with "Shared with you by Sara Ali, no end date" (or "until" a date), and a lock icon listing the sections not shared.

## Do's and Don'ts

### Do:
- **Do** use logical utilities (`ms-`, `pe-`, `start-`, `end-`, `text-start`, `border-s`) for every layout direction, so Arabic mirrors through `dir="rtl"`.
- **Do** pair every clinical state with its icon shape and words, not colour alone.
- **Do** add a line to `contrast.test.ts` for every new text and background pair: 4.5:1 for text, 3:1 for control edges and focus rings.
- **Do** use Control Edge (#788e89) for the border of anything a person can type in or press.
- **Do** show National IDs only through the `NationalId` component, and explain only the digits the viewer can see.
- **Do** put allergies, chronic conditions and safety warnings in the identity band's critical facts column, above the tabs.
- **Do** keep sections the patient hasn't shared visible as locked tabs, with a panel that says who can change it.
- **Do** keep 16px for running text and inputs, and use tabular figures for codes, IDs, dates and quantities.
- **Do** use the one motion: 180ms, ease-out (`cubic-bezier(0.16, 1, 0.3, 1)`), colour changes on hover, a 6px rise for things that appear.
- **Do** keep the signed-in person's name and role in the top bar wherever there is room.

### Don't:
- **Don't** use left or right utilities (`ml-`, `pr-`, `left-`, `text-left`, `rounded-l`, `border-r`). The direction test fails the build.
- **Don't** use red or the warning amber for branding, emphasis or decoration. They mean something clinical.
- **Don't** use Strong Hairline (#b5c9c3) as the only edge of a control. It is a decorative rule (1.4:1).
- **Don't** put shadows on cards, tables or the identity band. Shadows are only for dialogs and menus.
- **Don't** use the guilloche anywhere except behind patient identity, and never as a raster image.
- **Don't** rebuild masked National ID digits from other data, such as the date of birth.
- **Don't** add a second typeface or use bold 700 for hierarchy.
- **Don't** give a role more than four navigation sections.
- **Don't** open a dialog for content that could sit on the page.
- **Don't** drift toward the white-and-teal clinic dashboard or the cluttered government portal.
