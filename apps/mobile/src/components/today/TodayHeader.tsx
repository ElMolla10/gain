import { usePrivateEdition } from "../../edition/edition";
import { EditionArt } from "../../edition/art";
import React from "react";
import { Pressable, View } from "react-native";
import { useI18n } from "../../i18n";
import { radius, space, type as ty, usePalette } from "../../theme";
import { Icon } from "../Icon";
import { gymDisplayName } from "../../logic/gymDisplayName";
import { AppText, IconButton, QuietAction } from "../../ui";

/**
 * The header: the date (13/18 600 muted), the day name as the screen's ONE title (28/34 600, header role), decorative page dots beside it,
 * then the label ("Suggested today") and Change (hidden with one day).
 */
export function TodayHeader({ date, dayName, label, dayIndex, dayCount, onChange, onStep, pagerName, onSettings, onGyms, onFavorites, activeGymName }: { date: string; dayName: string; label: string; dayIndex: number; dayCount: number; onChange: () => void; /** The day pager for screen readers: increment = next day. */ onStep?: (step: 1 | -1) => void; /** The day name the pager speaks (the title can say "Done for today"). */ pagerName?: string; onSettings?: () => void; onFavorites?: () => void; onGyms?: () => void; activeGymName?: string | null }) {
  const { t } = useI18n();
  const p = usePalette();
  const edition = usePrivateEdition();
  return (
    <View style={{ gap: 2 }}>
      {edition ? <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm, marginBottom: space.sm }}>
        <AppText style={{ flex: 1, fontSize: ty.title, fontWeight: "bold" }}>{t("edition.today", { name: edition.displayName })}</AppText>
        <EditionArt kind="flower" size={72} />
      </View> : null}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", columnGap: space.sm }}>
        <AppText style={{ fontSize: ty.caption, lineHeight: 18, fontWeight: "600", color: p.muted, flexShrink: 1 }}>{date}</AppText>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.xs, flexShrink: 1, minWidth: 0, marginStart: "auto" }}>
          {onGyms ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={activeGymName ? `${t("gyms.title")}: ${gymDisplayName(activeGymName, t("gyms.sampleName"))}` : t("gyms.title")}
              onPress={onGyms}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={({ pressed }) => ({
                minHeight: 44,
                flexShrink: 1,
                minWidth: 0,
                paddingHorizontal: space.sm,
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                borderRadius: radius.pill,
                borderWidth: 1,
                borderColor: p.border,
                backgroundColor: pressed ? p.raised : "transparent",
              })}
            >
              <Icon name="dumbbell" color={p.muted} size={16} />
              <AppText numberOfLines={1} ellipsizeMode="tail" style={{ fontSize: ty.caption, fontWeight: "600", color: p.muted, flexShrink: 1, minWidth: 0 }}>
                {activeGymName ? gymDisplayName(activeGymName, t("gyms.sampleName")) : t("gyms.title")}
              </AppText>
            </Pressable>
          ) : null}
          {onFavorites ? <IconButton icon="star" label={t("fav.title")} onPress={onFavorites} /> : null}
          {onSettings ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("tab.settings")}
              onPress={onSettings}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={({ pressed }) => ({
                flexShrink: 0,
                minWidth: 44,
                minHeight: 44,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: radius.button,
                backgroundColor: pressed ? p.raised : "transparent",
              })}
            >
              <Icon name="settings" color={p.muted} size={20} />
            </Pressable>
          ) : null}
        </View>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm }}>
        <AppText accessibilityRole="header" style={{ fontSize: ty.title, lineHeight: 34, fontWeight: "600", flexShrink: 1 }}>{dayName}</AppText>
        {dayCount > 1 ? (
          <View
            style={{ flexDirection: "row", gap: 4, paddingVertical: space.sm }}
            accessible={!!onStep}
            accessibilityRole="adjustable"
            accessibilityLabel={t("today.pager.a11y", { n: dayIndex + 1, total: dayCount, day: pagerName ?? dayName })}
            accessibilityActions={[{ name: "increment", label: t("today.pager.next") }, { name: "decrement", label: t("today.pager.prev") }]}
            onAccessibilityAction={(e) => onStep?.(e.nativeEvent.actionName === "increment" ? 1 : -1)}
          >
            {Array.from({ length: Math.min(dayCount, 7) }, (_, i) => (
              <View key={i} style={{ width: i === dayIndex ? 16 : 6, height: 6, borderRadius: 3, backgroundColor: i === dayIndex ? p.text : p.edge }} />
            ))}
          </View>
        ) : null}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", columnGap: space.sm }}>
        <AppText accessibilityLiveRegion="polite" style={{ fontSize: ty.caption, fontWeight: "600", color: p.muted, flexShrink: 1 }}>{label}</AppText>
        {dayCount > 1 ? <QuietAction label={t("today.change")} accessibilityLabel={t("today.changeLabel", { day: dayName })} onPress={onChange} /> : null}
      </View>
    </View>
  );
}
