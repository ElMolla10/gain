import { usePrivateEdition } from "../edition/edition";
import { editionInspiredTheme } from "../edition/subthemes";
import { useNavigation, usePreventRemove, useRoute } from "@react-navigation/native";
import React, { useRef, useState } from "react";
import { Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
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
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const nav = useNavigation<{ goBack: () => void }>();
  const route = useRoute<{ key: string; name: string; params: { splitId: string } }>();
  const split = INSPIRED_SPLITS.find((s) => s.id === route.params.splitId);

  if (!split) {
    return (
      <View style={{ flex: 1, backgroundColor: "#08101E", paddingTop: insets.top, padding: 16 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("insp.section")} onPress={() => nav.goBack()} style={{ minHeight: 48, justifyContent: "center" }}>
          <Text style={{ color: "#F2F7FF" }}>{t("insp.section")}</Text>
        </Pressable>
      </View>
    );
  }

  return <InspiredDetail key={split.id} split={split} />;
}

function InspiredDetail({ split }: { split: (typeof INSPIRED_SPLITS)[number] }) {
  const { programmes, repos } = useServices();
  const { t, lang } = useI18n();
  const insets = useSafeAreaInsets();
  const nav = useNavigation<{ goBack: () => void }>();
  const { width, fontScale } = useWindowDimensions();
  const inline = width < 350 || fontScale >= 1.3;
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const committed = useRef(false);
  usePreventRemove(busy, () => {});
  const edition = usePrivateEdition();
  const theme = editionInspiredTheme(split.id, !!edition);

  async function add() {
    if (lock.current || committed.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    setSaved(null);
    try {
      const [seedKeys, ceilings, exercises] = await Promise.all([programmes.seedKeyMap(), repos.getRepCeilingDefaults(), programmes.listExercises()]);
      if (split.schedule.some(day => day.exercises.some(ex => !seedKeys.has(ex.key)))) {
        setError(t("insp.libraryMissing"));
        return;
      }
      const draft = inspiredToDraft(split, { byKey: seedKeys }, {
        lang,
        ceilingFor: (key) => ceilingForName(exercises.find((e) => e.seedKey === key)?.nameEn ?? key, ceilings),
      });
      await programmes.createProgramme(draft, { activate: false });
      committed.current = true;
      setSaved(t("insp.added", { name: inspiredName(split, lang) }));
    } catch {
      setError(t("insp.error"));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const footer = (
      <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12 + insets.bottom, backgroundColor: theme.bg, gap: 8 }}>
        {saved ? <Notice kind="info">{saved}</Notice> : null}
        {error ? <Notice kind="error">{error}</Notice> : null}
        <Pressable
          accessibilityRole="button"
          disabled={busy || !!saved}
          accessibilityState={{ disabled: busy || !!saved, busy }}
          onPress={() => void add()}
          style={{ minHeight: 54, borderRadius: theme.layoutKind === "brutalist-manifesto" ? 0 : 12, backgroundColor: theme.ctaBg, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8, opacity: busy || saved ? 0.6 : 1, paddingHorizontal: 12, paddingVertical: 10 }}
        >
          <Icon name={saved ? "check" : "plus"} color={theme.ctaInk} size={20} />
          <Text style={{ color: theme.ctaInk, fontSize: 16, fontWeight: "700", flexShrink: 1, textAlign: "center", fontFamily: theme.layoutKind === "brutalist-manifesto" ? theme.fontMono : undefined, textTransform: theme.layoutKind === "brutalist-manifesto" ? "uppercase" : "none" }}>{t(saved ? "common.saved" : busy ? "common.loading" : "insp.add")}</Text>
        </Pressable>
      </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <View style={{ paddingTop: insets.top, flexDirection: "row", alignItems: "center", minHeight: 52, paddingHorizontal: 10 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("insp.section")} disabled={busy} onPress={() => { if (!lock.current) nav.goBack(); }} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
          <Icon name="chevron" color={theme.text} size={22} back />
        </Pressable>
        <Text style={{ fontFamily: "ElMessiri_Bold", fontSize: 15, fontWeight: "600", color: theme.muted }}>{t("insp.section")}</Text>
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 24, gap: 14 }}>
        <AthletePage split={split} />
        {inline ? footer : null}
      </ScrollView>
      {!inline ? footer : null}
    </View>
  );
}
