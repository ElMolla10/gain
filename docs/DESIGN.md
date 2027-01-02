# GAIN visual design system (identity v1: electric lime + charcoal)

Status: implemented on branch `design/visual-identity` (PR "Visual redesign: GAIN identity"). **Not verified on a phone.** See
[Verification](#verification-what-was-and-was-not-checked) for exactly what was checked and how. This document supersedes the
mint-on-charcoal pass (D1-D6, v0.15.0): its palette, type sizes and several layouts are replaced.

Sources: `GAIN-Visual-Identity.md` (spec) and the identity kit (`gain-tokens.ts/json`, `CONTRAST.md`, SVG icons, IBM Plex fonts).
Written specs and token files win over the HTML brand board, whose numbers are illustrative. The kit's logo vectors are simplified
proposals, so the app logo stays the measured geometry from the original logo (see Brand assets).

## 1. Tokens

All values live in one place and nothing else defines colours, sizes or spacing.

| File | What |
| --- | --- |
| `src/design/tokens.ts` | The kit's tokens, verbatim (no React Native import, so tests can read it). |
| `src/palettes.ts` | `darkPalette`, `lightPalette`, and the logger's `LogPalette` (derived from the main palette). Pure data; unit-tested for contrast. |
| `src/theme.ts` | `space`, `radius`, `type` scale, `MIN_TOUCH` 48, `INPUT_HEIGHT` 48, `PRIMARY_HEIGHT` 52, `motion`, `usePalette()`, appearance (dark default, light, system). |
| `src/fonts.ts`, `src/useBrandFonts.ts` | Font family mapping (pure) and the offline loader. |

**Colour roles** (`Palette`): `bg`, `card`, `raised`, `text`, `muted`, `accent` (lime as text/icon on dark, dark olive `#3C5700` on light:
lime is never text on paper), `fill` (lime `#B7F51B` in both themes), `onFill` (ink, never white), `fillPressed`, `tint`, `border`
(decoration), `edge` (interactive boundary), `disabled/onDisabled`, `success/warn/danger` with `*Bg` tints, `onDanger`.

| Token | Dark | Light |
| --- | --- | --- |
| bg / card / raised | `#10120E` / `#1B1F17` / `#242A1F` | `#F5F6EF` / `#FFFFFF` / `#ECEFE2` |
| text / muted | `#F5F6EF` / `#B2B9A6` | `#171C12` / `#526047` |
| accent (text/icon) | `#B7F51B` | `#3C5700` |
| fill / onFill | `#B7F51B` / `#10120E` | `#B7F51B` / `#10120E` |
| edge | `#8A9580` | `#7A876E` |

**Type scale** (dp before user font scaling, which is always honoured; a test fails on any other `fontSize`): 13 caption, 14 label, 16 body
(Arabic 17), 20 section, 28 screen title, 36 load/target numbers, 48 display. IBM Plex Sans (Regular/SemiBold/Bold) and IBM Plex Sans
Arabic; numbers are tabular and always set left-to-right (`AppText ltr`). Arabic text is rendered one size step larger with taller lines
(`scaleFor`). **Spacing** 4/8/12/16/24/32/48, 16 gutters, 24 between sections. **Radius** input 8, button 12, card 16, sheet 24, pill.

**Fonts.** The six TTFs are in `apps/mobile/assets/fonts/` with `OFL-LICENSE.txt` (SIL OFL 1.1). They were taken from the
`@expo-google-fonts/ibm-plex-sans` and `...-arabic` npm packages (OFL) and copied in; the packages are not dependencies. They are
embedded natively by the `expo-font` config plugin in `app.json` and registered from the bundle by `useFonts`. Nothing is downloaded at
run time (a test checks this). Weights: the code base writes 400/500/600/700/800; `faceFor` maps them to Regular, SemiBold, Bold
(500 becomes Regular; 600 and 700 become SemiBold; 800 and `bold` become Bold).

## 2. Components (`src/ui.tsx`, `src/components/`)

Screens use these and nothing else; there is no per-screen styling system.

`Screen` (title, `tab`, sticky `footer`, safe areas, keyboard) - `AppText` (family, Arabic scaling, `ltr` numerals) - `Card` (tones) -
`SectionTitle` - `BigButton` (primary / secondary / quiet / danger, `hero`, `loading`, icon; labels wrap, never truncate) - `IconButton`
(48x48, `back` mirrors in RTL) - `Field` (focus and error states, numeric) - `Chip` - `Stepper` - `FilterPanel` (collapsed by default, active
count, clear) - `ListRow` / `ListCard` - `TargetStrip` (the lime-edged target block) - `InlineStatus`, `Notice` (info/success/warn/error,
icon + words + optional retry) - `EmptyState`, `LoadingState`, `ErrorState` (retry) - `Sheet` (bottom sheet: heading, explicit close,
Android back, safe area) - `SaveStatus` (see 4) - `Icon` (react-native-svg, kit paths for today/plan/progress/settings plus a few
additions: close, plus, minus, alert, phone, cloud, play, edit) - `SettingsRows` (`Group`, `LinkRow`, `SwitchRow`, `SelectRow`) -
`BootScreens` (loading, error with retry, migration blocked: fixed bilingual copy, drawn before the language setting exists).

## 3. Screens: what changed and why

- **Navigation.** Four tabs with SVG icons, always-visible labels (wrap, capped at 1.4x font scale so the bar stays usable), selected state = tinted pill behind the icon + bold label + accent colour (not colour alone), bottom safe area. The History tab is relabelled **Progress** (route name unchanged so saved
  navigation state and tests keep working). Tab screens draw their own title (`Screen tab title`).
- **Today.** One session card: a "Suggested today" label (words, no star; "In progress" when a workout is open, "Your choice today" for any other day), the day name, program - sets - minutes, the one lime Start / Resume hero button, then the starter-program note "Starter program · Edit it to match your routine." (below the button; shown while the active program is the built-in starter, `programme.is_sample = 1`). A compact quiet **Change workout** action opens `ChoiceSheet` (an accessible radio list in the shared `Sheet`, every day selectable, each row "name, badge, sets - minutes"). With a workout open, the button always resumes that workout ("Resume <day>" when another day is being looked at) and never plans or starts a second one (`sessionAction`). Below: the exercise list; the lead exercise (goal lift first, as before) is highlighted inside the list (tint, bar, "NEXT TARGET" caption, its target and a quiet **Why** action to the Why screen). There is no separate lead-target card. Weekly review and goal pace appear only when configured. Short-week is a quiet button.
- **Workout logger.** One compact header row (back, title, help, rest timer, Finish), then one save-status line outside the scroll. The status says, in priority order: save failed / saving / "N not saved yet. Tick to save." (typed-but-unticked or edited rows) / "Resumed your open workout" (only for 6 s) / "Saved on this phone at HH:MM" / "Nothing logged yet" (`saveStatusKind`). Stats row. Per exercise: name with the rest control (timer icon + length or Off, 48 dp) and options menu on the same row, one wrapping target line `Target 55 kg x 9  [Why]` (`TargetLine`; Why is a `QuietAction`: accent text, no frame, 48 dp touch area), then set rows with Set / Previous / load / reps / tick (all 48 dp). The first unticked set of an exercise is the current set: strong wash, accent bar at the start edge, outlined boxes and tick. Ticked rows keep only a quiet wash and borderless boxes; the done tick is a **muted green** (shared tokens `doneFill` / `doneEdge` / `onDone` in `palettes.ts`, both themes, contrast-tested) with a check mark and checkbox state `checked`, so "done" never relies on colour alone and lime stays reserved for the current unfinished row (accent bar, outlined boxes, accent-outlined tick) and primary actions (Finish, rest Start). Vertical rhythm: an exercise block starts `space.md` below the previous one; heading, target line and set table sit directly on each other (the 48 dp rest toggle, Why action and set controls already carry the breathing room) with `space.xs` above the column heads. At font scale above 1.3 a row becomes two lines with captions so numbers never shrink or clip. The rest timer is a docked bar (layout child, never covering inputs) with the countdown at 36 sp, -15 / +30 / Stop, `accessibilityRole="timer"`. Instructions live in the Help sheet. The 250 ms tick stays isolated in `RestClock`.
- **Finish.** Title + "saved on this phone", the counted-sets summary (an empty workout says so; no celebration), collapsed records,
  then one card per next target: the number large, a status line, **Accept** (primary) and **Edit weight** (secondary), a stepper editor, the
  jump-guard notice, and Why / Reject as quiet actions. **Done** is a sticky hero button.
- **Plan.** Program name, version, a lime **Edit program** button, compact day cards (header + one-line preview, expand for the full list), and a
  "Program details" group of secondary rows (exposure, versions, switch, new). Editing uses steppers, move/remove chips, `Sheet`/modal pickers. **Filters** (program templates, exercise picker, decision log) are a collapsed `FilterPanel` with an active-count badge and
  "Clear"; chips wrap instead of scrolling sideways.
- **Progress.** Sessions / Lifts toggle, `ListRow` sessions (day, date, minutes, sets), empty states that say what will appear and offer a
  next step. Lift trend: direction in words, latest set at 36 sp, bars (outlined = imported) with first/last date, the same data as a
  text list below (the chart has a spoken summary).
  The Workouts card (28-day cadence) sits under the title, above the Sessions / Exercises tabs. The Trophy Cabinet is its own tab;
  the Lifter's Ledger is opened from there (Latest PR and "Open the Ledger"), not from Progress.
- **Settings.** Groups: Training, Display, Advanced (layout direction override, both-names switch), Data, About. Real switches (row is the
  target), segmented selectors for language / units / appearance with a check on the selected one.
- **Onboarding and supporting screens.** Welcome with logo; step bar with text "Step i of n" (`progressbar`); sticky Next / Back footer;
  **Set up my plan** is the primary action, "Just start logging" secondary, import quiet (order changed: before, skipping was primary).
  Date pickers are `Sheet`s. Import, Goals, Data, Sync, Privacy, Diagnostics, Decision log, Short week, Stopped suggestions, Why, Plans
  all use `Screen`, `Notice` / `InlineStatus` for errors (no glyph characters), `LoadingState`, `EmptyState`, and danger buttons for destructive steps.
- **Brand assets.** Launcher icon, adaptive foreground/background, monochrome layer, splash, notification icon (white mono, no groove) and
  in-app logo are regenerated by `tools/brand/build_brand.py` from the original logo's measured geometry (`assets/brand/gain-logo-original.jpg`; masters and `preview-icons.png` mask previews in `assets/brand/`),
  recoloured to flat lime `#B7F51B` on ink `#10120E`. Adaptive foreground is kept inside the 66 dp safe zone. The notification colour is lime.

## 4. Decisions

- **Two lime roles.** `fill` (lime, with ink text) for actions and selection; `accent` for text and icons (lime on dark, olive on light).
  Lime text on a light background fails contrast, so it never appears.
- **Saved locally vs synced.** SQLite is the source of truth: "Saved on this phone" is always true after a save. "Backup synced" is shown only
  when Back up and sync is on and the last sync succeeded (`SaveStatusLine` reads local sync bookkeeping, no network). Pending and failed
  are separate messages. The two are never one tick. Sync screen status uses the same words.
- **Status is never colour alone** (icon + words everywhere; `InlineStatus`, `Notice`).
- **No example data in production.** Empty states say what will show up. Harness numbers (below) exist only in the screenshot tool.
- **Progress rules and recommendations: untouched.** No AI, no change to targets. (Historical note: this release also stated "no billing"; the dormant Plans scaffold it mentions was removed on 2026-10-03 and GAIN is completely free.)
- **Bug found while rendering and fixed.** Today compared a program-slot id with a target's exercise id, so planned targets never showed
  next to exercises (also in v0.15.0). It now matches on `exerciseId`. No rule or number changed.
- **Workout screen:** the "Saved on this phone" line now shows when a resumed workout already has saved sets (before, it said "Nothing logged yet"). Unsaved rows and a failed save are now part of that line (the failure alert is still shown) instead of only an alert or a footnote.

## 5. Gaps and honest adaptations

- **Not device-tested.** No visual or touch behaviour has been seen on an Android phone or emulator (see Verification).
- **`edge` colour.** The kit's dark `border` (`#414A36`) is far below 3:1 against the card, so it is used for decoration only. Control boundaries use `edge`: `#8A9580` on dark (derived, not in the kit) and the kit's `lightBorder` `#7A876E` on light.
- **Light-theme status colours and all tints are derived** (the kit defines dark-theme status colours only). Contrast was computed and is asserted in tests (4.5:1 text on its tint).
- **Lime fill on a light background** has only about 1.2-1.3:1 against the page (non-text). The ink label (about 14:1 on lime) carries the control; there is no dark outline around the lime button on light.
- **Extra icons** beyond the kit's set were drawn in the same style.
- **Tab labels** cap at 1.4x font scale (bar height); body text is never capped.
- **Arabic copy** for new strings is a draft and flagged in-app; it needs native review.
- **Rest timer** is announced as a timer but not read out every second (that would be noise); the end of rest still uses the existing vibration / notification alert.
- **Charts** are plain bars with first/last date; no y-axis values, ranges or tooltips. The text list below carries exact numbers.
- **No exercise media** exists in the library, so none is shown. No haptics or sounds were added.
- **Layout direction override** moved under Advanced; "auto" follows the language.
- **Logo.** The kit's simplified lime logo proposals were not used; the original logo geometry is kept (the kit says its vectors are not exact traces).
- **Back-compat.** The old `accentText` palette field and the logger's `blue*` names are gone; the test suite was updated with them.
- **Historical (v0.15.0):** a hidden Plans preview screen was restyled but unreachable. It, its flags and the scaffold were removed on 2026-10-03; GAIN is completely free.

## 6. Verification: what was and was not checked

| Check | Result | Kind |
| --- | --- | --- |
| `tsc --noEmit` (all workspaces) | pass | code |
| Unit tests (engine 365, sync 19, mobile 700, server 90) | pass | code (Node) |
| `expo export --platform android` (Hermes bundle incl. fonts, SVG) | pass | code |
| Contrast tables, font/size/touch-size rules, RTL start/end rules, no hex outside theme | pass | code (static) |
| Screens rendered in Chromium (react-native-web, real app code and real repos on SQLite/wasm, fake screenshot-only data; dark/light, EN, AR RTL, 1.5x text) | see `docs/design-screens/` | **web render, NOT a device test** |
| Android emulator / phone: TalkBack, touch targets, keyboard overlap, Android back, safe areas, real font scaling, notification and launcher art | **not done** | blocked (see below) |

Web-render caveats: react-native-web draws the same components but is not Android. Safe areas are fixed fake insets (36 top, 24 bottom);
the font scale is emulated by multiplying text sizes; the keyboard, the native stack header, haptics, notifications, TalkBack and the
system back button do not exist there. The bundled fonts load through CSS `@font-face` there, not the native path.

**Native blocker.** This box has no hardware virtualisation for the `box` user (`/dev/kvm` is `root:103`), so an x86_64 Android emulator runs in
pure software; the earlier v0.4.0 attempt rendered three onboarding screens and then hit system ANR dialogs (see `DEVICE-TEST-0.4.md`).


## 7. Starter program (what the built-in sample actually is)
Checked in code (`db/seedData.ts`, `repos.seedIfNeeded`, `onboardingRepo`): on a first launch the app seeds a generic 4-day upper/lower **structure** (days, exercises, sets, rep ranges), a placeholder gym rack and the exercise library, all stored with `is_sample = 1`. It seeds **no sessions, no logged sets, no targets and no decisions**: the first targets for those exercises are empty ("no target yet") until the lifter logs a lift. So nothing in the seed is demo history or a demo weight, and it is safe to present as a starter program. Onboarding replaces it (`retireSample`) once the lifter sets up their own plan. Screenshots in `docs/design-screens/` use fabricated history, but only inside the web-render harness (a box artefact, never shipped in the app); `test/doneTickStarter.test.ts` pins that the shipped seed has none. The stored program name still reads "Upper/Lower (sample)" and the gym "Sample gym (placeholder...)" on installs that already seeded them; renaming stored rows would be a data change, so it was left alone. Arabic wording for the starter strings is a **draft** pending review.

## 8. System rules: RTL, numbers, numeric type, state contrast, spacing, mirroring

From the Next Set core-flow design audit (2026-10-18, §4 S-1 to S-7). These are binding for new UI. Items marked *(planned)* name
tokens or sizes that land with the Today, logger and Finish PRs; the rule applies from now on.

### S-1. RTL and `ltr`
- `AppText ltr` is only for strings with **no Arabic letters at all**: pure numbers, clock times, dates, Latin names, the brand.
  `AppText` enforces this: when the children contain an Arabic letter (`ltrAllowed()` in `src/fonts.ts`) it ignores `ltr`, keeps the
  language's direction and warns in development. `test/bidiText.test.ts` (source audit) and `test/workoutSetRow.test.ts` (rendered in
  Arabic) fail when an `ltr` run carries Arabic.
