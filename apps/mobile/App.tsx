import { createEditionStore } from "./src/edition/secureStore";
import { EditionGate } from "./src/edition/EditionGate";
import { readEditionState, selectedPrivateEdition, setEditionAppearance, shouldShowEditionGate, type EditionState } from "./src/edition/state";
import { setPrivateEdition, usePrivateEdition } from "./src/edition/edition";
import { preloadEquipmentArt } from "./src/components/today/equipmentSources";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { DarkTheme, DefaultTheme, NavigationContainer, useNavigation } from "@react-navigation/native";
import * as Crypto from "expo-crypto";
import { StatusBar } from "expo-status-bar";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Platform, useWindowDimensions, View } from "react-native";
import { workoutLiveActivity } from "./src/native/workoutLiveActivity";
import { perfMark, perfMarks, perfNow } from "./src/perfMarks";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { navColors } from "./src/palettes";
import { TAB_ICON_HEIGHT, TAB_LABEL_MAX_SCALE, tabBarLayout } from "./src/logic/tabBarLayout";
import { getAppearance, parseAppearance, setAppearance, space, useIsDark, usePalette } from "./src/theme";
import { DeveloperModeProvider, useDeveloperMode } from "./src/DeveloperMode";
import { ServicesProvider, type AppServices } from "./src/AppContext";
import { openExpoDb, openExpoMaintenanceDb } from "./src/db/expoDriver";
import { sqliteOpenDiagnostics } from "./src/db/openDiagnostics";
import { migrate } from "./src/db/migrations";
import { backupBeforeMigrate } from "./src/db/preMigrate";
import { File, Paths } from "expo-file-system";
import { createFinishRepo } from "./src/db/finishRepo";
import { createGoalRepo } from "./src/db/goalRepo";
import { createGymRepo } from "./src/db/gymRepo";
import { createOnboardingRepo } from "./src/db/onboardingRepo";
import { createImportRepo } from "./src/db/importRepo";
import { createProgrammeRepo } from "./src/db/programmeRepo";
import { createSplitLibraryRepo } from "./src/db/splitLibraryRepo";
import { createSavedOneOffRepo } from "./src/db/savedOneOffRepo";
import { createRepos } from "./src/db/repos";
import { loadReminderSettings, reminderText, syncReminders } from "./src/logic/reminders";
import { createReminders } from "./src/notifications/reminders";
import { createRestAlerts } from "./src/notifications/restAlerts";
import { createDataRepo } from "./src/db/dataRepo";
import { Icon, type IconName } from "./src/components/Icon";
import { BootError, BootLoading, MigrationBlocked } from "./src/components/BootScreens";
import { bootFailure, type BootFailure, type BootStage } from "./src/logic/bootFailure";
import { LATEST_VERSION } from "./src/db/migrations";
import Constants from "expo-constants";
import { useBrandFonts } from "./src/useBrandFonts";
import * as SplashScreen from "expo-splash-screen";
import { familyFor } from "./src/fonts";
import { AppText, BigButton } from "./src/ui";
import { ErrorBoundary } from "./src/components/ErrorBoundary";
import { diagnostics, fileStore, PERF_FILE_NAME } from "./src/diagnostics";
import { installCrashHandler } from "./src/logic/diagnostics";
import { PrivacyScreen } from "./src/screens/PrivacyScreen";
import { DiagnosticsScreen } from "./src/screens/DiagnosticsScreen";
import { PilotChecklistScreen } from "./src/screens/PilotChecklistScreen";
import { DataScreen } from "./src/screens/DataScreen";
import type { Db } from "./src/db/driver";
import { createDecisionRepo } from "./src/db/decisionRepo";
import { DecisionLogScreen } from "./src/screens/DecisionLogScreen";
import { createAchievementRepo } from "./src/db/achievementRepo";
import { createHistoryRepo } from "./src/db/historyRepo";
import { createRejectionRepo } from "./src/db/rejectionRepo";
import { createDeloadRepo } from "./src/db/deloadRepo";
import { createShortWeekRepo } from "./src/db/shortWeekRepo";
import { createWeeklyRepo } from "./src/db/weeklyRepo";
import { createWeeklyPlanRepo } from "./src/db/weeklyPlanRepo";
import { createWorkoutRepo } from "./src/db/workoutRepo";
import { createMlEvaluationRepo } from "./src/db/mlEvaluationRepo";
import { FinishScreen } from "./src/screens/FinishScreen";
import { WhyScreen } from "./src/screens/WhyScreen";
import { WorkoutScreen } from "./src/screens/WorkoutScreen";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { I18nProvider, useI18n } from "./src/i18n";
import type { Lang, RtlOverride } from "./src/i18n/format";
import type { Unit } from "./src/logic/units";
import { ImportScreen } from "./src/screens/ImportScreen";
import { OnboardingScreen } from "./src/screens/OnboardingScreen";
import { FirstInstallScreen } from "./src/screens/FirstInstallScreen";
import { GoalsScreen } from "./src/screens/GoalsScreen";
import { HistoryScreen } from "./src/screens/HistoryScreen";
import { AchievementsScreen } from "./src/screens/AchievementsScreen";
import { LiftersLedgerScreen } from "./src/screens/LiftersLedgerScreen";
import { LiftTrendScreen } from "./src/screens/LiftTrendScreen";
import { ExerciseLoadsScreen } from "./src/screens/ExerciseLoadsScreen";
import { SaveWorkoutDayScreen } from "./src/screens/SaveWorkoutDayScreen";
import { SessionDetailScreen } from "./src/screens/SessionDetailScreen";
import { ProgrammeEditScreen } from "./src/screens/ProgrammeEditScreen";
import { ProgrammeSwitchScreen } from "./src/screens/ProgrammeSwitchScreen";
import { InspiredAthletesScreen } from "./src/screens/InspiredAthletesScreen";
import { InspiredAthleteScreen } from "./src/screens/InspiredAthleteScreen";
import { ProgrammeScreen } from "./src/screens/ProgrammeScreen";
import { ProgrammeExposureScreen } from "./src/screens/ProgrammeMoreScreens";
import { StoppedSuggestionsScreen } from "./src/screens/StoppedSuggestionsScreen";
import { ShortWeekScreen } from "./src/screens/ShortWeekScreen";
import { SettingsScreen } from "./src/screens/SettingsScreen";
import { CareerScreen } from "./src/screens/CareerScreen";
import { GymsScreen } from "./src/screens/GymsScreen";
import { GymEditScreen } from "./src/screens/GymEditScreen";
import { PlateCalcScreen } from "./src/screens/PlateCalcScreen";
import { ProgrammeShareScreen } from "./src/screens/ProgrammeShareScreen";
import { ProgramGenerateScreen } from "./src/screens/ProgramGenerateScreen";
import { SingleWorkoutScreen } from "./src/screens/SingleWorkoutScreen";
import { OneOffEditScreen } from "./src/screens/OneOffEditScreen";
import { MusclePriorityScreen } from "./src/screens/MusclePriorityScreen";
import { SportProgramScreen } from "./src/screens/SportProgramScreen";
import { FavoritesScreen } from "./src/screens/FavoritesScreen";
import { TodayScreen } from "./src/screens/TodayScreen";
import { SyncScreen } from "./src/screens/SyncScreen";
import { createAutoSync } from "./src/sync/auto";
import { createCoachLinks } from "./src/sync/coachLinks";
import { createSyncEngine } from "./src/sync/engine";
import { createSecureStoreSecrets } from "./src/sync/secureStore";
import { createFetchTransport } from "./src/sync/transport";

