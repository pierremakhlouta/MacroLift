import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { EXPORT_TABLES, exportAllData } from "@/lib/export";
import { anonClient, createSignedInUser, deleteUser, type TestUser } from "./env";

let alice: TestUser;
let bob: TestUser;

beforeAll(async () => {
  [alice, bob] = await Promise.all([createSignedInUser("export-a"), createSignedInUser("export-b")]);
  const weighIns = (kg: number) => Array.from({ length: 7 }, (_, i) => ({ measured_on: `2026-11-0${i + 1}`, weight_kg: kg + i }));
  const session = randomUUID();
  const exercise = randomUUID();
  const { data: bench } = await alice.db.from("exercises").select("id").eq("name", "Barbell Bench Press").single();
  for (const { error } of [
    await alice.db.from("weight_entries").insert(weighIns(60)),
    await bob.db.from("weight_entries").insert(weighIns(90)),
    await bob.db.from("foods").insert({ owner_id: bob.id, name: "Bob's bar", serving_size: 1, serving_unit: "bar" }),
    await alice.db.from("workout_sessions").insert({ id: session }),
    await alice.db.from("session_exercises").insert({ id: exercise, session_id: session, exercise_id: bench!.id, exercise_name_snapshot: "Barbell Bench Press", position: 0 }),
    await alice.db.from("workout_sets").insert({ id: randomUUID(), session_exercise_id: exercise, position: 0, reps: 8, weight_kg: 60 }),
  ]) expect(error).toBeNull();
});

afterAll(async () => {
  await Promise.all([alice, bob].filter(Boolean).map((u) => deleteUser(u.id)));
});

it("exports every row across pages, once each, and nothing from other accounts", async () => {
  const { tables } = await exportAllData(alice.db, 3);
  expect(Object.keys(tables).sort()).toEqual([...EXPORT_TABLES].sort());
  expect(tables.weight_entries.map((w) => w.weight_kg).sort()).toEqual([60, 61, 62, 63, 64, 65, 66]);
  expect(tables.workout_sets).toMatchObject([{ reps: 8, weight_kg: 60 }]);
  expect(tables.profiles.map((p) => p.id)).toEqual([alice.id]);
  // Built-in exercises are included, so the logged exercise can be looked up in the file.
  expect(tables.exercises.some((e) => e.id === tables.session_exercises[0].exercise_id)).toBe(true);
  expect(JSON.stringify(tables)).not.toContain(bob.id);
});

it("fails instead of giving an empty file when signed out", async () => {
  await expect(exportAllData(anonClient())).rejects.toThrow();
});
