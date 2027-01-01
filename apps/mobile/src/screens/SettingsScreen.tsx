import { usePrivateEdition } from "../edition/edition";
import { InvalidEditionPin } from "../edition/state";
import { normalizeDigits } from "../logic/gymInput";
import { numberPadAccessory } from "../numberPad";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { HealthNote } from "../components/HealthNote";
import { buildFlags } from "../buildConfig";
import { UpdateCard } from "../components/UpdateCard";
import { hasSelfUpdater } from "../logic/buildFlags";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { weekStartOf, type CeilingClass, type RepCeilings } from "@gain/engine";
import { Keyboard, Platform, Pressable, TextInput, View } from "react-native";
import { osTextKey } from "../logic/platform";
import { useServices } from "../AppContext";
import { useI18n } from "../i18n";
import { INPUT_HEIGHT, space, type as ty, useAppearance, usePalette, setAppearance, APPEARANCES } from "../theme";
import { AppText, Chip, InlineStatus, RadioGroup, RadioRow, Screen, Stepper, useInputFont } from "../ui";
import { Block, Group, LinkRow, SelectRow, SwitchRow } from "../components/SettingsRows";
import { SettingsSection } from "../components/settings/SettingsSection";
import { unitLabel } from "../logic/units";
import type { StringKey } from "../i18n/strings";
import Constants from "expo-constants";
import { defaultGymLoads, isStandardRack } from "../logic/defaultGym";
import { loadReminderSettings, REMINDER_KEYS, reminderText, serializeDays, serializeTime, syncReminders, toggleDay, type ReminderSettings } from "../logic/reminders";
import { loadRestSettings, REST_CHOICES, REST_KEYS, type RestSettings } from "../logic/restAlert";
import { KEEP_AWAKE_KEY, keepAwakeSetting } from "../logic/keepAwake";
import { APPLE_HEALTH_KEY, appleHealthSetting } from "../logic/appleHealth";
import { appleHealth } from "../native/appleHealth";
import { diagnostics } from "../diagnostics";
import { parsePeriodization, serializePeriodization, type PeriodizationState } from "../logic/periodization";
import { isolateLtr } from "../i18n/format";
import { useDeveloperMode } from "../DeveloperMode";
import { developerUnlock } from "../logic/developerMode";
import { DeveloperTools } from "../components/DeveloperTools";

const KINDS: CeilingClass[] = ["upper", "lower", "lateral_raise"];

/** The default rep ceilings (reps at which load goes up) per kind of lift. Per-lift overrides live on the program row. */
function CeilingsCard() {
  const { t } = useI18n();
  const { repos } = useServices();
  const [c, setC] = useState<RepCeilings | null>(null);
  const [useGain, setUseGain] = useState(false);
  useEffect(() => {
    void repos.getRepCeilingDefaults().then(setC);
    void repos.getUseGainCeilings().then(setUseGain);
  }, [repos]);
  const bump = useCallback(
    async (kind: CeilingClass, d: number) => {
      if (!c) return;
      setC(await repos.setRepCeilingDefaults({ [kind]: Math.min(100, Math.max(1, c[kind] + d)) }));
    },
    [repos, c],
  );
  if (!c) return null;
  return (
    <Block title={t("settings.ceilings")} note={t("settings.ceilings.note")}>
      <SwitchRow
        label={t("settings.gainCeil")}
        note={t("settings.gainCeil.note")}
        value={useGain}
        onChange={(on) => {
          setUseGain(on);
          void repos.setUseGainCeilings(on);
        }}
      />
      {KINDS.map((k) => (
        <Stepper key={k} label={t(`settings.ceilings.${k}` as const)} value={c[k]} min={1} max={100} onChange={(n) => void bump(k, n - c[k])} />
      ))}
    </Block>
  );
}

