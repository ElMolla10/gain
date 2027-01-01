# Athletic Career Mode — GAIN idea

Status: Athlete card concept, six attributes, test-only unlock, and height/weight-relative rating principles approved by user; scoring benchmarks and implementation still open.
Date: 2027-01-01

## Product concept

Career Mode offers two distinct card options: the approved Athlete Card for sports and general athletic performance, and a [Bodybuilder Card](BODYBUILDER-CAREER-CARD.md) for gym-focused users. The Bodybuilder Card is the default for everyone. The Athlete Card is only created/unlocked after the user completes the entire required GAIN athlete test battery. A gym-only user is never required to log field tests to obtain a bodybuilding rating. After unlock, users may choose which card to display or share. Both belong in the future Profile tab, with no extra bottom tab.

A shareable, sports-inspired athlete card that evolves with measured performance rather than workout XP. In the eventual Profile tab; do not introduce an additional tab. Keep the existing GAIN design language, while making the card feel collectible. Provide a rating history, evidence for each attribute and evolving athlete archetypes.

## Approved athlete card direction

Six approved attributes (measurement protocols still proposed):

| Attribute | Candidate evidence |
| --- | --- |
| Strength (STR) | Standardized compound-lift test using safe submaximal working sets; no automatic credit from unrelated gym logs |
| Calisthenics (CAL) | Standardized strict pull-ups, push-ups and dips |
| Power (PWR) | Standardized vertical or broad jump |
| Speed (SPD) | Standardized short-distance sprint time |
| Endurance (END) | Standardized run, row or other validated conditioning test, with separate modalities |
| Mobility (MOB) | Defined, repeatable movement tests; not a medical or injury-risk score |

Power and explosiveness are one concept here, instead of scoring the same evidence twice. The attribute names are approved. The individual metrics, protocols, weights and benchmark thresholds remain candidates only; agree with the user before finalizing. No Athletic Transfer Map is included.

### Rating architecture to discuss

- Keep ability distinct from experience. Workout volume, streaks and quest completions do not directly increase ability ratings; measured performance is the evidence.
- Use stable, versioned benchmark curves per test, calibrated from appropriate evidence before release. A 0–99 score is a game index, not a population percentile, objective measure of fitness, or medically validated assessment. Do not invent world ranks. Both card systems must account for the user's recorded height and bodyweight; use a test-specific calibrated body-size adjustment rather than blindly dividing every result by height or weight. Preserve comparable raw results; require valid recorded height and weight for scored cards, and make missing inputs explicit. Consider age/sex-aware calibration as a separate consented, validated decision; do not infer personal attributes.
- Normalize free-weight lifts only when a relevant bodyweight entry and comparable equipment/setup exist. Use GAIN's trusted working-set and exercise-line conventions. Avoid direct machine-to-machine comparisons, cross-modal conversions and arbitrary weighting of raw tonnage.
- A low-time test is scored in the correct direction. Aggregate several independent tests with explicit weights and coverage requirements rather than letting a single strong result stand for an entire attribute.
- Unknown != zero. Do not generate a partial or provisional Athlete Card: the full required battery must be complete and valid across all six attributes. Incomplete tests show only progress toward unlocking the card; Bodybuilder Card remains the default. Full Athlete OVR is proposed as an equal-weight mean of all six scored attributes.
- Recent verified/trusted evidence (or clearly labeled self-reported standardized tests) represents current ability. Use a proposed 90-day review window, not daily score decay; show stale evidence explicitly, with all-time best separately. No mandatory retesting or max attempts.
- Archetypes describe the strongest supported attributes, for example Power Athlete, Calisthenics Athlete, Speed Athlete, Endurance Athlete or Hybrid Athlete. Unknown attributes cannot be treated as weaknesses; require adequate coverage for Hybrid.
- Keep rating snapshots, exact evidence and algorithm version; recompute transparently after meaningful edits/deletes. Offline-first; reuse existing local history and bodyweight data. Explicit share actions, no private measurements on a public card by default.

### User interaction

The user starts the optional GAIN Athlete Assessment. The test checklist records standardized results and the relevant height and weight at assessment time. A user can complete tests across sessions; no arbitrary deadline or mandatory max attempts. Ordinary gym logs cannot automatically create the Athlete Card; only explicitly completed assessment tests count. Once all required results are valid, unlock the full six-attribute card. A tap on an attribute reveals the supporting tests, values and dates. Keep the visual card clean; explanations are on detail screens. Preserve prior assessment and body-size snapshots; changes to bodyweight/height do not silently rewrite past ratings.

### First implementation decision (not approved)

The MVP should implement the bodybuilder default first. The Athlete Card requires a complete assessment workflow; no partial card or normal-workout inference. Agree on the exact test battery, safe protocols, calibrated height/weight adjustments, reference standards and archetype rules before implementation. Do not claim the prototype ratings are scientifically validated.

### Saved visual direction

Dark premium GAIN design, prominent 0–99 OVR, user name, optional portrait, athlete archetype, six abbreviated ratings (STR, CAL, PWR, SPD, END, MOB), and rating-change indication. Shareable card; illustrative ratings are not claims about a real user's ability.

Related ideas: [Bodybuilder Card](BODYBUILDER-CAREER-CARD.md) and [Athletic Quests](ATHLETIC-QUESTS.md).