- Mixed strings use the language's direction. Isolate **only** the numeric sub-runs with `isolateLtr()`. Never `isolateLtr()` a string
  that already contains Arabic (that is what laid "55 كجم × 9" out as "كجم × 9 55").
- `translate()` isolates its parameters: pure numbers and Latin get an LTR isolate; a parameter that already contains Arabic (a
  formatted load) gets a first-strong isolate (`isolateParam()`), so it keeps its own order.
- Load format everywhere: `formatLoad()` (→ `55 kg` / `55 كجم`, number isolated) then ` × ` then the isolated reps. Use the helpers in
  `src/logic/bidiText.ts`: `loadTargetText`, `targetRowText`, `plannedScheme`, `previousCellText`.
- Ranges use an en dash U+2013 with no spaces, inside one isolate: `isolateLtr("3 × 6–10")`.
- Number–unit and `×` use **no-break spaces** (U+00A0, `NBSP` in `src/i18n/format.ts`), so a load never wraps away from its unit
  or its reps (`55 كجم × 9` stays on one line). U+00A0 is bidi class CS, so it does not change the reading order.
- `writingDirection` only has an effect on iOS in React Native. On Android only the isolates protect the order, which makes these rules
  essential there. **Verify on an Android device in Arabic.**
- For tabular figures without forcing a direction, set `fontVariant: ["tabular-nums"]` (or `TargetStrip isNumeric`) instead of `ltr`.