/** Which day the training week starts on (Monday by default). Decides the week the weekly review covers. */
function WeekStartCard() {
  const { t } = useI18n();
  const { weekly } = useServices();
  const [day, setDay] = useState<number | null>(null);
  useEffect(() => {
    void weekly.weekStartsOn().then(setDay);
  }, [weekly]);
  if (day === null) return null;
  return (
    <Block title={t("weekly.settings.weekStart")}>
      <RadioGroup row label={t("weekly.settings.weekStart")}>
        {[6, 0, 1, 2, 3, 4, 5].map((d) => (
          <Chip radio key={d} label={t(`weekly.day.${d}` as StringKey)} selected={day === d} onPress={() => void weekly.setWeekStartsOn(d).then(() => setDay(d))} />
        ))}
      </RadioGroup>
    </Block>
  );
}

function PeriodizationSettings() {
  const { t } = useI18n();
  const { repos, weekly } = useServices();
  const [state, setState] = useState<PeriodizationState | null>(null);
  useEffect(() => {
    void repos.getSetting("periodization").then((raw) => setState(parsePeriodization(raw)));
  }, [repos]);
  if (!state) return null;
  async function write(next: PeriodizationState) {
    setState(next);
    await repos.setSetting("periodization", serializePeriodization(next));
  }
  return (
    <Block title={t("coach.period.title")} note={t("coach.period.note")}>
      <SwitchRow
        label={t("coach.period.enable")}
        value={state.enabled}
        onChange={(on) => {
          void (async () => {
            const tz = -new Date().getTimezoneOffset() * 60_000;
            const startsOn = await weekly.weekStartsOn();
            const week = weekStartOf(Date.now() + tz, startsOn);
            void write({ ...state, enabled: on, startedWeek: on ? week : state.startedWeek, lastPromptWeek: on ? null : state.lastPromptWeek });
          })();
        }}
      />
      {state.enabled ? (
        <RadioGroup row label={t("coach.period.weeks")}>
          {([4, 5, 6] as const).map((n) => (
            <Chip radio key={n} label={`${t("coach.period.weeks")} ${isolateLtr(String(n))}`} selected={state.weeks === n} onPress={() => void write({ ...state, weeks: n })} />
          ))}
        </RadioGroup>
      ) : null}
    </Block>
  );
}

/**
 * After a unit switch the silent default gym follows: an untouched standard rack is swapped for the new unit's standard rack.
 * No screen, no question. A rack that was edited (only possible through restore/import of older data) is never touched.
 */
function useSilentRackSync() {
  const { unit } = useI18n();
  const { repos, gyms } = useServices();
  useEffect(() => {
    (async () => {
      const id = await repos.getActiveGymId();
      const g = id ? await gyms.getGym(id) : null;
      const other = unit === "kg" ? "lb" : "kg";
      if (g && isStandardRack(g.loads, other) && !isStandardRack(g.loads, unit)) await gyms.updateGym(g.id, { name: g.name, loads: defaultGymLoads(unit) });
    })().catch(() => undefined);
  }, [repos, gyms, unit]);
}

