import { describe, expect, it } from "vitest";
import type { LoadType } from "@/lib/exercises/catalog";
import {
  estimatedMaxKg, exerciseLogs, gymOverview, metricFor, newBests, progressPoints, routineLastDone, trendOf, type ProgressWorkout,
} from "./progress";
import type { SummarySet } from "./summary";

const set = (weight_kg: number | null, reps: number | null, extra: Partial<SummarySet> = {}): SummarySet => ({ weight_kg, reps, ...extra });
const run = (distance_m: number | null, duration_seconds: number | null): SummarySet => ({ reps: null, weight_kg: null, distance_m, duration_seconds });

/** Local noon, so the calendar day is the same in every timezone. */
const at = (day: string) => new Date(`${day}T12:00:00`).toISOString();
const workout = (day: string, sets: SummarySet[], { id = "bench", type = "external" as LoadType, routine = null as string | null } = {}): ProgressWorkout => ({
  id: `${day}-${id}`,
  routine_id: routine,
  started_at: at(day),
  exercises: [{ exercise_id: id, exercise_name_snapshot: id, load_type_snapshot: type, sets }],
});

function trendFor(type: LoadType, days: SummarySet[][]) {
  const [log] = exerciseLogs(days.map((sets, i) => workout(`2026-11-0${i + 1}`, sets, { type })));
  const metric = metricFor(log);
  return { metric, trend: trendOf(progressPoints(log.appearances, metric), metric) };
}

describe("estimatedMaxKg", () => {
  it("is the weight itself for one rep and rises with reps", () => {
    expect(estimatedMaxKg(100, 1)).toBe(100);
    expect(estimatedMaxKg(90, 10)).toBeCloseTo(120);
  });
});

describe("trendOf", () => {
  it("needs four days", () => {
    expect(trendFor("external", [[set(60, 8)], [set(70, 8)], [set(80, 8)]]).trend).toBeNull();
  });

  it("counts more reps at the same weight as progress", () => {
    expect(trendFor("external", [[set(60, 6)], [set(60, 7)], [set(60, 9)], [set(60, 10)]])).toEqual({ metric: "strength", trend: "up" });
  });

  it("is steady for small changes and down for a clear drop", () => {
    expect(trendFor("external", [[set(100, 5)], [set(100, 5)], [set(101, 5)], [set(100, 5)]]).trend).toBe("steady");
    expect(trendFor("external", [[set(100, 5)], [set(100, 5)], [set(80, 5)], [set(80, 5)]]).trend).toBe("down");
  });

  it("uses reps for bodyweight, and added weight once there is some", () => {
    expect(trendFor("bodyweight", [[set(null, 6)], [set(null, 7)], [set(null, 9)], [set(null, 10)]])).toEqual({ metric: "reps", trend: "up" });
    // Fewer reps with a belt is still progress.
    expect(trendFor("bodyweight", [[set(null, 12)], [set(null, 12)], [set(10, 6)], [set(10, 6)]])).toEqual({ metric: "added", trend: "up" });
    expect(trendFor("bodyweight", [[set(10, 5)], [set(10, 5)], [set(10, 8)], [set(10, 8)]]).trend).toBe("up");
  });

  it("treats less assistance as progress", () => {
    expect(trendFor("assisted", [[set(30, 8)], [set(30, 8)], [set(20, 8)], [set(15, 8)]])).toEqual({ metric: "assist", trend: "up" });
    expect(trendFor("assisted", [[set(10, 8)], [set(10, 8)], [set(20, 8)], [set(20, 8)]]).trend).toBe("down");
  });

  it("uses distance for cardio, then speed over the same distance, or time without a distance", () => {
    expect(trendFor("cardio", [[run(3000, 900)], [run(3000, 900)], [run(5000, 1600)], [run(5000, 1600)]])).toEqual({ metric: "distance", trend: "up" });
    expect(trendFor("cardio", [[run(5000, 1800)], [run(5000, 1800)], [run(5000, 1600)], [run(5000, 1600)]]).trend).toBe("up");
    expect(trendFor("cardio", [[run(null, 600)], [run(null, 600)], [run(null, 900)], [run(null, 900)]])).toEqual({ metric: "time", trend: "up" });
  });
});