### S-2. Numerals
- Western digits 0–9 everywhere, Arabic UI included (they match plates, machine stacks and the renders). Do not localise to
  Eastern Arabic-Indic digits.
- `×` (U+00D7) for sets × reps and load × reps, never Latin `x`, with a space on both sides.
- Number inputs and live numbers use `tabular-nums` (*planned* for `CellInput`).

### S-3. Numeric type roles
| role | size/line | weight | where |
|---|---|---|---|
| `load-hero` | 36/42 (AR 36/48) | 600 | Finish lead target, live next-set, rest clock |
| `entry` | 20/26 (24/28 if a token is added) | 600 tabular | kg / reps inputs |
| `target` | 20/26 | 600 | Today rows, logger target line, durations |
| `ref` | 14/20 | 400 tabular | Previous; the set chip is 16/600 |
| `caption` | 13/18 | 400/600 | column heads and labels only, never a status that needs action |

Arabic line heights come from `scaleFor()` (`src/fonts.ts`); don't hard-code a Latin line height on text that can be Arabic.

### S-4. Colour and state contrast
Text tokens pass comfortably (text 17.3:1; muted 9.3:1 dark / 6.2:1 light; accent 14.4:1 / 7.6:1). State **surfaces** are the weak
point in glare (doneBg vs bg 1.17 / 1.04; tint vs bg 1.43 / 1.08; doneFill vs field 1.51 / 1.13; primary fill vs white 1.31).
Rule: any state the lifter must tell apart mid-set needs a **non-colour cue of at least 3:1**: solid vs hollow, a bar, an icon or a
weight change. Tokens: `doneSolid` #5E8F72 / #2F7A50 and `onDoneSolid` #10120E / #FFFFFF *(planned, logger PR)*; light `activeBg`
#DCEBB0 *(planned)*; `fillEdge` transparent / #5C8A00 *(planned, Today PR)*; ghost placeholders in `edge` *(planned)*.

