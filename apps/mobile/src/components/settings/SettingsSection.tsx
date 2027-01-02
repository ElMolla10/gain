import { usePrivateEdition } from "../../edition/edition";
import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { Icon, type IconName } from "../Icon";
import { space, type as ty, usePalette } from "../../theme";
import { AppText } from "../../ui";

export function SettingsSection({ title, note, icon, children }: {
  title: string;
  note: string;
  icon: IconName;
  children: React.ReactNode;
}) {
  const p = usePalette();
  const edition = usePrivateEdition();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ borderBottomWidth: 1, borderColor: p.border, ...(edition ? { backgroundColor: p.card, paddingHorizontal: space.md, borderRadius: 24, borderWidth: 1, marginBottom: space.sm } : {}) }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityHint={note}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((value) => !value)}
        style={({ pressed }) => ({
          flexDirection: "row", alignItems: "center", minHeight: 68, gap: space.md,
          paddingVertical: space.md,
          backgroundColor: pressed ? p.raised : "transparent",
        })}
      >
        <View style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center", ...(edition ? { backgroundColor: p.tint, borderRadius: 18 } : {}) }}>
          <Icon name={icon} color={open ? p.accent : p.muted} size={22} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText style={{ fontSize: ty.section, fontWeight: "600" }}>{title}</AppText>
          <AppText style={{ fontSize: ty.label, color: p.muted }}>{note}</AppText>
        </View>
        <Icon name={open ? "minus" : "plus"} color={p.muted} size={18} />
      </Pressable>
      {open ? (
        <View style={{ paddingBottom: space.sm, borderTopWidth: 1, borderColor: p.border }}>
          {children}
        </View>
      ) : null}
    </View>
  );
}
