import { describe, expect, it } from "vitest";
import { CATALOG, CATALOG_BY_KEY } from "../src/db/libraryDraft";
import { GROUP_OF_MUSCLE } from "../src/db/library/types";
import { enSport, arSport } from "../src/i18n/strings.sport";
import { en, ar } from "../src/i18n/strings";
import { GYM_EQUIPMENT } from "../src/logic/gymInput";
import { weeklySetsByGroup } from "../src/logic/programGenerator";
import { validateDraft } from "../src/logic/programmeDraft";
import { RANKABLE_MUSCLES } from "../src/logic/musclePriority";
import {
  LIFTING_DAY_TABLE,
  SPORTS,
  SPORT_IDS,
  isSportProgramSuggestion,
  sportPowerFit,
  sportStylePlan,
  sportFocusOffer,
  suggestedLiftingDays,
  suggestedTrainingStyle,
  suggestSportProgram,
  type SportDays,
} from "../src/logic/sportProgram";
import { allCatalogKeys } from "../src/logic/sportCatalog";
import { freshDb } from "./helpers";

const AR = /[\u0600-\u06FF]/;
const byKey = new Map(CATALOG.map((c) => [c.key, { exerciseId: `id-${c.key}`, equipment: c.equipment }]));
const idToKey = new Map([...byKey.entries()].map(([k, v]) => [v.exerciseId, k]));
const lib = { byKey };

const DAYS: SportDays[] = [1, 2, 3, 4, 5, 6, 7];

function mustSuggest(over: Omit<Parameters<typeof suggestSportProgram>[0], "lang"> & { lang?: "en" | "ar" }) {
  const got = suggestSportProgram({ lang: "en", equipment: [...GYM_EQUIPMENT], ...over }, lib);
  expect(isSportProgramSuggestion(got), String(got)).toBe(true);
  if (!isSportProgramSuggestion(got)) throw new Error(String(got));
  return got;
}

function keysOf(draft: { days: { exercises: { exerciseId: string }[] }[] }): string[] {
  return draft.days.flatMap((d) => d.exercises.map((e) => idToKey.get(e.exerciseId) ?? e.exerciseId));
}

function setsFor(draft: { days: { exercises: { exerciseId: string; sets: number }[] }[] }, groups: string[]): number {
  const weekly = weeklySetsByGroup(draft as never, idToKey);
  return groups.reduce((n, g) => n + (weekly.get(g) ?? 0), 0);
}

describe("sport catalog keys", () => {
  it("every exercise key used by the sport planner exists in GAIN's library", () => {
    for (const key of allCatalogKeys()) {
      expect(CATALOG_BY_KEY.has(key), key).toBe(true);
    }
  });
});

describe("lifting-day table", () => {
  it("matches the research table for every sport and frequency, including swimming 2 → 4 and cycling 4 → 2", () => {
    for (const id of SPORT_IDS) {
      const sport = SPORTS[id];
      for (const days of DAYS) {
        const expected = id === "cycling" && days === 4 ? 2 : LIFTING_DAY_TABLE[sport.recoveryTier][days];
        expect(suggestedLiftingDays(id, days), `${id} ${days}`).toBe(expected);
        const got = mustSuggest({ sportId: id, sportDays: days });
        expect(got.suggestedLiftingDays).toBe(expected);
        expect(got.liftingDays).toBe(expected);
        expect(got.draft.days).toHaveLength(expected);
        expect(got.decision.inputs.sportId).toBe(id);
        expect(got.decision.inputs.sportDays).toBe(days);
        expect(got.decision.inputs.recoveryTier).toBe(sport.recoveryTier);
        expect(got.decision.inputs.suggestedLiftingDays).toBe(expected);
        expect(got.decision.appliedWithoutTap).toBe(false);
      }
    }
    expect(suggestedLiftingDays("swimming", 2)).toBe(4);
    expect(suggestedLiftingDays("football", 3)).toBe(2);
    expect(suggestedLiftingDays("running", 4)).toBe(2);
  });

  it("infers off-season at 1–2 sport days and in-season at 3+", () => {
    expect(mustSuggest({ sportId: "football", sportDays: 2 }).season).toBe("off");
    expect(mustSuggest({ sportId: "football", sportDays: 3 }).season).toBe("in");
  });
});