/** Opt-in reminders on the chosen weekdays at a chosen time (local notifications; off by default; not verified on a phone). */
function ReminderCard() {
  const { t, lang } = useI18n();
  const p = usePalette();
  const { repos, reminders } = useServices();
  const [s, setS] = useState<ReminderSettings | null>(null);
  const [note, setNote] = useState<StringKey | null>(null);
  useEffect(() => {
    void loadReminderSettings(repos).then(setS);
  }, [repos]);
  if (!s) return null;
  const apply = async (next: ReminderSettings) => {
    await repos.setSetting(REMINDER_KEYS.on, next.on ? "1" : "0");
    await repos.setSetting(REMINDER_KEYS.days, serializeDays(next.days));
    await repos.setSetting(REMINDER_KEYS.time, serializeTime(next.hour, next.minute));
    setS(next);
    const r = await syncReminders(reminders, next, reminderText(lang));
    setNote(r === "failed" ? "remind.failed" : null);
  };
  return (
    <>
      <SwitchRow
        label={t("remind.settings")}
        note={t("remind.intro")}
        value={s.on}
        onChange={async (on) => {
          if (!on) return void apply({ ...s, on: false });
          const r = await reminders.ensurePermission();
          if (r === "granted") await apply({ ...s, on: true });
          else {
            setNote(r === "denied" ? "remind.perm.denied" : "remind.perm.unavailable");
            await apply({ ...s, on: false });
          }
        }}
      />
      {s.on ? (
        <Block>
          <AppText style={{ color: p.muted, fontSize: ty.secondary }}>{t("remind.days")}</AppText>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
            {[6, 0, 1, 2, 3, 4, 5].map((d) => (
              <Chip key={d} label={t(`weekly.day.${d}` as StringKey)} selected={s.days.includes(d)} onPress={() => void apply({ ...s, days: toggleDay(s.days, d) })} />
            ))}
          </View>
          <Stepper label={t("remind.hour")} value={s.hour} min={0} max={23} onChange={(n) => void apply({ ...s, hour: n })} />
          <Stepper label={t("remind.minute")} value={s.minute} min={0} max={55} step={5} onChange={(n) => void apply({ ...s, minute: n })} />
          {s.days.length === 0 ? <AppText style={{ color: p.muted, fontSize: ty.secondary }}>{t("remind.pickDays")}</AppText> : null}
          <AppText style={{ color: p.muted, fontSize: ty.secondary }}>{t("remind.note")}</AppText>
        </Block>
      ) : null}
      {note ? <InlineStatus kind="error" text={t(note)} /> : null}
    </>
  );
}

function RestCard() {
  const { t } = useI18n();
  const p = usePalette();
  const { repos, restAlerts } = useServices();
  const [s, setS] = useState<RestSettings | null>(null);
  const [note, setNote] = useState<StringKey | null>(null);
  // Keep screen on during workouts: unset = on.
  const [awake, setAwake] = useState(true);
  useEffect(() => {
    void loadRestSettings(repos).then(setS);
    void repos.getSetting(KEEP_AWAKE_KEY).then((raw) => setAwake(keepAwakeSetting(raw))).catch(() => undefined);
  }, [repos]);
  if (!s) return null;
  const save = async (key: keyof typeof REST_KEYS, value: string, next: RestSettings) => {
    await repos.setSetting(REST_KEYS[key], value);
    setS(next);
  };
  return (
    <>
      <Block title={t("rest.settings")}>
        {/* Five segments on one line (ST-7): "240 s" never wraps alone. */}
        <SelectRow
          label={t("rest.default")}
          value={String(s.seconds)}
          options={REST_CHOICES.map((n) => ({ value: String(n), label: t("rest.defaultValue", { n: isolateLtr(String(n)) }) }))}
          onChange={(v) => { const n = Number(v); void save("seconds", v, { ...s, seconds: n }); }}
        />
      </Block>
      <SwitchRow label={t("rest.auto")} value={s.auto} onChange={(on) => void save("auto", on ? "1" : "0", { ...s, auto: on })} />
      <SwitchRow label={t("rest.vibrate")} value={s.vibrate} onChange={(on) => void save("vibrate", on ? "1" : "0", { ...s, vibrate: on })} />
      <SwitchRow
        label={t("rest.notify")}
        note={t(osTextKey("rest.notifyNote", Platform.OS))}
        value={s.notify}
        onChange={async (on) => {
          if (!on) {
            setNote(null);
            await restAlerts.cancel();
            return save("notify", "0", { ...s, notify: false });
          }
          const r = await restAlerts.ensurePermission();
          if (r === "granted") {
            setNote(null);
            await save("notify", "1", { ...s, notify: true });
          } else {
            setNote(r === "denied" ? "rest.perm.denied" : "rest.perm.unavailable");
            await save("notify", "0", { ...s, notify: false });
          }
        }}
      />
      {note ? <InlineStatus kind="error" text={t(note)} /> : null}
      <SwitchRow
        label={t("workout.keepAwake")}
        note={t("workout.keepAwake.note")}
        value={awake}
        onChange={(on) => {
          setAwake(on);
          void repos.setSetting(KEEP_AWAKE_KEY, on ? "1" : "0");
        }}
      />
      <AppleHealthRow />
    </>
  );
}

