import { usePrivateEdition } from "../../edition/edition";
import { editionInspiredTheme } from "../../edition/subthemes";
import React, { useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { CATALOG_BY_KEY } from "../../db/libraryDraft";
import { useI18n } from "../../i18n";
import type { StringKey } from "../../i18n/strings";
import type { InspiredDay, InspiredSplit } from "../../logic/inspiredSplits";
import { displayFontFor, inspiredNote, inspiredTheme, sourceDomain, type InspiredTheme } from "../../logic/inspiredThemes";
import { Icon } from "../Icon";
import { AthletePhoto } from "./AthletePhoto";

type Lang = "en" | "ar";

export function AthletePage(props: { split: InspiredSplit }) {
  const { t, lang } = useI18n();
  const edition = usePrivateEdition();
  const theme = editionInspiredTheme(props.split.id, !!edition);
  const font = displayFontFor(theme, lang);
  const person = lang === "ar" ? props.split.personAr : props.split.personEn;
  const tag = lang === "ar" ? theme.tagAr : theme.tagEn;
  const note = inspiredNote(props.split.noteEn, props.split.noteAr, lang);
  const sessions = t("insp.sessions", { n: props.split.schedule.length });
  const honesty = props.split.exercises === "sourced"
    ? t("insp.sourced")
    : props.split.exercises === "structure"
      ? t("insp.structure", { name: person })
      : t("insp.partial", { name: person });
  const { width, fontScale } = useWindowDimensions();
  const stacked = !!edition || width < 350 || fontScale >= 1.3;
  const ctx = { split: props.split, theme, font, person, tag, note, sessions, honesty, lang, t };
  return (
    <View style={{ gap: 14 }}>
      {stacked ? <ReadableAthlete ctx={ctx} /> : <>{hero(ctx)}{days(ctx)}</>}
      <SourceRow theme={theme} splitId={props.split.id} />
    </View>
  );
}

type Ctx = {
  split: InspiredSplit;
  theme: InspiredTheme;
  font: string;
  person: string;
  tag: string;
  note: string;
  sessions: string;
  honesty: string;
  lang: Lang;
  t: (key: StringKey, params?: Record<string, string | number>) => string;
};

/** Keep the original palette and portrait; avoid clipped poster text and narrow tables at larger type. */
function ReadableAthlete({ ctx }: { ctx: Ctx }) {
  const { split, theme, person, tag, sessions, note, honesty, lang, t } = ctx;
  return (
    <View style={{ paddingHorizontal: 16, gap: 16 }}>
      <AthletePhoto theme={theme} style={{ width: "100%", aspectRatio: 4 / 3 }} />
      <Text style={{ color: theme.accentText, fontSize: 13, fontWeight: "700" }}>{tag}</Text>
      <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 28, fontWeight: "700" }}>{person}</Text>
      <Text style={{ color: theme.muted }}>{sessions}</Text>
      <Text style={{ color: theme.body, fontSize: 15 }}>{note}</Text>
      <Honesty theme={theme} text={honesty} />
      {split.schedule.map((day, i) => (
        <View key={i} style={{ borderTopWidth: 1, borderColor: theme.border, paddingTop: 12, gap: 8 }}>
          <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 17, fontWeight: "700" }}>{dayName(day, lang)}</Text>
          {showGain(split, day) ? <Text style={{ color: theme.accentText, fontSize: 13 }}>{t("insp.gainDay")}</Text> : null}
          {day.exercises.map((e, j) => (
            <View key={j} style={{ gap: 4, borderBottomWidth: j === day.exercises.length - 1 ? 0 : 1, borderColor: theme.border, paddingVertical: 8 }}>
              <ExName ekey={e.key} lang={lang} color={theme.body} stacked />
              <Sets splitDayEx={e} lang={lang} t={t} color={theme.accentText} />
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

function pad2(n: number) { return String(n).padStart(2, "0"); }

function dayName(d: InspiredDay, lang: Lang) { return lang === "ar" ? d.ar : d.en; }

function showGain(split: InspiredSplit, d: InspiredDay) {
  return d.exercisesFrom === "gain" && split.exercises !== "structure";
}

function Honesty({ theme, text }: { theme: InspiredTheme; text: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 9, padding: 12, borderRadius: 10, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border }}>
      <Icon name="why" color={theme.accentText} size={16} />
      <Text style={{ flex: 1, color: theme.muted, fontSize: 13, lineHeight: 18 }}>{text}</Text>
    </View>
  );
}

function GainPill({ theme, label }: { theme: InspiredTheme; label: string }) {
  return (
    <View style={{ paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.08)", borderWidth: 1, borderColor: theme.accent }}>
      <Text style={{ color: theme.accentText, fontSize: 11, fontWeight: "700" }}>{label}</Text>
    </View>
  );
}

function Chip({ text, color, border }: { text: string; color: string; border: string }) {
  return (
    <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: "rgba(0,0,0,0.5)", borderWidth: 1, borderColor: border }}>
      <Text style={{ color, fontSize: 11, fontWeight: "700" }}>{text}</Text>
    </View>
  );
}

function ExName({ ekey, lang, color, stacked }: { ekey: string; lang: Lang; color: string; stacked?: boolean }) {
  const meta = CATALOG_BY_KEY.get(ekey);
  const name = meta ? (lang === "ar" ? meta.ar : meta.en) : ekey;
  return <Text style={{ flex: stacked ? undefined : 1, color, fontSize: 14, lineHeight: stacked ? undefined : 19 }}>{name}</Text>;
}

function Sets({ splitDayEx, lang, t, color, font }: { splitDayEx: InspiredDay["exercises"][number]; lang: Lang; t: Ctx["t"]; color: string; font?: string }) {
  const reps = splitDayEx.ceiling !== undefined && splitDayEx.ceiling !== splitDayEx.repMin ? `${splitDayEx.repMin}–${splitDayEx.ceiling}` : `${splitDayEx.repMin}`;
  return <Text style={{ color, fontSize: 13, fontWeight: "600", fontFamily: font }}>{t("insp.setsReps", { s: splitDayEx.sets, r: reps })}</Text>;
}

function SourceRow({ theme, splitId }: { theme: InspiredTheme; splitId: string }) {
  const { t } = useI18n();
  const url = t(`insp.src.${splitId}` as StringKey);
  const [failed, setFailed] = useState(false);
  return (
    <View style={{ gap: 8 }}>
    <Pressable
      accessibilityRole="link"
      onPress={() => { setFailed(false); void Linking.openURL(url).catch(() => setFailed(true)); }}
      style={{ marginHorizontal: 16, minHeight: 50, paddingHorizontal: 14, borderRadius: 10, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Icon name="export" color={theme.accentText} size={16} />
        <Text style={{ color: theme.accentText, fontSize: 14, fontWeight: "600" }}>{t("insp.source")}</Text>
      </View>
      <Text style={{ color: theme.muted, fontSize: 13, flexShrink: 1 }}>{sourceDomain(url)}</Text>
    </Pressable>
    {failed ? <Text accessibilityLiveRegion="polite" style={{ color: theme.text, marginHorizontal: 16 }}>{t("insp.sourceError")}</Text> : null}
    </View>
  );
}

function hero(ctx: Ctx) {
  const { theme, font, person, tag, note, sessions, honesty, split } = ctx;
  switch (theme.layoutKind) {
    case "industrial-ledger":
      return (
        <View>
          <View style={{ height: 388, backgroundColor: theme.bg, borderBottomWidth: 3, borderBottomColor: theme.accent, overflow: "hidden", justifyContent: "space-between", padding: 16 }}>
            <AthletePhoto theme={theme} style={StyleSheet.absoluteFill} />
            <View style={{ flexDirection: "row", justifyContent: "space-between", zIndex: 2 }}>
              <Chip text={tag} color={theme.accentText} border={theme.accent} />
              <Chip text={sessions} color={theme.body} border={theme.border} />
            </View>
            <Text style={{ fontFamily: font, fontSize: 40, lineHeight: 42, color: theme.text, textTransform: "uppercase", zIndex: 2 }}>{person}</Text>
          </View>
          <View style={{ paddingHorizontal: 16, paddingTop: 14, gap: 10 }}>
            <Text style={{ color: theme.body, fontSize: 15, lineHeight: 22 }}>{note}</Text>
            <Honesty theme={theme} text={honesty} />
          </View>
        </View>
      );
    case "magazine-poster":
      return (
        <View style={{ paddingHorizontal: 16, gap: 10 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Chip text={tag} color={theme.accentText} border={theme.accent} />
            <Chip text={sessions} color={theme.body} border={theme.border} />
          </View>
          <Text style={{ fontFamily: font, fontSize: 32, lineHeight: 36, color: theme.accentText, textAlign: "center" }}>{person}</Text>
          <View style={{ height: 5, borderTopWidth: 2, borderBottomWidth: 1, borderColor: theme.accent }} />
          <AthletePhoto theme={theme} radius={6} style={{ width: "100%", aspectRatio: 16 / 10, borderWidth: 2, borderColor: theme.accent }} />
          <Text style={{ fontStyle: "italic", color: theme.body, fontSize: 15, borderStartWidth: 3, borderStartColor: theme.accent, paddingStart: 12 }}>{note}</Text>
          <Honesty theme={theme} text={honesty} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {split.schedule.map((d, i) => (
              <View key={i} style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: "rgba(240,180,41,0.12)", borderWidth: 1, borderColor: "rgba(240,180,41,0.35)" }}>
                <Text style={{ color: theme.body, fontSize: 12 }}><Text style={{ color: theme.accentText, fontWeight: "700" }}>{i + 1} </Text>{dayName(d, ctx.lang)}</Text>
              </View>
            ))}
          </View>
        </View>
      );
    case "chemist-split":
      return (
        <View style={{ paddingHorizontal: 16, gap: 12 }}>
          <View style={{ flexDirection: "row", gap: 14 }}>
            <AthletePhoto theme={theme} radius={4} style={{ width: "46%", aspectRatio: 1, borderWidth: 1, borderColor: theme.accent }} />
            <View style={{ flex: 1, justifyContent: "center", gap: 8 }}>
              <Text style={{ fontFamily: theme.fontMono, color: theme.accentText, fontSize: 11, letterSpacing: 1 }}>{tag}</Text>
              <Text style={{ fontFamily: font, color: theme.text, fontSize: 34, lineHeight: 36 }}>{person}</Text>
              <View style={{ width: 48, height: 2, backgroundColor: theme.accent }} />
              <Chip text={sessions} color={theme.body} border={theme.border} />
            </View>
          </View>
          <Text style={{ color: theme.body, fontSize: 15, lineHeight: 22 }}>{note}</Text>
          <Honesty theme={theme} text={honesty} />
        </View>
      );
    case "vegas-blocks":
      return (
        <View>
          <View style={{ marginHorizontal: 12, padding: 14, borderWidth: 2, borderColor: theme.accent, backgroundColor: "#16161B", overflow: "hidden", gap: 12 }}>
            <AthletePhoto theme={theme} motif style={[StyleSheet.absoluteFill, { opacity: 0.35 }]} />
            <View style={{ flexDirection: "row", justifyContent: "space-between", zIndex: 2 }}>
              <Chip text={tag} color={theme.accentText} border={theme.accent} />
              <Chip text={sessions} color={theme.body} border={theme.border} />
            </View>
            <AthletePhoto theme={theme} motif={false} style={{ width: 216, height: 228, alignSelf: "center", borderWidth: 1.5, borderColor: theme.accent, zIndex: 2 }} />
            <Text style={{ fontFamily: font, fontSize: 42, lineHeight: 42, color: theme.accent, textAlign: "center", textTransform: "uppercase", zIndex: 2 }}>{person}</Text>
          </View>
          <View style={{ paddingHorizontal: 16, paddingTop: 14, gap: 10 }}>
            <Text style={{ color: theme.body, fontSize: 15, lineHeight: 22 }}>{note}</Text>
            <Honesty theme={theme} text={honesty} />
          </View>
        </View>
      );
    case "royal-timeline":
      return (
        <View style={{ paddingHorizontal: 16, alignItems: "center", gap: 10, paddingTop: 8 }}>
          <View style={{ padding: 6, borderRadius: 90, backgroundColor: "rgba(183,139,255,0.28)" }}>
            <AthletePhoto theme={theme} motif={false} radius={78} style={{ width: 156, height: 156, borderRadius: 78, borderWidth: 2, borderColor: theme.secondary }} />
          </View>
          <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
            {[0, 1, 2, 3, 4, 5, 6].map((i) => <View key={i} style={{ width: i === 3 ? 8 : 5, height: i === 3 ? 8 : 5, borderRadius: 8, backgroundColor: theme.secondary }} />)}
          </View>
          <Text style={{ color: theme.secondary, fontSize: 12, fontWeight: "700", letterSpacing: 1 }}>{tag} · {sessions}</Text>
          <Text style={{ fontFamily: font, fontSize: 30, color: theme.text, textAlign: "center", letterSpacing: 1 }}>{person}</Text>
          <Text style={{ color: theme.body, fontSize: 15, textAlign: "center", lineHeight: 22 }}>{note}</Text>
          <Honesty theme={theme} text={honesty} />
        </View>
      );
    case "varsity-grid":
      return (
        <View style={{ paddingHorizontal: 16, gap: 10 }}>
          <View style={{ aspectRatio: 16 / 9, borderRadius: 12, borderWidth: 2, borderColor: theme.accent, overflow: "hidden" }}>
            <AthletePhoto theme={theme} style={StyleSheet.absoluteFill} />
            <View style={{ position: "absolute", top: 12, start: 14, backgroundColor: theme.accent, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 4 }}>
              <Text style={{ color: theme.bg, fontSize: 11, fontWeight: "800" }}>{tag}</Text>
            </View>
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
            <Text style={{ fontFamily: font, fontSize: 30, color: theme.text, flex: 1 }}>{person}</Text>
            <Chip text={sessions} color={theme.body} border={theme.border} />
          </View>
          <Text style={{ color: theme.body, fontSize: 15, lineHeight: 22 }}>{note}</Text>
          <Honesty theme={theme} text={honesty} />
        </View>
      );
    case "brutalist-manifesto":
      return (
        <View style={{ paddingHorizontal: 16, gap: 10 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ fontFamily: theme.fontMono, color: theme.secondary, fontSize: 11, fontWeight: "700" }}>[{tag}]</Text>
            <Text style={{ fontFamily: theme.fontMono, color: theme.secondary, fontSize: 11, fontWeight: "700" }}>{sessions}</Text>
          </View>
          <Text style={{ fontFamily: font, fontSize: 28, color: theme.text, textTransform: "uppercase", letterSpacing: 1 }}>{person}</Text>
          <View style={{ height: 3, backgroundColor: theme.text }} />
          <View style={{ flexDirection: "row", borderWidth: 1.5, borderColor: theme.border, backgroundColor: theme.card }}>
            <AthletePhoto theme={theme} style={{ width: 148, minHeight: 152, borderEndWidth: 1.5, borderEndColor: theme.border }} />
            <View style={{ flex: 1, padding: 12, justifyContent: "center", gap: 6 }}>
              <Text style={{ fontFamily: theme.fontMono, color: theme.secondary, fontSize: 11, fontWeight: "700" }}>AXIOM //</Text>
              <Text style={{ color: theme.body, fontSize: 13.5, lineHeight: 19 }}>{note}</Text>
            </View>
          </View>
          <View style={{ flexDirection: "row", gap: 8, padding: 10, borderWidth: 1.5, borderColor: "rgba(242,239,233,0.4)" }}>
            <Icon name="why" color={theme.muted} size={16} />
            <Text style={{ flex: 1, fontFamily: theme.fontMono, color: theme.muted, fontSize: 12 }}>{honesty}</Text>
          </View>
        </View>
      );
    case "minimal-lookbook":
      return (
        <View style={{ paddingHorizontal: 16, gap: 12 }}>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <View style={{ width: 28, justifyContent: "center", borderEndWidth: 1, borderEndColor: theme.border }}>
              <Text style={{ color: theme.accentText, fontSize: 11, fontWeight: "700", letterSpacing: 2, transform: [{ rotate: "-90deg" }], width: 120, textAlign: "center" }}>{tag}</Text>
            </View>
            <AthletePhoto theme={theme} radius={4} style={{ flex: 1, aspectRatio: 4 / 3.4 }} />
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
            <Text style={{ fontFamily: font, fontSize: 30, color: theme.text, flex: 1 }}>{person}</Text>
            <Text style={{ color: theme.secondary, fontSize: 12, fontWeight: "600" }}>{sessions}</Text>
          </View>
          <Text style={{ color: theme.body, fontSize: 15, lineHeight: 22 }}>{note}</Text>
          <View style={{ flexDirection: "row", gap: 8, paddingVertical: 10, borderTopWidth: 1, borderBottomWidth: 1, borderColor: theme.border }}>
            <Icon name="why" color={theme.muted} size={16} />
            <Text style={{ flex: 1, color: theme.muted, fontSize: 13 }}>{honesty}</Text>
          </View>
        </View>
      );
    case "crimson-monolith":
      return (
        <View>
          <View style={{ height: 280, backgroundColor: theme.bg, borderBottomWidth: 2, borderBottomColor: theme.secondary, overflow: "hidden", justifyContent: "space-between", padding: 16 }}>
            <AthletePhoto theme={theme} style={StyleSheet.absoluteFill} />
            <View style={{ flexDirection: "row", justifyContent: "space-between", zIndex: 2 }}>
              <Chip text={tag} color={theme.accentText} border={theme.accent} />
              <Chip text={sessions} color={theme.body} border={theme.border} />
            </View>
            <Text style={{ fontFamily: font, fontSize: 32, color: theme.text, textAlign: "center", textTransform: "uppercase", zIndex: 2 }}>{person}</Text>
          </View>
          <View style={{ paddingHorizontal: 16, paddingTop: 14, gap: 10 }}>
            <Text style={{ color: theme.body, fontSize: 15, lineHeight: 22 }}>{note}</Text>
            <Honesty theme={theme} text={honesty} />
          </View>
        </View>
      );
    case "artdeco-arch":
      return (
        <View style={{ paddingHorizontal: 16, alignItems: "center", gap: 10 }}>
          <AthletePhoto theme={theme} style={{ width: "100%", height: 260, borderWidth: 2, borderColor: theme.accent, borderTopLeftRadius: 190, borderTopRightRadius: 190, borderBottomLeftRadius: 12, borderBottomRightRadius: 12 }} />
          <Text style={{ color: theme.secondary, fontSize: 12, fontWeight: "700", letterSpacing: 1 }}>{tag} · {sessions}</Text>
          <Text style={{ fontFamily: font, fontSize: 28, color: theme.accentText, textAlign: "center" }}>{person}</Text>
          <Text style={{ color: theme.body, fontSize: 15, textAlign: "center", lineHeight: 22 }}>{note}</Text>
          <Honesty theme={theme} text={honesty} />
        </View>
      );
    case "scholar-book":
      return (
        <View style={{ marginHorizontal: 14, flexDirection: "row", borderWidth: 1.5, borderColor: theme.border, borderTopLeftRadius: 4, borderBottomLeftRadius: 4, borderTopRightRadius: 14, borderBottomRightRadius: 14, overflow: "hidden", backgroundColor: theme.card }}>
          <View style={{ width: 14, backgroundColor: "#3A1D26", borderEndWidth: 1, borderEndColor: theme.accent }} />
          <View style={{ flex: 1, padding: 14, gap: 10 }}>
            <Text style={{ color: theme.accentText, fontSize: 11, fontWeight: "700", letterSpacing: 1 }}>{tag} · {sessions}</Text>
            <Text style={{ fontFamily: font, fontSize: 30, color: theme.text }}>{person}</Text>
            <AthletePhoto theme={theme} style={{ width: "100%", aspectRatio: 16 / 9.5, borderWidth: 1, borderColor: theme.accent }} />
            <Text style={{ fontStyle: "italic", color: theme.body, fontSize: 14.5 }}>{note}</Text>
            <Honesty theme={theme} text={honesty} />
          </View>
        </View>
      );
    case "camcorder-tape":
      return (
        <View style={{ paddingHorizontal: 16, gap: 10 }}>
          <View style={{ aspectRatio: 16 / 9.5, borderWidth: 1.5, borderColor: theme.border, borderRadius: 6, overflow: "hidden" }}>
            <AthletePhoto theme={theme} style={StyleSheet.absoluteFill} />
            <View style={{ position: "absolute", top: 18, start: 22, end: 22, flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={{ fontFamily: theme.fontMono, color: theme.secondary, fontSize: 11, fontWeight: "700" }}>● {tag}</Text>
              <Text style={{ fontFamily: theme.fontMono, color: theme.secondary, fontSize: 11, fontWeight: "700" }}>{sessions}</Text>
            </View>
          </View>
          <Text style={{ fontFamily: font, fontSize: 32, color: theme.accentText, textTransform: "uppercase" }}>{person}</Text>
          <Text style={{ color: theme.body, fontSize: 15, lineHeight: 22 }}>{note}</Text>
          <Honesty theme={theme} text={honesty} />
        </View>
      );
    case "athletic-scoreboard":
      return (
        <View style={{ paddingHorizontal: 16, gap: 12 }}>
          <View style={{ flexDirection: "row", gap: 12, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: theme.border, backgroundColor: "#161F2C", alignItems: "center", overflow: "hidden" }}>
            <AthletePhoto theme={theme} motif style={[StyleSheet.absoluteFill, { opacity: 0.35 }]} />
            <View style={{ flex: 1, gap: 6, zIndex: 2 }}>
              <Text style={{ color: theme.accentText, fontSize: 11, fontWeight: "700", letterSpacing: 1 }}>{tag}</Text>
              <Text style={{ fontFamily: font, fontSize: 32, color: theme.text, textTransform: "uppercase", lineHeight: 34 }}>{person}</Text>
              <Chip text={sessions} color={theme.body} border={theme.border} />
            </View>
            <AthletePhoto theme={theme} motif={false} radius={10} style={{ width: 136, aspectRatio: 1 / 1.1, borderWidth: 2, borderColor: theme.secondary, zIndex: 2 }} />
          </View>
          <Text style={{ color: theme.body, fontSize: 15, lineHeight: 22 }}>{note}</Text>
          <Honesty theme={theme} text={honesty} />
        </View>
      );
    case "tactical-pillars":
      return (
        <View style={{ paddingHorizontal: 16, gap: 10 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", backgroundColor: theme.card, borderWidth: 1, borderStyle: "dashed", borderColor: theme.secondary, padding: 8 }}>
            <Text style={{ fontFamily: theme.fontMono, color: theme.secondary, fontSize: 12, fontWeight: "700" }}>{tag}</Text>
            <Text style={{ fontFamily: theme.fontMono, color: theme.secondary, fontSize: 12, fontWeight: "700" }}>{sessions}</Text>
          </View>
          <AthletePhoto theme={theme} style={{ width: "100%", aspectRatio: 16 / 10 }} />
          <Text style={{ fontFamily: font, fontSize: 42, color: theme.text, textTransform: "uppercase", lineHeight: 57 }}>{person}</Text>
          <Text style={{ color: theme.body, fontSize: 15, lineHeight: 22 }}>{note}</Text>
          <Honesty theme={theme} text={honesty} />
        </View>
      );
    case "sovereign-crest":
      return (
        <View>
          <View style={{ height: 290, backgroundColor: theme.bg, borderBottomWidth: 3, borderBottomColor: theme.secondary, overflow: "hidden", justifyContent: "space-between", padding: 16 }}>
            <AthletePhoto theme={theme} style={StyleSheet.absoluteFill} />
            <View style={{ flexDirection: "row", justifyContent: "space-between", zIndex: 2 }}>
              <Chip text={tag} color={theme.accentText} border={theme.accent} />
              <Chip text={sessions} color={theme.body} border={theme.border} />
            </View>
            <Text style={{ fontFamily: font, fontSize: 34, color: theme.secondary, textAlign: "center", zIndex: 2 }}>{person}</Text>
          </View>
          <View style={{ paddingHorizontal: 16, paddingTop: 14, gap: 10 }}>
            <Text style={{ color: theme.body, fontSize: 15, lineHeight: 22 }}>{note}</Text>
            <Honesty theme={theme} text={honesty} />
          </View>
        </View>
      );
  }
}

function days(ctx: Ctx) {
  const { split, theme, font, lang, t } = ctx;
  const gain = t("insp.gainDay");
  switch (theme.layoutKind) {
    case "industrial-ledger":
      return (
        <View style={{ borderTopWidth: 2, borderTopColor: theme.border }}>
          {split.schedule.map((d, i) => (
            <View key={i} style={{ borderBottomWidth: 2, borderBottomColor: theme.border, backgroundColor: theme.card }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 12, backgroundColor: "#1D2026", borderStartWidth: 5, borderStartColor: theme.accent, flexWrap: "wrap" }}>
                <Text style={{ fontFamily: font, fontSize: 26, color: theme.accentText }}>{pad2(i + 1)}</Text>
                <Text style={{ flex: 1, color: theme.text, fontSize: 16, fontWeight: "700", textTransform: "uppercase" }}>{dayName(d, lang)}</Text>
                {showGain(split, d) ? <GainPill theme={theme} label={gain} /> : null}
              </View>
              <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
                {d.exercises.map((e, j) => (
                  <View key={j} style={{ flexDirection: "row", justifyContent: "space-between", gap: 10, paddingVertical: 8, borderBottomWidth: j === d.exercises.length - 1 ? 0 : 1, borderBottomColor: "rgba(255,255,255,0.1)", borderStyle: "dashed" }}>
                    <ExName ekey={e.key} lang={lang} color={theme.body} />
                    <Sets splitDayEx={e} lang={lang} t={t} color={theme.accentText} font={theme.fontMono} />
                  </View>
                ))}
              </View>
            </View>
          ))}
        </View>
      );
    case "magazine-poster":
      return (
        <View style={{ paddingHorizontal: 16, gap: 14 }}>
          {split.schedule.map((d, i) => (
            <View key={i} style={{ backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderTopWidth: 3, borderTopColor: theme.accent, borderRadius: 12, padding: 14 }}>
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 12, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: "rgba(240,180,41,0.22)", marginBottom: 4 }}>
                <Text style={{ fontFamily: font, fontSize: 30, fontStyle: "italic", color: theme.accentText }}>{pad2(i + 1)}</Text>
                <Text style={{ flex: 1, color: theme.text, fontSize: 17, fontWeight: "700" }}>{dayName(d, lang)}</Text>
                {showGain(split, d) ? <GainPill theme={theme} label={gain} /> : null}
              </View>
              {d.exercises.map((e, j) => (
                <View key={j} style={{ flexDirection: "row", justifyContent: "space-between", gap: 10, paddingVertical: 8 }}>
                  <ExName ekey={e.key} lang={lang} color={theme.body} />
                  <Sets splitDayEx={e} lang={lang} t={t} color={theme.accentText} />
                </View>
              ))}
            </View>
          ))}
        </View>
      );
    case "chemist-split":
      return (
        <View style={{ paddingHorizontal: 16, gap: 14 }}>
          {split.schedule.map((d, i) => (
            <View key={i} style={{ borderWidth: 1, borderColor: theme.border, backgroundColor: theme.card, borderRadius: 4, overflow: "hidden" }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderBottomWidth: 1, borderBottomColor: theme.border, backgroundColor: "rgba(111,227,210,0.08)", flexWrap: "wrap" }}>
                <Text style={{ fontFamily: theme.fontMono, color: theme.accentText, fontSize: 12, borderWidth: 1, borderColor: theme.accent, paddingHorizontal: 6, paddingVertical: 2 }}>LAB.{pad2(i + 1)}</Text>
                <Text style={{ fontFamily: font, flex: 1, fontSize: 22, color: theme.text }}>{dayName(d, lang)}</Text>
                {showGain(split, d) ? <GainPill theme={theme} label={gain} /> : null}
              </View>
              {d.exercises.map((e, j) => (
                <View key={j} style={{ flexDirection: "row", alignItems: "baseline", borderBottomWidth: j === d.exercises.length - 1 ? 0 : 1, borderBottomColor: "rgba(111,227,210,0.12)" }}>
                  <Text style={{ fontFamily: theme.fontMono, width: 28, color: theme.muted, fontSize: 11, paddingStart: 10 }}>{pad2(j + 1)}</Text>
                  <View style={{ flex: 1, padding: 8, borderEndWidth: 1, borderEndColor: "rgba(111,227,210,0.14)" }}>
                    <ExName ekey={e.key} lang={lang} color={theme.body} />
                  </View>
                  <View style={{ padding: 8 }}>
                    <Sets splitDayEx={e} lang={lang} t={t} color={theme.accentText} font={theme.fontMono} />
                  </View>
                </View>
              ))}
            </View>
          ))}
        </View>
      );
    case "vegas-blocks":
      return (
        <View style={{ paddingHorizontal: 16, gap: 14 }}>
          {split.schedule.map((d, i) => (
            <View key={i} style={{ borderWidth: 2, borderColor: theme.border, backgroundColor: theme.card }}>
              <View style={{ backgroundColor: theme.accent, padding: 10, flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <Text style={{ fontFamily: font, fontSize: 28, color: theme.ctaInk }}>{pad2(i + 1)}</Text>
                <Text style={{ fontFamily: font, flex: 1, fontSize: 22, color: theme.ctaInk, textTransform: "uppercase" }}>{dayName(d, lang)}</Text>
                {showGain(split, d) ? <GainPill theme={{ ...theme, accent: theme.ctaInk, accentText: theme.accent }} label={gain} /> : null}
              </View>
              {d.exercises.map((e, j) => (
                <View key={j} style={{ flexDirection: "row", justifyContent: "space-between", gap: 10, paddingVertical: 9, paddingHorizontal: 12, backgroundColor: j % 2 ? "rgba(255,255,255,0.04)" : "transparent" }}>
                  <ExName ekey={e.key} lang={lang} color={theme.body} />
                  <Sets splitDayEx={e} lang={lang} t={t} color={theme.accentText} />
                </View>
              ))}
            </View>
          ))}
        </View>
      );
    case "royal-timeline":
      return (
        <View style={{ paddingHorizontal: 16 }}>
          {split.schedule.map((d, i) => (
            <View key={i} style={{ flexDirection: "row", gap: 12 }}>
              <View style={{ width: 38, alignItems: "center" }}>
                <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: theme.card, borderWidth: 2, borderColor: theme.secondary, alignItems: "center", justifyContent: "center" }}>
                  <Text style={{ color: theme.secondary, fontWeight: "700" }}>{i + 1}</Text>
                </View>
                {i < split.schedule.length - 1 ? <View style={{ width: 2, flex: 1, backgroundColor: theme.secondary, marginVertical: 4, opacity: 0.7 }} /> : null}
              </View>
              <View style={{ flex: 1, backgroundColor: theme.card, borderRadius: 16, padding: 12, marginBottom: 14, borderWidth: 1, borderColor: "rgba(232,201,122,0.22)" }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: "rgba(183,139,255,0.22)", flexWrap: "wrap" }}>
                  <Text style={{ fontFamily: font, fontSize: 17, color: theme.secondary, flex: 1 }}>{dayName(d, lang)}</Text>
                  {showGain(split, d) ? <GainPill theme={theme} label={gain} /> : null}
                </View>
                {d.exercises.map((e, j) => (
                  <View key={j} style={{ flexDirection: "row", justifyContent: "space-between", gap: 10, paddingVertical: 8 }}>
                    <ExName ekey={e.key} lang={lang} color={theme.body} />
                    <Sets splitDayEx={e} lang={lang} t={t} color={theme.accentText} />
                  </View>
                ))}
              </View>
            </View>
          ))}
        </View>
      );
    case "varsity-grid":
      return <HaneyGrid ctx={ctx} />;
    case "brutalist-manifesto":
      return (
        <View style={{ paddingHorizontal: 16, gap: 14 }}>
          {split.schedule.map((d, i) => (
            <View key={i} style={{ borderWidth: 1.5, borderColor: theme.border, backgroundColor: theme.card }}>
              <View style={{ backgroundColor: theme.text, padding: 10, flexDirection: "row", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <Text style={{ fontFamily: theme.fontMono, color: "#0A0A0A", fontSize: 13, fontWeight: "700" }}>DAY {pad2(i + 1)} // {dayName(d, lang).toUpperCase()}</Text>
                {showGain(split, d) ? <GainPill theme={theme} label={gain} /> : null}
              </View>
              <View style={{ paddingHorizontal: 12, paddingBottom: 8 }}>
                {d.exercises.map((e, j) => (
                  <View key={j} style={{ flexDirection: "row", justifyContent: "space-between", gap: 10, paddingVertical: 8, borderBottomWidth: j === d.exercises.length - 1 ? 0 : 1, borderBottomColor: "rgba(242,239,233,0.16)" }}>
                    <ExName ekey={e.key} lang={lang} color={theme.body} />
                    <Sets splitDayEx={e} lang={lang} t={t} color={theme.accentText} font={theme.fontMono} />
                  </View>
                ))}
              </View>
            </View>
          ))}
        </View>
      );
    case "minimal-lookbook":
      return (
        <View style={{ paddingHorizontal: 16, gap: 22 }}>
          {split.schedule.map((d, i) => (
            <View key={i} style={{ borderTopWidth: 1, borderTopColor: theme.accent, paddingTop: 14 }}>
              <View style={{ flexDirection: "row", gap: 10, marginBottom: 8 }}>
                <Text style={{ fontFamily: font, width: 64, fontSize: 28, color: theme.accentText }}>{pad2(i + 1)}</Text>
                <View style={{ flex: 1, flexDirection: "row", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                  <Text style={{ fontFamily: font, fontSize: 19, color: theme.text }}>{dayName(d, lang)}</Text>
                  {showGain(split, d) ? <GainPill theme={theme} label={gain} /> : null}
                </View>
              </View>
              <View style={{ paddingStart: 74 }}>
                {d.exercises.map((e, j) => (
                  <View key={j} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10, paddingVertical: 7, borderBottomWidth: j === d.exercises.length - 1 ? 0 : 1, borderBottomColor: "rgba(223,201,164,0.12)" }}>
                    <ExName ekey={e.key} lang={lang} color={theme.body} />
                    <View style={{ backgroundColor: "rgba(223,201,164,0.1)", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 }}>
                      <Sets splitDayEx={e} lang={lang} t={t} color={theme.accentText} />
                    </View>
                  </View>
                ))}
              </View>
            </View>
          ))}
        </View>
      );
    case "crimson-monolith":
      return (
        <View style={{ paddingHorizontal: 16, gap: 14 }}>
          {split.schedule.map((d, i) => {
            const sourced = d.exercisesFrom === "source";
            return (
              <View key={i} style={{ backgroundColor: theme.card, borderWidth: 1, borderColor: sourced ? theme.secondary : theme.border, borderRadius: 10, overflow: "hidden" }}>
                <View style={{ height: 5, backgroundColor: sourced ? theme.secondary : theme.accent }} />
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 8, flexWrap: "wrap" }}>
                  <Text style={{ fontFamily: font, fontSize: 20, color: theme.secondary }}>{pad2(i + 1)}</Text>
                  <Text style={{ fontFamily: font, flex: 1, fontSize: 18, color: theme.text }}>{dayName(d, lang)}</Text>
                  {showGain(split, d) ? <GainPill theme={theme} label={gain} /> : null}
                </View>
                <View style={{ paddingHorizontal: 14, paddingBottom: 10 }}>
                  {d.exercises.map((e, j) => (
                    <View key={j} style={{ flexDirection: "row", justifyContent: "space-between", gap: 10, paddingVertical: 8 }}>
                      <ExName ekey={e.key} lang={lang} color={theme.body} />
                      <Sets splitDayEx={e} lang={lang} t={t} color={theme.accentText} />
                    </View>
                  ))}
                </View>
              </View>
            );
          })}
        </View>
      );
    case "artdeco-arch":
      return (
        <View style={{ paddingHorizontal: 16, gap: 14 }}>
          {split.schedule.map((d, i) => (
            <View key={i} style={{ backgroundColor: theme.card, borderWidth: 1.5, borderColor: theme.border, borderRadius: 14, padding: 14 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 }}>
                <View style={{ flex: 1, height: 1, backgroundColor: theme.secondary, opacity: 0.7 }} />
                <Text style={{ fontFamily: font, color: theme.accentText, fontSize: 18, textAlign: "center" }}>
                  <Text style={{ color: theme.secondary }}>{i + 1}</Text> · {dayName(d, lang)}
                </Text>
                <View style={{ flex: 1, height: 1, backgroundColor: theme.secondary, opacity: 0.7 }} />
              </View>
              {showGain(split, d) ? <View style={{ alignItems: "center", marginBottom: 6 }}><GainPill theme={theme} label={gain} /></View> : null}
              {d.exercises.map((e, j) => (
                <View key={j} style={{ flexDirection: "row", justifyContent: "space-between", gap: 10, paddingVertical: 8 }}>
                  <ExName ekey={e.key} lang={lang} color={theme.body} />
                  <Sets splitDayEx={e} lang={lang} t={t} color={theme.accentText} />
                </View>
              ))}
            </View>
          ))}
        </View>
      );
    case "scholar-book":
      return (
        <View style={{ paddingHorizontal: 16, gap: 16 }}>
          {split.schedule.map((d, i) => (
            <View key={i} style={{ borderStartWidth: 2, borderStartColor: theme.accent, paddingStart: 14 }}>
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 10, marginBottom: 6, flexWrap: "wrap" }}>
                <Text style={{ color: theme.secondary, fontSize: 11, fontWeight: "700", letterSpacing: 1 }}>CH.{pad2(i + 1)}</Text>
                <Text style={{ fontFamily: font, flex: 1, fontSize: 22, color: theme.accentText }}>{dayName(d, lang)}</Text>
                {showGain(split, d) ? <GainPill theme={theme} label={gain} /> : null}
              </View>
              {d.exercises.map((e, j) => (
                <View key={j} style={{ flexDirection: "row", alignItems: "baseline", gap: 6, paddingVertical: 6 }}>
                  <ExName ekey={e.key} lang={lang} color={theme.body} />
                  <View style={{ flex: 1, borderBottomWidth: 1.5, borderStyle: "dotted", borderBottomColor: "rgba(223,185,122,0.38)", minWidth: 16 }} />
                  <Sets splitDayEx={e} lang={lang} t={t} color={theme.accentText} />
                </View>
              ))}
            </View>
          ))}
        </View>
      );
    case "camcorder-tape":
      return (
        <View style={{ paddingHorizontal: 16, gap: 12 }}>
          {split.schedule.map((d, i) => (
            <View key={i} style={{ flexDirection: "row", borderWidth: 1, borderColor: theme.border, backgroundColor: theme.card, borderRadius: 8, overflow: "hidden" }}>
              <View style={{ width: 58, backgroundColor: "rgba(92,225,246,0.14)", borderEndWidth: 2, borderEndColor: theme.accent, alignItems: "center", justifyContent: "center", padding: 6 }}>
                <Text style={{ fontFamily: theme.fontMono, color: theme.accentText, fontSize: 11, fontWeight: "700", textAlign: "center" }}>TRK {pad2(i + 1)}</Text>
              </View>
              <View style={{ flex: 1, padding: 10 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8, paddingBottom: 6, borderBottomWidth: 1, borderStyle: "dashed", borderBottomColor: "rgba(245,183,73,0.35)", flexWrap: "wrap" }}>
                  <Text style={{ fontFamily: font, fontSize: 17, color: theme.text, flex: 1 }}>{dayName(d, lang)}</Text>
                  {showGain(split, d) ? <GainPill theme={theme} label={gain} /> : null}
                </View>
                {d.exercises.map((e, j) => (
                  <View key={j} style={{ flexDirection: "row", justifyContent: "space-between", gap: 10, paddingVertical: 8 }}>
                    <ExName ekey={e.key} lang={lang} color={theme.body} />
                    <Sets splitDayEx={e} lang={lang} t={t} color={theme.accentText} font={theme.fontMono} />
                  </View>
                ))}
              </View>
            </View>
          ))}
        </View>
      );
    case "athletic-scoreboard":
      return (
        <View style={{ paddingHorizontal: 16, gap: 14 }}>
          {split.schedule.map((d, i) => (
            <View key={i} style={{ backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderRadius: 10, overflow: "hidden" }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 10, backgroundColor: "rgba(242,73,73,0.18)", borderBottomWidth: 1, borderBottomColor: theme.border, flexWrap: "wrap" }}>
                <View style={{ backgroundColor: theme.accent, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4 }}>
                  <Text style={{ fontFamily: font, color: "#FFFFFF", fontSize: 18 }}>{pad2(i + 1)}</Text>
                </View>
                <Text style={{ fontFamily: font, flex: 1, fontSize: 20, color: theme.text, textTransform: "uppercase" }}>{dayName(d, lang)}</Text>
                {showGain(split, d) ? <GainPill theme={theme} label={gain} /> : null}
              </View>
              <View style={{ paddingHorizontal: 12, paddingBottom: 8 }}>
                {d.exercises.map((e, j) => (
                  <View key={j} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10, paddingVertical: 8, borderBottomWidth: j === d.exercises.length - 1 ? 0 : 1, borderBottomColor: "rgba(203,213,225,0.1)" }}>
                    <ExName ekey={e.key} lang={lang} color={theme.body} />
                    <View style={{ borderWidth: 1, borderColor: "rgba(203,213,225,0.25)", backgroundColor: "rgba(203,213,225,0.1)", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 }}>
                      <Sets splitDayEx={e} lang={lang} t={t} color={theme.secondary} />
                    </View>
                  </View>
                ))}
              </View>
            </View>
          ))}
        </View>
      );
    case "tactical-pillars":
      return (
        <View style={{ paddingHorizontal: 16, gap: 12 }}>
          {split.schedule.map((d, i) => (
            <View key={i} style={{ flexDirection: "row", backgroundColor: theme.card, borderWidth: 1.5, borderColor: theme.border, borderRadius: 6, overflow: "hidden" }}>
              <View style={{ width: 42, backgroundColor: theme.accent, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontFamily: font, color: theme.bg, fontSize: 32 }}>{i + 1}</Text>
              </View>
              <View style={{ flex: 1, padding: 10 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: "rgba(167,196,142,0.22)", flexWrap: "wrap" }}>
                  <Text style={{ fontFamily: font, fontSize: 24, color: theme.text, textTransform: "uppercase", flex: 1 }}>{dayName(d, lang)}</Text>
                  {showGain(split, d) ? <GainPill theme={theme} label={gain} /> : null}
                </View>
                {d.exercises.map((e, j) => (
                  <View key={j} style={{ flexDirection: "row", justifyContent: "space-between", gap: 10, paddingVertical: 8 }}>
                    <ExName ekey={e.key} lang={lang} color={theme.body} />
                    <Sets splitDayEx={e} lang={lang} t={t} color={theme.accentText} font={theme.fontMono} />
                  </View>
                ))}
              </View>
            </View>
          ))}
        </View>
      );
    case "sovereign-crest":
      return (
        <View style={{ paddingHorizontal: 16, gap: 14 }}>
          {split.schedule.map((d, i) => (
            <View key={i} style={{ backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderTopWidth: 3, borderTopColor: theme.accent, borderRadius: 16, padding: 14, overflow: "hidden" }}>
              <Text style={{ position: "absolute", top: -8, end: 12, fontFamily: font, fontSize: 64, color: theme.secondary, opacity: 0.14 }}>{pad2(i + 1)}</Text>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: "rgba(245,196,81,0.28)", marginBottom: 4, flexWrap: "wrap" }}>
                <Text style={{ fontFamily: font, fontSize: 21, color: theme.text, flex: 1 }}>{dayName(d, lang)}</Text>
                {showGain(split, d) ? <GainPill theme={theme} label={gain} /> : null}
              </View>
              {d.exercises.map((e, j) => (
                <View key={j} style={{ flexDirection: "row", justifyContent: "space-between", gap: 10, paddingVertical: 8 }}>
                  <ExName ekey={e.key} lang={lang} color={theme.body} />
                  <Sets splitDayEx={e} lang={lang} t={t} color={theme.secondary} />
                </View>
              ))}
            </View>
          ))}
        </View>
      );
  }
}

