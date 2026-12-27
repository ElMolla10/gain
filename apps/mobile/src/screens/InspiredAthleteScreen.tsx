import { useNavigation, useRoute } from "@react-navigation/native";
import React, { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useServices } from "../AppContext";
import { Icon } from "../components/Icon";
import { AthletePage } from "../components/inspired/AthletePage";
import { useI18n } from "../i18n";
import { ceilingForName } from "../logic/ceilings";
import { INSPIRED_SPLITS, inspiredName, inspiredToDraft } from "../logic/inspiredSplitCopy";
import { inspiredTheme } from "../logic/inspiredThemes";
import { Notice } from "../ui";

/** One athlete's unique designed page. Add saves a copy and leaves the current split current. */
export function InspiredAthleteScreen() {
  const { programmes, repos } = useServices();
  const { t, lang } = useI18n();
  const insets = useSafeAreaInsets();
  const nav = useNavigation<{ goBack: () => void }>();
  const route = useRoute<{ key: string; name: string; params: { splitId: string } }>();
  const split = INSPIRED_SPLITS.find((s) => s.id === route.params.splitId);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!split) {
    return (
      <View style={{ flex: 1, backgroundColor: "#08101E", paddingTop: insets.top, padding: 16 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("insp.section")} onPress={() => nav.goBack()} style={{ minHeight: 48, justifyContent: "center" }}>
          <Text style={{ color: "#F2F7FF" }}>{t("insp.section")}</Text>
        </Pressable>
      </View>
    );
  }

  const theme = inspiredTheme(split.id);

  async function add() {
    if (busy || !split) return;
    setBusy(true);
    setError(null);
    setSaved(null);
    try {
      const [seedKeys, ceilings, exercises] = await Promise.all([programmes.seedKeyMap(), repos.getRepCeilingDefaults(), programmes.listExercises()]);
      const draft = inspiredToDraft(split, { byKey: seedKeys }, {
        lang,
        ceilingFor: (key) => ceilingForName(exercises.find((e) => e.seedKey === key)?.nameEn ?? key, ceilings),
      });
      await programmes.createProgramme(draft, { activate: false });
      setSaved(t("insp.added", { name: inspiredName(split, lang) }));
    } catch {
      setError(t("insp.error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <View style={{ paddingTop: insets.top, flexDirection: "row", alignItems: "center", minHeight: 52, paddingHorizontal: 10 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("insp.section")} onPress={() => nav.goBack()} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
          <Icon name="chevron" color={theme.text} size={22} back />
        </Pressable>
        <Text style={{ fontFamily: "ElMessiri_Bold", fontSize: 15, fontWeight: "600", color: theme.muted }}>{t("insp.section")}</Text>
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 24, gap: 14 }}>
        {saved ? <View style={{ paddingHorizontal: 16 }}><Notice kind="info">{saved}</Notice></View> : null}
        {error ? <View style={{ paddingHorizontal: 16 }}><Notice kind="error">{error}</Notice></View> : null}
        <AthletePage split={split} />
      </ScrollView>
      <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12 + insets.bottom, backgroundColor: theme.bg }}>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void add()}
          style={{ minHeight: 54, borderRadius: theme.layoutKind === "brutalist-manifesto" ? 0 : 12, backgroundColor: theme.ctaBg, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8, opacity: busy ? 0.6 : 1 }}
        >
          <Icon name="plus" color={theme.ctaInk} size={20} />
          <Text style={{ color: theme.ctaInk, fontSize: 16, fontWeight: "700", fontFamily: theme.layoutKind === "brutalist-manifesto" ? theme.fontMono : undefined, textTransform: theme.layoutKind === "brutalist-manifesto" ? "uppercase" : "none" }}>{t("insp.add")}</Text>
        </Pressable>
      </View>
    </View>
  );
}