describe("progressPoints", () => {
  it("keeps one best point per day and ignores warm-ups and blank sets", () => {
    const [log] = exerciseLogs([
      workout("2026-11-02", [set(60, 1), set(80, 1), set(200, 1, { is_warmup: true }), set(300, null)]),
      workout("2026-11-02", [set(70, 1)]),
      workout("2026-11-01", [set(50, 1)]),
    ]);
    expect(progressPoints(log.appearances, "strength").map((p) => [p.date, p.value])).toEqual([["2026-11-01", 50], ["2026-11-02", 80]]);
  });
});

describe("newBests", () => {
  it("counts beaten bests only: not the first time, a tie, or a lighter day", () => {
    const logs = exerciseLogs([
      workout("2026-11-01", [set(80, 5)]),
      workout("2026-11-02", [set(80, 5)]),
      workout("2026-11-03", [set(80, 6)]),
      workout("2026-11-04", [set(70, 10)]),
      workout("2026-11-05", [set(85, 3)]),
    ]);
    expect(newBests(logs).map((b) => [b.date, b.set.weight_kg, b.set.reps])).toEqual([["2026-11-03", 80, 6], ["2026-11-05", 85, 3]]);
  });

  it("a slower run over the same distance is not a new best, a faster one is", () => {
    const type = "cardio" as const;
    const logs = exerciseLogs([
      workout("2026-11-01", [run(5000, 1500)], { type }),
      workout("2026-11-02", [run(5000, 1700)], { type }),
      workout("2026-11-03", [run(5000, 1400)], { type }),
    ]);
    expect(newBests(logs).map((b) => b.date)).toEqual(["2026-11-03"]);
  });
});

describe("gymOverview", () => {
  const workouts = [
    workout("2026-08-01", [set(100, 5)]),
    workout("2026-11-10", [set(90, 5), set(90, 5)]),
    workout("2026-11-20", [set(105, 5), set(60, 5, { is_warmup: true })]),
  ];
  const musclesOf = () => ["chest", "triceps", "lats", "upper_back"] as const;

  it("scopes everything to the period but compares new bests with all earlier workouts", () => {
    const o = gymOverview({ workouts, musclesOf, from: "2026-11-01", today: "2026-11-29" });
    expect(o.workouts).toBe(2);
    expect(o.perWeek).toBeCloseTo(0.5);
    expect(o.newBests).toBe(1);
    expect(o.exercises).toMatchObject([{ id: "bench", days: 2, trend: null, best: { set: { weight_kg: 105 } } }]);
  });

  it("averages working sets per muscle, once per muscle area, and lists untrained ones", () => {
    const o = gymOverview({ workouts, musclesOf, from: "2026-11-01", today: "2026-11-29" });
    const by = Object.fromEntries(o.muscles.map((m) => [m.label, m.setsPerWeek]));
    expect(by.Chest).toBeCloseTo(0.75);
    expect(by.Back).toBeCloseTo(0.75); // lats + upper back is still one set
    expect(by.Calves).toBe(0);
  });

  it("averages a new lifter over the time they've trained, and copes with no workouts", () => {
    const recent = ["2026-11-16", "2026-11-18", "2026-11-23", "2026-11-25"].map((d) => workout(d, [set(50, 5)]));
    expect(gymOverview({ workouts: recent, musclesOf, from: "2026-09-01", today: "2026-11-30" }).perWeek).toBeCloseTo(2);
    expect(gymOverview({ workouts: [], musclesOf, from: null, today: "2026-11-30" })).toMatchObject({ workouts: 0, perWeek: 0, newBests: 0, exercises: [] });
  });
});

describe("routineLastDone", () => {
  it("keeps the latest time per routine", () => {
    const m = routineLastDone([workout("2026-11-01", [], { routine: "a" }), workout("2026-11-05", [], { routine: "a" }), workout("2026-11-06", [])]);
    expect([...m]).toEqual([["a", at("2026-11-05")]]);
  });
});