describe("sport focus offer", () => {
  it("after a sport is chosen, lists researched focus muscles and explains why, in English and Arabic", () => {
    const enOffer = sportFocusOffer("football", "en", 3);
    expect(enOffer.focusMuscles).toEqual(["hamstrings", "quads", "glutes", "adductors"]);
    expect(enOffer.explanation).toMatch(/focus on/i);
    expect(enOffer.explanation).toMatch(/research/i);
    expect(enOffer.explanation).toMatch(/Football/);
    expect(enOffer.useSportFocusLabel.length).toBeGreaterThan(0);
    expect(enOffer.customizeLabel.length).toBeGreaterThan(0);
    const arOffer = sportFocusOffer("football", "ar", 3);
    expect(arOffer.explanation).toMatch(AR);
    expect(arOffer.customizeLabel).toMatch(AR);
    expect(arOffer.explanation).toMatch(/الأبحاث|أبحاث/);
  });
});

describe("generated programs follow the chosen muscle path", () => {
  it("sport-focus path puts more weekly sets on the sport's priority muscles than on maintenance arms", () => {
    const football = mustSuggest({ sportId: "football", sportDays: 3, muscleFocus: "sport" });
    expect(validateDraft(football.draft)).toEqual([]);
    expect(football.muscleFocus).toBe("sport");
    expect(football.priorities.hamstrings).toBe("priority");
    expect(football.priorities.quads).toBe("priority");
    expect(football.priorities.glutes).toBe("priority");
    expect(football.priorities.biceps).toBe("maintenance");
    expect(setsFor(football.draft, ["hamstrings", "quads", "glutes"])).toBeGreaterThan(setsFor(football.draft, ["biceps", "triceps"]));
    expect(keysOf(football.draft).some((k) => /nordic|copenhagen/.test(k))).toBe(true);

    const running = mustSuggest({ sportId: "running", sportDays: 4, muscleFocus: "sport" });
    expect(running.priorities.calves).toBe("priority");
    expect(setsFor(running.draft, ["calves", "glutes", "hamstrings", "quads"])).toBeGreaterThan(setsFor(running.draft, ["chest", "biceps"]));

    const swim = mustSuggest({ sportId: "swimming", sportDays: 2, muscleFocus: "sport" });
    expect(swim.liftingDays).toBe(4);
    expect(swim.split).toBe("upper_lower_4");
    expect(swim.priorities.back).toBe("priority");
    expect(swim.priorities.shoulders).toBe("priority");
    expect(setsFor(swim.draft, ["back", "shoulders"])).toBeGreaterThan(setsFor(swim.draft, ["biceps"]));
    expect(keysOf(swim.draft).some((k) => /external_rotation|face_pull/.test(k))).toBe(true);
  });

  it("custom path follows the lifter's muscles, keeps sport-day lifting count, and drops sport anchors", () => {
    const custom = mustSuggest({
      sportId: "football",
      sportDays: 3,
      muscleFocus: "custom",
      customPriorities: { chest: "priority", biceps: "priority", hamstrings: "maintenance", quads: "maintenance", glutes: "maintenance" },
    });
    expect(custom.liftingDays).toBe(suggestedLiftingDays("football", 3));
    expect(custom.draft.days).toHaveLength(custom.liftingDays);
    expect(custom.muscleFocus).toBe("custom");
    expect(custom.priorities.chest).toBe("priority");
    expect(custom.priorities.biceps).toBe("priority");
    expect(custom.priorities.hamstrings).not.toBe("priority");
    expect(setsFor(custom.draft, ["chest", "biceps"])).toBeGreaterThan(setsFor(custom.draft, ["hamstrings"]));
    expect(keysOf(custom.draft).some((k) => /nordic_hamstring|copenhagen/.test(k))).toBe(false);
    expect(custom.decision.inputs.muscleFocus).toBe("custom");
    expect(custom.focus.explanation).toMatch(/research/i);
  });

  it("keeps one aesthetic muscle at priority on the sport-focus path", () => {
    const got = mustSuggest({ sportId: "running", sportDays: 4, aestheticMuscle: "biceps" });
    expect(got.priorities.biceps).toBe("priority");
    expect(got.priorities.calves).toBe("priority");
  });

  it("every generated exercise is in the library, drafts validate, and 3+ sport days stamp intensity", () => {
    for (const id of SPORT_IDS) {
      for (const days of DAYS) {
        const got = mustSuggest({ sportId: id, sportDays: days });
        expect(validateDraft(got.draft), `${id} ${days}`).toEqual([]);
        for (const key of keysOf(got.draft)) expect(CATALOG_BY_KEY.has(key), `${id} ${key}`).toBe(true);
        if (days >= 3) expect(got.trainingStyle).toBe("intensity");
        expect(got.draft.trainingStyle ?? null).toBe(got.trainingStyle);
      }
    }
  });
});