### S-5. Tap targets and spacing
Every control is at least 48 dp (`MIN_TOUCH`). Between adjacent 48 dp targets on logger screens keep **at least 8 dp**. Stay on the
4 dp grid: no `gap: 6`, `paddingVertical: 2` or `gap: 2` stacks in new code.

### S-6. Fonts
Plex Sans Arabic is used when the language is Arabic or the text contains Arabic. With S-1 applied, numbers live in their own runs and
an `ltr` run never contains Arabic, so digits keep the same Plex Sans metrics on Arabic and English screens.

### S-7. Mirroring
Only directional arrows and disclosure chevrons mirror (`mirror` / `back` props). Media (play, pause), check, timer, pencil, why and the
brand mark never mirror. Start-edge bars use `borderStart*` / `start:` so they move to the right in Arabic; the current-set bar position
in RTL must be checked on iOS and Android (react-native-web draws it on the left).

## 9. System rules, rest of the app: dates, selection, light-mode state, destructive actions, one title

From the rest-of-app design audit (2026-10-18, §11 S-8 to S-12). Binding for new UI, like S-1 to S-7.

### S-8. Dates
- One formatter: `formatDay()` in `src/logic/dateText.ts`. EN "Wed 16 Sep", AR "الأربعاء 16 سبتمبر"; the year appears only when it
  isn't the current year. Digits are Western in both languages (S-2).
