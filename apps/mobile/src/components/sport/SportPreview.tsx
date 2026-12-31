import { usePrivateEdition } from "../../edition/edition";
import { EditionArt } from "../../edition/art";
import { editionSportTheme } from "../../edition/subthemes";
import React from "react";
import { Pressable, Text, View, useWindowDimensions } from "react-native";
import type { SportId } from "../../logic/sportCatalog";
import { displayFontFor, SPORT_THEMES, type SportTheme } from "../../logic/sportThemes";
import { SportMotif } from "./SportMotif";

export interface PreviewExercise {
  name: string;
  scheme: string;
}

export interface PreviewDay {
  title: string;
  exercises: PreviewExercise[];
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function ExerciseList({ exercises, theme, zebra, indexed }: { exercises: PreviewExercise[]; theme: SportTheme; zebra?: boolean; indexed?: boolean }) {
  const { width, fontScale } = useWindowDimensions();
  const stack = width < 350 || fontScale >= 1.3;
  return (
    <View>
      {exercises.map((e, i) => (
        <View
          key={`${e.name}-${i}`}
          style={{
            flexDirection: stack ? "column" : "row",
            justifyContent: "space-between",
            alignItems: stack ? "flex-start" : "baseline",
            gap: 10,
            paddingVertical: 10,
            paddingHorizontal: 14,
            borderBottomWidth: i === exercises.length - 1 ? 0 : 1,
            borderColor: theme.border,
            backgroundColor: zebra && i % 2 === 1 ? theme.surfaceAlt : "transparent",
          }}
        >
          <View style={{ flex: stack ? undefined : 1, alignSelf: "stretch", flexDirection: "row", gap: 6, alignItems: "center" }}>
            {indexed ? <Text style={{ fontFamily: theme.mono, fontSize: 11, color: theme.muted, width: 22 }}>{pad(i + 1)}</Text> : null}
            <Text style={{ flex: 1, fontSize: 13.5, fontWeight: "600", color: theme.text }}>{e.name}</Text>
          </View>
          <Text style={{ fontSize: 12.5, fontWeight: "700", color: theme.accentText, fontFamily: theme.mono }}>{e.scheme}</Text>
        </View>
      ))}
    </View>
  );
}

export function SportPreview(props: {
  sportId: SportId;
  lang: "en" | "ar";
  name: string;
  tag: string;
  schedule: string;
  days: PreviewDay[];
  meta?: React.ReactNode;
}) {
  const edition = usePrivateEdition();
  const t = editionSportTheme(props.sportId, !!edition);
  const font = displayFontFor(props.sportId, props.lang);
  const { width, fontScale } = useWindowDimensions();
  const collapse = !!edition || width < 350 || fontScale >= 1.3;
  const motif = edition && props.sportId === "boxing" ? <View style={{ alignItems: "center" }}><EditionArt kind="boxing" size={142} /></View> : <SportMotif sportId={props.sportId} theme={t} />;

  const hero = (() => {
    if (collapse) return (
      <View style={{ paddingHorizontal: 18, paddingVertical: 12, gap: 8 }}>
        <View style={{ height: 150, overflow: "hidden", borderBottomWidth: 2, borderColor: t.accent }}>{motif}</View>
        <Text style={{ color: t.accentText, fontWeight: "700" }}>{props.tag}</Text>
        <Text accessibilityRole="header" style={{ color: t.text, fontSize: 28, fontWeight: "700" }}>{props.name}</Text>
        <Text style={{ color: t.muted }}>{props.schedule}</Text>
      </View>
    );
    switch (props.sportId) {
      case "football":
        return (
          <View style={{ minHeight: 215, borderBottomWidth: 2, borderColor: t.accent, backgroundColor: t.surface, padding: 16, justifyContent: "space-between", overflow: "hidden" }}>
            <View style={{ position: "absolute", top: 0, end: 0, bottom: 0, start: 0 }}>{motif}</View>
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
              <Text style={{ fontFamily: t.mono, fontSize: 10.5, fontWeight: "700", paddingHorizontal: 9, paddingVertical: 4, borderWidth: 1, borderColor: t.accent, color: t.accentText, backgroundColor: "rgba(11,22,16,0.82)" }}>{props.tag}</Text>
              <Text style={{ fontFamily: t.mono, fontSize: 10.5, fontWeight: "700", paddingHorizontal: 9, paddingVertical: 4, borderWidth: 1, borderColor: t.accent, color: t.accentText, backgroundColor: "rgba(11,22,16,0.82)" }}>{props.schedule}</Text>
            </View>
            <Text style={{ fontFamily: font, fontSize: 52, lineHeight: 50, letterSpacing: 1, color: t.text }}>{props.name}</Text>
          </View>
        );
      case "cricket":
        return (
          <View>
            <View style={{ alignItems: "center", paddingHorizontal: 18, paddingBottom: 12 }}>
              <Text style={{ fontSize: 10.5, letterSpacing: 1.4, color: t.accentText, fontWeight: "700" }}>{props.tag} · {props.schedule}</Text>
              <Text style={{ fontFamily: font, fontSize: 40, color: t.accentText, marginVertical: 4 }}>{props.name}</Text>
              <View style={{ height: 3, borderTopWidth: 1, borderBottomWidth: 1, borderColor: t.accent, alignSelf: "stretch", marginHorizontal: 10 }} />
            </View>
            <View style={{ marginHorizontal: 18, height: 158, borderWidth: 1.5, borderColor: t.accent, borderRadius: 10, backgroundColor: t.surface, overflow: "hidden" }}>{motif}</View>
          </View>
        );
      case "basketball":
        return (
          <View style={{ flexDirection: collapse ? "column" : "row", gap: 12, paddingHorizontal: 18, paddingBottom: 12 }}>
            <View style={{ flex: 1.15, justifyContent: "space-between", gap: 10 }}>
              <View>
                <Text style={{ fontSize: 10, fontWeight: "700", color: t.secondary, letterSpacing: 0.8 }}>{props.tag}</Text>
                <Text style={{ fontFamily: font, fontSize: 28, color: t.text, marginTop: 4 }}>{props.name}</Text>
              </View>
              <View style={{ backgroundColor: t.accent, paddingHorizontal: 11, paddingVertical: 8, borderRadius: 8 }}>
                <Text style={{ fontFamily: t.mono, fontSize: 11.5, fontWeight: "700", color: "#120E0B" }}>{props.schedule}</Text>
              </View>
            </View>
            <View style={{ flex: 0.85, minHeight: 155, backgroundColor: t.surface, borderWidth: 1.5, borderColor: t.border, borderRadius: 10, padding: 6, overflow: "hidden" }}>{motif}</View>
          </View>
        );
      case "tennis":
        return (
          <View style={{ marginHorizontal: 18, borderWidth: 1.5, borderColor: t.border, borderTopWidth: 3, borderTopColor: t.secondary, borderRadius: 14, overflow: "hidden", backgroundColor: t.surface }}>
            <View style={{ height: 144, borderBottomWidth: 1, borderColor: t.border }}>{motif}</View>
            <View style={{ padding: 12, flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
              <Text style={{ fontFamily: font, fontSize: 34, color: t.text }}>{props.name}</Text>
              <Text style={{ fontSize: 11, fontWeight: "700", color: t.accentText }}>{props.schedule}</Text>
            </View>
            <View style={{ flexDirection: "row", gap: 6, paddingHorizontal: 14, paddingBottom: 12 }}>
              {props.days.map((_, i) => (
                <Text key={i} style={{ fontSize: 11, fontWeight: "700", paddingHorizontal: 9, paddingVertical: 3, borderRadius: 99, backgroundColor: t.surfaceAlt, color: t.secondary, borderWidth: 1, borderColor: t.border }}>SET {i + 1}</Text>
              ))}
            </View>
          </View>
        );
      case "volleyball":
        return (
          <View style={{ minHeight: 196, backgroundColor: t.surface, borderBottomWidth: 3, borderColor: t.secondary, justifyContent: "flex-end", padding: 16, overflow: "hidden" }}>
            <View style={{ position: "absolute", top: 0, end: 0, bottom: 0, start: 0 }}>{motif}</View>
            <Text style={{ fontSize: 11.5, fontWeight: "700", color: t.secondary, marginBottom: 4 }}>{props.tag} · {props.schedule}</Text>
            <Text style={{ fontFamily: font, fontSize: 34, color: t.text, textTransform: "uppercase" }}>{props.name}</Text>
          </View>
        );
      case "table_tennis":
        return (
          <View style={{ marginHorizontal: 18, borderWidth: 1.5, borderColor: t.secondary, backgroundColor: t.surface }}>
            <View style={{ backgroundColor: t.secondary, paddingHorizontal: 10, paddingVertical: 5, flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={{ fontFamily: t.mono, fontSize: 11, fontWeight: "700", color: t.bg }}>// SPEC.06</Text>
              <Text style={{ fontFamily: t.mono, fontSize: 11, fontWeight: "700", color: t.bg }}>{props.schedule}</Text>
            </View>
            <View style={{ height: 140, borderBottomWidth: 1, borderColor: t.border }}>{motif}</View>
            <Text style={{ padding: 12, fontFamily: font, fontSize: 30, color: t.text, letterSpacing: 1, textTransform: "uppercase" }}>{props.name}</Text>
          </View>
        );
      case "badminton":
        return (
          <View style={{ marginHorizontal: 18, borderRadius: 24, overflow: "hidden", borderWidth: 1, borderColor: t.border, backgroundColor: t.surface, minHeight: 186, justifyContent: "flex-end", padding: 16 }}>
            <View style={{ position: "absolute", top: 0, end: 0, bottom: 0, start: 0 }}>{motif}</View>
            <Text style={{ alignSelf: "flex-start", paddingHorizontal: 11, paddingVertical: 4, borderRadius: 999, backgroundColor: "rgba(110,231,183,0.16)", color: t.accentText, fontSize: 11, fontWeight: "700", marginBottom: 6 }}>{props.schedule}</Text>
            <Text style={{ fontFamily: font, fontSize: 34, color: t.text }}>{props.name}</Text>
          </View>
        );
      case "running":
        return (
          <View style={{ minHeight: 190, backgroundColor: t.surface, borderBottomWidth: 3, borderColor: t.accent, padding: 16, justifyContent: "space-between", overflow: "hidden" }}>
            <View style={{ position: "absolute", top: 0, end: 0, bottom: 0, start: 0 }}>{motif}</View>
            <Text style={{ fontFamily: t.mono, fontSize: 11, fontWeight: "700", color: t.secondary }}>{props.tag} · {props.schedule}</Text>
            <Text style={{ fontFamily: font, fontSize: 44, color: t.text }}>{props.name}</Text>
          </View>
        );
      case "swimming":
        return (
          <View style={{ marginHorizontal: 18, borderWidth: 1.5, borderColor: t.accent, borderRadius: 16, padding: 5, backgroundColor: t.bg }}>
            <View style={{ borderWidth: 1, borderColor: t.border, borderRadius: 11, overflow: "hidden", minHeight: 176, alignItems: "center", justifyContent: "center", backgroundColor: t.surface, padding: 16 }}>
              <View style={{ position: "absolute", top: 0, end: 0, bottom: 0, start: 0 }}>{motif}</View>
              <Text style={{ fontFamily: font, fontSize: 28, color: t.text }}>{props.name}</Text>
              <Text style={{ marginTop: 6, fontSize: 11.5, fontWeight: "700", color: t.accentText, backgroundColor: "rgba(7,20,28,0.8)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99 }}>{props.schedule}</Text>
            </View>
          </View>
        );
      case "cycling":
        return (
          <View style={{ marginHorizontal: 18, borderWidth: 1, borderColor: t.border, borderRadius: 10, overflow: "hidden", backgroundColor: t.surface }}>
            <View style={{ backgroundColor: t.accent, paddingHorizontal: 12, paddingVertical: 6, flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={{ fontFamily: t.mono, fontSize: 11, fontWeight: "800", color: t.bg }}>TELEMETRY · WATTS</Text>
              <Text style={{ fontFamily: t.mono, fontSize: 11, fontWeight: "800", color: t.bg }}>{props.schedule}</Text>
            </View>
            <View style={{ minHeight: 150, padding: 14, justifyContent: "flex-end" }}>
              <View style={{ position: "absolute", top: 0, end: 0, bottom: 0, start: 0 }}>{motif}</View>
              <Text style={{ fontFamily: font, fontSize: 30, color: t.text, letterSpacing: 1 }}>{props.name}</Text>
            </View>
          </View>
        );
      case "boxing":
        return (
          <View style={{ minHeight: 192, backgroundColor: t.surface, borderTopWidth: 2, borderTopColor: t.text, borderBottomWidth: 2, borderBottomColor: t.accent, alignItems: "center", justifyContent: "center", padding: 16, overflow: "hidden" }}>
            <View style={{ position: "absolute", top: 0, end: 0, bottom: 0, start: 0 }}>{motif}</View>
            <Text style={{ fontFamily: font, fontSize: 44, letterSpacing: 1.5, color: t.text }}>{props.name}</Text>
            <Text style={{ marginTop: 6, fontFamily: t.mono, fontSize: 11, fontWeight: "700", color: t.accentText, backgroundColor: "rgba(18,12,13,0.82)", paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: t.accent }}>{props.schedule}</Text>
          </View>
        );
      case "mma":
        return (
          <View style={{ marginHorizontal: 18, backgroundColor: t.accent, padding: 1.5 }}>
            <View style={{ minHeight: 194, backgroundColor: t.surface, alignItems: "center", justifyContent: "center", padding: 16, overflow: "hidden" }}>
              <View style={{ position: "absolute", top: 0, end: 0, bottom: 0, start: 0 }}>{motif}</View>
              <Text style={{ fontFamily: font, fontSize: 54, letterSpacing: 2, color: t.text }}>{props.name}</Text>
              <Text style={{ marginTop: 8, fontFamily: t.mono, fontSize: 11, fontWeight: "700", color: t.accentText }}>{props.tag} · {props.schedule}</Text>
            </View>
          </View>
        );
      case "handball":
        return (
          <View style={{ minHeight: 186, backgroundColor: t.surface, borderBottomWidth: 2, borderStyle: "dashed", borderColor: t.secondary, justifyContent: "flex-end", padding: 16, overflow: "hidden" }}>
            <View style={{ position: "absolute", top: 0, end: 0, bottom: 0, start: 0 }}>{motif}</View>
            <Text style={{ fontSize: 11.5, fontWeight: "700", color: t.accentText, marginBottom: 4 }}>{props.tag} · {props.schedule}</Text>
            <Text style={{ fontFamily: font, fontSize: 36, color: t.text }}>{props.name}</Text>
          </View>
        );
      case "padel":
        return (
          <View style={{ marginHorizontal: 18, borderRadius: 18, overflow: "hidden", borderWidth: 1, borderColor: t.secondary, backgroundColor: t.surfaceAlt, minHeight: 182, justifyContent: "space-between", padding: 16 }}>
            <View style={{ position: "absolute", top: 0, end: 0, bottom: 0, start: 0 }}>{motif}</View>
            <Text style={{ alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99, backgroundColor: "rgba(183,245,27,0.16)", color: t.accentText, fontSize: 11, fontWeight: "700", borderWidth: 1, borderColor: "rgba(183,245,27,0.35)" }}>{props.schedule}</Text>
            <Text style={{ fontFamily: font, fontSize: 42, color: t.text }}>{props.name}</Text>
          </View>
        );
      case "squash":
        return (
          <View style={{ marginHorizontal: 18, borderWidth: 1, borderColor: t.border, borderTopWidth: 3, borderTopColor: t.secondary, backgroundColor: t.surface, overflow: "hidden" }}>
            <View style={{ height: 144, borderBottomWidth: 1, borderColor: t.border }}>{motif}</View>
            <View style={{ padding: 12, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ fontFamily: font, fontSize: 22, letterSpacing: 1.4, color: t.text }}>{props.name}</Text>
              <View style={{ flexDirection: "row", gap: 4 }}>
                <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: t.accent }} />
                <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: t.accent }} />
              </View>
            </View>
          </View>
        );
    }
  })();

  const dayBlocks = props.days.map((day, i) => {
    const n = pad(i + 1);
    if (collapse) return (
      <View key={i} style={{ paddingVertical: 12, borderTopWidth: 1, borderColor: t.border }}>
        <Text accessibilityRole="header" style={{ color: t.text, fontSize: 17, fontWeight: "700" }}>{day.title}</Text>
        <ExerciseList exercises={day.exercises} theme={t} />
      </View>
    );
    switch (props.sportId) {
      case "football":
        return (
          <View key={i} style={{ borderTopWidth: 3, borderColor: t.accent, backgroundColor: t.surface, marginBottom: 14 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 12, backgroundColor: t.surfaceAlt, borderBottomWidth: 1, borderColor: t.border }}>
              <Text style={{ fontFamily: font, fontSize: 24, color: t.bg, backgroundColor: t.accent, paddingHorizontal: 8 }}>{n}</Text>
              <Text style={{ fontSize: 15, fontWeight: "700", color: t.text }}>{day.title}</Text>
            </View>
            <ExerciseList exercises={day.exercises} theme={t} />
          </View>
        );
      case "cricket":
        return (
          <View key={i} style={{ borderWidth: 1, borderColor: t.border, borderTopWidth: 2, borderTopColor: t.accent, borderRadius: 10, backgroundColor: t.surface, marginBottom: 14, overflow: "hidden" }}>
            <View style={{ padding: 12, flexDirection: "row", alignItems: "baseline", gap: 10, borderBottomWidth: 1, borderColor: t.border }}>
              <Text style={{ fontFamily: font, fontSize: 22, color: t.accentText }}>{n}</Text>
              <Text style={{ fontSize: 15, fontWeight: "700", color: t.text }}>{day.title}</Text>
            </View>
            <ExerciseList exercises={day.exercises} theme={t} />
          </View>
        );
      case "basketball":
        return (
          <View key={i} style={{ backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, borderRadius: 12, padding: 12, marginBottom: 14 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10, paddingBottom: 8, borderBottomWidth: 1, borderColor: t.border }}>
              <Text style={{ fontFamily: t.mono, fontSize: 12, fontWeight: "700", backgroundColor: t.accent, color: "#120E0B", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 5 }}>Q{i + 1}</Text>
              <Text style={{ fontSize: 15, fontWeight: "700", color: t.text }}>{day.title}</Text>
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {day.exercises.map((e, j) => (
                <View key={j} style={{ width: collapse ? "100%" : "48%", backgroundColor: t.surfaceAlt, borderWidth: 1, borderColor: t.border, borderRadius: 8, padding: 10, gap: 4 }}>
                  <Text style={{ fontSize: 13, fontWeight: "600", color: t.text }}>{e.name}</Text>
                  <Text style={{ fontFamily: t.mono, fontSize: 11.5, color: t.accentText, fontWeight: "700" }}>{e.scheme}</Text>
                </View>
              ))}
            </View>
          </View>
        );
      case "tennis":
        return (
          <View key={i} style={{ borderStartWidth: 4, borderStartColor: t.secondary, backgroundColor: t.surface, marginBottom: 14, overflow: "hidden" }}>
            <View style={{ padding: 12, borderBottomWidth: 1, borderColor: t.border, flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={{ fontFamily: font, fontSize: 17, color: t.text }}>{day.title}</Text>
              <Text style={{ fontSize: 11, fontWeight: "700", color: t.secondary }}>SET {n}</Text>
            </View>
            <ExerciseList exercises={day.exercises} theme={t} />
          </View>
        );
      case "volleyball":
        return (
          <View key={i} style={{ flexDirection: "row", gap: 12, marginBottom: 14 }}>
            <View style={{ width: 32, alignItems: "center" }}>
              <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: t.secondary, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ color: t.bg, fontWeight: "800", fontSize: 12 }}>R{i + 1}</Text>
              </View>
              {i < props.days.length - 1 ? <View style={{ width: 2, flex: 1, backgroundColor: t.border, marginTop: 6 }} /> : null}
            </View>
            <View style={{ flex: 1, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, borderRadius: 12, overflow: "hidden" }}>
              <Text style={{ padding: 12, fontSize: 15, fontWeight: "700", borderBottomWidth: 1, borderColor: t.border, color: t.accentText }}>{day.title}</Text>
              <ExerciseList exercises={day.exercises} theme={t} />
            </View>
          </View>
        );
      case "table_tennis":
        return (
          <View key={i} style={{ borderWidth: 1, borderColor: t.border, backgroundColor: t.surface, marginBottom: 14 }}>
            <Text style={{ padding: 10, backgroundColor: t.surfaceAlt, borderBottomWidth: 1, borderColor: t.secondary, fontFamily: t.mono, fontSize: 12.5, fontWeight: "700", color: t.secondary }}>// SESSION {n} · {day.title}</Text>
            <ExerciseList exercises={day.exercises} theme={t} indexed />
          </View>
        );
      case "badminton":
        return (
          <View key={i} style={{ backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, borderRadius: 20, padding: 14, marginBottom: 14 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 }}>
              <Text style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: t.accent, color: t.bg, fontSize: 11.5, fontWeight: "800" }}>{n}</Text>
              <Text style={{ fontSize: 15.5, fontWeight: "700", color: t.text }}>{day.title}</Text>
            </View>
            <ExerciseList exercises={day.exercises} theme={t} />
          </View>
        );
      case "running":
        return (
          <View key={i} style={{ borderWidth: 1, borderColor: t.border, borderRadius: 10, overflow: "hidden", marginBottom: 14, backgroundColor: t.surface }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", backgroundColor: t.accent, paddingHorizontal: 13, paddingVertical: 8 }}>
              <Text style={{ fontSize: 14.5, fontWeight: "800", color: "#130D0D" }}>{day.title}</Text>
              <Text style={{ fontFamily: t.mono, fontSize: 11.5, fontWeight: "800", color: "#130D0D" }}>LANE {n}</Text>
            </View>
            <ExerciseList exercises={day.exercises} theme={t} zebra />
          </View>
        );
      case "swimming":
        return (
          <View key={i} style={{ borderWidth: 1, borderColor: t.accent, borderRadius: 14, padding: 4, marginBottom: 14 }}>
            <View style={{ borderWidth: 1, borderColor: t.border, borderRadius: 10, backgroundColor: t.surface, overflow: "hidden" }}>
              <View style={{ padding: 12, borderBottomWidth: 1, borderColor: t.border, flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={{ fontSize: 15, fontWeight: "700", color: t.text }}>{day.title}</Text>
                <Text style={{ fontSize: 11, fontWeight: "700", paddingHorizontal: 9, paddingVertical: 3, borderRadius: 99, backgroundColor: "rgba(34,211,238,0.16)", color: t.accentText }}>50M · {n}</Text>
              </View>
              <ExerciseList exercises={day.exercises} theme={t} />
            </View>
          </View>
        );
      case "cycling":
        return (
          <View key={i} style={{ borderWidth: 1, borderColor: t.border, borderRadius: 8, overflow: "hidden", marginBottom: 14, backgroundColor: t.surface }}>
            <View style={{ backgroundColor: t.surfaceAlt, borderBottomWidth: 2, borderColor: t.accent, padding: 12, flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={{ fontSize: 14.5, fontWeight: "700", color: t.text }}>{day.title}</Text>
              <Text style={{ fontFamily: t.mono, fontSize: 11, fontWeight: "800", color: t.bg, backgroundColor: t.accent, paddingHorizontal: 7, paddingVertical: 2 }}>STAGE {n}</Text>
            </View>
            <ExerciseList exercises={day.exercises} theme={t} />
          </View>
        );
      case "boxing":
        return (
          <View key={i} style={{ flexDirection: "row", borderWidth: 1, borderColor: t.border, backgroundColor: t.surface, marginBottom: 14, overflow: "hidden", borderRadius: 6 }}>
            <View style={{ width: 34, backgroundColor: t.accent, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontFamily: t.mono, fontSize: 12, fontWeight: "800", color: "#120C0D", transform: [{ rotate: "-90deg" }], width: 64, textAlign: "center" }}>RD {n}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ padding: 12, borderBottomWidth: 1, borderColor: t.border, fontSize: 15, fontWeight: "700", color: t.text }}>{day.title}</Text>
              <ExerciseList exercises={day.exercises} theme={t} />
            </View>
          </View>
        );
      case "mma":
        return (
          <View key={i} style={{ backgroundColor: t.surface, borderTopWidth: 3, borderColor: t.accent, borderBottomWidth: 1, borderBottomColor: t.border, marginBottom: 14 }}>
            <View style={{ padding: 12, flexDirection: "row", justifyContent: "space-between", borderBottomWidth: 1, borderColor: t.border }}>
              <Text style={{ fontSize: 15, fontWeight: "700", color: t.text }}>{day.title}</Text>
              <Text style={{ fontFamily: t.mono, fontSize: 11, fontWeight: "700", color: t.accentText }}>CAMP {n}</Text>
            </View>
            <ExerciseList exercises={day.exercises} theme={t} />
          </View>
        );
      case "handball":
        return (
          <View key={i} style={{ borderTopWidth: 2, borderColor: t.accent, paddingTop: 10, marginBottom: 18 }}>
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: 10, marginBottom: 6 }}>
              <Text style={{ fontFamily: font, fontSize: 28, color: t.accentText }}>{n}</Text>
              <Text style={{ fontSize: 16, fontWeight: "700", color: t.text }}>{day.title}</Text>
            </View>
            <ExerciseList exercises={day.exercises} theme={t} />
          </View>
        );
      case "padel":
        return (
          <View key={i} style={{ borderRadius: 16, overflow: "hidden", borderWidth: 1, borderColor: t.border, backgroundColor: t.surface, marginBottom: 14 }}>
            <View style={{ height: 3, backgroundColor: t.secondary }} />
            <View style={{ padding: 12, flexDirection: "row", alignItems: "center", gap: 8, borderBottomWidth: 1, borderColor: t.border }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.accent }} />
              <Text style={{ fontSize: 15, fontWeight: "700", color: t.text }}>{day.title}</Text>
            </View>
            <ExerciseList exercises={day.exercises} theme={t} />
          </View>
        );
      case "squash":
        return (
          <View key={i} style={{ borderTopWidth: 2, borderColor: t.secondary, borderStartWidth: 1, borderEndWidth: 1, borderBottomWidth: 1, borderStartColor: t.border, borderEndColor: t.border, borderBottomColor: t.border, backgroundColor: t.surface, marginBottom: 14 }}>
            <View style={{ padding: 12, borderBottomWidth: 1, borderColor: t.border, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ fontSize: 14.5, fontWeight: "700", color: t.text }}>{day.title}</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: t.accent }} />
                <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: t.accent }} />
                <Text style={{ fontFamily: t.mono, fontSize: 11, color: t.muted }}>{n}</Text>
              </View>
            </View>
            <ExerciseList exercises={day.exercises} theme={t} />
          </View>
        );
    }
  });

  return (
    <View>
      {hero}
      {props.meta}
      <View style={{ paddingHorizontal: 18, paddingTop: 10 }}>{dayBlocks}</View>
    </View>
  );
}

