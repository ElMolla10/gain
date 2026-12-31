import { usePrivateEdition } from "../../edition/edition";
import { EditionPoster } from "../../edition/EditionPoster";
import React, { useRef, useState } from "react";
import { Image, Share, View, type TextStyle } from "react-native";
import { diagnostics } from "../../diagnostics";
import { useI18n } from "../../i18n";
import { POSTER_H, POSTER_PX, POSTER_W, type PosterCopy } from "../../logic/sharePoster";
import { AppText } from "../../ui";
import prArt from "../../../assets/share-stories/pr.webp";
import recapArt from "../../../assets/share-stories/recap.webp";
import medalArt from "../../../assets/share-stories/medal.webp";

const WHITE = "#FAFAFA"; // a11y-ok: exported artwork has a fixed high-contrast palette, independent of UI theme.
const LIME = "#C8F44A"; // a11y-ok: artwork accent.
const BLACK = "#101010"; // a11y-ok: artwork background.
const storyBorder = "#666666"; // a11y-ok: decorative artwork separator.
const PAD = 22;
// Everything that must stay readable sits within the Story safe area.
export const STORY_SAFE = { top: 98, bottom: 80 } as const;

function StoryText({ children, size, style, latin = false, lines = 1 }: { children: string; size: number; style?: TextStyle; latin?: boolean; lines?: number }) {
  const { lang } = useI18n();
  const arabic = !latin && (lang === "ar" || /[\u0600-\u06ff]/.test(children));
  // a11y-ok: StoryText is a fixed-resolution exported image; the visible preview has an accessible summary.
  return <AppText ltr={latin} allowFontScaling={false} numberOfLines={lines} adjustsFontSizeToFit minimumFontScale={0.5}
    style={{ fontFamily: arabic ? "Cairo_Bold" : "Anton_Regular", fontSize: size, lineHeight: Math.ceil(size * 1.28), color: WHITE, letterSpacing: 0, ...style }}>
    {arabic ? children : children.toLocaleUpperCase("en")}
  </AppText>;
}

function Rule({ centered = false }: { centered?: boolean }) {
  return <View style={{ width: 52, height: 3, backgroundColor: LIME, alignSelf: centered ? "center" : "flex-start" }} />;
}

/** Fixed 360×640 art board, exported at 1080×1920. Only the photographic assets are static;
 * every date, count, title and load is rendered from local verified workout data. */
