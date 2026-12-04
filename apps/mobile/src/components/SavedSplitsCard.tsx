import React from "react";
import { Pressable, View } from "react-native";
import { useI18n } from "../i18n";
import { countKey } from "../logic/achievementCopy";
import { radius, space, type as ty, usePalette } from "../theme";
import { AppText } from "../ui";
import { Icon } from "./Icon";

/**
 * The way into Saved splits, drawn as one full-width card under the current split's days (Plan tab). Same surface, edge and radius as
 * the day cards: an accent icon tile at the start edge, the title and a line saying what is inside, and a chevron at the end edge
 * (mirrored in right-to-left). The whole card is one 56 dp+ touch target and one screen-reader stop.
 */
export function SavedSplitsCard({ count, onPress }: { count: number | null; onPress: () => void }) {
  const { t, lang } = useI18n();
  const p = usePalette();
  const title = t("prog.switch.entry");
  const sub = count && count > 0 ? t(countKey(count, lang, "prog.switch.entry.sub.one", "prog.switch.entry.sub.few"), { n: count }) : t("prog.switch.entry.sub.none");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${sub}`}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 72,
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        padding: space.lg,
        borderRadius: radius.card,
        borderWidth: 1,
        borderColor: p.border,
        backgroundColor: pressed ? p.raised : p.card,
      })}
    >
      <View style={{ width: 44, height: 44, borderRadius: radius.button, alignItems: "center", justifyContent: "center", backgroundColor: p.tint }}>
        <Icon name="layers" color={p.accent} size={24} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText style={{ fontSize: ty.section, fontWeight: "600" }}>{title}</AppText>
        <AppText style={{ color: p.muted, fontSize: ty.label }}>{sub}</AppText>
      </View>
      <Icon name="chevron" color={p.muted} size={20} mirror />
    </Pressable>
  );
}
