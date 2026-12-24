import { randomUUID } from "node:crypto";
import type { Deps } from "../src/db/driver";
import { migrate } from "../src/db/migrations";
import { createGoalRepo } from "../src/db/goalRepo";
import { createGymRepo } from "../src/db/gymRepo";
import { createImportRepo } from "../src/db/importRepo";
import { createOnboardingRepo } from "../src/db/onboardingRepo";
import { createProgrammeRepo } from "../src/db/programmeRepo";
import { createRepos } from "../src/db/repos";
import { createFinishRepo } from "../src/db/finishRepo";
import { createDataRepo } from "../src/db/dataRepo";
import { createDecisionRepo } from "../src/db/decisionRepo";
import { createAchievementRepo } from "../src/db/achievementRepo";
import { createHistoryRepo } from "../src/db/historyRepo";
import { createRejectionRepo } from "../src/db/rejectionRepo";
import { createDeloadRepo } from "../src/db/deloadRepo";
import { createShortWeekRepo } from "../src/db/shortWeekRepo";
import { createWeeklyRepo } from "../src/db/weeklyRepo";
import { createWeeklyPlanRepo } from "../src/db/weeklyPlanRepo";
import { createWorkoutRepo } from "../src/db/workoutRepo";
import { createSplitLibraryRepo } from "../src/db/splitLibraryRepo";
import { createSavedOneOffRepo } from "../src/db/savedOneOffRepo";
import { openNodeDb } from "./nodeDriver";

export function testDeps(start = 1_700_000_000_000): Deps & { tick: (ms?: number) => void } {
  let t = start;
  return { newId: () => randomUUID(), now: () => t, tick: (ms = 1000) => void (t += ms) };
}

export async function freshDb() {
  const db = openNodeDb();
  await migrate(db);
  const deps = testDeps();
  const repos = createRepos(db, deps);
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
  const rejections = createRejectionRepo(db, deps);
  const history = createHistoryRepo(db, deps, repos, finish, { afterSingleWorkoutEdit: (sessionId) => savedOneOffs.applyAfterSession(sessionId) });
  const achievements = createAchievementRepo(db, deps, repos);
  const deload = createDeloadRepo(db, deps, repos, programmes, history, finish, shortWeek);
  const decisions = createDecisionRepo(db);
  const data = createDataRepo(db, deps);
  return { db, deps, repos, workout, finish, gyms, programmes, onboarding, imports, goals, weekly, weeklyPlan, shortWeek, deload, rejections, history, achievements, decisions, data, splitLibrary, savedOneOffs };
}