- No `toLocaleDateString("ar-EG", …)` anywhere: `ar-EG` prints Eastern Arabic-Indic digits. `rg '"ar-EG"' apps/mobile/src` should
  find nothing outside `dateText.ts`.
- ISO dates (`2026-09-16`) only in exports and file names, never in the UI.
- Hermes' Intl support differs by platform, so check dates on an iOS and an Android device in Arabic.

### S-9. Selection controls
- 2–5 short options → segmented `SelectRow`.
- Options that need a description → `RadioRow` inside a `RadioGroup`.
- Multi-select filters → `Chip` with a check; a single-select chip group uses `Chip radio`.
- Every single-select gets `radio` + `checked` semantics and a non-colour selected cue (a check, or a 2 dp `accent` border), so the
  choice reads in grayscale.
- Lime **fill** means "selected chip/segment" or "primary action", never both on the same row. No `BigButton selected` for choices.

### S-10. Light mode: lime is not a state colour
Lime #B7F51B on light surfaces is 1.12–1.31:1 (bone, white, raised), so a state drawn with lime fill alone (selected control, switch
track, progress segment, tab tint) disappears in sun. In light mode state boundaries use `accent` #3C5700 (7.6–8.2:1). Lime fill is
allowed only on a primary action with an ink label, which reads by its label (14.4:1). Extends S-4.

### S-11. Destructive actions: one ladder
- First tap: outlined `danger` (`BigButton variant="danger"`, or a `danger` text / trash icon).
- Final confirm: solid `danger` fill with an `onDanger` label (`variant="dangerSolid"`), with Cancel (secondary) at least 16 dp away.
- Never style a destructive action `quiet` (which renders in accent), and never make one a one-tap `Chip`.
- Anything that loses logged data keeps its confirm; the data-loss guards themselves are owned by their own PRs, not by styling work.

### S-12. One title per screen
A stack screen shows the native header title only (17/22 semibold on iOS, 20/26 on Android) and does not also pass `Screen title`;
tab roots keep `Screen title` and hide the native header. A long name (e.g. an exercise on Loads or the lift trend) goes in the body as
a 20/26 heading instead of a long header. `test/oneTitle.test.ts` lists the stack screens that must not render `Screen title`.

## 9. Athletic minimalism — first core-flow pass

Direction C (2026-12-29) refines the existing identity rather than replacing the theme. Today gives the next load/target numerical priority, keeps the equipment illustration accurate to the user's rack, and uses flat exercise rows with separators. In the logger, Finish is a secondary outlined action, the active exercise exposes its existing target and Why action, and Log set retains lime priority. Its adjacent set/load readout is derived from the exact saveable draft; assisted exercises, non-rep measurements, narrow screens, large text and the open keyboard retain the full-width action. The actual logger does not have a tab bar. Existing targets, data, navigation, accessibility, units and Arabic translations remain in place. No new dependencies or paid features.

The direction board was a concept rather than a pixel specification: equipment and set values must come from actual session data, not the illustration. Native iPhone rendering, accessibility and keyboard behavior still require device verification.

### Athletic minimalism — completion, Progress and Plan

The same numeric hierarchy and flat separators extend to the finished-day forecast, the recap scorecard, recent-five session and lift lists, and the training split. The next target still comes before the recap stats; the 28-day sleeve represents distinct training days (not duplicate workout sessions) and explicitly qualifies truncated history. Progress retains the all-time workout count and labels the loaded-history set and PR-workout totals by their actual scope. Build me a program is the first primary action on Plan; active day selection, saved splits, inspired/sport entry points, edit, muscle priorities and import remain available. Other actions use secondary styling. Large text and narrow widths stack the recap/Progress metrics, and day labels use the localized planned-set count. No data model, session flow, progression or generator behavior changed. Device QA is deferred at the owner’s direction; the native layouts and Arabic copy still require review before release.

### Athletic interaction feedback

