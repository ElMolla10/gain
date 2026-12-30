import React from "react";
import { View } from "react-native";
import { useI18n } from "../../i18n";
import { isolateLtr } from "../../i18n/format";
import { formatDay } from "../../logic/dateText";
import type { SyncInfo } from "../../sync/engine";
import { space, usePalette } from "../../theme";
import { AppText, BigButton, InlineStatus } from "../../ui";

interface CloudSyncCardProps {
  info: SyncInfo | null;
  busy: boolean;
  summaryOnly?: boolean;
  onTurnOn: () => void;
  onSyncNow: () => void;
  onShowDetails: () => void;
}
export function CloudSyncCard({ info, busy, summaryOnly, onTurnOn, onSyncNow, onShowDetails }: CloudSyncCardProps) {
  const { t, lang } = useI18n();
  const p = usePalette();
  if (!info) return <AppText style={{ color: p.muted }}>{t("common.loading")}</AppText>;
  const active = info.status === "on";
  const lastSyncDate = info.lastSyncAt && Number.isFinite(info.lastSyncAt)
    ? `${formatDay(info.lastSyncAt, lang)} ${isolateLtr(new Date(info.lastSyncAt).toTimeString().slice(0, 5))}` : null;
  return (
    <View style={{ gap: space.sm, paddingVertical: space.sm, borderBottomWidth: 1, borderColor: p.border }}>
      <AppText accessibilityRole="header" style={{ fontSize: 20, fontWeight: "700" }}>
        {t(active ? "vault.sync.active" : info.status === "pending" ? "sync.status.pending" : "vault.sync.offline")}
      </AppText>
      {active ? <>
        <AppText style={{ color: p.muted }}>{lastSyncDate ? t("sync.lastAt", { time: lastSyncDate }) : t("sync.never")}</AppText>
        {info.pendingOut > 0 ? <InlineStatus kind="info" text={t("sync.pending", { n: isolateLtr(String(info.pendingOut)) })} /> : null}
        {info.parked.conflict > 0 && !summaryOnly ? <InlineStatus kind="warn" text={t("sync.parkedConflict", { n: info.parked.conflict })} /> : null}
      </> : null}
      {summaryOnly ? null : info.status === "off" ? <BigButton hero label={t("sync.turnOn")} disabled={busy} onPress={onTurnOn} /> : active ? <>
        <BigButton label={t("sync.now")} disabled={busy} variant="secondary" onPress={onSyncNow} />
        <BigButton label={t("sync.details")} disabled={busy} variant="secondary" onPress={onShowDetails} />
      </> : null}
    </View>
  );
}
