// Gym progress, worked out from completed workouts. Nothing here is stored. Warm-ups never count.
import { daysBetween } from "@/lib/body/trend";
import { toLocalIsoDate } from "@/lib/dates";
import type { LoadType, MuscleGroup } from "@/lib/exercises/catalog";
import { exerciseBest, type DatedSet, type PastExercise } from "./records";
import { bestSet, isLoggedSet, type SummarySet } from "./summary";

export type ProgressWorkout = {
  id: string;
  routine_id: string | null;
  started_at: string;
  exercises: { exercise_id: string | null; exercise_name_snapshot: string; load_type_snapshot: LoadType; sets: SummarySet[] }[];
};

export type Appearance = PastExercise & { workout_id: string; date: string };
export type ExerciseLog = { id: string; name: string; loadType: LoadType; appearances: Appearance[] };

const workingSets = (sets: SummarySet[], loadType: LoadType) => sets.filter((s) => !s.is_warmup && isLoggedSet(s, loadType));

/**
 * Every exercise with logged working sets, appearances oldest first. The latest name and logging
 * style win; appearances logged another way (e.g. reps vs. time) can't be compared and are left out.
 */
export function exerciseLogs(workouts: ProgressWorkout[]): ExerciseLog[] {
  const logs = new Map<string, ExerciseLog>();
  const newestFirst = [...workouts].sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));
  for (const w of newestFirst) {
    for (const ex of w.exercises) {
      const sets = workingSets(ex.sets, ex.load_type_snapshot);
      if (!ex.exercise_id || !sets.length) continue;
      let log = logs.get(ex.exercise_id);
      if (!log) {
        log = { id: ex.exercise_id, name: ex.exercise_name_snapshot, loadType: ex.load_type_snapshot, appearances: [] };
        logs.set(ex.exercise_id, log);
      }
      if (log.loadType !== ex.load_type_snapshot) continue;
      log.appearances.push({
        workout_id: w.id,
        started_at: w.started_at,
        date: toLocalIsoDate(new Date(w.started_at)),
        load_type_snapshot: ex.load_type_snapshot,
        sets,
      });
    }
  }
  for (const log of logs.values()) log.appearances.reverse();
  return [...logs.values()];
}

// ---------------------------------------------------------------------------
// Trend
// ---------------------------------------------------------------------------

/** What "getting better" is measured by, depending on how the exercise is logged. */
export type Metric = "strength" | "reps" | "added" | "assist" | "distance" | "time";

export function metricFor(log: Pick<ExerciseLog, "loadType" | "appearances">): Metric {
  const sets = log.appearances.flatMap((a) => a.sets);
  switch (log.loadType) {
    case "external":
      return sets.some((s) => (s.weight_kg ?? 0) > 0) ? "strength" : "reps";
    case "bodyweight":
      return sets.some((s) => (s.weight_kg ?? 0) > 0) ? "added" : "reps";
    case "assisted":
      return sets.some((s) => s.weight_kg != null) ? "assist" : "reps";
    case "cardio":
      return sets.some((s) => (s.distance_m ?? 0) > 0) ? "distance" : "time";
  }
}

/** Epley estimate of the most weight you could lift once. */
export const estimatedMaxKg = (weightKg: number, reps: number) => (reps === 1 ? weightKg : weightKg * (1 + reps / 30));

/** `tie` settles equal values (e.g. same added weight, more reps); higher is always better. */
type Score = { value: number; tie: number | null };

function scoreSet(s: SummarySet, metric: Metric): Score | null {
  switch (metric) {
    case "strength":
      return s.weight_kg ? { value: estimatedMaxKg(s.weight_kg, s.reps!), tie: null } : null;
    case "reps":
      return { value: s.reps!, tie: null };
    case "added":
      return { value: s.weight_kg ?? 0, tie: s.reps };
    case "assist":
      return s.weight_kg == null ? null : { value: s.weight_kg, tie: s.reps };
    case "distance":
      return s.distance_m ? { value: s.distance_m, tie: s.duration_seconds ? -s.duration_seconds : null } : null;
    case "time":
      return s.duration_seconds ? { value: s.duration_seconds, tie: null } : null;
  }
}

/** Only assistance improves by going down. */
const direction = (metric: Metric) => (metric === "assist" ? -1 : 1);

export type ProgressPoint = Score & { date: string };

