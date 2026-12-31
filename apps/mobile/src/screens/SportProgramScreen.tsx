import { usePrivateEdition } from "../edition/edition";
import { editionSportTheme } from "../edition/subthemes";
import { editionPalette as ep } from "../palettes";
import { useNavigation, usePreventRemove, type NavigationAction } from "@react-navigation/native";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useServices } from "../AppContext";
import { SportMotif } from "../components/sport/SportMotif";
import { SportMeta, SportPreview, type PreviewDay } from "../components/sport/SportPreview";
import { SportTile } from "../components/sport/SportTile";
import { DraftInvalid, SessionInProgress, type LibraryExercise } from "../db/programmeRepo";
import type { LibraryGroup } from "../db/library/types";
import { useI18n } from "../i18n";
import { isolateLtr } from "../i18n/format";
import type { StringKey } from "../i18n/strings";
import { ceilingForName } from "../logic/ceilings";
import { GYM_EQUIPMENT } from "../logic/gymInput";
import {
  CUSTOM_MUSCLE_GROUPS,
  SPORT_DAY_CHOICES,
  canBuildCustom,
  customPrioritiesFromSelection,
  isSportPick,
  previewLiftDays,
  primaryMuscles,
  sportDefaultSelection,
  supportingMuscles,
  weeklyRhythm,
} from "../logic/sportFlow";
import {
  SPORT_IDS,
  SPORTS,
  isSportProgramSuggestion,
  sportStylePlan,
  suggestedLiftingDays,
  suggestSportProgram,
  type SportDays,
  type SportFocusMuscle,
  type SportId,
  type SportProgramSuggestion,
} from "../logic/sportProgram";
import type { TrainingStyle } from "../logic/singleWorkout";
import { SPORT_THEMES } from "../logic/sportThemes";
import { MIN_TOUCH } from "../theme";

type Step = "pick" | "days" | "focus" | "customize" | "preview";

const WEEKDAYS = ["sport.ui.mon", "sport.ui.tue", "sport.ui.wed", "sport.ui.thu", "sport.ui.fri", "sport.ui.sat", "sport.ui.sun"] as const;
const SHELL = "#0D100C";
const FLOW_BG = "#10120E";

function muscleLabel(muscle: SportFocusMuscle | LibraryGroup, t: (k: StringKey, p?: Record<string, string | number>) => string): string {
  if (muscle === "core" || muscle === "adductors") return t(`sport.muscle.${muscle}` as StringKey);
  const key = `sport.label.${muscle}` as StringKey;
  const labeled = t(key);
  return labeled === key ? muscle : labeled;
}

function schemeOf(ex: { sets: number; repMin: number; repMax: number }, measure: LibraryExercise["measure"] | undefined, lang: "en" | "ar"): string {
  const range = ex.repMin === ex.repMax ? `${ex.repMin}` : `${ex.repMin}–${ex.repMax}`;
  if (measure === "time") return lang === "ar" ? `${ex.sets} × ${range} ث` : `${ex.sets} × ${range}s`;
  if (measure === "distance") return lang === "ar" ? `${ex.sets} × ${range} م` : `${ex.sets} × ${range} m`;
  return `${ex.sets} × ${range}`;
}

