import { useFocusEffect, useNavigation } from "@react-navigation/native";
import React, { useCallback, useRef, useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { useServices } from "../AppContext";
import { useI18n } from "../i18n";
import { isolateLtr } from "../i18n/format";
import type { GymSummary } from "../db/gymRepo";
import { gymDisplayName } from "../logic/gymDisplayName";
import { SAMPLE_GYM } from "../db/seedData";
import { defaultGymLoads } from "../logic/defaultGym";
import { space, type as ty, usePalette } from "../theme";
import { AppText, BigButton, CollapsibleCard, ErrorState, InlineStatus, LoadingState, Screen } from "../ui";
import { RackGlyph, glyphFor } from "../components/today/RackRow";
import { Icon } from "../components/Icon";
import { haptics } from "../haptics";
import type { EquipmentType } from "@gain/engine";

type Nav = { navigate: (name: "GymEdit" | "PlateCalc", params?: { gymId?: string }) => void };

function GymWeightSteps({ disabled, begin, end, onSaved }: { disabled: boolean; begin: () => boolean; end: () => void; onSaved: () => Promise<void> }) {
  const { gyms } = useServices();
  const { t } = useI18n();
  const [status, setStatus] = useState<"saving" | "saved" | "failed" | null>(null);

  const apply = async () => {
    if (disabled || !begin()) return;
    setStatus("saving");
    try {
      await gyms.applyLoadStepPreset();
      await onSaved();
      setStatus("saved");
    } catch {
      setStatus("failed");
    } finally {
      end();
    }
  };

  return (
    <CollapsibleCard title={t("loads.preset.title")}>
      <AppText>{t("loads.preset.note")}</AppText>
      <BigButton variant="secondary" label={t("loads.preset.apply")} disabled={disabled} loading={status === "saving"} onPress={() => void apply()} />
      {status === "saved" ? <InlineStatus kind="success" text={t("loads.preset.saved")} /> : null}
      {status === "failed" ? <InlineStatus kind="error" text={t("loads.preset.failed")} /> : null}
    </CollapsibleCard>
  );
}

export function GymsScreen() {
  const { gyms } = useServices();
  const { t, unit } = useI18n();
  const p = usePalette();
  const nav = useNavigation<Nav>();
  const [list, setList] = useState<GymSummary[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const operation = useRef(false);
  const readVersion = useRef(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reading, setReading] = useState(false);
  const { width, fontScale } = useWindowDimensions();
  const stacked = width < 350 || fontScale > 1.3;

  const load = useCallback(async () => {
    const version = ++readVersion.current;
    setReading(true);
    try {
      const fresh = await gyms.listGyms();
      if (version === readVersion.current) { setList(fresh); setLoadFailed(false); }
    } catch {
      if (version === readVersion.current) setLoadFailed(true);
    } finally {
      if (version === readVersion.current) setReading(false);
    }
  }, [gyms]);
  useFocusEffect(useCallback(() => {
    void load();
    return () => { readVersion.current++; };
  }, [load]));

  if (!list) return loadFailed && !reading ? <ErrorState title={t("gyms.loadFailed")} retryLabel={t("gyms.retry")} onRetry={() => void load()} /> : <LoadingState />;
  const activeGym = list.find((g) => g.isActive);
  const ordered = activeGym ? [activeGym, ...list.filter(g => g.id !== activeGym.id)] : list;

  const activateGym = async (id: string) => {
    if (operation.current) return;
    operation.current = true;
    setPending(id);
    setNote(null);
    try {
      await gyms.setActiveGym(id);
      haptics.selection();
    } catch {
      setNote(t("gyms.switchFailed"));
    } finally {
      // The write may have succeeded before a target refresh failed. Re-read rather than guessing.
      await load();
      operation.current = false;
      setPending(null);
    }
  };

  const createFromPreset = async (presetKey: "commercial" | "powerlifting" | "garage") => {
    if (operation.current) return;
    operation.current = true;
    setPending(presetKey);
    setNote(null);
    try {
      const baseLoads = defaultGymLoads(unit);
      const name = t(`gyms.preset.${presetKey}`);
      let loads = baseLoads;

      if (presetKey === "powerlifting") {
        loads = baseLoads.map((l) => {
          if (l.equipment === "barbell") {
            return { ...l, increment: 0.5, plates: [25, 20, 15, 10, 5, 2.5, 1.25, 0.5] };
          }
          return l;
        });
      } else if (presetKey === "garage") {
        const homeDbs: number[] = [];
        for (let i = 2; i <= 32; i += 2) homeDbs.push(i);
        loads = baseLoads.map((l) => {
          if (l.equipment === "barbell") return { ...l, increment: 2.5, plates: [20, 15, 10, 5, 2.5] };
          if (l.equipment === "dumbbell") return { ...l, loads: homeDbs };
          return l;
        });
      }

      await gyms.createGym({ name, loads, activate: false });
      haptics.celebrate();
      await load();
    } catch {
      setNote(t("gyms.createFailed"));
    } finally {
      operation.current = false;
      setPending(null);
    }
  };

  return (
    <Screen>
      <AppText style={{ color: p.muted, fontSize: ty.label }}>{t("gyms.entryNote")}</AppText>
      <BigButton hero icon="plus" label={t("gyms.add")} disabled={pending !== null} onPress={() => nav.navigate("GymEdit")} />
      {note ? <InlineStatus kind="error" text={note} /> : null}
      {loadFailed ? <View style={{ gap: space.sm }}>
        <InlineStatus kind="error" text={t("gyms.loadFailed")} />
        <BigButton variant="secondary" label={t("gyms.retry")} loading={reading} onPress={() => void load()} />
      </View> : null}

      {/* Active gym first; status is text plus a check, never just colour. */}
      <View style={{ borderTopWidth: 1, borderColor: p.border }}>
        {ordered.map((g) => (
          <View key={g.id} style={{ paddingVertical: space.lg, gap: space.md, borderBottomWidth: 1, borderColor: p.border }}>
            <View style={{ gap: space.xs }}>
              {g.isActive ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: space.xs }}>
                  <Icon name="check" color={p.accent} size={18} />
                  <AppText style={{ color: p.accent, fontWeight: "600", fontSize: ty.label, flexShrink: 1 }}>{t("gyms.activeSanctuary")}</AppText>
                </View>
              ) : null}
              <AppText accessibilityRole="header" style={{ fontSize: ty.section, fontWeight: "600" }}>{gymDisplayName(g.name, t("gyms.sampleName"))}</AppText>
              <AppText style={{ color: p.muted, fontSize: ty.label }}>{t("gyms.forgedSessions", { n: isolateLtr(String(g.finishedSessions)) })}</AppText>
            </View>
            {g.name === SAMPLE_GYM.name ? <AppText style={{ color: p.muted, fontSize: ty.label }}>{t("gyms.sampleNote")}</AppText> : null}
            <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: space.md, rowGap: space.sm }}>
              {g.equipment.map((eq) => (
                <View key={eq} style={{ flexDirection: "row", alignItems: "center", gap: space.xs, maxWidth: "100%" }}>
                  <RackGlyph name={glyphFor(eq as EquipmentType, "free")} color={p.muted} />
                  <AppText style={{ fontSize: ty.label, color: p.muted, flexShrink: 1 }}>{t(`equipment.${eq}` as never)}</AppText>
                </View>
              ))}
            </View>
            <View style={{ flexDirection: stacked ? "column" : "row", gap: space.sm }}>
              <View style={{ flex: stacked ? undefined : 1 }}>
                {g.isActive ? (
                  <BigButton variant="secondary" label={t("plates.studio")} disabled={pending !== null || loadFailed || reading} onPress={() => nav.navigate("PlateCalc")} />
                ) : (
                  <BigButton variant="secondary" label={t("gyms.use")} disabled={pending !== null || loadFailed || reading} loading={pending === g.id} onPress={() => void activateGym(g.id)} />
                )}
              </View>
              <View style={{ flex: stacked ? undefined : 1 }}>
                <BigButton variant="secondary" label={t("gyms.edit")} disabled={pending !== null || loadFailed || reading} onPress={() => nav.navigate("GymEdit", { gymId: g.id })} />
              </View>
            </View>
          </View>
        ))}
      </View>

      {activeGym && !loadFailed ? (
        <GymWeightSteps key={activeGym.id} disabled={pending !== null || reading}
          begin={() => {
            if (operation.current) return false;
            operation.current = true;
            setPending("weights");
            return true;
          }}
          end={() => { operation.current = false; setPending(null); }}
          onSaved={load} />
      ) : null}

      <View style={{ gap: space.sm }}>
        <AppText accessibilityRole="header" style={{ fontSize: ty.section, fontWeight: "600" }}>{t("gyms.preset.title")}</AppText>
        {(["commercial", "powerlifting", "garage"] as const).map((preset) => (
          <BigButton key={preset} variant="secondary" label={t(`gyms.preset.${preset}`)} disabled={pending !== null} loading={pending === preset} onPress={() => void createFromPreset(preset)} />
        ))}
      </View>
    </Screen>
  );
}
