import { useFocusEffect } from "@react-navigation/native";
import { findSpec } from "@gain/engine";
import React, { useCallback, useState } from "react";
import { useServices } from "../AppContext";
import { useI18n } from "../i18n";
import { EmptyState, ErrorState, LoadingState, Screen } from "../ui";
import { BarbellPlateStudio } from "../components/BarbellPlateStudio";

export function PlateCalcScreen() {
  const { repos } = useServices();
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [spec, setSpec] = useState<ReturnType<typeof findSpec> | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      setFailed(false); setSpec(undefined);
      void (async () => {
        const id = await repos.getActiveGymId();
        const gym = id ? await repos.loadGymFingerprint(id) : null;
        if (live) setSpec(gym ? findSpec(gym, "barbell") : null);
      })().catch(() => { if (live) setFailed(true); });
      return () => { live = false; };
    }, [repos, attempt]),
  );

  if (failed) return <ErrorState title={t("common.error")} retryLabel={t("history.error.retry")} onRetry={() => setAttempt(n => n + 1)} />;
  if (spec === undefined) return <LoadingState />;

  return (
    <Screen>
      {spec ? (
        <BarbellPlateStudio key={JSON.stringify(spec)} spec={spec} />
      ) : (
        <EmptyState icon="progress" title={t("plates.none")} />
      )}
    </Screen>
  );
}
