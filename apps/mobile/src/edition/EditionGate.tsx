import React, { useRef, useState } from "react";
import { ScrollView, TextInput, View, Keyboard, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { randomUUID } from "expo-crypto";
import { arabicFirstName } from "@gain/sync";
import { useI18n } from "../i18n";
import { familyFor } from "../fonts";
import { editionPalette as p } from "../palettes";
import { AppText } from "../ui";
import { Pressable, ActivityIndicator } from "react-native";
import { createEditionStore } from "./secureStore";
import { createFetchTransport } from "../sync/transport";
import { claimEdition, markEditionWelcomed, skipEdition, type EditionState } from "./state";

import { EditionArt } from "./art";

export function EditionGate({ state, onState }: { state: EditionState; onState: (s: EditionState) => void }) {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"invalid" | "network" | null>(null);
  const lock = useRef(false);
  const active = state.kind === "active";
  const store = createEditionStore();
  const artSize = Math.min(width - 80, Math.max(120, height * 0.29), 270);
  async function run(action: "claim" | "skip" | "welcome") {
    if (lock.current) return;
    if (action === "claim" && !arabicFirstName(name)) { setError("invalid"); return; }
    lock.current = true;
    setBusy(true);
    setError(null);
    Keyboard.dismiss();
    try {
      const next = action === "claim" ? await claimEdition(store, createFetchTransport(undefined, fetch, 8000), () => (randomUUID() + randomUUID()).replace(/-/g, ""), name)
        : action === "welcome" && state.kind === "active" ? await markEditionWelcomed(store, state)
        : await skipEdition(store);
      onState(next);
    } catch {
      // A SecureStore outage must never lock someone out of standard GAIN.
      if (action === "skip") onState({ kind: "standard" });
      else setError("network");
    } finally { lock.current = false; setBusy(false); }
  }
  const button = (label: string, action: "claim" | "skip" | "welcome", primary: boolean) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: busy, busy }} disabled={busy} onPress={() => void run(action)}
      style={({ pressed }) => ({ minHeight: 54, padding: 14, borderRadius: 18, backgroundColor: primary ? pressed ? p.fillPressed : p.fill : p.bg, borderWidth: 1, borderColor: primary ? p.fillEdge : p.border, alignItems: "center", justifyContent: "center" })}>
      {busy && primary ? <ActivityIndicator color={p.onFill} /> : <AppText style={{ color: p.text, fontSize: 20, fontWeight: "700", textAlign: "center" }}>{label}</AppText>}
    </Pressable>
  );
  return <View style={{ flex: 1, backgroundColor: p.bg, paddingTop: insets.top, paddingBottom: insets.bottom }}>
    <StatusBar style="dark" />
    <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ flexGrow: 1, padding: 24, gap: 18, justifyContent: "space-between" }}>
      <View style={{ alignItems: "center", gap: 4 }}>
        <AppText ltr style={{ color: p.text, fontSize: 36, fontWeight: "bold", letterSpacing: 6 }}>{t("app.name")}</AppText>
        {active ? <AppText style={{ color: p.accent, fontSize: 17 }}>{t("edition.label", { name: state.edition.displayName })}</AppText> : null}
      </View>
      <View style={{ alignItems: "center", gap: 16 }}>
        <EditionArt kind={active ? "welcome" : "flower"} size={artSize} />
        {active ? (
          <AppText accessibilityRole="header" style={{ color: p.text, fontSize: 28, fontWeight: "700", textAlign: "center", writingDirection: "rtl", lineHeight: 44 }}>{state.edition.welcome}</AppText>
        ) : <>
          <AppText accessibilityRole="header" style={{ color: p.text, fontSize: 28, fontWeight: "700", textAlign: "center" }}>{t("edition.name.title")}</AppText>
          <AppText style={{ color: p.text, fontSize: 20, fontWeight: "700", textAlign: "center", writingDirection: "rtl" }}>{t("edition.name.arabic")}</AppText>
          <AppText style={{ color: p.muted, textAlign: "center" }}>{t("edition.name.help")}</AppText>
        </>}
      </View>
      {!active ? <View style={{ borderRadius: 18, borderWidth: 1, borderColor: p.edge, padding: 16, gap: 4 }}>
        <AppText style={{ color: p.text, fontWeight: "600", writingDirection: "rtl" }}>{t("edition.name.field")}</AppText>
        <TextInput accessibilityLabel={t("edition.name.field")} value={name} onChangeText={v => { setName(v); setError(null); }}
          placeholder={t("edition.name.placeholder")} placeholderTextColor={p.muted} autoCorrect={false} autoCapitalize="none" maxLength={64}
          editable={!busy} returnKeyType="go" onSubmitEditing={() => void run("claim")}
          style={{ minHeight: 48, color: p.text, fontSize: 20, fontFamily: familyFor({ arabic: true, weight: "600" }), writingDirection: "rtl", textAlign: "right" /* a11y-ok: explicit Arabic input */ }} />
      </View> : null}
      {error ? <AppText accessibilityLiveRegion="polite" style={{ color: p.danger }}>{t(error === "invalid" ? "edition.name.error" : "edition.name.network")}</AppText> : null}
      <View style={{ gap: 8 }}>
        {button(t(active ? "edition.begin" : "edition.name.submit"), active ? "welcome" : "claim", true)}
        {!active ? <>{button(t("edition.name.skip"), "skip", false)}<AppText style={{ color: p.muted, fontSize: 13, textAlign: "center" }}>{t("edition.name.privacy")}</AppText></> : null}
      </View>
    </ScrollView>
  </View>;
}