/** Developer Mode "boot" timing starts at module load. */
const BOOT_T0 = perfNow();

// Uncaught JavaScript errors go to the crash log on this phone (never uploaded), then on to the normal handler.
perfMarks.attachStore(fileStore(PERF_FILE_NAME));
// Keep the native splash up until boot is ready (no logo shrink or spinner flash); App hides it once, or after SPLASH_MAX_MS.
SplashScreen.preventAutoHideAsync().catch(() => undefined);
const SPLASH_MAX_MS = 8000;
installCrashHandler(diagnostics, (globalThis as { ErrorUtils?: Parameters<typeof installCrashHandler>[1] }).ErrorUtils);

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

/** Tab icon: the kit's 24 px line icon, with a pill behind it when selected so the selected tab is identifiable beyond colour. */
function TabBarIcon({ name, color, focused }: { name: IconName; color: string; focused: boolean }) {
  const p = usePalette();
  const edition = usePrivateEdition();
  return (
    <View style={{ width: 56, height: TAB_ICON_HEIGHT, borderRadius: edition ? 24 : 16, alignItems: "center", justifyContent: "center", backgroundColor: focused ? (edition ? p.fill : p.tint) : "transparent", borderWidth: 1.5, borderColor: focused ? p.accent : "transparent" }}>
      <Icon name={edition && name === "today" ? "sunflower" : name} color={edition && focused ? p.onFill : color} size={24} />
    </View>
  );
}