/** Opt-in Apple Health export. Only on iOS builds made with GAIN_IOS_HEALTHKIT=1 (otherwise not shown at all). */
function AppleHealthRow() {
  const { t } = useI18n();
  const { repos } = useServices();
  const [available] = useState(() => Platform.OS === "ios" && appleHealth.isAvailable());
  const [on, setOn] = useState(false);
  const [denied, setDenied] = useState(false);
  useEffect(() => {
    if (!available) return;
    void repos.getSetting(APPLE_HEALTH_KEY).then((raw) => setOn(appleHealthSetting(raw))).catch(() => undefined);
  }, [available, repos]);
  if (!available) return null;
  return (
    <>
      <SwitchRow
        label={t("health.apple.save")}
        note={t("health.apple.note")}
        value={on}
        onChange={async (next) => {
          setDenied(false);
          if (!next) {
            setOn(false);
            return repos.setSetting(APPLE_HEALTH_KEY, "0");
          }
          setOn(true);
          const ok = await appleHealth.requestWrite().catch((e: unknown) => { diagnostics.record("warn", "apple health", e); return false; });
          if (!ok) {
            setOn(false);
            setDenied(true);
          }
          await repos.setSetting(APPLE_HEALTH_KEY, ok ? "1" : "0");
        }}
      />
      {denied ? <InlineStatus kind="error" text={t("health.apple.denied")} /> : null}
    </>
  );
}