export function SportMeta(props: {
  sportId: SportId;
  summary: string;
  focusLabel: string;
  customizeLabel: string;
  muscles: string[];
  warmup: string;
  onCustomize: () => void;
  disabled?: boolean;
}) {
  const edition = usePrivateEdition();
  const t = editionSportTheme(props.sportId, !!edition);
  return (
    <View style={{ paddingHorizontal: 18, paddingTop: 14, gap: 10 }}>
      <Text style={{ fontSize: 13.5, color: t.muted, lineHeight: 20 }}>{props.summary}</Text>
      <View style={{ backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, borderRadius: 10, padding: 12, gap: 7 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <Text style={{ fontSize: 11, fontWeight: "700", letterSpacing: 0.6, color: t.muted, textTransform: "uppercase" }}>{props.focusLabel}</Text>
          <Pressable onPress={props.onCustomize} disabled={props.disabled} accessibilityRole="button" style={{ minHeight: 48, justifyContent: "center" }}>
            <Text style={{ fontSize: 12, fontWeight: "700", color: t.accentText }}>{props.customizeLabel}</Text>
          </Pressable>
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {props.muscles.map((m) => (
            <Text key={m} style={{ fontSize: 12, fontWeight: "700", paddingHorizontal: 9, paddingVertical: 3, borderRadius: 99, backgroundColor: t.surfaceAlt, borderWidth: 1, borderColor: t.border, color: t.text }}>{m}</Text>
          ))}
        </View>
      </View>
      <Text style={{ fontSize: 12, color: t.muted }}>• {props.warmup}</Text>
    </View>
  );
}
