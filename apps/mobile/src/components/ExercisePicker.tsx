import type { EquipmentType, SetupType } from "@gain/engine";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, Modal, Platform, Pressable, ScrollView, View } from "react-native";
import type { LibraryExercise, NewExerciseInput } from "../db/programmeRepo";
import { useI18n } from "../i18n";
import { exerciseLabels } from "../i18n/format";
import type { StringKey } from "../i18n/strings";
import { GYM_EQUIPMENT } from "../logic/gymInput";
import { PATTERNS } from "../logic/exposure";
import type { RankedExercise } from "../logic/substitutions";
import { buildSearchIndex, GEARS, metaOf, MUSCLE_GROUPS, PICKER_PAGE, searchExercises, type Gear, type LibraryGroup } from "../logic/exerciseSearch";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { adjustKeyboardInsets } from "../numberPad";
import { space, type as ty, usePalette } from "../theme";
import { Icon } from "./Icon";
import { AppText, ArDraftNote, BigButton, Chip, EmptyState, Field, FilterPanel, IconButton, InlineStatus } from "../ui";

const SETUPS: SetupType[] = ["free", "assisted", "bodyweight_plus_added"];

/** The kind of setup that matches the equipment, as a starting suggestion the lifter can change. */
const defaultSetup = (e: EquipmentType): SetupType => (e === "assisted" ? "assisted" : "free");

/**
 * Pick an exercise from the library (search by English name or Arabic alias) or add the lifter's own.
 * A new exercise is never classified for the lifter: they choose the movement, equipment and how it is loaded,
 * because loads only compare within the same setup.
 */
