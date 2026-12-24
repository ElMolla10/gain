import { isTrustedWorkingSet } from "@gain/engine";
import type { SessionSummary } from "../db/finishRepo";
import type { SessionDetail } from "../db/historyRepo";
import { formatLoad, isolateLtr, NBSP, translate, type Lang } from "../i18n/format";
import { quantityText, setQuantity } from "./quantity";
import { sessionMinutes } from "./historyRows";
import { kgToUnit, unitToKg, weightText, unitLabel, type Unit } from "./units";
import { formatDay } from "./dateText";

/** Real logged-set statistics. Do not treat warm-ups, drops, questionable sets or holds as rep-based volume. */
export function workoutRecapStats(detail: SessionDetail, summary: SessionSummary) {
  const trusted = detail.exercises.flatMap(ex => ex.measure === "reps"
    ? ex.sets.filter(isTrustedWorkingSet)
    : []);
  const volumeKg = trusted.reduce((v, s) => v + s.load * s.reps, 0);
  return {
    exercises: summary.totals.exercises,
    sets: summary.totals.counted,
    volumeKg,
    durationMinutes: sessionMinutes(detail.startedAt, detail.finishedAt, detail.imported, detail.pausedMs),
    personalBests: personalBestExercises(summary).length,
  };
}

/** An estimate shown at a sensible precision: 0.5 kg or 1 lb (never "76.667 kg") (design QA D-R5). */
export function estimateKg(kg: number, unit: Unit): number {
  return unit === "kg" ? Math.round(kg * 2) / 2 : unitToKg(Math.round(kgToUnit(kg, "lb")), "lb");
}

/** Exercises of this session that set at least one personal best (one per exercise, however many kinds of record it hit). */
export function personalBestExercises(summary: SessionSummary): SessionSummary["exercises"] {
  return summary.exercises.filter(ex => !ex.firstTime && !!ex.top && ex.records.length > 0);
}

/** One personal best per exercise, split so the name can be emphasised and the value stays plain. */
export interface PersonalBestLine { name: string; value: string }

/**
 * Personal-best lines, one per exercise. On screen (default) loads keep their isolates and no-break spaces (S-1); plain strips the
 * isolates for the plain-text share message.
 * - heaviest load and estimated max: "16 kg (est. max 20.5 kg)"; only the heaviest load: "16 kg"; only the estimated max: "est. max 20.5 kg".
 * - Other kinds of record (most reps at a load, heaviest N-rep set, longest hold) keep their own wording, joined on the same line.
 */
export function personalBestEntries(summary: SessionSummary, lang: Lang, unit: Unit, opts: { plain?: boolean } = {}): PersonalBestLine[] {
  const strip = (s: string) => (opts.plain ? s.replace(/[⁦-⁩]/g, "") : s);
  const t = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) => strip(translate(lang, key, params));
  const fmt = (kg: number) => strip(formatLoad(kg, lang, unit));
  return personalBestExercises(summary).flatMap(ex => {
    const name = lang === "ar" ? ex.nameAr : ex.nameEn;
    const has = (k: string) => (ex.records as string[]).includes(k);
    const est = has("e1rm") && ex.estimated1rm != null ? t("finish.pb.estMax", { load: fmt(estimateKg(ex.estimated1rm, unit)) }) : null;
    const parts: string[] = [];
    if (has("load")) parts.push(est ? t("finish.pb.loadWithEst", { load: fmt(ex.top!.load), est }) : fmt(ex.top!.load));
    else if (est) parts.push(est);
    if (has("reps_at_load")) parts.push(t("finish.record.reps", { load: fmt(ex.top!.load), reps: ex.top!.reps }));
    if (has("rep") && ex.repPr) parts.push(t("finish.record.rep", { load: fmt(ex.repPr.load), reps: ex.repPr.reps }));
    if (has("quantity_at_load") && ex.top?.quantity !== undefined && ex.measure) {
      const q = quantityText(ex.top.quantity, ex.measure, { s: t("qty.s"), m: t("qty.m") });
      parts.push(ex.top.load > 0 ? t("finish.record.quantity", { load: fmt(ex.top.load), q }) : t("finish.record.quantityBare", { q }));
    }
    return parts.length ? [{ name, value: parts.join(" · ") }] : [];
  });
}

