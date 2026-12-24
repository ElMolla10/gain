import React, { useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { Icon } from "./Icon";
import { CATALOG_BY_KEY } from "../db/libraryDraft";
import { useI18n } from "../i18n";
import type { StringKey } from "../i18n/strings";
import { hasGainSuggestions, inspiredName, type InspiredSplit } from "../logic/inspiredSplitCopy";
import { space, type as ty, usePalette } from "../theme";
import { AppText, BigButton, Card } from "../ui";

/**
 * "Inspired by athletes" list for the saved splits screen. Shown apart from the lifter's own splits, under its own heading.
 * Opening a row shows each session with its exercises, sets and reps; "Add to my splits" asks the screen to save a copy without changing the current split.
 */
export function InspiredSplitsList(props: { splits: readonly InspiredSplit[]; disabled?: boolean; onAdd: (s: InspiredSplit) => void }) {
  const { t, lang } = useI18n();
  const p = usePalette();
  const [open, setOpen] = useState<string | null>(null);
  return (
    <View style={{ gap: space.sm }}>
      <AppText style={{ color: p.muted }}>{t("insp.intro")}</AppText>
      {props.splits.map((s) => {
        const isOpen = open === s.id;
        const name = inspiredName(s, lang);
        const note = s.exercises === "sourced" ? t("insp.sourced") : s.exercises === "structure" ? t("insp.structure", { name: lang === "ar" ? s.personAr : s.personEn }) : t("insp.partial", { name: lang === "ar" ? s.personAr : s.personEn });
        return (
          <Card key={s.id}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen }}
              onPress={() => setOpen(isOpen ? null : s.id)}
              style={{ minHeight: 48, flexDirection: "row", alignItems: "center", gap: space.sm }}
            >
              <View style={{ flex: 1 }}>
                <AppText style={{ fontSize: ty.body, fontWeight: "600" }}>{name}</AppText>
                <AppText style={{ color: p.muted }}>{t("insp.sessions", { n: s.schedule.length })} · {s.schedule.map((d) => (lang === "ar" ? d.ar : d.en)).join(" · ")}</AppText>
              </View>
              <View style={{ transform: [{ rotate: isOpen ? "-90deg" : "90deg" }] }}><Icon name="chevron" color={p.muted} size={18} /></View>
            </Pressable>
            {isOpen ? (
              <View style={{ gap: space.sm }}>
                <AppText style={{ color: p.muted }}>{lang === "ar" ? s.noteAr : s.noteEn}</AppText>
                <AppText style={{ color: p.muted, fontSize: 13 }}>{note}</AppText>
                {s.schedule.map((d, i) => (
                  <View key={i} style={{ gap: 2 }}>
                    <AppText style={{ fontWeight: "600" }}>
                      {i + 1}. {lang === "ar" ? d.ar : d.en}
                      {d.exercisesFrom === "gain" && s.exercises !== "structure" ? ` (${t("insp.gainDay")})` : ""}
                    </AppText>
                    {d.exercises.map((e, j) => {
                      const meta = CATALOG_BY_KEY.get(e.key);
                      const exName = meta ? (lang === "ar" ? meta.ar : meta.en) : e.key;
                      const reps = e.ceiling !== undefined && e.ceiling !== e.repMin ? `${e.repMin}–${e.ceiling}` : `${e.repMin}`;
                      return (
                        <AppText key={j} style={{ color: p.muted, paddingStart: space.md }}>
                          {exName} · {t("insp.setsReps", { s: e.sets, r: reps })}
                        </AppText>
                      );
                    })}
                  </View>
                ))}
                {hasGainSuggestions(s) && s.exercises === "structure" ? <AppText style={{ color: p.muted, fontSize: 13 }}>{t("insp.gainDay")}</AppText> : null}
                <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(t(`insp.src.${s.id}` as StringKey)).catch(() => undefined)} style={{ minHeight: 48, justifyContent: "center" }}>
                  <AppText style={{ color: p.accent }}>{t("insp.source")}</AppText>
                </Pressable>
                <BigButton variant="secondary" icon="plus" label={t("insp.add")} disabled={props.disabled} onPress={() => props.onAdd(s)} />
              </View>
            ) : null}
          </Card>
        );
      })}
    </View>
  );
}
