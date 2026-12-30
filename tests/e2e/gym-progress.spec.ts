import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { toLocalIsoDate } from "@/lib/dates";
import { expectNoA11yViolations, expectNoHorizontalScroll, signInAsNewUser } from "./helpers";

type User = Awaited<ReturnType<typeof signInAsNewUser>>;
type SetInput = { reps?: number; weight_kg?: number; is_warmup?: boolean };

async function logWorkout(user: User, daysAgo: number, exercises: { name: string; sets: SetInput[] }[]) {
  const startedAt = new Date(Date.now() - daysAgo * 86_400_000).toISOString();
  const sessionId = randomUUID();
  expect((await user.db.from("workout_sessions").insert({ id: sessionId, name: "Gym", status: "completed", started_at: startedAt, completed_at: startedAt })).error).toBeNull();
  for (const [position, ex] of exercises.entries()) {
    const { data } = await user.db.from("exercises").select("id, load_type").eq("name", ex.name).single();
    const exId = randomUUID();
    expect((await user.db.from("session_exercises").insert({
      id: exId, session_id: sessionId, exercise_id: data!.id, exercise_name_snapshot: ex.name, load_type_snapshot: data!.load_type, position,
    })).error).toBeNull();
    // Sent in reverse, so the page has to put them back in order.
    const rows = ex.sets.map((s, i) => ({ id: randomUUID(), session_exercise_id: exId, position: i, reps: s.reps ?? null, weight_kg: s.weight_kg ?? null, is_warmup: s.is_warmup ?? false }));
    expect((await user.db.from("workout_sets").insert(rows.reverse())).error).toBeNull();
  }
}

test("gym progress: stats, exercise trends, muscles, and an exercise's own page @responsive", async ({ page }) => {
  const user = await signInAsNewUser(page, "gym-progress");
  await page.goto("/progress");
  await expect(page.getByText("No finished workouts yet")).toBeVisible();

  const bench = "Barbell Bench Press";
  await logWorkout(user, 200, [{ name: bench, sets: [{ reps: 5, weight_kg: 50 }] }]);
  await logWorkout(user, 28, [{ name: bench, sets: [{ reps: 8, weight_kg: 60 }] }]);
  await logWorkout(user, 21, [{ name: bench, sets: [{ reps: 8, weight_kg: 62.5 }] }, { name: "Pull-Up", sets: [{ reps: 6 }] }]);
  await logWorkout(user, 14, [{ name: bench, sets: [{ reps: 8, weight_kg: 65 }] }]);
  await logWorkout(user, 7, [{ name: bench, sets: [{ reps: 5, weight_kg: 150, is_warmup: true }, { reps: 8, weight_kg: 70 }, { reps: 6, weight_kg: 70 }] }]);
  await page.reload();

  const stat = (label: string) => page.locator("dl > div").filter({ hasText: label }).locator("dd");
  await expect(stat("Workouts")).toHaveText("4");
  await expect(stat("New bests")).toHaveText("4");
  const list = page.getByRole("region", { name: "Your exercises" });
  await expect(list.getByRole("link", { name: /Barbell Bench Press/ })).toContainText("Best 70 kg × 8");
  await expect(list.getByRole("link", { name: /Barbell Bench Press/ })).toContainText("Improving");
  await expect(list.getByRole("link", { name: /Pull-Up/ })).toContainText("Too early to tell");
  await expect(page.getByRole("region", { name: "Weekly sets per muscle" })).toContainText("Chest");
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);

  // The period scopes everything.
  await page.getByText("All", { exact: true }).click();
  await expect(stat("Workouts")).toHaveText("5");

  await list.getByRole("link", { name: /Barbell Bench Press/ }).click();
  await page.waitForURL(/\/progress\/exercises\//);
  await expect(page.getByRole("heading", { level: 1, name: bench })).toBeVisible();
  await expect(page.getByRole("region", { name: "Best set" })).toContainText("70 kg × 8");
  await expect(page.getByRole("img", { name: /strength, 5 days/ })).toBeVisible();
  const rows = page.getByRole("table", { name: /by workout, newest first/ }).getByRole("row");
  await expect(rows).toHaveCount(6);
  await expect(rows.nth(1)).toContainText("70 kg × 870 kg × 6"); // in logged order, no warm-up
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);

  // Dashboard summary.
  await page.goto("/dashboard");
  await expect(page.getByRole("region", { name: "Recent progress" })).toContainText("Barbell Bench Press 70 kg × 8");

  // Body tab keeps weigh-ins.
  await user.db.from("weight_entries").insert({ measured_on: toLocalIsoDate(new Date()), weight_kg: 80 });
  await page.goto("/progress");
  await page.getByRole("link", { name: "Body", exact: true }).click();
  await page.waitForURL("**/progress/body");
  await expect(page.getByRole("table", { name: "Weigh-ins, newest first" })).toContainText("80 kg");
  await user.cleanup();
});