/** Personal-best lines as plain strings, "Name: value", one per exercise. */
export function personalBestLines(summary: SessionSummary, lang: Lang, unit: Unit, opts: { plain?: boolean } = {}): string[] {
  return personalBestEntries(summary, lang, unit, opts).map(({ name, value }) => name + ": " + value);
}

/** Human-readable, plain-text workout sharing. All data stays on-device until the user opens the system share sheet. */
export function formatWorkoutShareText(detail: SessionDetail, summary: SessionSummary, lang: Lang, unit: Unit): string {
  const t = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) => translate(lang, key, params).replace(/[\u2066\u2069]/g, "");
  const stats = workoutRecapStats(detail, summary);
  const pb = personalBestLines(summary, lang, unit, { plain: true });
  const label = unitLabel(unit, lang);
  const date = formatDay(detail.finishedAt, lang);
  const lines = [
    `GAIN · ${detail.empty ? t("today.emptyWorkout.name") : detail.single ? t("single.name") : detail.dayName}`,
    date,
    `${t("recap.exercises")}: ${stats.exercises}  ·  ${t("workout.stat.sets")}: ${stats.sets}`,
    `${t("workout.stat.volume")}: ${Math.round(kgToUnit(stats.volumeKg, unit))} ${label}`,
    ...(stats.durationMinutes === null ? [] : [`${t("workout.stat.duration")}: ${stats.durationMinutes} ${t("workout.dur.m")}`]),
  ];
  if (pb.length > 0) lines.push("", `🏆 ${t("recap.personalBests")} (${pb.length})`, ...pb.map(x => `• ${x}`));
  for (const ex of detail.exercises) {
    lines.push("", lang === "ar" ? ex.nameAr : ex.nameEn);
    ex.sets.forEach((s, i) => {
      const load = `${weightText(s.load, unit)} ${label}`;
      const q = ex.measure === "reps"
        ? `${s.reps} ${t("workout.col.reps")}`
        : `${quantityText(setQuantity(s, ex.measure), ex.measure, { s: t("qty.s"), m: t("qty.m") })}`;
      const tags = [
        ...(s.warmup ? [t("history.warmup")] : []),
        ...(!s.warmup && s.tags.includes("drop") ? [t("history.drop")] : []),
        ...(!s.warmup && s.tags.includes("failure") ? [t("history.failure")] : []),
        ...(s.outlierStatus === "unconfirmed" ? [t("history.unconfirmed")] : []),
        ...(s.outlierStatus === "rejected" ? [t("history.rejected")] : []),
        ...(s.rir !== null && !s.warmup && ex.measure === "reps" ? [t("history.rir", { n: s.rir })] : []),
      ];
      lines.push(`${i + 1}. ${load} × ${q}${tags.length ? ` (${tags.join(", ")})` : ""}`);
    });
  }
  return lines.join("\n").trim();
}

/** Concrete changes, with the relevant earlier performance rather than an implied population rank. */
export function improvementLines(summary: SessionSummary, lang: Lang, unit: Unit): string[] {
  const t = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) => translate(lang, key, params);
  // Language order with isolated numbers (S-1/F-2): "57.5 كجم × 8" reads correctly from the right.
  const performance = (load: number, q: number, measure: "reps" | "time" | "distance") => `${formatLoad(load, lang, unit)}${NBSP}×${NBSP}${isolateLtr(measure === "reps" ? String(q) : quantityText(q, measure, { s: t("qty.s"), m: t("qty.m") }))}`;
  return summary.exercises.flatMap(ex => {
    if (!ex.top || !ex.counted) return [];
    const exercise = lang === "ar" ? ex.nameAr : ex.nameEn;
    if (ex.firstTime) return [t("progress.baseline", { exercise })];
    if (!ex.records.length) return [];
    const before = ex.records.includes("load") ? ex.previousTop : ex.previousAtLoad != null ? { load: ex.top.load, quantity: ex.previousAtLoad } : null;
    if (!before) return [];
    const measure = ex.measure ?? "reps";
    return [t("progress.beforeAfter", { exercise, before: performance(before.load, before.quantity, measure), after: performance(ex.top.load, ex.top.quantity ?? ex.top.reps, measure) })];
  });
}
