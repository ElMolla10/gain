import { usePrivateEdition } from "../edition/edition";
import { EditionArt } from "../edition/art";
import { useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import React, { useCallback, useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { Icon } from "../components/Icon";
import { useServices } from "../AppContext";
import type { LibraryExercise } from "../db/programmeRepo";
import { useI18n } from "../i18n";
import { exerciseLabels, isolateLtr, NBSP } from "../i18n/format";
import type { ProgrammeDraft } from "../logic/programmeDraft";
import { MIN_TOUCH, space, type as ty, usePalette } from "../theme";
import { AppText, ArDraftNote, BigButton, EmptyState, ListRow, LoadingState, Notice, QuietAction, Screen, SectionTitle, Sheet } from "../ui";
import { SchemePips } from "../components/SchemePips";
import { EN_DASH } from "../logic/bidiText";
import { ceilingForName } from "../logic/ceilings";
import { effectiveRange, rangeText, sourceOfBasis } from "../logic/repRange";
import { resolveRepTop } from "@gain/engine";
import type { RepCeilings } from "@gain/engine";
import { PlanDayStrip } from "../components/PlanDayStrip";
import { SavedSplitsCard } from "../components/SavedSplitsCard";
import { InspiredDoorway } from "../components/inspired/InspiredDoorway";
import { SportEntryCard } from "../components/sport/SportEntryCard";
import { PlanMuscleRadar } from "../components/PlanMuscleRadar";
import type { ExposureRow } from "../logic/exposure";

type ProgrammeRouteParams = { activated?: boolean };

type Nav = {
  navigate: (name: "ProgrammeEdit" | "ProgrammeSwitch" | "ProgrammeExposure" | "ProgrammeShare" | "ProgramGenerate" | "SportProgram" | "MusclePriority" | "Import" | "ShortWeek" | "SingleWorkout" | "InspiredAthletes" | "Favorites", params?: { versionId?: string; programmeId?: string; settingsDay?: number; reorderWorkouts?: boolean }) => void;
  setParams: (params: Partial<ProgrammeRouteParams>) => void;
};

interface Data {
  programmeId: string;
  name: string;
  isSample: boolean;
  draft: ProgrammeDraft;
  library: Map<string, LibraryExercise>;
  ceilings: RepCeilings;
  useGain: boolean;
  /** Saved programs the lifter has (null while it could not be read). */
  savedCount: number | null;
}

export function ProgrammeScreen() {
  const { programmes, repos } = useServices();
  const { t, lang } = useI18n();
  const p = usePalette();
  const edition = usePrivateEdition();
  const nav = useNavigation<Nav>();
  const route = useRoute();
  const params = (route.params ?? {}) as ProgrammeRouteParams;
  const [data, setData] = useState<Data | null | undefined>(undefined);
  const [open, setOpen] = useState<number | null>(0);
  const [ruleOpen, setRuleOpen] = useState(false);
  const [exposure, setExposure] = useState<ExposureRow[]>([]);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (params.activated) {
      setDismissed(false);
    }
  }, [params.activated]);

  const dismissNotice = useCallback(() => {
    setDismissed(true);
    nav.setParams({ activated: undefined });
  }, [nav]);

  const showActivatedNotice = Boolean(params.activated) && !dismissed;

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      (async () => {
        const a = await programmes.getActive();
        if (!a) return alive && setData(null);
        const [draft, lib] = await Promise.all([programmes.loadDraft(a.versionId), programmes.listExercises()]);
        const exp = await programmes.exposureOf(draft).catch(() => []);
        const ceilings = await repos.getRepCeilingDefaults();
        const useGain = await repos.getUseGainCeilings();
        const savedCount = await programmes.listProgrammes().then((l) => l.length).catch(() => null);
        if (alive) {
          setExposure(exp);
          setData({ ceilings, useGain, savedCount, programmeId: a.programmeId, name: a.programmeName, isSample: a.isSample, draft, library: new Map(lib.map((e) => [e.id, e])) });
        }
      })().catch(() => alive && setData(null));
      return () => {
        alive = false;
        if (params.activated) {
          nav.setParams({ activated: undefined });
        }
      };
    }, [programmes, repos, params.activated, nav]),
  );

  if (data === undefined) return <LoadingState />;
  const rangeOf = (e: ProgrammeDraft["days"][number]["exercises"][number]) => {
    const ex = data?.library.get(e.exerciseId);
    if (!data || !ex || ex.measure !== "reps") return null;
    const top = resolveRepTop({ programMax: e.repMax, liftCeiling: e.repCeiling, gainCeiling: ceilingForName(ex.nameEn, data.ceilings), useGainCeilings: data.useGain });
    return effectiveRange({ programmeMin: e.repMin, programmeMax: e.repMax, ceiling: top.top, source: sourceOfBasis(top.basis) });
  };
  // Exercises whose rep ceiling replaces the program's top: their full sentence lives in the "?" sheet, once each.
  const overrides = (data?.draft.days ?? []).flatMap((day, di) => day.exercises.map((e) => ({ e, di }))).flatMap(({ e, di }) => {
    const r = rangeOf(e);
    const ex = data?.library.get(e.exerciseId);
    return r && r.overridesProgramme && ex ? [{ key: `${di}-${e.exerciseId}`, name: exerciseLabels(ex, lang).primary, text: rangeText(r, (key, params) => t(key, params)) }] : [];
  });
  const buildArt = edition ? <View style={{ alignItems: "center" }}><EditionArt kind="recap" size={150} /></View> : null;
  if (data === null)
    return (
      <Screen tab title={t("prog.title")}>
        {showActivatedNotice ? (
          <Notice
            kind="success"
            title={t("prog.activated")}
            dismissLabel={t("prog.activated.dismiss")}
            onDismiss={dismissNotice}
            actionLabel={t("prog.activated.dismiss")}
            onAction={dismissNotice}
          />
        ) : null}
        <View style={edition ? { backgroundColor: p.tint, borderRadius: 28, padding: space.lg, gap: space.md } : undefined}>
        {buildArt}
        <BigButton hero label={t("coach.build")} onPress={() => nav.navigate("ProgramGenerate")} />
        </View>
        <BigButton variant="secondary" icon="star" label={t("fav.title")} onPress={() => nav.navigate("Favorites")} />
        <EmptyState icon="plan" title={t("prog.none")} actionLabel={t("prog.switch.entry")} onAction={() => nav.navigate("ProgrammeSwitch")} />
        <InspiredDoorway onPress={() => nav.navigate("InspiredAthletes")} />
        <BigButton variant="secondary" label={t("single.entry")} onPress={() => nav.navigate("SingleWorkout")} />
        <AppText style={{ color: p.muted, fontSize: ty.label, textAlign: "center" }}>{t("single.entry.note")}</AppText>
        <SportEntryCard onPress={() => nav.navigate("SportProgram")} />
        <BigButton variant="secondary" label={t("prog.new")} onPress={() => nav.navigate("ProgrammeEdit")} />
        <BigButton variant="secondary" label={t("import.entry")} onPress={() => nav.navigate("Import")} />
      </Screen>
    );

  return (
    <Screen tab>
      {showActivatedNotice ? (
        <Notice
          kind="success"
          title={t("prog.activated")}
          dismissLabel={t("prog.activated.dismiss")}
          onDismiss={dismissNotice}
          actionLabel={t("prog.activated.dismiss")}
          onAction={dismissNotice}
        />
      ) : null}
      <View style={{ gap: space.xs }}>
        <AppText accessibilityRole="header" style={{ fontSize: ty.title, fontWeight: "600" }}>{data.name}</AppText>
        {data.isSample ? <AppText style={{ color: p.muted, fontSize: ty.label }}>{t("prog.sampleTag")}</AppText> : null}
      </View>
      <View style={edition ? { backgroundColor: p.tint, borderRadius: 28, padding: space.lg, gap: space.md } : undefined}>
        {buildArt}
        <BigButton hero label={t("coach.build")} onPress={() => nav.navigate("ProgramGenerate")} />
        </View>
      {/* Inspired by athletes sits on Plan itself, above the day list, so it is visible without opening Saved splits. */}
      <InspiredDoorway onPress={() => nav.navigate("InspiredAthletes")} />
      <PlanDayStrip
        days={data.draft.days.map((d) => ({
          name: d.name,
          exerciseCount: d.exercises.length,
          setsCount: d.exercises.reduce((n, e) => n + e.sets, 0),
        }))}
        selectedIndex={open}
        onSelect={(i) => setOpen((curr) => (curr === i ? null : i))}
      />
      <View style={{ borderTopWidth: 1, borderColor: p.border }}>
        {data.draft.days.map((day, i) => {
          const expanded = open === i;
          const sets = day.exercises.reduce((n, e) => n + e.sets, 0);
          const names = day.exercises.map((e) => {
            const ex = data.library.get(e.exerciseId);
            return ex ? exerciseLabels(ex, lang).primary : e.exerciseId;
          });
          const preview = names.length > 3 ? `${names.slice(0, 3).join(" · ")} · +${names.length - 3}` : names.join(" · ");
          return (
            <View key={i} style={{ gap: space.sm, paddingVertical: space.md, borderBottomWidth: 1, borderColor: p.border }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded }}
                  onPress={() => setOpen(expanded ? null : i)}
                  style={{ flex: 1, minHeight: MIN_TOUCH, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm }}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <AppText style={{ fontSize: ty.section, fontWeight: "600", color: expanded ? p.accent : p.text }}>{day.name}</AppText>
                    <AppText style={{ color: p.muted, fontSize: ty.label }}>{t("prog.dayMeta", { n: day.exercises.length, sets })}</AppText>
                    {expanded ? null : <AppText style={{ color: p.muted, fontSize: ty.label }}>{preview}</AppText>}
                  </View>
                  <View style={{ transform: [{ rotate: expanded ? "-90deg" : "90deg" }] }}>
                    <Icon name="chevron" color={p.muted} size={22} />
                  </View>
                </Pressable>
              </View>
              {expanded
                ? day.exercises.map((e) => {
                    const ex = data.library.get(e.exerciseId);
                    // Counted in reps: show the range that is really used, and say so when the rep ceiling replaces the top of the program's range.
                    const range = rangeOf(e);
                    const l = ex ? exerciseLabels(ex, lang) : null;
                    return (
                      // Two lines (P-2): the name, then the scheme as one isolated run "3 × 6–10" with the pips and badges.
                      <View key={e.exerciseId} style={{ minHeight: MIN_TOUCH, justifyContent: "center", gap: 2, borderTopWidth: 1, borderColor: p.border, paddingVertical: space.sm, paddingStart: space.sm }}>
                        <AppText style={{ fontWeight: "600" }}>
                          {l ? l.primary : e.exerciseId}
                          {e.isGoalLift ? ` · ${t("today.goalTag")}` : ""}
                        </AppText>
                        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: space.sm, rowGap: space.xs }}>
                          <AppText style={{ color: p.muted, fontSize: ty.label, fontVariant: ["tabular-nums"] }}>
                            {range ? isolateLtr(`${e.sets}${NBSP}×${NBSP}${range.min}${EN_DASH}${range.max}`) : isolateLtr(`${e.sets}${NBSP}×`)}
                            {l && l.secondary ? ` · ${l.secondary}` : ""}
                          </AppText>
                          {range && e.topSets ? <SchemePips sets={e.sets} topSets={e.topSets} size={12} caption={false} /> : null}
                          {range?.overridesProgramme ? (
                            <View accessible accessibilityLabel={t("prog.ceilingUp", { n: range.max })} style={{ minHeight: 24, paddingHorizontal: space.sm, borderRadius: 12, backgroundColor: p.tint, justifyContent: "center" }}>
                              <AppText style={{ color: p.accent, fontSize: ty.label, fontWeight: "600" }}>{isolateLtr(`↑ ${range.max}`)}</AppText>
                            </View>
                          ) : null}
                        </View>
                      </View>
                    );
                  })
                : null}
              {/* Day settings inside the expanded day, as a row with a label (P-7); no gear beside the chevron. */}
              {expanded ? <ListRow title={t("prog.workoutSettings")} accessibilityLabel={t("prog.workout.settings", { workout: day.name })} accessibilityHint={t("prog.workoutSettingsHint")} last onPress={() => nav.navigate("ProgrammeEdit", { programmeId: data.programmeId, settingsDay: i })} /> : null}
            </View>
          );
        })}
      </View>

      {/* Saved splits remains a distinct navigation card below the current split. */}
      <BigButton variant="secondary" icon="star" label={t("fav.title")} onPress={() => nav.navigate("Favorites")} />
      <SavedSplitsCard count={data.savedCount} onPress={() => nav.navigate("ProgrammeSwitch")} />

      {/* One-day workout: does not edit the split or the saved-splits card. */}
      <BigButton variant="secondary" label={t("single.entry")} onPress={() => nav.navigate("SingleWorkout")} />
      <AppText style={{ color: p.muted, fontSize: ty.label, textAlign: "center" }}>{t("single.entry.note")}</AppText>

      {/* Editing and analysis are available after the active plan days. */}
      <BigButton variant="secondary" icon="edit" label={t("prog.edit")} onPress={() => nav.navigate("ProgrammeEdit", { programmeId: data.programmeId })} />
      <SportEntryCard onPress={() => nav.navigate("SportProgram")} />
      <QuietAction label={t("prog.ruleMore")} expanded={ruleOpen} onPress={() => setRuleOpen(true)} />
      {/* Plan 10x: weekly volume radar */}
      <PlanMuscleRadar rows={exposure} onOpenExposure={() => nav.navigate("ProgrammeExposure")} />

      {/* Secondary: program management sits below the days. */}
      <View style={{ gap: space.sm }}>
        <SectionTitle>{t("prog.more")}</SectionTitle>
        <View style={{ borderTopWidth: 1, borderColor: p.border }}>
          <ListRow title={t("coach.priority.entry")} onPress={() => nav.navigate("MusclePriority")} />
          <ListRow title={t("short.entry")} onPress={() => nav.navigate("ShortWeek")} />
          <ListRow title={t("prog.share.entry")} onPress={() => nav.navigate("ProgrammeShare")} />
          <ListRow title={t("prog.new")} last onPress={() => nav.navigate("ProgrammeEdit")} />
        </View>
      </View>
      <BigButton variant="secondary" label={t("import.entry")} onPress={() => nav.navigate("Import")} />
      <ArDraftNote />
      <Sheet visible={ruleOpen} title={t("prog.ruleSheetTitle")} onClose={() => setRuleOpen(false)}>
        <View style={{ gap: space.md }}>
          <AppText>{t("prog.ruleNote")}</AppText>
          {overrides.map((o) => (
            <View key={o.key} style={{ gap: 2 }}>
              <AppText style={{ fontWeight: "600" }}>{o.name}</AppText>
              <AppText>{o.text}</AppText>
            </View>
          ))}
        </View>
      </Sheet>
    </Screen>
  );
}
