import React, { useRef, useState } from "react";
import { View } from "react-native";
import { useI18n } from "../i18n";
import type { SessionSummary } from "../db/finishRepo";
import type { SessionDetail } from "../db/historyRepo";
import { workoutRecapStats } from "../logic/workoutRecap";
import { POSTER_W, POSTER_H, recapPosterCopy } from "../logic/sharePoster";
import { AppText, BigButton } from "../ui";
import { space } from "../theme";
import { formatDay } from "../logic/dateText";
import { SharePoster, useSharePoster } from "./achievements/SharePoster";

/** A compact preview of the same story image that is shared, without changing the recap screen itself. */
export function AchievementCard({ detail, summary, shareRef }: {
  detail: SessionDetail;
  summary: SessionSummary;
  shareRef?: React.MutableRefObject<(() => Promise<void>) | null>;
}) {
  const { t, lang } = useI18n();
  const poster = useSharePoster();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const stats = workoutRecapStats(detail, summary);
  const copy = recapPosterCopy(detail, summary, lang, t);
  const share = async () => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const text = [
        "GAIN · " + (copy.kind === "recap" ? copy.title : ""),
        formatDay(detail.finishedAt, lang),
        stats.sets + " " + t("workout.stat.sets"),
        stats.exercises + " " + t("recap.exercises"),
        ...(stats.durationMinutes == null ? [] : [stats.durationMinutes + " " + t("workout.dur.m")]),
      ].join("\n");
      await poster.share(copy, text);
    } finally { lock.current = false; setBusy(false); }
  };
  if (shareRef) shareRef.current = summary.totals.counted === 0 ? null : share;
  if (summary.totals.counted === 0) return null;
  const scale = 0.6;
  return <View style={{ gap: space.sm }}>
    <AppText accessibilityRole="header" style={{ fontWeight: "600" }}>{t("progress.cardPreview")}</AppText>
    <View accessible accessibilityLabel={[t("progress.cardPreview"), stats.sets + " " + t("workout.stat.sets"), stats.exercises + " " + t("recap.exercises"), ...(stats.durationMinutes == null ? [] : [stats.durationMinutes + " " + t("story.minutes")])].join(", ")} style={{ alignSelf: "center", width: POSTER_W * scale, height: POSTER_H.recap * scale, overflow: "hidden", borderRadius: 8 }}>
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: "absolute", top: 0, start: 0, transform: [{ scale }], transformOrigin: "top left" }}>
        <SharePoster copy={copy} />
      </View>
    </View>
    <AppText>{t("progress.shareNote")}</AppText>
    {shareRef ? null : <BigButton variant="secondary" icon="export" label={t("story.share.recap")} loading={busy} disabled={busy} onPress={() => void share()} />}
    {poster.host}
  </View>;
}
