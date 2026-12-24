import { useFocusEffect, useNavigation } from "@react-navigation/native";
import React, { useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import { Icon } from "../components/Icon";
import { useServices } from "../AppContext";
import { DraftInvalid, SessionInProgress, type ProgrammeInfo } from "../db/programmeRepo";
import { useI18n } from "../i18n";
import { ceilingForName } from "../logic/ceilings";
import { GYM_EQUIPMENT } from "../logic/gymInput";
import { markGoalLift } from "../logic/onboarding";
import { activeTemplates } from "../buildConfig";
import { TemplateBrowser } from "../components/TemplateBrowser";
import { InspiredSplitsList } from "../components/InspiredSplitsList";
import { INSPIRED_SPLITS, inspiredName, inspiredToDraft, type InspiredSplit } from "../logic/inspiredSplitCopy";
import { instantiateTemplate, type Template } from "../logic/templates";
import { space, type as ty, usePalette } from "../theme";
import { AppText, ArDraftNote, BigButton, Card, QuietAction, LoadingState, Notice, Screen, SectionTitle } from "../ui";

/**
 * Choose a different program: switch back to one of your own (all its versions and history stay) or start a template as a NEW program.
 * Nothing is deleted or overwritten: the program you leave is still in this list.
 */
export function ProgrammeSwitchScreen() {
  const { programmes, repos, onboarding } = useServices();
  const { t, lang } = useI18n();
  const p = usePalette();
  const nav = useNavigation<{ goBack: () => void; navigate: (n: "ProgrammeEdit" | "ProgramGenerate", params?: { programmeId?: string; saveToLibrary?: boolean }) => void }>();
  const [list, setList] = useState<ProgrammeInfo[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [expanded, setExpanded] = useState<string | null>(null);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [inspiredOpen, setInspiredOpen] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const refresh = useCallback(() => {
    let alive = true;
    programmes.listProgrammes().then((rows) => {
      if (alive) setList(rows.sort((a,b) => Number(b.isActive) - Number(a.isActive)));
    }).catch(() => { if (alive) { setMessage(t("prog.switch.error")); setList([]); } });
    return () => { alive = false; };
  }, [programmes, t]);
  useFocusEffect(refresh);

  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      await fn();
      nav.goBack();
    } catch (e) {
      setBusy(false);
      if (e instanceof SessionInProgress) setMessage(t("prog.openWorkout"));
      else if (e instanceof DraftInvalid) setMessage(t("ob.error"));
      else setMessage(t("prog.switch.error"));
    }
  }

  async function startTemplate(tpl: Template) {
    const [seedKeys, ceilings, library, goal] = await Promise.all([programmes.seedKeyMap(), repos.getRepCeilingDefaults(), programmes.listExercises(), onboarding.getGoal()]);
    const goalExerciseId = goal?.kind === "lift" ? goal.exerciseId : null;
    const goalKey = goalExerciseId ? (library.find((e) => e.id === goalExerciseId)?.seedKey ?? null) : null;
    const { draft } = instantiateTemplate(tpl, { byKey: seedKeys }, {
      lang,
      equipment: [...GYM_EQUIPMENT],
      goalLiftKey: goalKey,
      ceilingFor: (key) => ceilingForName(library.find((e) => e.seedKey === key)?.nameEn ?? key, ceilings),
    });
    await programmes.createProgramme(goalExerciseId ? markGoalLift(draft, goalExerciseId) : draft, { activate: true });
  }

  /** Saves a copy of an inspired split into the lifter's splits. Never activates it, so the current split stays current. */
  async function addInspired(s: InspiredSplit) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    setSaved(null);
    try {
      const [seedKeys, ceilings, library] = await Promise.all([programmes.seedKeyMap(), repos.getRepCeilingDefaults(), programmes.listExercises()]);
      const draft = inspiredToDraft(s, { byKey: seedKeys }, {
        lang,
        ceilingFor: (key) => ceilingForName(library.find((e) => e.seedKey === key)?.nameEn ?? key, ceilings),
      });
      await programmes.createProgramme(draft, { activate: false });
      setSaved(t("insp.added", { name: inspiredName(s, lang) }));
      const rows = await programmes.listProgrammes();
      setList(rows.sort((a, b) => Number(b.isActive) - Number(a.isActive)));
    } catch {
      setMessage(t("insp.error"));
    } finally {
      setBusy(false);
    }
  }

  if (list === null) return <LoadingState />;
  return (
    <Screen>
      <BigButton icon="plus" label={t("prog.split.new")} disabled={busy} onPress={() => nav.navigate("ProgrammeEdit", { saveToLibrary: true })} />
      {message ? <Notice kind="warn">{message}</Notice> : null}
      <SectionTitle>{t("prog.switch.mine")}</SectionTitle>
      {!list.length && !message ? <AppText>{t("prog.split.empty")}</AppText> : null}
      {list.map((g) => {
        const open = expanded === g.programmeId;
        return <Card key={g.programmeId}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setExpanded(open ? null : g.programmeId)}
            style={{ minHeight: 48, flexDirection: "row", alignItems: "center", gap: space.sm }}>
            <View style={{ flex: 1 }}>
              <AppText style={{ fontSize: ty.body, fontWeight: "600" }}>{g.name}</AppText>
              <AppText style={{ color: p.muted }}>{t("prog.split.days", { n: g.days })}</AppText>
            </View>
            {g.isActive ? <View style={{ flexDirection: "row", alignItems: "center", gap: space.xs }}>
              <Icon name="check" color={p.accent} size={16} />
              <AppText style={{ color: p.accent }}>{t("prog.current")}</AppText>
            </View> : null}
            <View style={{ transform: [{ rotate: open ? "-90deg" : "90deg" }] }}><Icon name="chevron" color={p.muted} size={18} /></View>
          </Pressable>
          {open ? <View style={{ gap: space.sm }}>
            {g.dayNames.map((day, i) => <AppText key={i}>{day}</AppText>)}
            {!g.isActive ? <BigButton label={t("prog.switch.use")} disabled={busy} onPress={() => void run(() => programmes.setActiveProgramme(g.programmeId))} /> : null}
            <BigButton variant="secondary" icon="edit" label={t("prog.edit")} disabled={busy} onPress={() => nav.navigate("ProgrammeEdit", { programmeId: g.programmeId })} />
          </View> : null}
        </Card>;
      })}
      <QuietAction label={t("prog.switch.templates")} expanded={templatesOpen} onPress={() => setTemplatesOpen(!templatesOpen)} />
      {templatesOpen ? <View style={{ gap: space.sm }}>
        <AppText style={{ color: p.muted }}>{t("ob.programme.unreviewed")}</AppText>
        <TemplateBrowser templates={activeTemplates()} showDaysFilter actionLabel={() => t("prog.switch.startTemplate")} disabled={busy} onPick={(tpl) => void run(() => startTemplate(tpl))} />
      </View> : null}
      <QuietAction label={t("insp.section")} expanded={inspiredOpen} onPress={() => setInspiredOpen(!inspiredOpen)} />
      {inspiredOpen ? (
        <View style={{ gap: space.sm }}>
          {saved ? <Notice kind="info">{saved}</Notice> : null}
          <InspiredSplitsList splits={INSPIRED_SPLITS} disabled={busy} onAdd={(s) => void addInspired(s)} />
        </View>
      ) : null}
      <BigButton variant="secondary" label={t("coach.build")} disabled={busy} onPress={() => nav.navigate("ProgramGenerate")} />
      <ArDraftNote />
    </Screen>
  );
}
