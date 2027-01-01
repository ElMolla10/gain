# Bodybuilder Career Card — GAIN idea

Status: Two-card concept, Bodybuilder default and height/weight-relative ratings approved; attributes below are proposals, not approved scoring definitions.
Date: 2027-01-01

## Product direction

Career Mode offers two card types: Bodybuilder (gym-focused) and [Athlete](ATHLETIC-CAREER-MODE.md) (sport/field abilities). The Bodybuilder Card is the default for every user. The Athlete Card only unlocks after the full required GAIN athlete test battery is explicitly completed. A bodybuilding-focused user should never need sprint, jump or endurance tests to complete their card. Both use the premium GAIN card system and future Profile surface, with independently calculated scores. Propose allowing users to maintain both and choose which one is displayed or shared.

## Recommended attribute model — six muscle-group performance ratings

| Card label | Detailed breakdown |
| --- | --- |
| CHE — Chest | Upper and mid/lower chest |
| BCK — Back | Lats, upper/mid back, traps |
| DLT — Delts | Front, side and rear delts |
| ARM — Arms | Biceps, triceps, forearms |
| LEG — Legs | Quads, hamstrings, glutes, calves |
| COR — Core | Abs and obliques |

A muscle-group score describes supported training performance, not actual muscle size, symmetry, attractiveness, body-fat percentage or health. Bodybuilding is concerned with physique development, but GAIN does not have direct evidence of physical appearance from ordinary workout logs. Do not pretend volume or a PR directly measures hypertrophy.

## Scoring candidates

- Use trusted logged sets on multiple relevant, comparable exercise lines; honor equipment, setup, gym identity, assistance and rep range. Never treat kilograms on different machines as interchangeable.
- Establish evidence coverage and validated benchmark curves per movement/setup before converting to a 0–99 game index. All performance ratings must account for recorded height and bodyweight with test-specific, calibrated size-adjustment methods. Do not simply divide every performance by height or weight; avoid unsupported comparisons or incentives to change bodyweight for a higher score. Require valid height and relevant weight for scored cards, retain size snapshots alongside measurement evidence, and label missing inputs rather than fabricating values.
- One representative movement alone should not score the entire group. Use primary muscle mapping without double rewarding overlap as separate evidence. Subgroups allow users to see what is missing, e.g. quad work does not establish calf ability.
- Unmeasured groups remain unknown (“—”); provisional overall rating must be explicitly labeled. A full OVR can use an equal-weight average of all six groups, subject to agreement. No rating credit for accumulating arbitrary weekly sets, extra failure attempts or streaks.
- Consider separate training coverage and consistency views rather than mixing workout habits into performance ratings. Keep individual progress distinct from absolute benchmark scores, with transparent evidence, history and stale markers.
- Optional direct physique tracking (e.g. user-entered measurements) could be a separate future feature; no automated aesthetic ranking or inferred body composition.

## Possible archetypes

Balanced Lifter, Upper-Body Specialist, Back Specialist, Arm Specialist, Leg Specialist. These describe supported training performance patterns and not physical appearance. Require sufficient coverage before making a claim about balance or weakness.

## User interaction

Tap each attribute to see subgroup breakdown, contributing measurements and rating changes; share separate Bodybuilder or Athlete cards. Existing gym history supports automatic scoring where benchmark and evidence coverage exists. No new navigation tab. No field tests required on the Bodybuilder path; ordinary gym logs drive its ratings. Users without required profile metrics or adequate workout evidence see an unscored default card and a clear way to supply the missing data.

Next decision: approve or modify the six attributes, then develop the exact exercise-to-score logic. No feature implementation yet.