export function SettingsScreen({ onPersonalize, unlockedEditionName, onEditionAppearance }: { onPersonalize?: () => void; unlockedEditionName?: string; onEditionAppearance?: (enabled: boolean, pin: string) => Promise<void> } = {}) {
  const { t, lang, setLang, rtlOverride, setRtlOverride, needsRestart, unit, setUnit, showSecondName, setShowSecond } = useI18n();
  const { repos } = useServices();
  const p = usePalette();
  const appearance = useAppearance();
  const edition = usePrivateEdition();
  const editionChanging = useRef(false);
  const pinFont = useInputFont();
  const [editionSaving, setEditionSaving] = useState(false);
  const [editionTarget, setEditionTarget] = useState<boolean | null>(null);
  const [editionPin, setEditionPin] = useState("");
  const [editionError, setEditionError] = useState<"pin" | "storage" | null>(null);
  const closeEditionPin = () => {
    if (editionChanging.current) return;
    Keyboard.dismiss();
    setEditionTarget(null);
    setEditionPin("");
    setEditionError(null);
  };
  const requestEdition = (enabled: boolean) => {
    if (editionChanging.current || enabled === !!edition) return;
    setEditionPin("");
    setEditionError(null);
    setEditionTarget(enabled);
  };
  const changeEdition = async () => {
    if (editionChanging.current || !onEditionAppearance || editionTarget === null || editionPin.length !== 4) return;
    editionChanging.current = true;
    setEditionSaving(true);
    setEditionError(null);
    try {
      await onEditionAppearance(editionTarget, editionPin);
      Keyboard.dismiss();
      setEditionTarget(null);
      setEditionPin("");
    } catch (error) {
      setEditionError(error instanceof InvalidEditionPin ? "pin" : "storage");
      setEditionPin("");
    } finally {
      editionChanging.current = false;
      setEditionSaving(false);
    }
  };
  const version = Constants.expoConfig?.version ?? "0";
  const developer = useDeveloperMode();
  const unlock = useRef(developerUnlock()).current;
  const [developerError, setDeveloperError] = useState(false);
  const changeDeveloperMode = async (on: boolean) => {
    setDeveloperError(false);
    try { await developer.setEnabled(on); }
    catch { setDeveloperError(true); }
  };
  useSilentRackSync();
  const nav = useNavigation<{ navigate: (n: "StoppedSuggestions" | "DecisionLog" | "Data" | "Sync" | "Diagnostics" | "Privacy" | "Gyms" | "PilotChecklist") => void }>();
  return (
    <Screen contentStyle={{ gap: 0 }}>
      <SettingsSection title={t("settings.group.display")} note={t("settings.summary.display")} icon="phone">
        <SelectRow
          label={t("settings.language")}
          value={lang}
          options={[
            { value: "en", label: t("settings.language.en") },
            { value: "ar", label: t("settings.language.ar") },
          ]}
          onChange={setLang}
        />
        <SelectRow
          label={t("settings.units")}
          note={t("settings.units.note")}
          value={unit}
          options={[
            { value: "kg", label: unitLabel("kg", lang) },
            { value: "lb", label: unitLabel("lb", lang) },
          ]}
          onChange={setUnit}
        />
        {unlockedEditionName && onEditionAppearance ? <SelectRow
          label={t("edition.appearance")}
          value={edition ? "private" : "standard"}
          options={[
            { value: "standard", label: t("edition.standard") },
            { value: "private", label: t("edition.label", { name: unlockedEditionName }) },
          ]}
          onChange={(value) => requestEdition(value === "private")}
        /> : null}
        {editionTarget !== null ? <View style={{ paddingVertical: space.md, gap: space.sm }}>
          <AppText accessibilityRole="header" style={{ fontSize: ty.section, fontWeight: "600" }}>{t("edition.pin.title")}</AppText>
          <TextInput
            accessibilityLabel={t("edition.pin.title")}
            secureTextEntry
            keyboardType="number-pad"
            {...numberPadAccessory(t)}
            maxLength={4}
            value={editionPin}
            editable={!editionSaving}
            autoCorrect={false}
            autoCapitalize="none"
            onChangeText={(value) => { setEditionPin(normalizeDigits(value).replace(/[^0-9]/g, "").slice(0, 4)); setEditionError(null); }}
            style={{ ...pinFont, minHeight: INPUT_HEIGHT, borderWidth: 1.5, borderColor: p.edge, borderRadius: 12, paddingHorizontal: space.md, color: p.text, fontSize: ty.section }}
          />
          {editionError ? <InlineStatus kind="error" text={t(editionError === "pin" ? "edition.pin.error" : "edition.appearance.error")} /> : null}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
            <Chip label={t("edition.pin.confirm")} selected disabled={editionSaving || editionPin.length !== 4} onPress={() => void changeEdition()} />
            <Chip label={t("common.cancel")} disabled={editionSaving} onPress={closeEditionPin} />
          </View>
        </View> : null}
        {!edition ? <SelectRow
          label={t("settings.appearance")}
          note={t("settings.textSizeNote")}
          value={appearance}
          options={APPEARANCES.map((a) => ({ value: a, label: t(`settings.appearance.${a}` as const) }))}
          onChange={(a) => {
            setAppearance(a);
            void repos.setSetting("appearance", a);
          }}
        /> : null}
        {!unlockedEditionName && !edition && onPersonalize ? <LinkRow label={t("edition.name.title")} note={t("edition.name.help")} onPress={onPersonalize} /> : null}
        {/* Three choices as radio rows (ST-9): readable at 1.5x, no wrapping segments. */}
        <View style={{ paddingVertical: space.md, gap: space.sm }}>
          <AppText style={{ fontSize: ty.body }}>{t("settings.direction")}</AppText>
          <RadioGroup label={t("settings.direction")}>
            {([
              { value: "auto", label: t("settings.direction.auto") },
              { value: "on", label: t("settings.direction.rtl") },
              { value: "off", label: t("settings.direction.ltr") },
            ] as const).map((o) => (
              <RadioRow key={o.value} label={o.label} selected={rtlOverride === o.value} onPress={() => setRtlOverride(o.value)} />
            ))}
          </RadioGroup>
          {needsRestart ? <AppText style={{ fontSize: ty.label, color: p.muted }}>{t("settings.restartNote")}</AppText> : null}
        </View>
        <SwitchRow label={t("settings.secondName")} note={t("settings.secondNameNote")} value={showSecondName} onChange={setShowSecond} />
      </SettingsSection>

      <SettingsSection title={t("settings.group.workout")} note={t("settings.summary.workout")} icon="timer">
        <RestCard />
        <ReminderCard />
        <WeekStartCard />
      </SettingsSection>

      <SettingsSection title={t("settings.group.gymEquipment")} note={t("settings.summary.gymEquipment")} icon="dumbbell">
        <LinkRow label={t("gyms.entry")} note={t("gyms.entryNote")} onPress={() => nav.navigate("Gyms")} />
      </SettingsSection>

      <SettingsSection title={t("settings.group.advanced")} note={t("settings.summary.advanced")} icon="settings">
        <CeilingsCard />
        <PeriodizationSettings />
      </SettingsSection>

      <SettingsSection title={t("settings.group.data")} note={t("settings.summary.data")} icon="cloud">
        <LinkRow label={t("data.entry")} onPress={() => nav.navigate("Data")} />
        <LinkRow label={t("sync.entry")} onPress={() => nav.navigate("Sync")} />
      </SettingsSection>

      <SettingsSection title={t("settings.group.about")} note={t("settings.summary.about")} icon="why">
        <LinkRow label={t("privacy.entry")} onPress={() => nav.navigate("Privacy")} />
        {__DEV__ ? <LinkRow label={t("pilot.entry")} onPress={() => nav.navigate("PilotChecklist")} /> : null}
        <View style={{ paddingVertical: space.md, gap: space.sm }}>
          <HealthNote />
          {hasSelfUpdater(buildFlags, Platform.OS) ? <UpdateCard /> : null}
        </View>
      </SettingsSection>
      <View style={{ alignItems: "center", paddingTop: space.md, gap: space.xs }}>
        {__DEV__ ? <Pressable accessibilityRole="button" accessibilityLabel={t("settings.version", { v: version })}
          accessibilityHint={t("settings.developer.unlock")}
          accessibilityActions={[{ name: "enableDeveloperMode", label: t("settings.developer.enable") }]}
          onAccessibilityAction={event => { if (event.nativeEvent.actionName === "enableDeveloperMode") void changeDeveloperMode(true); }}
          disabled={!developer.ready || developer.saving}
          onPress={() => { if (!developer.enabled && unlock(Date.now())) void changeDeveloperMode(true); }}
          onLongPress={() => void changeDeveloperMode(true)}
          style={{ minHeight: 48, justifyContent: "center" }}>
          <AppText style={{ color: p.muted, fontSize: ty.secondary }}>{t("settings.version", { v: version })}</AppText>
        </Pressable> : <AppText style={{ color: p.muted, fontSize: ty.secondary }}>{t("settings.version", { v: version })}</AppText>}
        {developerError ? <InlineStatus kind="error" text={t("settings.developer.error")} /> : null}
        {buildFlags.pilotTemplateIds ? <AppText style={{ color: p.muted, fontSize: ty.secondary }}>{t("settings.pilotBuild")}</AppText> : null}
      </View>
      {__DEV__ ? <DeveloperTools enabled={developer.enabled} saving={developer.saving}
        onChange={on => void changeDeveloperMode(on)} onNavigate={route => nav.navigate(route)} /> : null}
      {__DEV__ && !developer.enabled ? (
        <Group title={t("settings.developer.title")}>
          <LinkRow label={t("settings.developer.enable")} note={t("settings.developer.note")} onPress={() => { if (developer.ready && !developer.saving) void changeDeveloperMode(true); }} />
        </Group>
      ) : null}
    </Screen>
  );
}