export function ExercisePicker(props: {
  visible: boolean;
  exercises: LibraryExercise[];
  onClose: () => void;
  onPick: (exerciseId: string) => void;
  onCreate: (input: NewExerciseInput) => Promise<string>;
  /** Exercises to hide (already in the day). */
  exclude?: string[];
  suggested?: readonly LibraryExercise[];
  /**
   * The library ranked for this use (rankSimilarExercises / rankForAdding): the best matches that suit the gym are listed first as
   * "Most similar", the full list follows in the same order, and each row says why it is there. Search and filters still reach everything.
   */
  ranked?: readonly RankedExercise[];
  title?: string;
  /** What "most similar" is similar to, shown under its heading. */
  similarNote?: string;
  favoriteIds?: readonly string[];
  /** A swap only promotes favorites which are compatible and similar. */
  favoriteOnlySimilar?: boolean;
}) {
  const { t, lang } = useI18n();
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const createRequest = useRef<object | null>(null);
  const [nameEn, setNameEn] = useState("");
  const [nameAr, setNameAr] = useState("");
  const [pattern, setPattern] = useState<string>("other");
  const [equipment, setEquipment] = useState<EquipmentType>("machine");
  const [setup, setSetup] = useState<SetupType>("free");
  const [error, setError] = useState<string | null>(null);
  const [group, setGroup] = useState<LibraryGroup | null>(null);
  const [gear, setGear] = useState<Gear | null>(null);
  const [limit, setLimit] = useState(PICKER_PAGE);

  useEffect(() => {
    if (!props.visible) return;
    setQ(""); setGroup(null); setGear(null); setLimit(PICKER_PAGE); setCreating(false); setError(null);
    setNameEn(""); setNameAr(""); setPattern("other"); setEquipment("machine"); setSetup("free");
    setSaving(false);
    return () => { createRequest.current = null; };
  }, [props.visible]);

  // The searchable text is built once per list; a keystroke only filters it.
  const index = useMemo(() => buildSearchIndex(props.exercises), [props.exercises]);
  const rankOf = useMemo(() => new Map((props.ranked ?? []).map((r, i) => [r.ex.id, i] as const)), [props.ranked]);
  const found = useMemo(() => {
    const hits = searchExercises(index, { query: q, group, gear, exclude: props.exclude });
    // With nothing typed the list follows the ranking; once the lifter types, the best name match stays first.
    return props.ranked && !q.trim() ? [...hits].sort((a, b) => (rankOf.get(a.id) ?? Infinity) - (rankOf.get(b.id) ?? Infinity)) : hits;
  }, [index, q, group, gear, props.exclude, props.ranked, rankOf]);
  const topMatches = useMemo(() => (props.ranked ?? []).filter((r) => r.similar && r.inGym && !props.exclude?.includes(r.ex.id)).slice(0, 8), [props.ranked, props.exclude]);
  const whyLine = (id: string): string => {
    const r = props.ranked?.[rankOf.get(id) ?? -1];
    if (!r) return "";
    const reason = r.muscle > 0 && r.samePattern ? t("workout.swap.why.both") : r.muscle > 0 ? t("workout.swap.why.muscle") : r.samePattern ? t("workout.swap.why.pattern") : "";
    return [reason, r.inGym ? "" : t("workout.swap.gear")].filter(Boolean).join(" · ");
  };
  const browsing = !q.trim() && !group && !gear;
  const favoriteSet = useMemo(() => new Set(props.favoriteIds ?? []), [props.favoriteIds]);
  const favoriteRows = useMemo(() => found.filter(ex => {
    if (!favoriteSet.has(ex.id)) return false;
    const ranked = props.ranked?.[rankOf.get(ex.id) ?? -1];
    return !props.ranked || !!ranked?.inGym && (!props.favoriteOnlySimilar || ranked.similar && ranked.compatible);
  }), [found, favoriteSet, props.ranked, rankOf, props.favoriteOnlySimilar]);
  const recommended = useMemo(() => {
    if (!browsing) return [];
    const promoted = new Set(favoriteRows.map(e => e.id));
    const available = new Map(found.filter(e => !promoted.has(e.id)).map(e => [e.id, e]));
    const candidates = props.ranked ? topMatches.map(r => r.ex) : props.suggested ?? [];
    return [...new Set(candidates.map(e => e.id))].flatMap(id => available.has(id) ? [available.get(id)!] : []);
  }, [browsing, found, props.ranked, props.suggested, topMatches, favoriteRows]);
  const remaining = useMemo(() => {
    const recommendedIds = new Set([...favoriteRows, ...recommended].map(e => e.id));
    return found.filter(e => !recommendedIds.has(e.id));
  }, [found, recommended, favoriteRows]);
  const shown = remaining.slice(0, limit);

  function startCreating() {
    setError(null);
    setCreating(true);
  }

  function close() {
    if (!createRequest.current) props.onClose();
  }

  function row(e: LibraryExercise) {
    const l = exerciseLabels(e, lang);
    const m = metaOf(e);
    const meta = [m.group ? t(`group.${m.group}` as StringKey) : "", t(`gear.${m.gear}` as StringKey), e.isCustom ? t("pick.own") : ""].filter(Boolean).join(" · ");
    const why = props.ranked ? whyLine(e.id) : "";
    return (
      <Pressable key={e.id} accessibilityRole="button" accessibilityLabel={favoriteSet.has(e.id) ? [l.primary, meta, t("fav.favorite"), why].filter(Boolean).join(", ") : undefined} onPress={() => props.onPick(e.id)} style={({ pressed }) => ({
        minHeight: 64, paddingVertical: space.sm, borderBottomWidth: 1, borderColor: p.border,
        flexDirection: "row", alignItems: "center", gap: space.sm, backgroundColor: pressed ? p.raised : "transparent",
      })}>
        <View style={{ flex: 1, gap: space.xs }}>
          <AppText style={{ fontWeight: "600" }}>{l.primary}</AppText>
          {l.secondary ? <AppText style={{ color: p.muted, fontSize: ty.caption }}>{l.secondary}</AppText> : null}
          <AppText style={{ color: p.muted, fontSize: ty.caption }}>{meta}</AppText>
          {why ? <AppText style={{ color: p.accent, fontSize: ty.caption }}>{why}</AppText> : null}
        </View>
        {favoriteSet.has(e.id) ? <Icon name="star" color={p.accent} size={20} /> : null}
        <Icon name="chevron" color={p.muted} size={20} mirror />
      </Pressable>
    );
  }

  async function create() {
    if (createRequest.current) return;
    if (nameEn.trim() === "") return setError(t("pick.nameMissing"));
    const request = {};
    createRequest.current = request;
    setSaving(true);
    Keyboard.dismiss();
    setError(null);
    let id: string;
    try {
      id = await props.onCreate({ nameEn, nameAr, pattern, equipment, setup });
    } catch {
      if (createRequest.current === request) {
        createRequest.current = null;
        setSaving(false);
        setError(t("pick.createFailed"));
      }
      return;
    } finally {
      if (createRequest.current === request) setSaving(false);
    }
    if (createRequest.current !== request) return;
    createRequest.current = null;
    if (props.exclude?.includes(id)) {
      setError(t("pick.alreadyAdded"));
      return;
    }
    setCreating(false);
    setNameEn("");
    setNameAr("");
    props.onPick(id);
  }

  return (
    <Modal visible={props.visible} animationType="slide" onRequestClose={close} {...(Platform.OS === "ios" ? { presentationStyle: "pageSheet" as const, allowSwipeDismissal: !saving } : {})}>
      <View style={{ flex: 1, backgroundColor: p.bg, paddingTop: Platform.OS === "ios" ? 0 : insets.top }}>
        <View style={{ flexDirection: "row", alignItems: "center", paddingStart: space.lg, paddingEnd: space.xs, gap: space.sm }}>
          <AppText accessibilityRole="header" style={{ fontSize: ty.section, fontWeight: "600", flex: 1 }}>{props.title ?? t("pick.title")}</AppText>
          <IconButton icon="close" label={t("pick.close")} disabled={saving} onPress={close} />
        </View>
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xl + insets.bottom }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets={adjustKeyboardInsets}>
          {creating ? (
            <View style={{ gap: space.md }} pointerEvents={saving ? "none" : "auto"}>
              <Field wrap label={t("pick.name")} value={nameEn} onChangeText={v => { if (!createRequest.current) setNameEn(v); }} />
              <Field wrap label={t("pick.nameAr")} value={nameAr} onChangeText={v => { if (!createRequest.current) setNameAr(v); }} />
              <AppText style={{ fontWeight: "600" }}>{t("pick.pattern")}</AppText>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
                {PATTERNS.map((x) => (
                  <Chip radio key={x} label={t(`pattern.${x}` as StringKey)} selected={pattern === x} onPress={() => setPattern(x)} />
                ))}
              </View>
              <AppText style={{ fontWeight: "600" }}>{t("pick.equipment")}</AppText>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
                {GYM_EQUIPMENT.map((x) => (
                  <Chip
                    radio
                    key={x}
                    label={t(`equipment.${x}` as StringKey)}
                    selected={equipment === x}
                    onPress={() => {
                      setEquipment(x);
                      setSetup(defaultSetup(x));
                    }}
                  />
                ))}
              </View>
              <AppText style={{ fontWeight: "600" }}>{t("pick.setup")}</AppText>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
                {SETUPS.map((x) => (
                  <Chip radio key={x} label={t(`setup.${x}` as StringKey)} selected={setup === x} onPress={() => setSetup(x)} />
                ))}
              </View>
              {error ? <InlineStatus kind="error" text={error} /> : null}
              <BigButton label={t("pick.save")} loading={saving} disabled={saving} onPress={() => void create()} />
              <BigButton variant="secondary" label={t("common.cancel")} disabled={saving} onPress={() => { setCreating(false); setError(null); }} />
            </View>
          ) : (
            <>
              <Field label={t("pick.search")} search={{ clearLabel: t("pick.clearSearch") }} value={q} onChangeText={(v) => { setQ(v); setLimit(PICKER_PAGE); }} />
              <FilterPanel
                title={t("pick.filters")}
                activeCount={(group ? 1 : 0) + (gear ? 1 : 0)}
                clearLabel={t("tpl.clear")}
                onClear={() => {
                  setGroup(null);
                  setGear(null);
                  setLimit(PICKER_PAGE);
                }}
              >
                <AppText style={{ fontWeight: "600" }}>{t("pick.filter.muscle")}</AppText>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
                  <Chip radio label={t("pick.all")} selected={group === null} onPress={() => { setGroup(null); setLimit(PICKER_PAGE); }} />
                  {MUSCLE_GROUPS.map((x) => (
                    <Chip radio key={x} label={t(`group.${x}` as StringKey)} selected={group === x} onPress={() => { setGroup(x); setLimit(PICKER_PAGE); }} />
                  ))}
                </View>
                <AppText style={{ fontWeight: "600" }}>{t("pick.filter.gear")}</AppText>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
                  <Chip radio label={t("pick.all")} selected={gear === null} onPress={() => { setGear(null); setLimit(PICKER_PAGE); }} />
                  {GEARS.map((x) => (
                    <Chip radio key={x} label={t(`gear.${x}` as StringKey)} selected={gear === x} onPress={() => { setGear(x); setLimit(PICKER_PAGE); }} />
                  ))}
                </View>
              </FilterPanel>
              <BigButton variant="secondary" icon="plus" label={t("pick.create")} onPress={startCreating} />
              <AppText accessibilityLiveRegion="polite" style={{ color: p.muted, fontSize: ty.caption, fontVariant: ["tabular-nums"] }}>{t("pick.count", { n: found.length })}</AppText>
              {favoriteRows.length > 0 ? <View style={{ gap: space.sm }}><AppText accessibilityRole="header" style={{ fontWeight: "600", fontSize: ty.section }}>{t("fav.pickerTitle")}</AppText><View>{favoriteRows.map(row)}</View></View> : null}
              {recommended.length > 0 ? <View style={{ gap: space.sm }}>
                <AppText accessibilityRole="header" style={{ fontWeight: "600", fontSize: ty.section }}>{t(props.ranked ? "workout.swap.similar" : "pick.similar")}</AppText>
                <AppText style={{ color: p.muted, fontSize: ty.caption }}>{props.ranked ? props.similarNote ?? t("workout.swap.similarNote") : t("pick.similarNote")}</AppText>
                <View>{recommended.map(row)}</View>
              </View> : null}
              {found.length === 0 ? <EmptyState icon="dumbbell" title={t("pick.none")} /> : null}
              <View>{shown.map(row)}</View>
              {remaining.length > shown.length ? <BigButton variant="secondary" label={t("pick.more", { n: remaining.length - shown.length })} onPress={() => setLimit(n => n + PICKER_PAGE)} /> : null}
            </>
          )}
          <ArDraftNote />
        </ScrollView>
      </View>
    </Modal>
  );
}