describe("gym style rule", () => {
  const HIGH = SPORT_IDS.filter((id) => SPORTS[id].recoveryTier === "high");
  const NOT_HIGH = SPORT_IDS.filter((id) => SPORTS[id].recoveryTier !== "high");

  it("lets an explicit lifter style win, and shows the sport suggestion as information only", () => {
    for (const style of ["intensity", "volume"] as const) {
      expect(suggestedTrainingStyle("boxing", 4, style)).toBe(style);
      const got = mustSuggest({ sportId: "boxing", sportDays: 4, trainingStyle: style });
      expect(got.trainingStyle).toBe(style);
      expect(got.userStyle).toBe(style);
      expect(got.sportSuggestion).toBe("intensity");
      expect(got.styleChoice).toBe(style);
      expect(got.draft.trainingStyle).toBe(style);
      expect(got.styleReason).toMatch(/information only/i);
      expect(got.styleReason).toMatch(/Boxing/);
      expect(got.decision.inputs.userStyle).toBe(style);
      expect(got.decision.inputs.styleChoice).toBe(style);
      expect(got.decision.inputs.sportSuggestion).toBe("intensity");
    }
    const volume = mustSuggest({ sportId: "running", sportDays: 4, trainingStyle: "volume" });
    expect(volume.volumeNote).toMatch(/soreness/i);
    const intensity = mustSuggest({ sportId: "running", sportDays: 4, trainingStyle: "intensity" });
    expect(intensity.volumeNote).toBeNull();
  });

  it("leaves the style unset at 1 sport day and offers intensity", () => {
    for (const id of SPORT_IDS) {
      expect(suggestedTrainingStyle(id, 1)).toBeNull();
      const got = mustSuggest({ sportId: id, sportDays: 1 });
      expect(got.trainingStyle).toBeNull();
      expect(got.liftersChoice).toBe(true);
      expect(got.styleChoice).toBe("lifters_choice");
      expect(got.sportSuggestion).toBe("intensity");
      expect(got.draft.trainingStyle ?? null).toBeNull();
      expect(got.styleReason).toMatch(/offered/i);
      expect(got.decision.inputs.userStyle).toBeNull();
      expect(got.decision.inputs.styleChoice).toBe("lifters_choice");
      expect(got.decision.inputs.trainingStyle).toBeNull();
    }
  });

  it("suggests intensity at 2 sport days for high-recovery sports", () => {
    expect(HIGH).toEqual(["football", "basketball", "boxing", "mma", "handball"]);
    for (const id of HIGH) {
      expect(suggestedTrainingStyle(id, 2)).toBe("intensity");
      const got = mustSuggest({ sportId: id, sportDays: 2 });
      expect(got.trainingStyle).toBe("intensity");
      expect(got.liftersChoice).toBe(false);
      expect(got.styleChoice).toBe("intensity");
      expect(got.draft.trainingStyle).toBe("intensity");
      expect(got.styleReason).toMatch(new RegExp(got.focus.sportName));
    }
  });

  it("leaves the style unset at 2 sport days for moderate and low recovery sports", () => {
    expect(NOT_HIGH.length).toBeGreaterThan(0);
    for (const id of NOT_HIGH) {
      expect(suggestedTrainingStyle(id, 2)).toBeNull();
      const got = mustSuggest({ sportId: id, sportDays: 2 });
      expect(got.trainingStyle).toBeNull();
      expect(got.liftersChoice).toBe(true);
      expect(got.styleChoice).toBe("lifters_choice");
      expect(got.sportSuggestion).toBe("intensity");
      expect(got.draft.trainingStyle ?? null).toBeNull();
      expect(got.styleReason).toMatch(/offered/i);
    }
    expect(mustSuggest({ sportId: "running", sportDays: 2 }).trainingStyle).toBeNull();
    expect(mustSuggest({ sportId: "tennis", sportDays: 2 }).trainingStyle).toBeNull();
    expect(mustSuggest({ sportId: "cycling", sportDays: 2 }).trainingStyle).toBeNull();
  });

  it("suggests intensity at 3 or more sport days with a reason that names the sport", () => {
    for (const id of SPORT_IDS) {
      for (const days of [3, 4, 5, 6, 7] as const) {
        const got = mustSuggest({ sportId: id, sportDays: days });
        expect(got.trainingStyle).toBe("intensity");
        expect(got.sportSuggestion).toBe("intensity");
        expect(got.styleChoice).toBe("intensity");
        expect(got.styleReason).toContain(got.focus.sportName);
        expect(got.decision.inputs.styleReason).toBe(got.styleReason);
        expect(got.decision.inputs.sportId).toBe(id);
        expect(got.decision.inputs.sportDays).toBe(days);
        expect(got.decision.inputs.recoveryTier).toBe(SPORTS[id].recoveryTier);
      }
    }
    const running = mustSuggest({ sportId: "running", sportDays: 3 });
    expect(running.styleReason).toMatch(/running economy/i);
    expect(running.styleReason).not.toMatch(/power work is not a separate/i);
    const boxing = mustSuggest({ sportId: "boxing", sportDays: 3 });
    expect(boxing.styleReason).toMatch(/strength base/i);
    expect(boxing.styleReason).toMatch(/Explosive power work is not a separate GAIN style/);
    const swim = mustSuggest({ sportId: "swimming", sportDays: 3 });
    expect(swim.styleReason).toMatch(/strength base/i);
    expect(sportPowerFit("swimming")).toBe("partial");
    expect(sportPowerFit("running")).toBe("none");
    expect(sportPowerFit("boxing")).toBe("strength_base");
  });

  it("never suggests volume as the sport default", () => {
    for (const id of SPORT_IDS) {
      for (const days of DAYS) {
        const plan = sportStylePlan(id, days, "en");
        expect(plan.sportSuggestion).toBe("intensity");
        expect(plan.sportSuggestion).not.toBe("volume");
        if (plan.appliedStyle && plan.userStyle == null) expect(plan.appliedStyle).toBe("intensity");
        const got = mustSuggest({ sportId: id, sportDays: days });
        expect(got.sportSuggestion).toBe("intensity");
        if (got.userStyle == null && got.trainingStyle != null) expect(got.trainingStyle).toBe("intensity");
      }
    }
  });

  it("suggests intensity for boxing four days a week, with a boxing reason, without changing lifting days", () => {
    const got = mustSuggest({ sportId: "boxing", sportDays: 4 });
    expect(got.trainingStyle).toBe("intensity");
    expect(got.liftingDays).toBe(suggestedLiftingDays("boxing", 4));
    expect(got.split).toBe("full_body_ab");
    expect(got.styleReason).toMatch(/Boxing/);
    expect(got.styleReason).toMatch(/punching power|strength base/i);
    expect(got.decision.inputs.styleChoice).toBe("intensity");
    expect(got.decision.appliedWithoutTap).toBe(false);
    const ar = mustSuggest({ sportId: "boxing", sportDays: 4, lang: "ar" });
    expect(ar.styleReason).toMatch(AR);
    expect(ar.styleReason).toMatch(/الملاكمة/);
    expect(ar.liftingDays).toBe(got.liftingDays);
  });
});