The row checkmark and primary Log set action share one lightweight iOS haptic after a durable new/updated set write. Unchecking similarly confirms a successful deletion. Failed, ignored or duplicate presses do not play a completion haptic; a later refresh failure does not retract feedback for a write that actually succeeded. Batch-log-and-finish remains quiet until its existing completion feedback. Pressed styling, rest alerts, reduced-motion behavior and Android vibration behavior are unchanged. Device haptic feel remains unverified.

### Athletic onboarding and program review

Full setup uses one segmented, accessible progress indicator instead of two. First-install and existing-user program generation use the same flat preview with the exact generated prescriptions, real set counts and omitted-movement reasons. The form and review are separate views; the review retains a secondary Edit choices action and one primary activation action in the footer (inline when large text requires scrolling). The generator awaits real reads, guards duplicate/stale requests, reports failures beside the primary action, and never writes a program before activation. A failed preferences read is explicitly disclosed rather than silently overwriting user choices. No changes to generator, activation transaction, training calculations, or migrations. Native visual, keyboard and VoiceOver checks remain deferred.

### Athletic secondary screens — Settings and gyms

Settings uses flat, expandable sections with a consistent separator and the existing six groups. Shared selectors use radio semantics and a visible check; large text and narrow width switch to full-width radio rows rather than compressing labels. Week start and period length are single-select radio groups, while reminder days remain multi-select. Gym profiles show the active gym first, the true workout count, plain equipment labels and a single primary Add a gym action. Edit, use, plate calculator, preset creation and weight-step settings remain available. Gym list errors have a retry, switching/creation prevents duplicate presses, and selection haptics follow a successful switch rather than the initial tap. If a switch fails, reload the actual active gym rather than assuming the write did not happen. No gym repository logic or stored workout data is changed by this UI pass. Native small-screen, large-text and Arabic/VoiceOver validation remain deferred.

### Athletic secondary screens — session details, available weights and backups

The past-workout view uses the native title, one date/gym/duration line, a flat numerical scorecard and flat exercise tables. The training-volume total and its distribution use trusted rep-based sets (same scope as the finish recap); the count excludes unconfirmed/rejected and drop sets, while warm-ups are listed separately. Imported, unknown and implausible durations are omitted using the existing duration helper. PR results are absent until the summary is available, and the heaviest counted rep set uses the exact logged load/reps without an invented historical barbell inventory. Edit mode retains all forms, per-set and whole-workout confirmations, RIR persistence, swap/reorder, and undo behavior; save-as-day no longer competes with editing and paired actions stack for large text. Failed session reads offer retry.

Available weights uses a flatter layout and one Save action in the footer (inline for large text), with write-in-flight guards and retryable read/write feedback. The capped preview reports the real total and omitted count, clears stale selections and keeps exact step precision. Dumbbell presets only appear in their matching unit; bar and machine preset labels use the actual step/unit. Plate examples are explicitly standard-plate illustrations, shown only for an exact standard-plate combination and converted to the art's kg basis. The original parser, validation, gym/setup scope, and persistence APIs remain unchanged.

Data management uses flat separated export, restore, safety-copy and destructive sections. File inspection/export, restore, deletion and status retry share an in-flight guard; restore and deletion remain explicit, mutually exclusive confirmation flows. Deletion requires known online backup status and confirms again if that status changes before the operation. Server deletion still precedes local erasure, with the existing explicit local-only fallback. Backup inspection and automatic pre-restore copy/readback are unchanged. The backup date uses the shared formatter and copy no longer claims sync is impossible. No database schema or repository changes. Native visual, accessibility and physical testing remain deferred; Arabic copy needs device review.

### Athletic secondary screens — exercise picker and program editor

Exercise selection starts with search and filters, keeps custom exercise creation in reach, and uses one flat row style for suggested and ordinary matches. Recommendations remain ranked by the existing logic, appear only when unfiltered, respect the current library and exclusion list, and are not repeated in the remaining results. The count includes all unique matches; paging applies to the remainder. Single-choice filters and movement/equipment/setup selections use radio semantics and visible checks. Creating a custom exercise guards duplicate requests, prevents ordinary modal dismissal while saving, preserves failed form input, and refuses a returned exercise ID that is already excluded. The repository still owns classification, duplicate detection and persistence.

The program editor uses separated workout sections instead of nested cards, with compact reorder actions and names-only collapsed exercise rows. Advanced measurement, schemes and machine choices use radio semantics, while removal confirmations, reorder, exercise substitutions, exposure information and settings remain available. The saved draft must load successfully before editing; a failed read offers retry instead of silently opening an empty program. Save guards duplicate submissions and navigation during the write, retains edits on failure, presents the first validation issue alongside Save, and moves the footer inline for large text. Existing version/activation and training calculations are unchanged. Device rendering, iOS sheet/keyboard behavior and VoiceOver/Arabic review remain deferred.

### Athletic interaction polish — workout settings and reorder

Workout settings now puts the style choices and actual planned-set count in the scrolling body. Set controls stack when the screen is narrow or text is enlarged; Done is the single primary action (inline for large text), and the close control cancels the unsaved draft. Confirming the sheet now commits the exact edited day: choosing a style still applies the existing preset, but subsequent manual set counts are no longer overwritten by a second preset application in the parent editor. Re-tapping an already chosen explicit style does not reset manual edits. Training schemes, version persistence and session calculations are otherwise unchanged.

