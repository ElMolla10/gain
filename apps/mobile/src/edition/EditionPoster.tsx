import React from "react";
import { Image, View, type TextStyle } from "react-native";
import { type PrivateEdition } from "@gain/sync";
import { useI18n } from "../i18n";
import { POSTER_H, POSTER_W, type PosterCopy } from "../logic/sharePoster";
import { editionPalette as p } from "../palettes";
import { AppText } from "../ui";
import { editionArt } from "./art";

const PAD = 24;
const INK = p.text;
function PosterText({ children, size, lines = 1, style }: { children: string; size: number; lines?: number; style?: TextStyle }) {
  const { lang } = useI18n();
  const ar = lang === "ar" || /[\u0600-\u06FF]/.test(children);
  // a11y-ok: PosterText is a fixed-resolution exported image; share flow has an accessible summary.
  return <AppText allowFontScaling={false} numberOfLines={lines} adjustsFontSizeToFit minimumFontScale={0.5}
    style={{ color: INK, fontFamily: ar ? "Cairo_Bold" : "Anton_Regular", fontSize: size, lineHeight: Math.ceil(size * 1.25), ...style }}>{ar ? children : children.toLocaleUpperCase("en")}</AppText>;
}

/** Data is identical to the public poster. Layouts differ visually; all key text stays inside the Story safe area. */
export function EditionPoster({ copy, edition, onArtReady }: { copy: PosterCopy; edition: PrivateEdition; onArtReady?: () => void }) {
  const { t } = useI18n();
  const h = POSTER_H[copy.kind];
  const picture = (source: number, style: React.ComponentProps<typeof Image>["style"]) => (
    <Image source={source} onLoad={onArtReady} resizeMode="cover" style={style} />
  );
  const rule = <View style={{ width: 58, height: 4, borderRadius: 2, backgroundColor: p.fill }} />;
  return <View collapsable={false} style={{ width: POSTER_W, height: h, overflow: "hidden", backgroundColor: p.bg, direction: "ltr" }}>
    <View style={{ position: "absolute", start: PAD, top: 98, end: PAD }}>
      <PosterText size={24} style={{ letterSpacing: 2 }}>{t("app.name")}</PosterText>
      <PosterText size={13} style={{ color: p.accent }}>{t("edition.label", { name: edition.displayName })}</PosterText>
    </View>
    {copy.kind === "pr" ? <>
      {picture(editionArt.flower, { position: "absolute", end: -75, top: 158, width: 240, height: 330 })}
      <View style={{ position: "absolute", start: PAD, end: 72, top: 170, bottom: 112, justifyContent: "center", gap: 8 }}>
        <PosterText size={26} lines={2}>{copy.exercise}</PosterText>
        {copy.lift ? <>
          <View style={{ backgroundColor: p.fill, borderRadius: 7, alignSelf: "flex-start", paddingHorizontal: 6, maxWidth: "100%" }}>
            <PosterText size={84}>{copy.lift.weight + " " + copy.lift.unit}</PosterText>
          </View>
          <PosterText size={51}>{copy.lift.reps + " " + t("workout.col.reps")}</PosterText>
        </> : <PosterText size={42} lines={3}>{copy.headline}</PosterText>}
        {rule}
        <PosterText size={17}>{t("story.best")}</PosterText>
        {copy.assisted ? <PosterText size={12}>{t("story.assistance")}</PosterText> : null}
        {copy.sub ? <PosterText size={12} lines={2}>{copy.sub}</PosterText> : null}
      </View>
    </> : copy.kind === "recap" ? <>
      {picture(editionArt.recap, { position: "absolute", top: 151, start: 0, width: POSTER_W, height: 138 })}
      <View style={{ position: "absolute", top: 295, start: PAD, end: PAD, bottom: 114, gap: 5 }}>
        <PosterText size={38} lines={2}>{copy.title}</PosterText>
        {rule}
        {[[String(copy.sets), t("workout.stat.sets")], [String(copy.exercises), t("recap.exercises")], ...(copy.minutes == null ? [] : [[String(copy.minutes), t("story.minutes")]])].map(([val, label]) =>
          <View key={label} style={{ flexDirection: "row", alignItems: "center", gap: 12, flex: 1, borderBottomWidth: 1, borderColor: p.border }}>
            <PosterText size={30} style={{ width: 70 }}>{val ?? ""}</PosterText><PosterText size={18} style={{ flex: 1 }}>{label ?? ""}</PosterText>
          </View>)}
        <PosterText size={13} style={{ color: p.accent }}>{t("story.complete")}</PosterText>
      </View>
    </> : <>
      <View style={{ position: "absolute", top: 151, start: PAD, end: PAD, alignItems: "center" }}><PosterText size={27}>{t("story.milestone")}</PosterText></View>
      {picture(editionArt.medal, { position: "absolute", top: 192, start: 24, width: 312, height: 312 })}
      <View style={{ position: "absolute", top: 251, start: 91, end: 91, height: 150, justifyContent: "center", alignItems: "center" }}>
        {copy.kind === "plate" ? <><PosterText size={78}>{String(copy.milestoneCount ?? copy.days) + (copy.milestoneCount == null && copy.floor ? "+" : "")}</PosterText><PosterText size={20}>{t("story.days")}</PosterText></>
        : <PosterText size={28} lines={4} style={{ textAlign: "center" }}>{copy.title}</PosterText>}
      </View>
      <View style={{ position: "absolute", top: 505, start: PAD, end: PAD, alignItems: "center" }}><PosterText size={16}>{t("edition.growth")}</PosterText></View>
    </>}
    <View style={{ position: "absolute", start: PAD, end: PAD, bottom: 80, flexDirection: "row", justifyContent: "space-between", gap: 6 }}>
      <PosterText size={11} style={{ flexShrink: 1 }}>{copy.date ?? ""}</PosterText>
      <PosterText size={11} style={{ flexShrink: 1 }}>{t("story.tagline")}</PosterText>
    </View>
  </View>;
}