export function SharePoster({ copy, onArtReady }: { copy: PosterCopy; onArtReady?: () => void }) {
  const { t, lang } = useI18n();
  const edition = usePrivateEdition();
  const h = POSTER_H[copy.kind];
  const caption = (txt: string, center = false) => <StoryText size={14} style={{ textAlign: center ? "center" : "auto", letterSpacing: lang === "ar" ? 0 : 1.1 }} lines={2}>{txt}</StoryText>;
  const picture = (source: number, style: React.ComponentProps<typeof Image>["style"]) =>
    <Image source={source} resizeMode="cover" style={style} onLoad={onArtReady} />;
  const recapRows: [string, string][] = copy.kind === "recap" ? [
    [String(copy.sets), t("workout.stat.sets")],
    [String(copy.exercises), t("recap.exercises")],
    ...(copy.minutes == null ? [] : [[String(copy.minutes), t("story.minutes")] as [string, string]]),
  ] : [];
  if (edition) return <EditionPoster edition={edition} copy={copy} onArtReady={onArtReady} />;
  return <View collapsable={false} style={{ width: POSTER_W, height: h, overflow: "hidden", backgroundColor: BLACK, direction: "ltr" }}>
    {copy.kind === "pr" ? picture(prArt, { position: "absolute", top: 0, start: 0, width: POSTER_W, height: h }) : null}
    <View style={{ position: "absolute", start: PAD, top: STORY_SAFE.top, end: PAD }}>
      <StoryText size={24} latin style={{ letterSpacing: 1 }}>{t("app.name")}</StoryText>
    </View>
    {copy.kind === "pr" ? (
      <View style={{ position: "absolute", start: PAD, end: PAD, top: 145, bottom: 130, justifyContent: "center", gap: 8 }}>
        <StoryText size={26} lines={2}>{copy.exercise}</StoryText>
        {copy.lift ? <>
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
            <StoryText size={copy.lift.weight.length > 4 ? 94 : 130} latin style={{ flexShrink: 1, lineHeight: 150 }}>{copy.lift.weight}</StoryText>
            <StoryText size={42}>{copy.lift.unit}</StoryText>
          </View>
          <StoryText size={58} lines={1}>{copy.lift.reps + " " + t("workout.col.reps")}</StoryText>
          {copy.assisted ? caption(t("story.assistance")) : null}
        </> : <StoryText size={46} lines={3}>{copy.headline}</StoryText>}
        <Rule />
        {caption(t("story.best"))}
        {copy.sub ? caption(copy.sub) : null}
      </View>
    ) : copy.kind === "recap" ? <>
      {picture(recapArt, { position: "absolute", top: 138, start: 0, width: POSTER_W, height: 134 })}
      <View style={{ position: "absolute", top: 280, start: PAD, end: PAD, bottom: 112, gap: 3 }}>
        <StoryText size={42} lines={1}>{copy.title}</StoryText>
        <Rule />
        <StoryText size={13} style={{ color: LIME, letterSpacing: lang === "ar" ? 0 : 1 }}>{t("story.complete")}</StoryText>
        {recapRows.map(([value, label], i) => <View key={label} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 14, borderTopWidth: i ? 0.7 : 0, borderColor: storyBorder }}>
          <StoryText size={38} latin style={{ width: 85 }}>{value}</StoryText>
          <StoryText size={17} style={{ flex: 1 }}>{label}</StoryText>
        </View>)}
      </View>
    </> : <>
      <View style={{ position: "absolute", top: 140, start: PAD, end: PAD, alignItems: "center" }}>
        {caption(t("story.milestone"), true)}
      </View>
      {picture(medalArt, { position: "absolute", top: 168, start: 23, width: 314, height: 314 })}
      <View style={{ position: "absolute", top: 233, start: 88, end: 88, height: 185, justifyContent: "center", alignItems: "center" }}>
        {copy.kind === "plate" ? <>
          <StoryText size={86} latin>{String(copy.milestoneCount ?? copy.days) + (copy.milestoneCount == null && copy.floor ? "+" : "")}</StoryText>
          <StoryText size={24} style={{ textAlign: "center" }} lines={2}>{t("story.days")}</StoryText>
        </> : <StoryText size={36} style={{ textAlign: "center" }} lines={4}>{copy.title}</StoryText>}
      </View>
      <View style={{ position: "absolute", top: 487, start: PAD, end: PAD, gap: 5, alignItems: "center" }}>
        <Rule centered />
        {caption(t("story.consistency"), true)}
        {copy.kind === "medal" && copy.line ? <StoryText size={11} style={{ textAlign: "center" }} lines={2}>{copy.line}</StoryText> : null}
      </View>
    </>}
    <View style={{ position: "absolute", start: PAD, end: PAD, bottom: STORY_SAFE.bottom, flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
      <StoryText size={11} style={{ flexShrink: 1 }}>{copy.date ?? ""}</StoryText>
      <StoryText size={11} style={{ flexShrink: 1 }}>{t("story.tagline")}</StoryText>
    </View>
  </View>;
}

/**
 * Sharing through a poster: mounts the poster offscreen, captures it at 1080 px with react-native-view-shot (loaded only when sharing,
 * as AchievementCard does), opens the share sheet, then releases the file. If the image can't be made, the text share runs instead,
 * so Share always does something. Nothing leaves the device except through the lifter's own share sheet.
 */
export function useSharePoster(): { host: React.ReactNode; share: (copy: PosterCopy, fallbackText: string) => Promise<void> } {
  const { t } = useI18n();
  const [copy, setCopy] = useState<PosterCopy | null>(null);
  const ref = useRef<View>(null);
  const laidOut = useRef<(() => void) | null>(null);
  const artReady = useRef<(() => void) | null>(null);
  const lock = useRef(false);
  const share = async (next: PosterCopy, fallbackText: string) => {
    if (lock.current) return;
    lock.current = true;
    let uri: string | null = null;
    let release: ((u: string) => void) | undefined;
    try {
      // Native modules load only when sharing is requested (as in AchievementCard).
      const Sharing = await import("expo-sharing");
      if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing unavailable");
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("poster artwork/layout timeout")), 5000);
        let layout = false, image = false;
        const check = () => { if (layout && image) { clearTimeout(timer); resolve(); } };
        laidOut.current = () => { layout = true; check(); };
        artReady.current = () => { image = true; check(); };
        setCopy(next);
      });
      // One more frame so the SVG has painted before the capture.
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      const { captureRef, releaseCapture } = await import("react-native-view-shot");
      release = releaseCapture;
      uri = await captureRef(ref, { format: "png", result: "tmpfile", width: POSTER_PX, height: Math.round((POSTER_PX * POSTER_H[next.kind]) / POSTER_W) });
      await Sharing.shareAsync(uri, { mimeType: "image/png", UTI: "public.png", dialogTitle: t("achv.r2.detail.share") });
    } catch (e) {
      diagnostics.record("warn", "share poster", e);
      try {
        await Share.share({ message: fallbackText });
      } catch (e2) {
        diagnostics.record("warn", "share badge", e2);
      }
    } finally {
      if (uri) release?.(uri);
      laidOut.current = null;
      artReady.current = null;
      lock.current = false;
      setCopy(null);
    }
  };
  const host = copy ? (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ position: "absolute", top: 0, start: 0, transform: [{ translateX: -10000 }] }}
    >
      <View
        ref={ref}
        collapsable={false}
        onLayout={() => {
          laidOut.current?.();
          laidOut.current = null;
        }}
      >
        <SharePoster copy={copy} onArtReady={() => { artReady.current?.(); artReady.current = null; }} />
      </View>
    </View>
  ) : null;
  return { host, share };
}