The shared reorder modal keeps its handle-driven fixed-row interaction on standard layouts. It uses wrapped labels and explicit, accessible up/down controls for large text, narrow layouts, long labels (including supersets) and reduced motion; the latter also suppresses modal transitions. Cancel never commits the in-memory order. Done cannot commit during a drag, rejects a stale item list for review, and awaits the caller's actual save with a synchronous duplicate-submit guard. A failed history reorder stays open for retry instead of silently closing; the active-workout reorder retains its own existing error alert. No reordering of logged sets, changes to session IDs, or database changes. Native gesture feel, safe areas, keyboard, Arabic/VoiceOver and large-text device verification remain deferred.

### Athletic secondary screens — CSV import and saved one-off editing

The CSV import flow has one triaged preview rather than two competing summaries. It explicitly separates new completed workouts (History) from planned workouts (One-Offs or My splits), qualifies the set count as before mapping adjustments, and shows localized dates. Earlier imports are flat rows with a destructive, confirmed undo; the confirmation explains that the batch can contain history and saved planned workouts, with an active imported split retained. Column roles are single choices and cannot be assigned to multiple columns (Ignore may be repeated). Units, equipment, setup and movement selectors use radio semantics. A shared operation lock prevents simultaneous file selection, writes, activation, refresh and undo; canceling a file chooser preserves the current preview. Preview data belongs to the exact converted file/unit, and failed preview, gym/library and batch-list reads expose retry instead of an unhandled rejection. The parsed CSV format/status logic, mapping, import transaction, post-commit refresh and undo persistence APIs are unchanged.

The saved one-off editor uses flat exercise sections, compact reorder/swap controls, stacked set inputs for narrow/large-text layouts and one Save action. Read failures retry without substituting an empty workout, repeated Save presses are guarded, navigation is guarded during the write, and failed saves retain the edited plan. The existing plan update, swap/reorder and prescriptions remain unchanged. Native file-picker, keyboard, light/dark, Arabic and VoiceOver review remain deferred; the separate single-workout generator form/review is not redesigned in this pass.

### Athletic secondary screens — single-workout generator

The generator now has a separate setup and review, with one primary footer action (inline for larger text). Random remains available in the setup header and introductory row; Crazy and guided modes retain their existing generator rules. The review shows the actual exercise and effective planned-set totals, flat prescription rows, and clearly labelled suggested starting loads. Changing style or building another workout publishes the new plan and its completed preview together; a failed update leaves the previous review intact. Choices remain editable, including removing liked/disliked exercises and refreshing the library after creating a custom exercise. Initial reads retry, and generation, style changes, start and save share a synchronous operation guard. A saved review cannot be saved twice without an intentional change. An open session no longer prevents guided generation or saving another workout; the primary action resumes the open session instead of claiming to start a new one. Existing selection, tired-session adjustments, load proposals, saved-workout persistence and session creation are unchanged. Native visual, Arabic, Dynamic Type and VoiceOver testing remain deferred.

### Athletic secondary screens — Goals, muscle priorities and saved splits

Goals separates viewing from editing, using a single Save goal footer (inline for larger text), radio choices, retryable snapshot reads, and the exact stored weight when a prefilled field is unchanged. The strength comparison now labels both values as estimated 1RM, shows progress only with usable observations, and removes fictional barbell plates and moving checkpoint decorations: not every lift is a barbell exercise. The actual target load/reps, pace calculations, forecast qualifications, weigh-ins, review history and confirmed destructive actions remain intact. The weigh-in list and review history use flat rows, localized dates and larger-text-safe layout. Goal writes stay guarded through refresh; a failed read after a successful write prompts a refresh, not a repeat write.

Muscle priorities retains exactly one accessible toggle per muscle on both the standalone screen and program generator. The flat rows use a visible selected check, full touch targets and a wrapping label; the standalone screen publishes changes only after persistence and reloads on failure, preserving untouched legacy values. Generator ordering and weekly-set rules are unchanged.

Saved splits keeps New split first and pins the active split with its check; folder and workout rows are flat and expandable, with their existing actions and confirmations. Saved one-off previews use localized exercise names and effective set counts (including tired adjustments), not unidentified prescriptions. An already-selected explicit style is a no-op, so it cannot erase manually edited prescriptions. One synchronous guard covers mutations, renames, activation and workout start; failed names retain input, and read errors retry without displaying an empty library. Starting an item with an open session is explicitly a resume, and returning to the list no longer leaves it locked. Existing templates, folder persistence, training calculations and session behavior are unchanged. Native layout, large-text, Arabic and VoiceOver verification remain deferred.

### Athletic secondary screens — achievements, lift progression and decision insights

The Cabinet keeps its approved header, three closest medals, latest verified PR, expandable medal shelves and Ledger order. Flat rows replace nested card borders, the PR carries numeric emphasis, expandable shelves have a directional disclosure, and large labels wrap. The total day count now distinguishes a known lower bound (e.g. 1000+) from an unknown count instead of presenting either as an exact number. Existing earned medal art, detail evidence, quest actions and unveil/dismiss behavior remain.