function Tabs() {
  const edition = usePrivateEdition();
  const { t, lang } = useI18n();
  const p = usePalette();
  // The container height must include the icon, wrapped labels and the bottom safe area.
  const { fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const tabLayout = tabBarLayout(fontScale, insets.bottom, lang === "ar");
  const icon = (name: IconName) => ({ color, focused }: { color: string; focused: boolean }) => <TabBarIcon name={name} color={color} focused={focused} />;
  // Labels wrap to two lines instead of truncating; they scale with the system font up to 1.4x (the bar itself grows with them).
  const label = (text: string) => ({ color, focused }: { color: string; focused: boolean }) => (
    <AppText maxFontSizeMultiplier={TAB_LABEL_MAX_SCALE} style={{ alignSelf: "stretch", fontSize: 13, fontWeight: focused ? "600" : "400", color, textAlign: "center" }}>{text}</AppText>
  );
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarStyle: { height: tabLayout.height, backgroundColor: p.card, borderTopColor: p.border, paddingTop: tabLayout.paddingTop, ...(edition ? { marginHorizontal: 8, borderRadius: 28, borderWidth: 1, borderColor: p.border, overflow: "hidden" } : {}) },
        tabBarItemStyle: { minHeight: tabLayout.itemHeight },
        tabBarIconStyle: { height: TAB_ICON_HEIGHT },
        tabBarLabelPosition: "below-icon",
        tabBarActiveTintColor: p.accent,
        tabBarInactiveTintColor: p.muted,
        tabBarLabelStyle: { fontFamily: familyFor({ weight: "600", arabic: lang === "ar" }) },
      }}
    >
      <Tab.Screen name="Today" component={TodayScreen} options={{ title: t("today.title"), tabBarLabel: label(t("tab.today")), tabBarAccessibilityLabel: t("tab.today"), tabBarIcon: icon("today") }} />
      <Tab.Screen name="Programme" component={ProgrammeScreen} options={{ title: t("prog.title"), tabBarLabel: label(t("tab.programme")), tabBarAccessibilityLabel: t("tab.programme"), tabBarIcon: icon("plan") }} />
      <Tab.Screen name="History" component={HistoryScreen} options={{ title: t("history.title"), tabBarLabel: label(t("tab.history")), tabBarAccessibilityLabel: t("tab.history"), tabBarIcon: icon("progress") }} />
      <Tab.Screen name="Achievements" component={AchievementsScreen} options={{ title: t("achv.cabinet.title"), tabBarLabel: label(t("tab.cabinet")), tabBarAccessibilityLabel: t("tab.cabinet"), tabBarIcon: icon("trophy") }} />
    </Tab.Navigator>
  );
}

function SetupRoute() {
  const nav = useNavigation<{ goBack: () => void }>();
  return <OnboardingScreen rerun onDone={() => nav.goBack()} />;
}

