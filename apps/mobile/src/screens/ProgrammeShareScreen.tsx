import { File } from "expo-file-system";
import { useFocusEffect } from "@react-navigation/native";
import React, { useCallback, useRef, useState } from "react";
import { Share, View } from "react-native";
import { useServices } from "../AppContext";
import { useI18n } from "../i18n";
import { draftFromShare, exportProgrammeShare, formatProgrammeShareText, parseProgrammeShare, programmeShareSummary, shareExerciseMeta, type ProgrammeSharePayload } from "../logic/programmeShare";
import { space, usePalette } from "../theme";
import { AppText, BigButton, Field, InlineStatus, Notice, Screen, SectionTitle } from "../ui";

export function ProgrammeShareScreen() {
  const { programmes } = useServices();
  const { t } = useI18n();
  const p = usePalette();
  const [json, setJson] = useState<string | null>(null);
  const [exportFailed, setExportFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [incoming, setIncoming] = useState("");
  const [preview, setPreview] = useState<ProgrammeSharePayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const committed = useRef<ProgrammeSharePayload | null>(null);
  const currentPreview = useRef<ProgrammeSharePayload | null>(null);

  useFocusEffect(useCallback(() => {
    let live = true;
    setJson(null);
    setExportFailed(false);
    void (async () => {
      const active = await programmes.getActive();
      if (!active) { if (live) setJson(""); return; }
      const [draft, lib] = await Promise.all([programmes.loadDraft(active.versionId), programmes.listExercises()]);
      const value = JSON.stringify(exportProgrammeShare(draft, new Map(lib.map(e => [e.id, e]))), null, 2);
      if (live) setJson(value);
    })().catch(() => { if (live) setExportFailed(true); });
    return () => { live = false; };
  }, [programmes, attempt]));

  const changeInput = (value: string) => {
    if (lock.current) return;
    setIncoming(value);
    currentPreview.current = null;
    setPreview(null);
    setError(null);
    setDone(false);
  };
  const show = (value: string) => {
    setError(null);
    setDone(false);
    try { const parsed = parseProgrammeShare(value); currentPreview.current = parsed; setPreview(parsed); }
    catch { currentPreview.current = null; setPreview(null); setError(t("prog.share.invalid")); }
  };
  async function run(job: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    try { await job(); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { lock.current = false; setBusy(false); }
  }
  const pick = () => run(async () => {
    const picked = await File.pickFileAsync({ mimeTypes: ["application/json", "text/plain", "*/*"] });
    if (picked.canceled) return;
    const value = await picked.result.text();
    setIncoming(value);
    show(value);
  });
  const share = (asText: boolean) => run(async () => {
    if (!json) return;
    await Share.share({ message: asText ? formatProgrammeShareText(parseProgrammeShare(json)) : json });
  });
  const add = () => run(async () => {
    if (!preview || done || currentPreview.current !== preview || committed.current === preview) return;
    const lib = await programmes.listExercises();
    const byName = new Map(lib.map(e => [`${e.nameEn.toLowerCase()}|${e.equipment}|${e.setup}`, e.id]));
    const idOf = new Map<string, string>();
    for (const d of preview.days) {
      for (const e of d.exercises) {
        const key = `${e.name.toLowerCase()}|${e.equipment}|${e.setup}`;
        if (!idOf.has(key)) idOf.set(key, byName.get(key) ?? await programmes.createExercise(shareExerciseMeta(e)));
      }
    }
    const draft = draftFromShare(preview);
    draft.days = draft.days.map((day, i) => ({
      ...day,
      exercises: day.exercises.map((ex, j) => {
        const src = preview.days[i]!.exercises[j]!;
        return { ...ex, exerciseId: idOf.get(`${src.name.toLowerCase()}|${src.equipment}|${src.setup}`)! };
      }),
    }));
    await programmes.createProgramme(draft, { activate: false });
    committed.current = preview;
    currentPreview.current = null;
    setDone(true);
    setPreview(null);
    setIncoming("");
  });
  const summary = preview ? programmeShareSummary(preview) : null;

  return (
    <Screen>

      {exportFailed ? <Notice kind="error" actionLabel={t("history.error.retry")} onAction={() => { if (!lock.current) setAttempt(n => n + 1); }}>{t("common.error")}</Notice>
        : json === null ? <AppText style={{ color: p.muted }}>{t("common.loading")}</AppText>
        : json ? <>
          <BigButton label={t("prog.share.send")} disabled={busy} onPress={() => void share(false)} />
          <BigButton variant="secondary" label={t("prog.share.text")} disabled={busy} onPress={() => void share(true)} />
        </> : <AppText style={{ color: p.muted }}>{t("prog.share.noActive")}</AppText>}
      <View style={{ borderTopWidth: 1, borderColor: p.border, paddingTop: space.md, gap: space.sm }}>
        <SectionTitle>{t("prog.share.receive")}</SectionTitle>
        <Field label={t("prog.share.paste")} value={incoming} onChangeText={changeInput} multiline />
        <BigButton variant="secondary" label={t("prog.share.preview")} disabled={busy || !incoming.trim()} onPress={() => { if (!lock.current) show(incoming); }} />
        <BigButton variant="secondary" label={t("prog.share.file")} disabled={busy} onPress={() => void pick()} />
      </View>
      {summary && preview ? (
        <View style={{ borderTopWidth: 1, borderColor: p.border, paddingTop: space.md, gap: space.sm }}>
          <SectionTitle>{t("prog.share.previewTitle", { days: summary.days, n: summary.exercises })}</SectionTitle>
          {summary.lines.map((line, i) => (
            <AppText key={i} style={{ color: i === 0 ? p.text : p.muted, fontWeight: i === 0 ? "600" : "400" }}>{line}</AppText>
          ))}
          <AppText style={{ color: p.muted }}>{t("prog.share.copyNote")}</AppText>
          <BigButton label={t("prog.share.add")} disabled={busy} loading={busy} onPress={() => void add()} />
        </View>
      ) : null}
      {error ? <Notice kind="error">{error}</Notice> : null}
      {done ? <InlineStatus kind="success" text={t("prog.share.added")} /> : null}
    </Screen>
  );
}
