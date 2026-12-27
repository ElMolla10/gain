import type { GymFingerprint, LineIdentity, LoggedSet, Proposal } from "@gain/engine";
import type { LoadSource } from "../db/exerciseGrid";
import type { Repos } from "../db/repos";
import type { TargetRow } from "../db/finishRepo";
import type { MilestoneSession } from "./personalProgress";
import type { Prefill } from "./workoutRows";
import type { ReturnStage } from "./returnToTraining";

export type DayEx = Awaited<ReturnType<Repos["listDayExercises"]>>[number] & { loadSource?: LoadSource };
/** What is shown for one program slot today: the program's exercise, or the one swapped in for today. `slot` = the program's exercise id. */
export type Disp = DayEx & { slot: string };
export interface ExInfo {
  proposal: Proposal;
  personalHistory?: MilestoneSession[];
  line: LineIdentity;
  lineId: string;
  last: { performedAt: string; sets: LoggedSet[] } | null;
  /** Display history is independent of the comparable line used by the coach. */
  previous?: { any: ExInfo["last"]; routine: ExInfo["last"] };
  /** The target written when the previous workout was finished, if any. */
  stored: TargetRow | null;
  prefill: Prefill;
  /** The same prefill before any Ease In / "Feeling tired" easing. Absent = same as `prefill`. */
  basePrefill?: Prefill;
  /** Planned CSV import: one target per set from the file. */
  prescribedSets?: Prefill[];
}

export interface LoadedWorkout {
  sessionId: string;
  resumed: boolean;
  startedAt: number;
  pausedMs: number;
  pausedAt: number | null;
  gym: GymFingerprint;
  slots: DayEx[];
  info: Record<string, ExInfo>;
  comebackStage?: ReturnStage | null;
  /** "Feeling tired" for this workout only (session.tired). Same thing as the details panel's "Unusually fatigued". */
  tired?: boolean;
  /** The day's name ("Upper A"), shown as the logger's title so a glance confirms which session is open. */
  dayName?: string;
  /** Started with "Start empty workout": no pre-selected exercises, filled in as the lifter trains. */
  empty?: boolean;
  /** Effective training style for this session. Null = keep the stored sets, reps and loads. */
  trainingStyle?: "intensity" | "volume" | null;
}