function Shell(props: { needsOnboarding: boolean; edition: EditionState; onEdition: (s: EditionState) => void; onOnboarded: () => void }) {
  const insets = useSafeAreaInsets();
  const { enabled: developerMode } = useDeveloperMode();
  // "Import my workout history" on the first screen opens Import straight after setup is skipped.
  const [openImport, setOpenImport] = useState(false);
  const [editionRequested, setEditionRequested] = useState(false);
  const { t, direction, lang } = useI18n();
  const isDark = useIsDark();
  const palette = usePalette();
  // One primary accent for the tab bar, headers and the logger (the colours come from the same palette).
  const navTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return { ...base, colors: { ...base.colors, ...navColors(palette) } };
  }, [isDark, palette]);
  const applyEdition = (next: EditionState) => {
    setPrivateEdition(selectedPrivateEdition(next));
    setAppearance(getAppearance());
    setEditionRequested(false);
    props.onEdition(next);
  };
  const changeEditionAppearance = async (enabled: boolean, pin: string) => {
    if (props.edition.kind !== "active") return;
    applyEdition(await setEditionAppearance(createEditionStore(), props.edition, enabled, pin));
  };
  if (shouldShowEditionGate(props.edition, editionRequested)) {
    return <EditionGate state={props.edition} onState={applyEdition} />;
  }
  if (props.needsOnboarding) {
    return (
      <View style={{ flex: 1, direction, paddingTop: insets.top }}>
        <FirstInstallScreen
          onDone={(imp) => {
            setOpenImport(imp === true);
            props.onOnboarded();
          }}
        />
        <StatusBar style={isDark ? "light" : "dark"} />
      </View>
    );
  }
  return (
    // `direction` on the root flips every flex row and the navigation chrome at once, without restarting the app.
    <View style={{ flex: 1, direction }}>
      <NavigationContainer theme={navTheme} direction={direction} initialState={openImport ? { routes: [{ name: "Tabs" }, { name: "Import" }] } : undefined}>
        <Stack.Navigator
          screenOptions={{
            // One title per screen (N-2): the native header is the title; 17 on iOS, 20 on Android, as each platform draws it.
            headerTitleStyle: { fontSize: Platform.select({ ios: 17, default: 20 }), fontFamily: selectedPrivateEdition(props.edition) ? (lang === "ar" ? "ElMessiri_Bold" : "DMSerifDisplay_Regular") : familyFor({ weight: "600", arabic: lang === "ar" }), color: palette.text },
            headerStyle: { backgroundColor: palette.bg },
            headerTintColor: palette.text,
            headerShadowVisible: false,
            contentStyle: { backgroundColor: palette.bg },
            navigationBarColor: palette.bg,
          }}
        >
          <Stack.Screen name="Tabs" component={Tabs} options={{ headerShown: false }} />
          <Stack.Screen name="Workout" component={WorkoutScreen} options={{ title: t("workout.title"), headerShown: false }} />
          <Stack.Screen name="Finish" component={FinishScreen} options={{ title: t("finish.title"), headerBackVisible: false, gestureEnabled: false }} />
          <Stack.Screen name="ProgrammeEdit" component={ProgrammeEditScreen} options={{ title: t("prog.edit.title") }} />
          <Stack.Screen name="ProgrammeExposure" component={ProgrammeExposureScreen} options={{ title: t("prog.exposure.title") }} />
          <Stack.Screen name="Favorites" component={FavoritesScreen} options={{ title: t("fav.title") }} />
          <Stack.Screen name="ProgrammeSwitch" component={ProgrammeSwitchScreen} options={{ title: t("prog.switch.title") }} />
          <Stack.Screen name="InspiredAthletes" component={InspiredAthletesScreen} options={{ headerShown: false }} />
          <Stack.Screen name="InspiredAthlete" component={InspiredAthleteScreen} options={{ headerShown: false }} />
          <Stack.Screen name="Setup" component={SetupRoute} options={{ title: t("ob.welcome") }} />
          <Stack.Screen name="Import" component={ImportScreen} options={{ title: t("import.title") }} />
          <Stack.Screen name="Goals" component={GoalsScreen} options={{ title: t("goals.title") }} />
          <Stack.Screen name="Settings" options={{ title: t("settings.title"), headerBackButtonDisplayMode: "minimal" }}>{() => <SettingsScreen onPersonalize={() => setEditionRequested(true)} unlockedEditionName={props.edition.kind === "active" ? props.edition.edition.displayName : undefined} onEditionAppearance={changeEditionAppearance} />}</Stack.Screen>
          <Stack.Screen name="Data" component={DataScreen} options={{ title: t("data.title") }} />
          <Stack.Screen name="Sync" component={SyncScreen} options={{ title: t("sync.title") }} />
          <Stack.Screen name="Privacy" component={PrivacyScreen} options={{ title: t("privacy.title") }} />
          {__DEV__ ? <Stack.Screen name="PilotChecklist" component={PilotChecklistScreen} options={{ title: t("pilot.title") }} /> : null}
          {developerMode ? <Stack.Screen name="Diagnostics" component={DiagnosticsScreen} options={{ title: t("diag.title") }} /> : null}
          {developerMode ? <Stack.Screen name="DecisionLog" component={DecisionLogScreen} options={{ title: t("dec.title") }} /> : null}
          <Stack.Screen name="SessionDetail" component={SessionDetailScreen} options={{ title: t("history.session.title") }} />
          <Stack.Screen name="SaveWorkoutDay" component={SaveWorkoutDayScreen} options={{ title: t("history.saveAsDay.title") }} />
          <Stack.Screen name="LiftTrend" component={LiftTrendScreen} options={{ title: t("trend.title") }} />
          <Stack.Screen name="Achievements" component={AchievementsScreen} options={{ title: t("achv.cabinet.title") }} />
          <Stack.Screen name="Career" component={CareerScreen} options={{ title: t("career.title") }} />
          <Stack.Screen name="Ledger" component={LiftersLedgerScreen} options={{ title: t("achv.ledger.title") }} />
          <Stack.Screen name="ExerciseLoads" component={ExerciseLoadsScreen} options={{ title: t("loads.title") }} />
          {developerMode ? <Stack.Screen name="StoppedSuggestions" component={StoppedSuggestionsScreen} options={{ title: t("stop.title") }} /> : null}
          <Stack.Screen name="ShortWeek" component={ShortWeekScreen} options={{ title: t("short.title") }} />
          <Stack.Screen name="Why" component={WhyScreen} options={{ title: t("why.title") }} />
          <Stack.Screen name="Gyms" component={GymsScreen} options={{ title: t("gyms.title") }} />
          <Stack.Screen name="GymEdit" component={GymEditScreen} options={{ title: t("gyms.edit") }} />
          <Stack.Screen name="PlateCalc" component={PlateCalcScreen} options={{ title: t("plates.title") }} />
          <Stack.Screen name="ProgrammeShare" component={ProgrammeShareScreen} options={{ title: t("prog.share.title") }} />
          <Stack.Screen name="ProgramGenerate" component={ProgramGenerateScreen} options={{ title: t("coach.build") }} />
          <Stack.Screen name="SingleWorkout" component={SingleWorkoutScreen} options={{ title: t("single.title") }} />
          <Stack.Screen name="OneOffEdit" component={OneOffEditScreen} options={{ title: t("single.editTitle") }} />
          <Stack.Screen name="MusclePriority" component={MusclePriorityScreen} options={{ title: t("coach.priority.title") }} />
          <Stack.Screen name="SportProgram" component={SportProgramScreen} options={{ headerShown: false }} />
        </Stack.Navigator>
      </NavigationContainer>
      <StatusBar style={isDark ? "light" : "dark"} />
    </View>
  );
}

