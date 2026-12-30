import { useFocusEffect } from "@react-navigation/native";
import React, { useCallback, useRef, useState } from "react";
import { useServices } from "../AppContext";
import { useI18n } from "../i18n";
import {
  parseMusclePriorities,
  serializeMusclePriorities,
  type MusclePriorities,
  type MuscleRank,
} from "../logic/musclePriority";
import type { LibraryGroup } from "../db/library/types";
import { usePalette } from "../theme";
import { AppText, ErrorState, LoadingState, Notice, Screen } from "../ui";
import { MusclePriorityGrid } from "../components/coach/MusclePriorityGrid";

export function MusclePriorityScreen() {
  const { repos } = useServices();
  const { t } = useI18n();
  const p = usePalette();
  const [priorities, setPriorities] = useState<MusclePriorities>({});

  const [ready, setReady] = useState(false);
  const [readFailed, setReadFailed] = useState(false);
  const [writeFailed, setWriteFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const version = useRef(0);

  const load = useCallback(async () => {
    const request = ++version.current;
    setReady(false);
    setReadFailed(false);
    try {
      const raw = await repos.getSetting("muscle_priorities");
      if (request !== version.current) return;
      setPriorities(parseMusclePriorities(raw));
      setReady(true);
    } catch {
      if (request === version.current) setReadFailed(true);
    }
  }, [repos]);

  useFocusEffect(useCallback(() => {
    void load();
    return () => { version.current++; };
  }, [load]));

  async function setRank(group: LibraryGroup, rank: MuscleRank) {
    if (!ready || lock.current) return;
    lock.current = true;
    setSaving(true);
    setWriteFailed(false);
    const next = { ...priorities, [group]: rank };
    try {
      await repos.setSetting("muscle_priorities", serializeMusclePriorities(next));
      // Invalidate an older focus read that may have observed the pre-write value.
      version.current++;
      setPriorities(next);
      setReady(true);
      setReadFailed(false);
    } catch {
      setWriteFailed(true);
      // Read the actual saved value in case the storage operation partially succeeded.
      await load();
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  if (readFailed) return <ErrorState title={t("coach.priority.readFailed")} retryLabel={t("data.retry")} onRetry={() => void load()} />;
  if (!ready) return <LoadingState />;

  return (
    <Screen>
      <AppText style={{ color: p.muted }}>{t("coach.priority.note")}</AppText>
      {writeFailed ? <Notice kind="error">{t("coach.priority.writeFailed")}</Notice> : null}
      {saving ? <AppText accessibilityLiveRegion="polite" style={{ color: p.muted }}>{t("common.loading")}</AppText> : null}
      <MusclePriorityGrid priorities={priorities} disabled={saving} onSetRank={setRank} />
    </Screen>
  );
}