export function SportProgramScreen() {
  const { programmes, repos, gyms } = useServices();
  const { t, lang } = useI18n();
  const edition = usePrivateEdition();
  const LIME = edition ? ep.fill : "#B7F51B";
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const stacked = width < 350 || fontScale >= 1.3;
  const columns = stacked ? 1 : 2;
  const sportIds: readonly SportId[] = edition ? ["boxing", ...SPORT_IDS.filter(id => id !== "boxing")] : SPORT_IDS;
  const nav = useNavigation<{ goBack: () => void; navigate: (name: string, params?: object) => void; dispatch: (action: NavigationAction) => void }>();
  const [step, setStep] = useState<Step>("pick");
  const [sportId, setSportId] = useState<SportId | null>(null);
  const [sportDays, setSportDays] = useState<SportDays>(3);
  const [selected, setSelected] = useState<LibraryGroup[]>([]);
  const [preview, setPreview] = useState<SportProgramSuggestion | null>(null);
  const [library, setLibrary] = useState<Map<string, LibraryExercise>>(new Map());
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const saved = useRef(false);
  const [added, setAdded] = useState(false);
  const returned = useRef(false);
  usePreventRemove(busy, ({ data }) => {
    if (!lock.current) nav.dispatch(data.action);
  });
  useEffect(() => {
    if (added && !busy && !returned.current) {
      returned.current = true;
      nav.navigate("Tabs", { screen: "Programme" });
    }
  }, [added, busy, nav]);
  const [message, setMessage] = useState<string | null>(null);
  const [userStyle, setUserStyle] = useState<TrainingStyle | null>(null);
  const [buildMode, setBuildMode] = useState<"sport" | "custom">("sport");

  const sport = sportId ? SPORTS[sportId] : null;
  const theme = sportId ? editionSportTheme(sportId, !!edition) : null;
  const sportName = sportId ? t(`sport.name.${sportId}` as StringKey) : "";
  const liftDays = sportId ? suggestedLiftingDays(sportId, sportDays) : 0;
  const stylePlan = sportId ? sportStylePlan(sportId, sportDays, lang, userStyle) : null;
  const copyDir = lang === "ar" ? "rtl" : "ltr";

  const back = () => {
    if (lock.current) return;
    setMessage(null);
    if (step === "pick") nav.goBack();
    else if (step === "days") setStep("pick");
    else if (step === "focus") setStep("days");
    else if (step === "customize") setStep("focus");
    else setStep(preview?.muscleFocus === "custom" ? "customize" : "focus");
  };

  const backLabel =
    step === "pick" ? t("sport.ui.backPlan")
      : step === "days" ? t("sport.ui.backSports")
        : step === "focus" ? t("sport.ui.backDays")
          : step === "customize" ? t("sport.ui.backFocus")
            : t("sport.ui.pickerTitle");

  async function build(mode: "sport" | "custom", style: TrainingStyle | null = userStyle) {
    if (!sportId || lock.current || (mode === "custom" && !canBuildCustom(selected))) return;
    lock.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const [seedKeys, ceilings, lib, gymId] = await Promise.all([
        programmes.seedKeyMap(),
        repos.getRepCeilingDefaults(),
        programmes.listExercises(),
        repos.getActiveGymId(),
      ]);
      let equipment = [...GYM_EQUIPMENT];
      if (gymId) {
        const g = await gyms.getGym(gymId);
        if (g && g.loads.length > 0) equipment = g.loads.map((l) => l.equipment);
      }
      const got = suggestSportProgram(
        {
          sportId,
          sportDays,
          lang,
          muscleFocus: mode,
          customPriorities: mode === "custom" ? customPrioritiesFromSelection(selected) : undefined,
          trainingStyle: style,
          equipment,
          ceilingFor: (key) => ceilingForName(lib.find((e) => e.seedKey === key)?.nameEn ?? key, ceilings),
        },
        { byKey: seedKeys },
      );
      if (!isSportProgramSuggestion(got)) {
        setMessage(t("sport.ui.previewError"));
        return;
      }
      setLibrary(new Map(lib.map((e) => [e.id, e])));
      setBuildMode(mode);
      setUserStyle(style);
      saved.current = false;
      returned.current = false;
      setAdded(false);
      setPreview(got);
      setStep("preview");
    } catch {
      setMessage(t("sport.ui.previewError"));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function chooseStyle(next: TrainingStyle | null) {
    if (lock.current || next === userStyle) return;
    if (step === "preview") void build(buildMode, next);
  }

  async function accept() {
    if (!preview || lock.current || saved.current) return;
    lock.current = true;
    setBusy(true);
    setMessage(null);
    try {
      await programmes.createProgramme(preview.draft, { activate: false });
      saved.current = true;
      setAdded(true);
    } catch (e) {
      if (e instanceof SessionInProgress) setMessage(t("prog.openWorkout"));
      else if (e instanceof DraftInvalid) setMessage(t("ob.error"));
      else setMessage(t("prog.switch.error"));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const previewDays: PreviewDay[] = useMemo(() => {
    if (!preview) return [];
    return preview.draft.days.map((d) => ({
      title: d.name,
      exercises: d.exercises.map((e) => {
        const ex = library.get(e.exerciseId);
        const name = ex ? (lang === "ar" ? ex.nameAr : ex.nameEn) : e.exerciseId;
        return { name, scheme: isolateLtr(schemeOf(e, ex?.measure, lang)) };
      }),
    }));
  }, [preview, library, lang]);

  const bg = edition ? ep.bg : step === "preview" && theme ? theme.bg : step === "pick" ? SHELL : FLOW_BG;
  const fg = step === "preview" && theme ? theme.text : (edition ? ep.text : "#F4F6F0");

  return (
    <View style={{ flex: 1, backgroundColor: bg, paddingTop: insets.top }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, minHeight: 48, flexWrap: "wrap", gap: 8 }}>
        <Pressable accessibilityRole="button" disabled={busy} onPress={back} style={{ minHeight: MIN_TOUCH, flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text style={{ color: fg, fontSize: 18, opacity: 0.85 }}>{lang === "ar" ? "›" : "‹"}</Text>
          <Text style={{ color: fg, fontSize: 14, fontWeight: "600", opacity: 0.85 }}>{backLabel}</Text>
        </Pressable>
        {step === "customize" && sportName ? (
          <Pressable
            accessibilityRole="button"
            disabled={busy} onPress={() => { if (!lock.current && sport) setSelected(sportDefaultSelection(sport)); }}
            style={{ minHeight: MIN_TOUCH, justifyContent: "center" }}
          >
            <Text style={{ color: (edition ? ep.accent : "#C9FA4B"), fontSize: 13, fontWeight: "700" }}>{t("sport.ui.reset", { sport: sportName })}</Text>
          </Pressable>
        ) : null}
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 28 + insets.bottom }} keyboardShouldPersistTaps="handled">
        {message && step !== "preview" ? <Text accessibilityLiveRegion="polite" style={{ color: (edition ? ep.danger : "#FCA5A5"), paddingHorizontal: 18, paddingBottom: 8 }}>{message}</Text> : null}

        {step === "pick" ? (
          <View>
            <View style={{ paddingHorizontal: 18, paddingBottom: 16 }}>
              <Text style={{ fontFamily: lang === "ar" ? "Sport_Cairo_Bold" : "Syne_ExtraBold", fontSize: 27, color: (edition ? ep.text : "#F5FAEE"), lineHeight: 32 }}>{t("sport.ui.pickerTitle")}</Text>
              <Text style={{ fontSize: 13.5, color: (edition ? ep.muted : "#A6B39F"), marginTop: 8, lineHeight: 20 }}>{t("sport.ui.pickerBody")}</Text>
            </View>
            <View style={{ paddingHorizontal: 16, gap: 12 }}>
              <Text style={{ fontSize: 13, color: (edition ? ep.muted : "#A6B39F") }}>{t("sport.ui.exampleCounts")}</Text>
              {Array.from({ length: Math.ceil(sportIds.length / columns) }, (_, row) => (
                <View key={row} style={{ flexDirection: "row", gap: 12 }}>
                  {sportIds.slice(row * columns, row * columns + columns).map((id) => (
                    <SportTile
                      key={id}
                      sportId={id}
                      name={t(`sport.name.${id}` as StringKey)}
                      tag={lang === "ar" ? SPORT_THEMES[id].tagAr : SPORT_THEMES[id].tagEn}
                      liftLabel={t("sport.ui.liftDays", { n: previewLiftDays(id, 3) })}
                      lang={lang}
                      onPress={() => {
                        setSportId(id);
                        setSportDays(3);
                        setSelected(sportDefaultSelection(SPORTS[id]));
                        setPreview(null);
                        setUserStyle(null);
                        setStep("days");
                      }}
                    />
                  ))}
                  {columns === 2 && sportIds.length % 2 === 1 && row === Math.floor(SPORT_IDS.length / 2) ? <View style={{ flex: 1 }} /> : null}
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {step === "days" && sport && theme ? (
          <View style={{ paddingHorizontal: 18, gap: 18 }}>
            <View accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 2, now: 1 }} style={{ flexDirection: "row", gap: 6 }}>
              <View style={{ flex: 1, height: 4, borderRadius: 99, backgroundColor: LIME }} />
              <View style={{ flex: 1, height: 4, borderRadius: 99, backgroundColor: (edition ? ep.border : "#232820") }} />
            </View>
            <View style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }} />
              <Text style={{ color: theme.accentText, fontSize: 13, fontWeight: "700" }}>{sportName}</Text>
            </View>
            <Text style={{ fontSize: 25, fontWeight: "700", color: (edition ? ep.text : "#F4F6F0"), lineHeight: 32 }}>{t("sport.ui.daysTitle", { sport: sportName })}</Text>
            <Text style={{ fontSize: 14, color: (edition ? ep.muted : "#A6B09E"), marginTop: -10 }}>{t("sport.ui.daysBody")}</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
              {SPORT_DAY_CHOICES.map((n) => {
                const on = sportDays === n;
                return (
                  <Pressable
                    key={n}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    onPress={() => setSportDays(n)}
                    style={{
                      width: stacked ? "48%" : "31%",
                      minHeight: 70,
                      borderRadius: 14,
                      backgroundColor: on ? LIME : (edition ? ep.card : "#171B14"),
                      borderWidth: 1.5,
                      borderColor: on ? LIME : (edition ? ep.edge : "#2A3125"),
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text style={{ fontSize: 24, fontWeight: "700", color: on ? (edition ? ep.onFill : "#10120E") : (edition ? ep.text : "#F4F6F0") }}>{n}</Text>
                    <Text style={{ fontSize: 12, fontWeight: "600", color: on ? (edition ? ep.onFill : "#10120E") : (edition ? ep.text : "#F4F6F0"), opacity: 0.85 }}>{n === 1 ? t("sport.ui.day") : t("sport.ui.days")}</Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={{ borderTopWidth: 1, borderColor: (edition ? ep.border : "#2C3526"), paddingTop: 16, gap: 12 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <View>
                  <Text style={{ fontSize: 11.5, fontWeight: "700", letterSpacing: 0.6, color: LIME, textTransform: "uppercase" }}>{t("sport.ui.suggested")}</Text>
                  <Text style={{ fontSize: 22, fontWeight: "700", color: (edition ? ep.text : "#F4F6F0"), marginTop: 2 }}>{t("sport.ui.liftPerWeek", { n: liftDays })}</Text>
                </View>

              </View>
              <Text style={{ color: (edition ? ep.muted : "#A6B09E"), fontSize: 13 }}>{t("sport.ui.exampleWeek")}</Text>
              <View style={{ flexDirection: stacked ? "column" : "row", gap: 5 }}>
                {weeklyRhythm(sportDays, liftDays).map((slot, i) => {
                  const kind = slot.kind;
                  const bgc = kind === "lift" ? (edition ? ep.tint : "rgba(183,245,27,0.15)") : kind === "rest" ? (edition ? ep.raised : "#131611") : theme.surface;
                  const border = kind === "lift" ? (edition ? ep.edge : "rgba(183,245,27,0.45)") : kind === "rest" ? (edition ? ep.border : "#242920") : theme.border;
                  const color = kind === "lift" ? (edition ? ep.accent : "#D4FC65") : kind === "rest" ? (edition ? ep.muted : "#8C9685") : theme.accentText;
                  const tag = kind === "sport" ? t("sport.ui.weekSport") : kind === "lift" ? t("sport.ui.weekLift") : kind === "both" ? t("sport.ui.weekBoth") : t("sport.ui.weekRest");
                  return (
                    <View key={i} style={{ flex: stacked ? undefined : 1, flexDirection: stacked ? "row" : "column", justifyContent: "space-between", borderRadius: 8, paddingVertical: 8, paddingHorizontal: stacked ? 12 : 2, alignItems: "center", backgroundColor: bgc, borderWidth: 1, borderColor: border, gap: 4 }}>
                      <Text style={{ fontSize: 10.5, fontWeight: "700", color }}>{t(WEEKDAYS[i]!)}</Text>
                      <Text style={{ fontSize: 9, fontWeight: "600", color, opacity: 0.9 }}>{tag}</Text>
                    </View>
                  );
                })}
              </View>
              <Text style={{ fontSize: 13, color: (edition ? ep.muted : "#AAB3A3"), lineHeight: 19, writingDirection: copyDir }}>{t("sport.suggest.days", { sport: sportName, n: sportDays, lift: liftDays })}</Text>
              {stylePlan ? (
                <View style={{ gap: 6 }}>
                  <Text style={{ fontSize: 12, fontWeight: "700", color: LIME, writingDirection: copyDir }}>{t("sport.style.title")}</Text>
                  <Text style={{ fontSize: 13, color: (edition ? ep.muted : "#AAB3A3"), lineHeight: 19, writingDirection: copyDir }}>{stylePlan.reason}</Text>
                  <Text style={{ fontSize: 12.5, color: (edition ? ep.accent : "#C9FA4B"), writingDirection: copyDir }}>{t("sport.style.suggestion")}</Text>
                </View>
              ) : null}
              {sportDays >= 6 ? <Text style={{ fontSize: 13, color: (edition ? ep.muted : "#AAB3A3") }}>{t("sport.sameDay")}</Text> : null}
            </View>
            <Pressable accessibilityRole="button" onPress={() => setStep("focus")} style={{ minHeight: 54, borderRadius: 14, backgroundColor: LIME, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: (edition ? ep.onFill : "#10120E"), fontSize: 16, fontWeight: "700" }}>{t("sport.ui.continue")}</Text>
            </Pressable>
          </View>
        ) : null}

        {step === "focus" && sport && theme && sportId ? (
          <View style={{ paddingHorizontal: 18, gap: 16 }}>
            <View accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 2, now: 2 }} style={{ flexDirection: "row", gap: 6 }}>
              <View style={{ flex: 1, height: 4, borderRadius: 99, backgroundColor: LIME }} />
              <View style={{ flex: 1, height: 4, borderRadius: 99, backgroundColor: LIME }} />
            </View>
            <View style={{ borderRadius: 16, overflow: "hidden", padding: 16, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border, minHeight: 88 }}>
              <View style={{ position: "absolute", top: 0, end: 0, bottom: 0, start: 0, opacity: 0.25 }}>
                <SportMotif sportId={sportId} theme={theme} compact />
              </View>
              <Text style={{ fontSize: 23, fontWeight: "700", color: theme.text, marginTop: 6 }}>{t("sport.ui.focusTitle", { sport: sportName })}</Text>
            </View>
            <Text style={{ fontSize: 14.5, color: (edition ? ep.text : "#C7D0C1"), lineHeight: 22, backgroundColor: (edition ? ep.card : "#161A13"), borderWidth: 1, borderColor: (edition ? ep.border : "#283022"), borderRadius: 14, padding: 15 }}>{t("sport.ui.focusExplain", { sport: sportName })}</Text>
            <View>
              <Text style={{ fontSize: 12, fontWeight: "700", letterSpacing: 0.6, color: (edition ? ep.muted : "#9EA897"), textTransform: "uppercase", marginBottom: 8 }}>{t("sport.ui.primary")}</Text>
              <View style={{ gap: 8 }}>
                {primaryMuscles(sport).map((m) => (
                  <View key={m} style={{ minHeight: 50, borderBottomWidth: 1, borderColor: (edition ? ep.border : "#2B3426"), paddingVertical: 10, flexDirection: stacked ? "column" : "row", alignItems: stacked ? "flex-start" : "center", justifyContent: "space-between", gap: 8 }}>
                    <Text style={{ fontSize: 15, fontWeight: "700", color: (edition ? ep.text : "#F4F6F0"), flexShrink: 1 }}>{muscleLabel(m, t)}</Text>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Text style={{ fontSize: 11.5, fontWeight: "700", color: (edition ? ep.accent : "#C9FA4B") }}>{t("sport.ui.highPriority")}</Text>
                    </View>
                  </View>
                ))}
              </View>
            </View>
            <View>
              <Text style={{ fontSize: 12, fontWeight: "700", letterSpacing: 0.6, color: (edition ? ep.muted : "#9EA897"), textTransform: "uppercase", marginBottom: 8 }}>{t("sport.ui.supporting")}</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {supportingMuscles(sport).map((m) => (
                  <Text key={m} style={{ paddingHorizontal: 13, paddingVertical: 8, borderRadius: 999, backgroundColor: (edition ? ep.card : "#171B14"), borderWidth: 1, borderColor: (edition ? ep.edge : "#2C3427"), fontSize: 13, fontWeight: "600", color: (edition ? ep.text : "#C7D0C1") }}>{muscleLabel(m, t)}</Text>
                ))}
              </View>
            </View>
            <Text style={{ fontSize: 12.5, color: (edition ? ep.muted : "#A6B09E"), padding: 12, borderRadius: 10, backgroundColor: (edition ? ep.tint : "rgba(183,245,27,0.06)"), borderWidth: 1, borderColor: (edition ? ep.border : "rgba(183,245,27,0.2)") }}>{t("sport.ui.warmupCue")}</Text>
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => void build("sport")} style={{ minHeight: 54, borderRadius: 14, backgroundColor: LIME, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: (edition ? ep.onFill : "#10120E"), fontSize: 16, fontWeight: "700", textAlign: "center" }}>{busy ? t("common.loading") : t("sport.ui.useFocus", { sport: sportName })}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => {
                if (lock.current) return;
                setSelected(sportDefaultSelection(sport));
                setStep("customize");
              }}
              style={{ minHeight: 52, borderRadius: 14, borderWidth: 1.5, borderColor: (edition ? ep.edge : "#394433"), alignItems: "center", justifyContent: "center" }}
            >
              <Text style={{ color: (edition ? ep.text : "#E8EFE3"), fontSize: 15, fontWeight: "700" }}>{t("sport.ui.customize")}</Text>
            </Pressable>
          </View>
        ) : null}

        {step === "customize" && sport ? (
          <View style={{ paddingHorizontal: 18, gap: 16 }}>
            <View>
              <Text style={{ fontSize: 24, fontWeight: "700", color: (edition ? ep.text : "#F4F6F0") }}>{t("sport.ui.customTitle")}</Text>
              <Text style={{ fontSize: 13.5, color: (edition ? ep.muted : "#A6B09E"), marginTop: 4 }}>{t("sport.ui.customBody")}</Text>
            </View>
            {CUSTOM_MUSCLE_GROUPS.filter((g) => g.muscles.length > 0).map((g) => (
              <View key={g.id}>
                <Text style={{ fontSize: 12, fontWeight: "700", letterSpacing: 0.6, color: (edition ? ep.muted : "#9EA897"), textTransform: "uppercase", marginBottom: 8 }}>
                  {g.id === "lower" ? t("sport.ui.lower") : t("sport.ui.upper")}
                </Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 9 }}>
                  {g.muscles.map((m) => {
                    const on = selected.includes(m);
                    return (
                      <Pressable
                        key={m}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: on, disabled: busy }}
                        disabled={busy}
                        onPress={() => { if (!lock.current) setSelected((cur) => (cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m])); }}
                        style={{
                          width: "100%",
                          minHeight: 54,
                          borderRadius: 8,
                          paddingHorizontal: 12,
                          paddingVertical: 10,
                          backgroundColor: on ? (edition ? ep.tint : "rgba(183,245,27,0.12)") : (edition ? ep.card : "#161A13"),
                          borderWidth: 1.5,
                          borderColor: on ? LIME : (edition ? ep.edge : "#2A3224"),
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                        }}
                      >
                        <View style={{ flex: 1, paddingEnd: 8 }}>
                          <Text style={{ fontSize: 14, fontWeight: "700", color: (edition ? ep.text : "#F4F6F0") }}>{muscleLabel(m, t)}</Text>
                          {isSportPick(sport, m) ? <Text style={{ fontSize: 10, fontWeight: "700", color: (edition ? ep.muted : "#9EC2AC") }}>{t("sport.ui.sportPick")}</Text> : null}
                        </View>
                        <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: on ? LIME : (edition ? ep.edge : "#485440"), backgroundColor: on ? LIME : "transparent", alignItems: "center", justifyContent: "center" }}>
                          {on ? <Text style={{ color: (edition ? ep.onFill : "#10120E"), fontWeight: "800" }}>✓</Text> : null}
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
            <View style={{ borderTopWidth: 1, borderColor: (edition ? ep.border : "#252C20"), paddingTop: 12, gap: 8 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                <Text style={{ fontSize: 13, color: (edition ? ep.muted : "#AAB3A3"), fontWeight: "600" }}>{t("sport.ui.selected")}</Text>
                <Text style={{ fontSize: 13, color: (edition ? ep.accent : "#C9FA4B"), fontWeight: "600" }}>{t("sport.ui.selectedCount", { n: selected.length, lift: liftDays })}</Text>
              </View>
              <Text style={{ fontSize: 12.5, color: (edition ? ep.muted : "#A6B09E") }}>{t("sport.focus.customNote", { sport: sportName, n: sportDays })}</Text>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => {
                  if (!canBuildCustom(selected)) {
                    setMessage(t("sport.ui.needMuscle"));
                    return;
                  }
                  void build("custom");
                }}
                style={{ minHeight: 54, borderRadius: 14, backgroundColor: LIME, alignItems: "center", justifyContent: "center" }}
              >
                <Text style={{ color: (edition ? ep.onFill : "#10120E"), fontSize: 16, fontWeight: "700" }}>{t(busy ? "common.loading" : "sport.ui.buildCustom")}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {step === "preview" && preview && sportId && theme ? (
          <View>
            <SportPreview
              sportId={sportId}
              lang={lang}
              name={sportName}
              tag={lang === "ar" ? theme.tagAr : theme.tagEn}
              schedule={t("sport.ui.schedule", { sport: preview.sportDays, lift: preview.liftingDays })}
              days={previewDays}
              meta={
                <SportMeta
                  sportId={sportId}
                  summary={t(preview.muscleFocus === "custom" ? "sport.ui.customSummary" : "sport.ui.summary", { sport: preview.sportDays, lift: preview.liftingDays })}
                  focusLabel={t(preview.muscleFocus === "custom" ? "sport.ui.selected" : "sport.ui.researchFocus")}
                  customizeLabel={t("sport.ui.customizeLink")}
                  muscles={(preview.muscleFocus === "custom" ? selected : preview.focus.focusMuscles).map((m) => muscleLabel(m as SportFocusMuscle, t))}
                  warmup={t("sport.ui.warmupLine")}
                  disabled={busy}
                  onCustomize={() => {
                    if (lock.current) return;
                    setSelected(preview.muscleFocus === "custom" ? selected : sportDefaultSelection(SPORTS[sportId]));
                    setStep("customize");
                  }}
                />
              }
            />
            <View style={{ paddingHorizontal: 18, paddingTop: 8, gap: 10 }}>
              <View style={{ backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border, borderRadius: 12, padding: 14, gap: 8 }}>
                <Text style={{ fontSize: 12, fontWeight: "700", letterSpacing: 0.6, color: theme.muted, textTransform: "uppercase", writingDirection: copyDir }}>{t("sport.style.title")}</Text>
                <Text style={{ fontSize: 13.5, color: theme.text, lineHeight: 20, writingDirection: copyDir }}>{preview.styleReason}</Text>
                <Text style={{ fontSize: 12.5, fontWeight: "700", color: theme.accentText, writingDirection: copyDir }}>{t("sport.style.suggestion")}</Text>
                {preview.volumeNote ? <Text style={{ fontSize: 12.5, color: theme.muted, lineHeight: 18, writingDirection: copyDir }}>{preview.volumeNote}</Text> : null}
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  <Pressable
                      accessibilityRole="radio"
                      accessibilityState={{ checked: preview.userStyle == null }}
                      disabled={busy}
                      onPress={() => chooseStyle(null)}
                      style={{
                        minHeight: MIN_TOUCH,
                        paddingHorizontal: 12,
                        borderRadius: 10,
                        borderWidth: 1.5,
                        borderColor: preview.userStyle == null ? theme.accent : theme.border,
                        backgroundColor: preview.userStyle == null ? theme.surfaceAlt : "transparent",
                        justifyContent: "center",
                      }}
                    >
                      <Text style={{ color: theme.text, fontSize: 13, fontWeight: "700", writingDirection: copyDir }}>{preview.userStyle == null ? "✓ " : ""}{t(preview.liftersChoice ? "sport.style.keepChoice" : "sport.style.automatic")}</Text>
                    </Pressable>
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ checked: preview.userStyle === "intensity" }}
                    disabled={busy}
                    onPress={() => chooseStyle("intensity")}
                    style={{
                      minHeight: MIN_TOUCH,
                      paddingHorizontal: 12,
                      borderRadius: 10,
                      borderWidth: 1.5,
                      borderColor: preview.userStyle === "intensity" ? theme.accent : theme.border,
                      backgroundColor: preview.userStyle === "intensity" ? theme.surfaceAlt : "transparent",
                      justifyContent: "center",
                    }}
                  >
                    <Text style={{ color: theme.text, fontSize: 13, fontWeight: "700", writingDirection: copyDir }}>{preview.userStyle === "intensity" ? "✓ " : ""}{t("sport.style.useIntensity")}</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ checked: preview.userStyle === "volume" }}
                    disabled={busy}
                    onPress={() => chooseStyle("volume")}
                    style={{
                      minHeight: MIN_TOUCH,
                      paddingHorizontal: 12,
                      borderRadius: 10,
                      borderWidth: 1.5,
                      borderColor: preview.userStyle === "volume" ? theme.accent : theme.border,
                      backgroundColor: preview.userStyle === "volume" ? theme.surfaceAlt : "transparent",
                      justifyContent: "center",
                    }}
                  >
                    <Text style={{ color: theme.text, fontSize: 13, fontWeight: "700", writingDirection: copyDir }}>{preview.userStyle === "volume" ? "✓ " : ""}{t("sport.style.useVolume")}</Text>
                  </Pressable>
                </View>
              </View>
              <Text style={{ color: theme.muted, fontSize: 12.5, writingDirection: copyDir }}>{preview.acceptNote}</Text>
              {message ? <Text accessibilityLiveRegion="polite" style={{ color: (edition ? ep.danger : "#FCA5A5") }}>{message}</Text> : null}
              {added ? <Text accessibilityLiveRegion="polite" style={{ color: theme.accentText }}>{t("sport.ui.added")}</Text> : null}
              <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy || added, busy }} disabled={busy || added} onPress={() => void accept()} style={{ minHeight: 54, borderRadius: 13, backgroundColor: theme.ctaBg, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ color: theme.ctaText, fontSize: 16, fontWeight: "700", textAlign: "center", flexShrink: 1 }}>{t(added ? "common.saved" : busy ? "common.loading" : "sport.ui.add")}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}