Lift progression keeps the next-workout suggestion first, followed by the existing estimated-strength chart, range and goal, numerical scorecard and three recent workouts. The chart history, dashed projection, forecast and PR calculations are unchanged. Range and main tabs use a tinted outline with full touch targets and stack for larger text; record/history rows and Rep Max use flat dividers and wrap. Assisted lifts no longer display an empty estimated Rep Max tab, and non-rep lines omit the inapplicable best-volume statistic. The goal field preserves the actual saved kilograms on unchanged blur, rejects invalid nonempty input instead of clearing or altering it, still supports an intentional empty-field clear, and surfaces a failed save. A complete read snapshot with retry prevents stale setups, missing PRs, or an indefinitely loading lift; delayed reads from another route cannot publish their results. Gear edits retain existing pin, prescription, jump and custom-exercise APIs, with a shared synchronous write guard, retryable errors, and visible radio choices.

The decision log keeps its existing filter, page limit, target and acceptance evidence, but uses single-choice semantics, flat rows and retryable request-scoped reads. Why shows the stored explanation and its structured evidence rather than inferring a second verdict from translated sentence keywords; absent evidence and failed reads are distinct. Stopped suggestions retain their real gym/setup, date, restore and undo behavior, with guarded writes, visible failures and a reload after success. No database schema, reward criteria, progression rules or rejection thresholds were changed. Native render, keyboard, Arabic, VoiceOver and device testing remain deferred.

### Athletic secondary screens — sport programs, inspired athletes and Ledger

The sport builder preserves the existing per-sport palettes, motifs, templates and frequency rules. The picker identifies its default three-sport-day examples, the week strip is explicitly illustrative, and the days/focus screens use a single accessible progress indicator instead of duplicate counters. Primary muscles no longer show invented percentage bars. Custom muscles are full-width checkboxes and the review labels the actual custom focus rather than describing it as research-selected. Training style is a single radio choice (default or an explicit override), with a visible check; an unsuccessful rebuild leaves the previous reviewed plan, style and library intact. Generation and save share a synchronous operation guard, and a saved review cannot be added twice. The sport-specific Save remains an explicit copy into My splits, not an activation.

The athlete catalogue keeps all approved portraits, source attribution, individual themes and layouts at ordinary text sizes. On narrow screens or larger text, the catalogue and sport picker switch to one column and the detail pages use flowing themed headers and stacked exercise rows. Tile accessibility labels include the useful session count or example lifting frequency. Inspired splits still save an inactive copy, but incomplete library mappings are rejected explicitly instead of saving a silently truncated version; failed saves remain retryable and successful saves cannot be repeated on the same detail view. The save status sits beside the action, which moves inline at larger text sizes. Source links report open failures. The Ledger uses flat rows and localized lifetime dates, retaining every milestone and its evidence sheet. No changes to sport scheduling, bodybuilder source data, program generation, persistence schema or active-program behavior. Native rendering, sheet/navigation transitions, Dynamic Type and Arabic/VoiceOver validation remain deferred.

### Athletic secondary screens — final utility and support pass

Program sharing, Short Week, save-as-program-day, exposure/effect, plate calculator, cloud sync, privacy, diagnostics and pilot checklist complete the remaining screen-source pass. Sharing separates the export and import flows, reviews only the current input, validates nested V1 prescriptions before creating library entries, and keeps existing inactive-copy semantics. The V1 format and existing individual exercise-creation persistence are unchanged (the import is not a new atomic transaction). Short Week shows actual preview cuts and saved adjustments, rejects an outdated review before applying, and reloads after a mutation. Save-as-day retains edits, guards duplicate writes and navigation, and distinguishes failed reads from missing programs. Exposure and effect use flat, retryable views.

The calculator uses the configured gym plates and bar, the display unit for input and increments, and exact existing plate arithmetic. Invalid or excessively large targets show no fabricated bar or result; non-exact loads are identified. Sync shows actual off, pending or active state, guards concurrent operations, and checks the account before backup deletion. Privacy and diagnostics use explicit local/server scope and consent language, preserve developer gating, and require confirmation for clearing logs. The pilot checklist uses radio choices and verified saved state. Recovery, privacy/storage, sync, training calculations and existing repository schemas are preserved.

All 39 exported screen functions have now been reviewed across the Direction C implementation. This is source-level implementation coverage, not a claim of native visual acceptance. No physical iPhone test, Arabic/RTL, Dynamic Type, VoiceOver, keyboard, gesture or release sign-off has been performed in this final pass; those checks remain the next stage before App Store release.

### Favorites (profile-ready entry)

Favorites is a single stack screen accessed from Plan (above My Splits) and Today (star shortcut). No fifth bottom tab is consumed, so the future Profile can link to the same route. It ships 24 fixed workout categories and 19 fine muscle slots, empty initially, with selected slots first. Each slot holds exactly one reference; replacement/removal never deletes the source. Saved one-offs use their live ID, and program days retain the exact immutable version chosen (older versions are identified). Deleted sources require reselection. Starting uses the existing logger and never activates another split; an existing open workout is resumed. Exercise choices use the existing catalogue's fine primary muscle and custom movement group, with favorite stars and eligible promotions in the logger picker. No generator changes. Local per-slot settings are included in full JSON backups; cloud/account sync is intentionally deferred until profile/account design. Native UI testing remains outstanding.
