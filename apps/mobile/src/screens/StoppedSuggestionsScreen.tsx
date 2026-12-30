import { useFocusEffect } from "@react-navigation/native";
import React, { useCallback, useRef, useState } from "react";
import { useServices } from "../AppContext";
import type { StoppedSuggestion } from "../db/rejectionRepo";
import { useI18n } from "../i18n";
import type { StringKey } from "../i18n/strings";
import { usePalette } from "../theme";
import { AppText, BigButton, EmptyState, ErrorState, LoadingState, Notice, Screen } from "../ui";
import { StoppedSuggestionCard10x } from "../components/why/StoppedSuggestionCard10x";

/** "Things I've stopped suggesting": every jump the lifter declined, how many times, and a way to bring it back (with undo). */
export function StoppedSuggestionsScreen() {
  const { rejections } = useServices();
  const { t } = useI18n();
  const p = usePalette();
  const [items, setItems] = useState<StoppedSuggestion[] | null>(null);
  const [last, setLast] = useState<{ id: string; msg: StringKey } | null>(null);

  const [reading, setReading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [writeFailed, setWriteFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const version = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++version.current;
    setFailed(false);
    setReading(true);
    try {
      const rows = await rejections.list();
      if (request === version.current) setItems(rows);
    } catch {
      if (request === version.current) setFailed(true);
    } finally {
      if (request === version.current) setReading(false);
    }
  }, [rejections]);

  useFocusEffect(useCallback(() => {
    void refresh();
    return () => { version.current++; };
  }, [refresh]));

  async function change(id: string, undo: boolean) {
    if (lock.current || reading || failed) return;
    lock.current = true;
    setBusy(true);
    setWriteFailed(false);
    try {
      if (undo) {
        const ok = await rejections.undoBringBack(id);
        setLast({ id, msg: ok ? "stop.undone" : "stop.undoFailed" });
      } else {
        await rejections.bringBack(id);
        setLast({ id, msg: "stop.restored" });
      }
      await refresh();
    } catch {
      setWriteFailed(true);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  if (failed) return <ErrorState title={t("stop.readFailed")} retryLabel={t("data.retry")} onRetry={() => void refresh()} />;
  if (!items || (reading && !busy)) return <LoadingState />;
  return (
    <Screen>
      <AppText style={{ color: p.muted }}>{t("stop.intro")}</AppText>
      {writeFailed ? <Notice kind="error">{t("stop.saveFailed")}</Notice> : null}
      {last ? <Notice kind={last.msg === "stop.undoFailed" ? "warn" : "info"}>{t(last.msg)}</Notice> : null}
      {last?.msg === "stop.restored" ? <BigButton label={t("stop.undo")} variant="secondary" disabled={busy} onPress={() => void change(last.id, true)} /> : null}
      {items.length === 0 ? <EmptyState icon="settings" title={t("empty.noDeclined")} body={t("stop.empty")} /> : null}
      {items.map(it => <StoppedSuggestionCard10x key={it.id} item={it} disabled={busy} onBringBack={() => change(it.id, false)} />)}
    </Screen>
  );
}
