import { useRoute } from "@react-navigation/native";
import React, { useEffect, useState } from "react";
import { useServices } from "../AppContext";
import type { StringKey } from "../i18n/strings";
import { useI18n } from "../i18n";
import { describeDecisionSafe, type WhySection } from "../logic/why";
import { EmptyState, ErrorState, LoadingState, Screen } from "../ui";
import { diagnostics } from "../diagnostics";
import { EngineReasoningCard } from "../components/why/EngineReasoningCard";

export function WhyScreen() {
  const { finish } = useServices();
  const { t, lang, unit } = useI18n();
  const targetId = (useRoute().params as { targetId: string }).targetId;
  const [sections, setSections] = useState<WhySection[] | null | "missing" | "failed">(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setSections(null);
    void (async () => {
      const d = await finish.getDecision(targetId);
      if (!d) { if (alive) setSections("missing"); return; }
      const tg = await finish.getTarget(targetId);
      if (!alive) return;
      const reason = tg?.reason ?? d.payload?.proposal?.reason ?? { key: "unknown", params: {} };
      setSections(describeDecisionSafe(d.payload, { ruleVersion: d.ruleVersion, path: d.path, reason }, (k, params) => t(k as StringKey, params), lang, unit));
    })().catch((e) => {
      diagnostics.record("warn", "why load", e);
      if (alive) setSections("failed");
    });
    return () => { alive = false; };
  }, [finish, targetId, t, lang, unit, attempt]);

  if (sections === null) return <LoadingState />;
  if (sections === "failed") return <ErrorState title={t("why.readFailed")} retryLabel={t("data.retry")} onRetry={() => setAttempt(n => n + 1)} />;
  if (sections === "missing") return <EmptyState icon="why" title={t("empty.nothingToExplain")} body={t("why.missing")} />;
  return (
    <Screen>
      <EngineReasoningCard sections={sections} />
    </Screen>
  );
}
