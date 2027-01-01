# Athletic Career Mode — GAIN idea

Status: Athlete card concept and six attributes approved by user; scoring benchmarks and implementation still open.
Date: 2027-01-01

## Product concept

Career Mode offers two distinct card options: the approved Athlete Card for sports and general athletic performance, and a [Bodybuilder Card](BODYBUILDER-CAREER-CARD.md) for gym-focused users. Users can choose which card to show; the possibility of maintaining both profiles on one device is a proposed UX detail. A gym-only user is never required to log field tests to obtain a bodybuilding rating. Both belong in the future Profile tab, with no extra bottom tab.

A shareable, sports-inspired athlete card that evolves with measured performance rather than workout XP. In the eventual Profile tab; do not introduce an additional tab. Keep the existing GAIN design language, while making the card feel collectible. Provide a rating history, evidence for each attribute and evolving athlete archetypes.

## Approved athlete card direction

Six approved attributes (measurement protocols still proposed):

| Attribute | Candidate evidence |
| --- | --- |
| Strength (STR) | Consistent compound-lift working sets, normalized by a relevant recorded bodyweight where appropriate |
| Calisthenics (CAL) | Standardized strict pull-ups, push-ups and dips |
| Power (PWR) | Standardized vertical or broad jump |
| Speed (SPD) | Standardized short-distance sprint time |
| Endurance (END) | Standardized run, row or other validated conditioning test, with separate modalities |
| Mobility (MOB) | Defined, repeatable movement tests; not a medical or injury-risk score |

Power and explosiveness are one concept here, instead of scoring the same evidence twice. The attribute names are approved. The individual metrics, protocols, weights and benchmark thresholds remain candidates only; agree with the user before finalizing. No Athletic Transfer Map is included.

### Rating architecture to discuss

- Keep ability distinct from experience. Workout volume, streaks and quest completions do not directly increase ability ratings; measured performance is the evidence.
- Use stable, versioned benchmark curves per test, calibrated from appropriate evidence before release. A 0–99 score is a game index, not a population percentile, objective measure of fitness, or medically validated assessment. Do not invent world ranks. Consider age/sex-aware calibration as a separate consented, validated decision; do not infer personal attributes.
- Normalize free-weight lifts only when a relevant bodyweight entry and comparable equipment/setup exist. Use GAIN's trusted working-set and exercise-line conventions. Avoid direct machine-to-machine comparisons, cross-modal conversions and arbitrary weighting of raw tonnage.
- A low-time test is scored in the correct direction. Aggregate several independent tests with explicit weights and coverage requirements rather than letting a single strong result stand for an entire attribute.
- Unknown != zero. Show an unmeasured attribute as “—”. Full OVR is an equal-weight mean of all six scored attributes initially; a provisional OVR can be offered from at least four measured attributes if explicitly labeled (not comparable to full OVR). Consider whether a provisional OVR is desirable at all.
- Recent verified/trusted evidence (or clearly labeled self-reported standardized tests) represents current ability. Use a proposed 90-day review window, not daily score decay; show stale evidence explicitly, with all-time best separately. No mandatory retesting or max attempts.
- Archetypes describe the strongest supported attributes, for example Power Athlete, Calisthenics Athlete, Speed Athlete, Endurance Athlete or Hybrid Athlete. Unknown attributes cannot be treated as weaknesses; require adequate coverage for Hybrid.
- Keep rating snapshots, exact evidence and algorithm version; recompute transparently after meaningful edits/deletes. Offline-first; reuse existing local history and bodyweight data. Explicit share actions, no private measurements on a public card by default.

### User interaction

Existing gym logs can populate supported scores automatically. A tap on an attribute reveals contributing tests, values, dates, evidence coverage, and a way to optionally log a standardized test for unmeasured abilities. The card shows six attributes, OVR status, archetype, and rating changes since a comparable previous evaluation. Keep the visual card clean; explanations are on detail screens.

### First implementation decision (not approved)

The MVP could begin with Strength and Calisthenics from existing logs, and expand to dedicated optional test logging for field abilities. Agree on the reference standards, missing-evidence treatment, and archetype rules before implementation. Do not claim the prototype ratings are scientifically validated.

### Saved visual direction

Dark premium GAIN design, prominent 0–99 OVR, user name, optional portrait, athlete archetype, six abbreviated ratings (STR, CAL, PWR, SPD, END, MOB), and rating-change indication. Shareable card; illustrative ratings are not claims about a real user's ability.

Related ideas: [Bodybuilder Card](BODYBUILDER-CAREER-CARD.md) and [Athletic Quests](ATHLETIC-QUESTS.md).