/** A screen that throws while drawing no longer blanks the app: it is logged locally and the lifter gets a way back. */
function Guarded({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const p = usePalette();
  return (
    <ErrorBoundary
      onError={(e) => diagnostics.record("crash", "render", e)}
      fallback={(reset) => (
        <View style={{ flex: 1, padding: space.xl, justifyContent: "center", gap: space.md, backgroundColor: p.bg }}>
          <AppText accessibilityRole="header" style={{ fontSize: 28, fontWeight: "600" }}>{t("diag.crashed.title")}</AppText>
          <AppText>{t("diag.crashed.body")}</AppText>
          <BigButton label={t("diag.crashed.retry")} onPress={reset} />
        </View>
      )}
    >
      {children}
    </ErrorBoundary>
  );
}

export default function App() {
  const fontsReady = useBrandFonts();
  const [boot, setBoot] = useState<{ services: AppServices; lang: Lang; override: RtlOverride; unit: Unit; showSecond: boolean; needsOnboarding: boolean; edition: EditionState } | "error" | "migration_blocked" | null>(null);
  const splashHidden = useRef(false);
  const hideSplash = useCallback(() => {
    if (splashHidden.current) return;
    splashHidden.current = true;
    SplashScreen.hideAsync().catch(() => undefined);
  }, []);
  // Ready, error or migration-blocked all hide it; a slow migration shows BootLoading after the safety timeout instead of a frozen splash.
  useEffect(() => {
    if (fontsReady && boot !== null) hideSplash();
  }, [fontsReady, boot, hideSplash]);
  useEffect(() => {
    const h = setTimeout(hideSplash, SPLASH_MAX_MS);
    return () => clearTimeout(h);
  }, [hideSplash]);

  const [epoch, setEpoch] = useState(0);
  const dbRef = useRef<Db | null>(null);
  const maintRef = useRef<Db | null>(null);
  const skipBackupRef = useRef(false);
  const [failure, setFailure] = useState<BootFailure | null>(null);
  const restart = useCallback(() => {
    setBoot(null);
    setFailure(null);
    setEpoch((e) => e + 1);
  }, []);

  useEffect(() => {
    let stage: BootStage = "open";
    (async () => {
      const db = dbRef.current ?? (dbRef.current = await openExpoDb());
      stage = "backup";
      const deps = { newId: () => Crypto.randomUUID(), now: () => Date.now() };
      // Before an update changes the database layout, keep a full private copy of the data (Step 15 safety rule).
      const safety = await backupBeforeMigrate(
        db,
        deps,
        (name, text) => {
          const f = new File(Paths.document, name);
          if (!f.exists) f.create({ overwrite: true });
          f.write(text);
        },
        (name) => new File(Paths.document, name).textSync(),
      );
      if (safety.error) diagnostics.record("warn", "pre-migration backup", safety.error);
      // No verified copy of the lifter's data: do NOT change the database layout. Stop here with a way out (try again, or knowingly go on).
      if (safety.blocked && !skipBackupRef.current) {
        setBoot("migration_blocked");
        return;
      }
      stage = "migrate";
      const migrated = await migrate(db);
      if (migrated.repaired) diagnostics.record("warn", "schema repaired", new Error(migrated.repaired.join(", ")));
      stage = "repos";
      const repos = createRepos(db, deps);
      await repos.seedIfNeeded();
      await repos.topUpLibrary();
      await preloadEquipmentArt().catch(e => diagnostics.record("warn", "equipment art preload", e));
      const splitLibrary = createSplitLibraryRepo(db, deps, repos);
      const savedOneOffs = createSavedOneOffRepo(db, deps, repos, splitLibrary);
      const workout = createWorkoutRepo(db, deps, { afterFinish: (sessionId) => savedOneOffs.applyAfterSession(sessionId) });
      const finish = createFinishRepo(db, deps, repos, workout);
      const gyms = createGymRepo(db, deps, repos, finish);
      const programmes = createProgrammeRepo(db, deps, repos, finish);
      const onboarding = createOnboardingRepo(db, deps, repos, gyms, programmes);
      const imports = createImportRepo(db, deps, repos, workout, programmes, finish, savedOneOffs);
      const goals = createGoalRepo(db, deps, repos);
      const weekly = createWeeklyRepo(db, deps, repos, goals);
      const shortWeek = createShortWeekRepo(db, deps, repos, programmes, goals);
      const weeklyPlan = createWeeklyPlanRepo(db, deps, repos, goals, programmes, finish, shortWeek);
      await onboarding.markExistingInstall();
      stage = "settings";
      const edition = await readEditionState(createEditionStore()).catch((): EditionState => ({ kind: "standard" }));
      setPrivateEdition(selectedPrivateEdition(edition));
      setAppearance(parseAppearance(await repos.getSetting("appearance")));
      const rejections = createRejectionRepo(db, deps);
      const history = createHistoryRepo(db, deps, repos, finish, { afterSingleWorkoutEdit: (sessionId) => savedOneOffs.applyAfterSession(sessionId) });
      const achievements = createAchievementRepo(db, deps, repos);
      await achievements.ensureBackfill().catch((e) => diagnostics.record("warn", "achievements backfill", e));
      const deload = createDeloadRepo(db, deps, repos, programmes, history, finish, shortWeek);
      const decisions = createDecisionRepo(db);
      const maint = maintRef.current ?? (maintRef.current = await openExpoMaintenanceDb());
      // Capture transactions must not encompass a concurrent workout save on the UI connection.
      const mlEvaluation = createMlEvaluationRepo(maint, deps);
      const data = createDataRepo(db, deps, maint);
      const sync = createSyncEngine(maint, deps, createFetchTransport(), createSecureStoreSecrets());
      const auto = createAutoSync(sync);
      const autoSync = (force?: boolean) => void auto.run(force);
      const reminders = createReminders();
      // Put the scheduled reminders back in step with the settings (and the language). Does nothing when they are off.
      void (async () => {
        const rs = await loadReminderSettings(repos);
        if (rs.on) await syncReminders(reminders, rs, reminderText(await repos.getLanguage()));
      })().catch(() => undefined);
      autoSync(true); // does one local read and nothing else unless the lifter turned Back up and sync on
      setBoot({ services: { db, repos, workout, mlEvaluation, finish, gyms, programmes, splitLibrary, savedOneOffs, onboarding, imports, goals, weekly, weeklyPlan, shortWeek, deload, rejections, history, achievements, decisions, data, restAlerts: createRestAlerts(), reminders, sync, coachLinks: createCoachLinks(sync), autoSync, restart }, lang: await repos.getLanguage(), override: await repos.getRtlOverride(), unit: await repos.getUnits(), showSecond: (await repos.getSetting("second_name")) === "1", needsOnboarding: (await onboarding.getState()) === null, edition });
      perfMark("boot", perfNow() - BOOT_T0);
    })().catch((e) => {
      diagnostics.record("error", "boot", e);
      const f = bootFailure(stage, e, { appSchema: LATEST_VERSION, appVersion: Constants.expoConfig?.version, platform: `${Platform.OS} ${String(Platform.Version)}` });
      if (stage === "open") {
        const clues = sqliteOpenDiagnostics();
        if (clues) f.details += `\n${clues}`;
      }
      // One greppable line in the Xcode / Logcat console: search for "[GAIN boot]".
      console.error(`[GAIN boot] ${f.details.replace(/\n/g, " | ")}`);
      setFailure(f);
      setBoot("error");
    });
  }, [epoch]);

  // Back on screen after being away: sync quietly if (and only if) Back up and sync is on. Throttled to once per 5 minutes.
  useEffect(() => {
    if (!boot || boot === "error" || boot === "migration_blocked") return;
    // Remove a workout Live Activity left behind (app killed, workout finished elsewhere or deleted by a restore).
    const reconcile = () => void workoutLiveActivity.reconcile(() => boot.services.workout.getOpenSession().then(Boolean));
    reconcile();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") {
        boot.services.autoSync();
        reconcile();
      }
    });
    return () => sub.remove();
  }, [boot]);

  const onChange = useMemo(
    () => (key: "language" | "rtl_override" | "units" | "second_name", value: string) => {
      if (boot && boot !== "error" && boot !== "migration_blocked") void boot.services.repos.setSetting(key, value);
    },
    [boot],
  );

  if (boot === null || !fontsReady) return <BootLoading />;
  if (boot === "migration_blocked") {
    return (
      <MigrationBlocked
        onRetry={restart}
        onSkip={() => {
          skipBackupRef.current = true;
          restart();
        }}
      />
    );
  }
  if (boot === "error") return <BootError onRetry={restart} newer={failure?.kind === "db_newer"} details={failure?.details} />;

  return (
    <SafeAreaProvider>
      <ServicesProvider value={boot.services}>
        <I18nProvider initialLang={boot.lang} initialOverride={boot.override} initialUnit={boot.unit} initialShowSecond={boot.showSecond} onChange={onChange}>
          <DeveloperModeProvider>
            <Guarded>
              <Shell needsOnboarding={boot.needsOnboarding} edition={boot.edition} onEdition={(edition) => setBoot((b) => b && b !== "error" && b !== "migration_blocked" ? { ...b, edition } : b)} onOnboarded={() => setBoot((b) => (b && b !== "error" && b !== "migration_blocked" ? { ...b, needsOnboarding: false } : b))} />
            </Guarded>
          </DeveloperModeProvider>
        </I18nProvider>
      </ServicesProvider>
    </SafeAreaProvider>
  );
}
