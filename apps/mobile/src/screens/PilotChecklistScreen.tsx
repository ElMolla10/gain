import Constants from "expo-constants";
import { ACHIEVEMENT_RULE_VERSION } from "@gain/engine";
import React, { useCallback, useRef, useState } from "react";
import { Share, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useServices } from "../AppContext";
import { telemetry } from "../achievementTelemetry";
import { formatChecklistExport, type ChecklistAnswers } from "../logic/achievementTelemetry";
import { useI18n } from "../i18n";
import { space, usePalette } from "../theme";
import { AppText, BigButton, Chip, Field, InlineStatus, Screen } from "../ui";

/** Pilot checklist: answers stay on this phone until the lifter shares them through the system share sheet. */
export function PilotChecklistScreen() {
  const { history } = useServices();
  const { t } = useI18n();
  const p = usePalette();
  const [answers, setAnswers] = useState<ChecklistAnswers>({
    explainBadge: "",
    nextUp: "",
    feltPenalized: null,
    unexpectedRevoke: null,
    unexpectedNote: "",
  });
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [msg, setMsg] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      const c = telemetry.snapshot().checklist;
      setAnswers({
        explainBadge: c.explainBadge,
        nextUp: c.nextUp,
        feltPenalized: c.feltPenalized,
        unexpectedRevoke: c.unexpectedRevoke,
        unexpectedNote: c.unexpectedNote,
      });
    }, []),
  );

  const patch = (value: Partial<ChecklistAnswers>) => {
    if (lock.current) return;
    setAnswers(cur => ({ ...cur, ...value })); setMsg(null);
  };
  const save = () => {
    telemetry.saveChecklist(answers);
    const actual = telemetry.snapshot().checklist;
    return actual.savedAt !== null && (Object.keys(answers) as (keyof ChecklistAnswers)[]).every(k => actual[k] === answers[k]);
  };

  return (
    <Screen>
      <AppText style={{ color: p.muted }}>{t("pilot.intro")}</AppText>
      <View style={{ gap: space.md, borderTopWidth: 1, borderColor: p.border, paddingTop: space.md }}>
        <Field label={t("pilot.q.explain")} value={answers.explainBadge} onChangeText={(explainBadge) => patch({ explainBadge })} multiline />
        <Field label={t("pilot.q.nextup")} value={answers.nextUp} onChangeText={(nextUp) => patch({ nextUp })} multiline />
        <AppText style={{ fontWeight: "600" }}>{t("pilot.q.penalized")}</AppText>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
          <Chip radio disabled={busy} label={t("pilot.yes")} selected={answers.feltPenalized === true} onPress={() => patch({ feltPenalized: true })} />
          <Chip radio disabled={busy} label={t("pilot.no")} selected={answers.feltPenalized === false} onPress={() => patch({ feltPenalized: false })} />
        </View>
        <AppText style={{ fontWeight: "600" }}>{t("pilot.q.revoke")}</AppText>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
          <Chip radio disabled={busy} label={t("pilot.yes")} selected={answers.unexpectedRevoke === true} onPress={() => patch({ unexpectedRevoke: true })} />
          <Chip radio disabled={busy} label={t("pilot.no")} selected={answers.unexpectedRevoke === false} onPress={() => patch({ unexpectedRevoke: false })} />
        </View>
        <Field label={t("pilot.q.revoke.note")} value={answers.unexpectedNote} onChangeText={(unexpectedNote) => patch({ unexpectedNote })} multiline />
        <BigButton
          label={t("pilot.save")}
          disabled={busy}
          onPress={() => {
            if (lock.current) return;
            setMsg(t(save() ? "pilot.saved" : "pilot.saveFailed"));
          }}
        />
        <BigButton
          label={t("pilot.share")}
          variant="secondary"
          disabled={busy}
          onPress={() => {
            if (lock.current) return;
            lock.current = true; setBusy(true);
            void (async () => {
              setMsg(null);
              try {
                if (!save()) { setMsg(t("pilot.saveFailed")); return; }
                const sessionCount = await history.countSessions();
                const body = formatChecklistExport(
                  telemetry.exportChecklist({
                    appVersion: Constants.expoConfig?.version ?? "?",
                    achievementRuleVersion: ACHIEVEMENT_RULE_VERSION,
                    sessionCount,
                  }),
                );
                await Share.share({ message: body, title: t("pilot.title") });
              } catch (e) {
                setMsg(t("data.shareFailed", { detail: e instanceof Error ? e.message : String(e) }));
              } finally { lock.current = false; setBusy(false); }
            })();
          }}
        />
        <AppText style={{ color: p.muted, fontSize: 13 }}>{t("pilot.share.note")}</AppText>
        {msg ? <InlineStatus kind="info" text={msg} /> : null}
      </View>
    </Screen>
  );
}
