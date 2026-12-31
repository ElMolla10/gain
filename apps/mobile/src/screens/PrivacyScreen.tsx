import { useFocusEffect, useNavigation } from "@react-navigation/native";
import React, { useCallback, useState } from "react";
import { useDeveloperMode } from "../DeveloperMode";
import { telemetry } from "../achievementTelemetry";
import { diagnostics } from "../diagnostics";
import { Alert, Platform, View } from "react-native";
import { buildFlags } from "../buildConfig";
import { useI18n } from "../i18n";
import { hasSelfUpdater } from "../logic/buildFlags";
import { osTextKey } from "../logic/platform";
import { space, usePalette } from "../theme";
import { AppText, BigButton, InlineStatus, Notice, Screen } from "../ui";
import { PrivacyPledgeCard } from "../components/privacy/PrivacyPledgeCard";

/** Privacy and safety page (DRAFT, not legally reviewed). The text is in strings.privacy.ts and docs/PRIVACY-POLICY-DRAFT.md. */
export function PrivacyScreen() {
  const { t } = useI18n();
  const { enabled: developerMode } = useDeveloperMode();
  const [crashLog, setCrashLog] = useState(() => diagnostics.isEnabled());
  const [notesOn, setNotesOn] = useState(() => telemetry.isOptedIn());
  const [cleared, setCleared] = useState(false);
  useFocusEffect(useCallback(() => {
    setCrashLog(diagnostics.isEnabled());
    setNotesOn(telemetry.isOptedIn());
  }, []));
  const p = usePalette();
  const nav = useNavigation<{ navigate: (n: "Data" | "Diagnostics") => void }>();
  const block = (title: Parameters<typeof t>[0], lines: Parameters<typeof t>[0][]) => (
    <View style={{ borderTopWidth: 1, borderColor: p.border, paddingTop: space.md, gap: space.sm }}>
      <AppText style={{ fontWeight: "600", fontSize: 20 }} accessibilityRole="header">{t(title)}</AppText>
      {lines.map((k) => (
        <AppText key={k}>{t(k)}</AppText>
      ))}
    </View>
  );
  return (
    <Screen>
      <PrivacyPledgeCard
        crashLog={crashLog}
        notesOn={notesOn}
        onToggleCrashLog={(v) => { diagnostics.setEnabled(v); setCrashLog(diagnostics.isEnabled()); }}
        onToggleNotesOn={(v) => { telemetry.setOptedIn(v); setNotesOn(telemetry.isOptedIn()); }}
        onOpenData={() => nav.navigate("Data")}
        onOpenDiagnostics={developerMode ? () => nav.navigate("Diagnostics") : undefined}
      />
      <Notice kind="warn">{t("privacy.draft")}</Notice>
      {block("privacy.local.title", ["privacy.local.body", "privacy.ai.body"])}
      {block("privacy.leaves.title", ["privacy.leaves.edition", ...(hasSelfUpdater(buildFlags, Platform.OS) ? (["privacy.leaves.update"] as const) : []), buildFlags.emailSignIn ? "privacy.leaves.sync" : "privacy.leaves.syncNoEmail", "privacy.leaves.link", osTextKey("privacy.leaves.share", Platform.OS), osTextKey("privacy.leaves.backup", Platform.OS)])}
      {developerMode ? <View style={{ borderTopWidth: 1, borderColor: p.border, paddingTop: space.md, gap: space.sm }}>
        <AppText style={{ fontWeight: "600", fontSize: 20 }} accessibilityRole="header">{t("privacy.crash.title")}</AppText>
        <AppText>{t("privacy.crash.body")}</AppText>
        <BigButton variant="danger" label={t("diag.clear")} onPress={() => Alert.alert(t("diag.clear"), t("diag.clearConfirm"), [{ text: t("sync.offDelete.cancel"), style: "cancel" }, { text: t("diag.clear"), style: "destructive", onPress: () => { diagnostics.clear(); setCleared(diagnostics.entries().length === 0); } }])} />
        {cleared ? <InlineStatus kind="success" text={t("diag.cleared")} /> : null}
      </View> : null}
      {developerMode ? <View style={{ borderTopWidth: 1, borderColor: p.border, paddingTop: space.md, gap: space.sm }}>
        <AppText style={{ fontWeight: "600", fontSize: 20 }} accessibilityRole="header">{t("privacy.telemetry.title")}</AppText>
        <AppText>{t("privacy.telemetry.body")}</AppText>
      </View> : null}
      {block("privacy.control.title", [osTextKey("privacy.control.body", Platform.OS)])}
      {block("privacy.health.title", ["privacy.health.body", "privacy.age"])}
      <AppText style={{ color: p.muted }}>{t("privacy.contact")}</AppText>
    </Screen>
  );
}