/** The best result of each day, oldest first, in canonical units (kg, m, s or reps). */
export function progressPoints(appearances: Appearance[], metric: Metric): ProgressPoint[] {
  const byDay = new Map<string, ProgressPoint>();
  const dir = direction(metric);
  for (const a of appearances) {
    for (const s of a.sets) {
      const score = scoreSet(s, metric);
      if (!score) continue;
      const cur = byDay.get(a.date);
      const gain = cur ? (score.value - cur.value) * dir : 1;
      if (gain > 0 || (gain === 0 && (score.tie ?? -Infinity) > (cur!.tie ?? -Infinity))) byDay.set(a.date, { ...score, date: a.date });
    }
  }
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export type Trend = "up" | "steady" | "down";

/** Days needed before a trend is shown, so one good or bad day doesn't decide it. */
export const MIN_TREND_DAYS = 4;
const NOTICEABLE = 0.025;

const average = (ns: number[]) => ns.reduce((a, b) => a + b, 0) / ns.length;
const relativeChange = (from: number, to: number) => (from === to ? 0 : from === 0 ? Math.sign(to) : (to - from) / Math.abs(from));

/** Compares the first few days with the latest few. Null until there is enough to compare. */
export function trendOf(points: ProgressPoint[], metric: Metric): Trend | null {
  if (points.length < MIN_TREND_DAYS) return null;
  const n = Math.min(3, Math.floor(points.length / 2));
  const first = points.slice(0, n);
  const last = points.slice(-n);
  let change = relativeChange(average(first.map((p) => p.value)), average(last.map((p) => p.value))) * direction(metric);
  if (Math.abs(change) < NOTICEABLE && [...first, ...last].every((p) => p.tie != null)) {
    change = relativeChange(average(first.map((p) => p.tie!)), average(last.map((p) => p.tie!)));
  }
  return change >= NOTICEABLE ? "up" : change <= -NOTICEABLE ? "down" : "steady";
}

// ---------------------------------------------------------------------------
// New bests
// ---------------------------------------------------------------------------

export type NewBest = { exerciseId: string; name: string; loadType: LoadType; set: SummarySet; date: string };

/** Each time an exercise's best set was beaten, oldest first. The first time isn't a "new" best. */
export function newBests(logs: ExerciseLog[]): NewBest[] {
  const found: NewBest[] = [];
  for (const log of logs) {
    let best: SummarySet | null = null;
    for (const a of log.appearances) {
      const top = bestSet({ load_type_snapshot: log.loadType, sets: a.sets });
      if (!top) continue;
      // bestSet keeps the first of two equals, so matching the old best doesn't count.
      const beaten: boolean = best !== null && bestSet({ load_type_snapshot: log.loadType, sets: [best, top] }) === top;
      if (beaten) found.push({ exerciseId: log.id, name: log.name, loadType: log.loadType, set: top, date: a.date });
      if (best === null || beaten) best = top;
    }
  }
  return found.sort((a, b) => a.date.localeCompare(b.date));
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

export const MAIN_MUSCLES: { label: string; muscles: MuscleGroup[] }[] = [
  { label: "Chest", muscles: ["chest"] },
  { label: "Back", muscles: ["upper_back", "lats", "traps", "lower_back"] },
  { label: "Shoulders", muscles: ["shoulders"] },
  { label: "Biceps", muscles: ["biceps"] },
  { label: "Triceps", muscles: ["triceps"] },
  { label: "Core", muscles: ["abs", "obliques"] },
  { label: "Quads", muscles: ["quads"] },
  { label: "Hamstrings", muscles: ["hamstrings"] },
  { label: "Glutes", muscles: ["glutes"] },
  { label: "Calves", muscles: ["calves"] },
];

export type ExerciseProgress = { id: string; name: string; loadType: LoadType; best: DatedSet; days: number; trend: Trend | null };
export type GymOverview = {
  workouts: number;
  perWeek: number;
  newBests: number;
  /** Most often trained first. */
  exercises: ExerciseProgress[];
  /** Average working sets a week, most first. */
  muscles: { label: string; setsPerWeek: number }[];
};

export function gymOverview(args: {
  workouts: ProgressWorkout[];
  musclesOf: (exerciseId: string) => readonly MuscleGroup[];
  /** First day of the period, or null for all time. */
  from: string | null;
  today: string;
}): GymOverview {
  const { from, today } = args;
  const dated = args.workouts.map((w) => ({ w, date: toLocalIsoDate(new Date(w.started_at)) }));
  const inPeriod = dated.filter((d) => !from || d.date >= from).map((d) => d.w);

  // Someone who started two weeks ago is averaged over two weeks, not the whole period.
  const first = dated.reduce((min, d) => (d.date < min ? d.date : min), today);
  const start = from && from > first ? from : first;
  const weeks = Math.max(1, daysBetween(start, today) / 7);

  const exercises = exerciseLogs(inPeriod).flatMap((log): ExerciseProgress[] => {
    const best = exerciseBest(log.appearances, log.loadType);
    if (!best) return [];
    const metric = metricFor(log);
    const points = progressPoints(log.appearances, metric);
    const days = new Set(log.appearances.map((a) => a.date)).size;
    return [{ id: log.id, name: log.name, loadType: log.loadType, best, days, trend: trendOf(points, metric) }];
  });
  exercises.sort((a, b) => b.days - a.days || a.name.localeCompare(b.name));

  const sets = new Map<string, number>();
  for (const ex of inPeriod.flatMap((w) => w.exercises)) {
    if (!ex.exercise_id || ex.load_type_snapshot === "cardio") continue;
    const count = workingSets(ex.sets, ex.load_type_snapshot).length;
    const trained = args.musclesOf(ex.exercise_id);
    for (const m of MAIN_MUSCLES) {
      if (m.muscles.some((x) => trained.includes(x))) sets.set(m.label, (sets.get(m.label) ?? 0) + count);
    }
  }

  return {
    workouts: inPeriod.length,
    perWeek: inPeriod.length / weeks,
    // Compared with everything before it, including before the period.
    newBests: newBests(exerciseLogs(args.workouts)).filter((b) => !from || b.date >= from).length,
    exercises,
    muscles: MAIN_MUSCLES.map((m) => ({ label: m.label, setsPerWeek: (sets.get(m.label) ?? 0) / weeks })).sort((a, b) => b.setsPerWeek - a.setsPerWeek),
  };
}

/** Routine id → when it was last done (ISO timestamp). */
export function routineLastDone(workouts: ProgressWorkout[]): Map<string, string> {
  const last = new Map<string, string>();
  for (const w of workouts) {
    if (!w.routine_id) continue;
    const cur = last.get(w.routine_id);
    if (!cur || Date.parse(w.started_at) > Date.parse(cur)) last.set(w.routine_id, w.started_at);
  }
  return last;
}