function HaneyGrid({ ctx }: { ctx: Ctx }) {
  const { split, theme, font, lang, t } = ctx;
  const { fontScale } = useWindowDimensions();
  const cols = fontScale >= 1.3 ? 1 : 2;
  const gain = t("insp.gainDay");
  return (
    <View style={{ paddingHorizontal: 16, gap: 14 }}>
      {split.schedule.map((d, i) => (
        <View key={i} style={{ backgroundColor: theme.card, borderWidth: 1.5, borderColor: theme.border, borderRadius: 12, padding: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingBottom: 10, borderBottomWidth: 2, borderBottomColor: "rgba(224,186,104,0.45)", marginBottom: 10, flexWrap: "wrap" }}>
            <View style={{ width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: theme.accent, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: theme.accentText, fontWeight: "700" }}>{i + 1}</Text>
            </View>
            <Text style={{ fontFamily: font, flex: 1, fontSize: 19, color: theme.text }}>{dayName(d, lang)}</Text>
            {showGain(split, d) ? <GainPill theme={theme} label={gain} /> : null}
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {d.exercises.map((e, j) => (
              <View key={j} style={{ width: cols === 1 ? "100%" : "48%", backgroundColor: "rgba(10,23,17,0.65)", borderWidth: 1, borderColor: "rgba(224,186,104,0.22)", borderRadius: 8, padding: 10, gap: 5 }}>
                <ExName ekey={e.key} lang={lang} color={theme.body} />
                <Sets splitDayEx={e} lang={lang} t={t} color={theme.accentText} />
              </View>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}