describe("overrides and errors", () => {
  it("allows a ±1 lifting-day override and rejects a larger jump", () => {
    const base = suggestedLiftingDays("tennis", 3);
    const up = mustSuggest({ sportId: "tennis", sportDays: 3, liftingDays: base + 1 });
    expect(up.liftingDays).toBe(base + 1);
    expect(up.decision.inputs.liftingDaysOverridden).toBe(true);
    expect(suggestSportProgram({ sportId: "tennis", sportDays: 3, lang: "en", liftingDays: base + 2 }, lib)).toBe("override_bad");
  });

  it("rejects bad sport days and a custom path with no priorities object", () => {
    expect(suggestSportProgram({ sportId: "football", sportDays: 0, lang: "en" }, lib)).toBe("days_bad");
    expect(suggestSportProgram({ sportId: "football", sportDays: 3, lang: "en", muscleFocus: "custom" }, lib)).toBe("custom_priorities_missing");
  });
});

describe("copy and acceptance gate", () => {
  it("English and Arabic strings exist, Arabic is Arabic, and English says program never programme", () => {
    expect(Object.keys(arSport).sort()).toEqual(Object.keys(enSport).sort());
    for (const [k, v] of Object.entries(arSport)) expect(v, k).toMatch(AR);
    for (const v of Object.values(enSport)) expect(/programme/i.test(v)).toBe(false);
    expect(en["sport.focus.body"]).toBe(enSport["sport.focus.body"]);
    expect(ar["sport.focus.custom"]).toBe(arSport["sport.focus.custom"]);
  });

  it("does not write or activate a program", async () => {
    const ctx = await freshDb();
    await ctx.repos.seedIfNeeded();
    await ctx.repos.topUpLibrary();
    const before = await ctx.programmes.getActive();
    const seed = await ctx.programmes.seedKeyMap();
    const got = suggestSportProgram({ sportId: "padel", sportDays: 3, lang: "en" }, { byKey: seed });
    expect(isSportProgramSuggestion(got)).toBe(true);
    const after = await ctx.programmes.getActive();
    expect(after?.programmeId).toBe(before?.programmeId);
    expect(after?.versionId).toBe(before?.versionId);
  });
});

describe("priority muscles appear in sport-focus programs", () => {
  it("each sport's rankable primary muscles show up in a default suggestion", () => {
    for (const id of SPORT_IDS) {
      const got = mustSuggest({ sportId: id, sportDays: 2 });
      const present = new Set<string>();
      for (const day of got.draft.days) {
        for (const e of day.exercises) {
          const key = idToKey.get(e.exerciseId);
          const cat = key ? CATALOG_BY_KEY.get(key) : undefined;
          if (cat) present.add(GROUP_OF_MUSCLE[cat.muscle]);
        }
      }
      for (const g of SPORTS[id].primary) {
        if (!RANKABLE_MUSCLES.includes(g)) continue;
        expect(present.has(g), `${id} missing ${g}`).toBe(true);
      }
    }
  });
});
