import { useFocusEffect } from "@react-navigation/native";
import React, { useCallback, useState } from "react";
import { useServices } from "../AppContext";
import { ExposureView } from "../components/ExposureView";
import { useI18n } from "../i18n";
import type { ExposureRow } from "../logic/exposure";
import { LoadingState, Screen } from "../ui";

/** Secondary views of the active program, one tap from the Plan tab: weekly exposure per muscle. */
export function ProgrammeExposureScreen() {
  const { programmes } = useServices();
  const { t } = useI18n();
  const [rows, setRows] = useState<ExposureRow[] | null>(null);
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      (async () => {
        const a = await programmes.getActive();
        if (!a) return alive && setRows([]);
        const draft = await programmes.loadDraft(a.versionId);
        const exposure = await programmes.exposureOf(draft);
        if (alive) setRows(exposure);
      })().catch(() => alive && setRows([]));
      return () => {
        alive = false;
      };
    }, [programmes]),
  );
  if (rows === null) return <LoadingState />;
  return (
    <Screen>
      <ExposureView rows={rows} />
    </Screen>
  );
}
