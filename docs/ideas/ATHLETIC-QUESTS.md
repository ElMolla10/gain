# Athletic Quests — GAIN idea

Status: Approved concept; implementation deferred until Career Mode logic is agreed.
Date: 2027-01-01

## Product concept

Optional, sport-inspired challenges that encourage users to discover and develop different athletic abilities. Eventually live in Profile alongside Athletic Career Mode, without adding another navigation tab.

Examples:
- The Fighter: boxing-inspired conditioning challenge.
- The Gymnast: a bodyweight skill milestone.
- The Climber: grip endurance milestone.
- The Sprinter: a personal speed benchmark.
- The Endurance Athlete: a personal conditioning milestone.

These are directions, not prescribed workouts or approved challenge thresholds.

## Interaction and progression

- Offer rotating, opt-in quests matched to the user's available equipment, preferred activities and existing baseline when possible.
- Auto-track relevant trusted logs and allow explicit manual sport-test entries where GAIN does not currently capture the activity.
- Give permanent collectible achievements and distinctive shareable cards after completion; include clear rules and evidence.
- A quest may encourage a new measurement that informs the career card, but quest completion itself never grants ability-rating points.
- No punishments for opting out, resting, missing deadlines or failing a challenge; avoid daily streak pressure and rewards for unnecessary volume or unsafe attempts.
- Support local history, versioned definitions, bilingual UI, transparent corrections and explicit private-by-default sharing.

## Integration

GAIN already has a monthly quest engine (packages/engine/src/quests.ts) and an achievements system. Extend or organize those systems rather than introducing a duplicate progression engine. Decide how sports challenges coexist with existing monthly quests before implementation.

Related idea: [Athletic Career Mode](ATHLETIC-CAREER-MODE.md).
