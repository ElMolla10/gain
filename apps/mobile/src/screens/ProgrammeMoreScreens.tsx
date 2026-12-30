import { useFocusEffect } from "@react-navigation/native";
import React, { useCallback, useState } from "react";
import { useServices } from "../AppContext";
import { ExposureView } from "../components/ExposureView";
import { useI18n } from "../i18n";
import type { ExposureRow } from "../logic/exposure";
import { EmptyState, ErrorState, LoadingState, Screen } from "../ui";

/** Secondary views of the active program, one tap from the Plan tab: weekly exposure per muscle. */
export function ProgrammeExposureScreen() {
  const { programmes } = useServices();
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [rows, setRows] = useState<ExposureRow[] | null>(null);
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      setRows(null); setFailed(false);
      (async () => {
        const a = await programmes.getActive();
        if (!a) return alive && setRows([]);
        const draft = await programmes.loadDraft(a.versionId);
        const exposure = await programmes.exposureOf(draft);
        if (alive) setRows(exposure);
      })().catch(() => alive && setFailed(true));
      return () => {
        alive = false;
      };
    }, [programmes, attempt]),
  );
  if (failed) return <ErrorState title={t("common.error")} retryLabel={t("history.error.retry")} onRetry={() => setAttempt(n => n + 1)} />;
  if (rows === null) return <LoadingState />;
  return (
    <Screen>
      {rows.length ? <ExposureView rows={rows} hideTitle /> : <EmptyState icon="progress" title={t("prog.exposure.empty")} />}
    </Screen>
  );
}
