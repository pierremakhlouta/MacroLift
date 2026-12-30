import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { expectNoA11yViolations, expectNoHorizontalScroll, signInAsNewUser } from "./helpers";

const status = (page: Page) => page.getByRole("status").filter({ hasText: /Saved|Saving|Not synced|Needs your choice/ }).first();
const weight = (page: Page, exercise: string, n: number) => page.getByLabel(new RegExp(`^${exercise}, set ${n} (weight|\\+ weight|assist) in`));
const reps = (page: Page, exercise: string, n: number) => page.getByLabel(`${exercise}, set ${n} reps`);

type User = Awaited<ReturnType<typeof signInAsNewUser>>;

async function createRoutine(user: User, name: string, exercise: string, targets: { sets?: number; reps?: number } = {}) {
  const { data: ex } = await user.db.from("exercises").select("id").eq("name", exercise).single();
  const id = randomUUID();
  const { error } = await user.db.rpc("save_routine", {
    p_id: id,
    p_name: name,
    p_notes: "",
    p_items: [{
      id: randomUUID(), exercise_id: ex!.id, notes: null,
      target_sets: targets.sets ?? null, target_reps_min: targets.reps ?? null, target_reps_max: targets.reps ?? null,
    }],
  });
  expect(error).toBeNull();
  return id;
}

/** Start a one-exercise routine; it has no targets, so it opens with one blank set. */
async function startRoutine(page: Page, user: User, exercise = "Barbell Bench Press", name = "My routine") {
  await createRoutine(user, name, exercise);
  await page.goto("/workouts");
  await page.getByRole("button", { name: `Start ${name}` }).click();
  await page.waitForURL("**/workouts/active");
}

test("log sets in imperial units, autosave, and resume after a refresh", async ({ page }) => {
  const user = await signInAsNewUser(page, "wk-log");
  await user.db.from("profiles").update({ unit_system: "imperial" }).eq("id", user.id);
  await startRoutine(page, user);

  await weight(page, "Barbell Bench Press", 1).fill("135");
  await reps(page, "Barbell Bench Press", 1).fill("8");
  await expect(status(page)).toHaveText(/Saved/);

  // New set carries the weight over; reps start blank.
  await page.getByRole("button", { name: "Add set to Barbell Bench Press" }).click();
  await expect(weight(page, "Barbell Bench Press", 2)).toHaveValue("135");
  await expect(reps(page, "Barbell Bench Press", 2)).toHaveValue("");
  await reps(page, "Barbell Bench Press", 2).fill("6");

  // Refresh immediately (before the debounced upload): nothing is lost.
  await page.reload();
  await expect(reps(page, "Barbell Bench Press", 2)).toHaveValue("6");
  await expect(weight(page, "Barbell Bench Press", 1)).toHaveValue("135");
  await expect(status(page)).toHaveText(/Saved/);

  const { data } = await user.db.from("workout_sets").select("reps, weight_kg").order("position");
  expect(data!.map((s) => s.reps)).toEqual([8, 6]);
  expect(data![0].weight_kg).toBeCloseTo(61.235, 3); // stored canonically in kg
  await user.cleanup();
});

test("invalid input is flagged and not saved; blank stays blank", async ({ page }) => {
  const user = await signInAsNewUser(page, "wk-invalid");
  await startRoutine(page, user);
  await reps(page, "Barbell Bench Press", 1).fill("8.5");
  await expect(page.getByText("Enter a whole number")).toBeVisible();
  await weight(page, "Barbell Bench Press", 1).fill("-20");
  await expect(page.getByText("Can't be negative")).toBeVisible();
  await reps(page, "Barbell Bench Press", 1).fill("");
  await weight(page, "Barbell Bench Press", 1).fill("");
  await expect(status(page)).toHaveText(/Saved/);
  const { data } = await user.db.from("workout_sets").select("reps, weight_kg");
  expect(data).toEqual([{ reps: null, weight_kg: null }]);
  await user.cleanup();
});

test("keeps edits while offline and uploads them on reconnect", async ({ page, context }) => {
  const user = await signInAsNewUser(page, "wk-offline");
  await startRoutine(page, user);
  await expect(status(page)).toHaveText(/Saved/);

  await context.setOffline(true);
  await weight(page, "Barbell Bench Press", 1).fill("80");
  await reps(page, "Barbell Bench Press", 1).fill("5");
  await expect(status(page)).toHaveText(/Not synced/);
  await expect(page.getByText(/You're offline\. Changes are kept on this device/)).toBeVisible();

  // Nothing claimed as saved while offline.
  let server = await user.db.from("workout_sets").select("reps");
  expect(server.data).toEqual([{ reps: null }]);

  await context.setOffline(false);
  await expect(status(page)).toHaveText(/Saved/, { timeout: 15_000 });
  server = await user.db.from("workout_sets").select("reps, weight_kg");
  expect(server.data).toEqual([{ reps: 5, weight_kg: 80 }]);
  await user.cleanup();
});

test("finish shows a summary, then history shows summaries with expandable details", async ({ page }) => {
  const user = await signInAsNewUser(page, "wk-finish");
  await startRoutine(page, user);
  await page.getByLabel("Workout name").fill("Chest day");
  await weight(page, "Barbell Bench Press", 1).fill("60");
  await reps(page, "Barbell Bench Press", 1).fill("10");
  await page.getByRole("button", { name: "Add exercise" }).click();
  await page.getByRole("dialog").getByLabel("Search exercises").fill("pull-up");
  await page.getByRole("dialog").getByRole("button", { name: /^Pull-Up/ }).click();
  await reps(page, "Pull-Up", 1).fill("8");

  await page.getByRole("button", { name: "Finish workout" }).click();
  const dialog = page.getByRole("dialog", { name: "Finish workout?" });
  await expect(dialog.getByText("Sets logged")).toBeVisible();
  await dialog.getByRole("button", { name: "Finish workout" }).click();

  await page.waitForURL(/\/workouts\/history\/[0-9a-f-]{36}\?finished=1$/);
  await expect(page.getByText("Workout saved")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Chest day" })).toBeVisible();
  // Volume counts only the weighted exercise; bodyweight sets are reported separately.
  await expect(page.getByText("600 kg")).toBeVisible();
  await expect(page.getByText(/Includes 1 bodyweight\/assisted set, not counted in volume/)).toBeVisible();
  await expect(page.getByRole("cell", { name: "60 kg × 10" })).toBeVisible();

  await page.goto("/workouts/history");
  const card = page.getByRole("article", { name: /Chest day/ });
  const toggle = card.getByRole("button", { name: /Chest day/ });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(card).toContainText("2 exercises · 2 sets · 600 kg");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(card.getByRole("cell", { name: "8 reps" })).toBeVisible();

  // No active workout remains.
  await page.goto("/workouts");
  await expect(page.getByRole("button", { name: "Start My routine" })).toBeEnabled();
  await user.cleanup();
});

test("start from a routine shows target snapshots and pre-filled blank sets", async ({ page }) => {
  const user = await signInAsNewUser(page, "wk-routine");
  await createRoutine(user, "Leg Day", "Barbell Back Squat", { sets: 3, reps: 5 });
  await page.goto("/workouts");
  await page.getByRole("button", { name: "Start Leg Day" }).click();
  await page.waitForURL("**/workouts/active");
  await expect(page.getByText("Target 3 × 5")).toBeVisible();
  await expect(page.getByText(/from Leg Day/)).toBeVisible();
  for (const n of [1, 2, 3]) await expect(reps(page, "Barbell Back Squat", n)).toHaveValue("");

  // A second start is not possible while one is active: it resumes instead.
  await page.goto("/workouts");
  await expect(page.getByRole("button", { name: "Start Leg Day" })).toBeDisabled();
  await page.getByRole("link", { name: "Resume workout" }).click();
  await page.waitForURL("**/workouts/active");
  await user.cleanup();
});

test("undo a removed set and discard a workout", async ({ page }) => {
  const user = await signInAsNewUser(page, "wk-undo");
  await startRoutine(page, user);
  await reps(page, "Barbell Bench Press", 1).fill("5");
  await page.getByRole("button", { name: "Add set to Barbell Bench Press" }).click();
  await reps(page, "Barbell Bench Press", 2).fill("4");

  await page.getByRole("button", { name: "Remove Barbell Bench Press, set 2" }).click();
  await expect(reps(page, "Barbell Bench Press", 2)).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(reps(page, "Barbell Bench Press", 2)).toHaveValue("4");
  await expect(status(page)).toHaveText(/Saved/);
  const { count } = await user.db.from("workout_sets").select("id", { count: "exact", head: true });
  expect(count).toBe(2);

  await page.getByRole("button", { name: "Discard workout" }).click();
  await page.getByRole("dialog", { name: "Discard this workout?" }).getByRole("button", { name: "Discard workout" }).click();
  await page.waitForURL("**/workouts");
  await expect(page.getByRole("button", { name: "Start My routine" })).toBeEnabled();
  await expect.poll(async () => (await user.db.from("workout_sessions").select("id")).data?.length).toBe(0);
  await user.cleanup();
});

test("conflicting edits from another device are surfaced, not overwritten", async ({ page, browser }) => {
  const user = await signInAsNewUser(page, "wk-conflict");
  await startRoutine(page, user);
  await expect(status(page)).toHaveText(/Saved/);

  // Second device: same account, separate browser context.
  const other = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const pageB = await other.newPage();
  await pageB.goto("/login");
  await pageB.getByLabel("Email").fill(user.email);
  await pageB.getByLabel("Password").fill(user.password);
  await pageB.getByRole("button", { name: "Sign in" }).click();
  await pageB.waitForURL("**/dashboard");
  await pageB.getByRole("link", { name: "Resume workout" }).click();
  await reps(pageB, "Barbell Bench Press", 1).fill("5");
  await expect(status(pageB)).toHaveText(/Saved/);

  await reps(page, "Barbell Bench Press", 1).fill("9");
  const dialog = page.getByRole("dialog", { name: "This workout changed somewhere else" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Nothing has been overwritten")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Close" })).toHaveCount(0);
  let server = await user.db.from("workout_sets").select("reps");
  expect(server.data).toEqual([{ reps: 5 }]);

  await dialog.getByRole("button", { name: "Use the saved version" }).click();
  await expect(dialog).toBeHidden();
  await expect(reps(page, "Barbell Bench Press", 1)).toHaveValue("5");

  // Now the other direction: keep this device's version.
  await reps(pageB, "Barbell Bench Press", 1).fill("6");
  await expect(status(pageB)).toHaveText(/Saved/);
  await reps(page, "Barbell Bench Press", 1).fill("7");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Keep this device's version" }).click();
  await expect(status(page)).toHaveText(/Saved/);
  server = await user.db.from("workout_sets").select("reps");
  expect(server.data).toEqual([{ reps: 7 }]);

  await other.close();
  await user.cleanup();
});

test("workout pages are accessible and fit the viewport @responsive", async ({ page }) => {
  const user = await signInAsNewUser(page, "wk-a11y");
  await startRoutine(page, user);
  await weight(page, "Barbell Bench Press", 1).fill("100");
  await reps(page, "Barbell Bench Press", 1).fill("5");
  await expect(status(page)).toHaveText(/Saved/);
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);

  await page.getByRole("button", { name: "Finish workout" }).click();
  await expectNoA11yViolations(page);
  await page.getByRole("dialog").getByRole("button", { name: "Finish workout" }).click();
  await page.waitForURL(/\/workouts\/history\//);
  await expect(page.getByText("Workout saved")).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);

  await page.goto("/workouts/history");
  await page.getByRole("button", { name: /Barbell Bench Press|Workout/ }).first().click();
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);
  await user.cleanup();
});

test("cardio is logged as distance and time, not weight and reps", async ({ page }) => {
  const user = await signInAsNewUser(page, "wk-cardio");
  await startRoutine(page, user, "Treadmill", "Run");

  const distance = page.getByLabel("Treadmill, set 1 distance in km");
  const time = page.getByLabel("Treadmill, set 1 time, in minutes or minutes:seconds");
  await expect(distance).toBeVisible();
  await expect(page.getByLabel("Treadmill, set 1 reps")).toHaveCount(0);
  await expect(page.getByLabel(/^Treadmill, set 1 weight/)).toHaveCount(0);

  await time.fill("25:61");
  await expect(page.getByText("Use minutes or mm:ss")).toBeVisible();
  await time.fill("25:30");
  await distance.fill("5");
  await expect(page.getByRole("status").filter({ hasText: /Saved/ }).first()).toBeVisible();
  await expectNoA11yViolations(page);

  const { data } = await user.db.from("workout_sets").select("duration_seconds, distance_m, reps, weight_kg, completed");
  expect(data).toEqual([{ duration_seconds: 1530, distance_m: 5000, reps: null, weight_kg: null, completed: true }]);

  await page.getByRole("button", { name: "Finish workout" }).click();
  const dialog = page.getByRole("dialog", { name: "Finish workout?" });
  await expect(dialog.getByText("Cardio time")).toBeVisible();
  await dialog.getByRole("button", { name: "Finish workout" }).click();
  await page.waitForURL(/\/workouts\/history\/[0-9a-f-]{36}\?finished=1$/);
  await expect(page.getByRole("cell", { name: "5 km in 25 min 30 s" })).toBeVisible();
  await expect(page.getByText("Volume").locator("..")).toContainText("—");

  await page.goto("/workouts/history");
  await expect(page.getByRole("article", { name: /Run/ })).toContainText("1 exercise · 1 set · 5 km");
  await user.cleanup();
});

test("a custom exercise can be set up as cardio", async ({ page }) => {
  const user = await signInAsNewUser(page, "wk-cardio-custom");
  await page.goto("/workouts/exercises");
  await page.getByRole("button", { name: /New exercise|Create exercise/ }).first().click();
  const d = page.getByRole("dialog");
  await d.getByLabel("Exercise name").fill("Hill sprints");
  await d.getByRole("checkbox", { name: "Cardio" }).check();
  await d.getByRole("radio", { name: /Time and distance/ }).check();
  await d.getByRole("button", { name: "Create exercise" }).click();
  await expect(d).toBeHidden();
  const { data } = await user.db.from("exercises").select("load_type").eq("name", "Hill sprints").single();
  expect(data!.load_type).toBe("cardio");
  await user.cleanup();
});

test("each exercise shows its best set from any earlier workout, not just the same routine", async ({ page }) => {
  const user = await signInAsNewUser(page, "wk-records");
  const { data: bench } = await user.db.from("exercises").select("id").eq("name", "Barbell Bench Press").single();
  const past = async (startedAt: string, routine: string | null, sets: { reps: number; weight_kg: number; is_warmup?: boolean }[]) => {
    const sessionId = randomUUID();
    const exId = randomUUID();
    for (const { error } of [
      await user.db.from("workout_sessions").insert({
        id: sessionId, name: routine, routine_name_snapshot: routine, status: "completed", started_at: startedAt, completed_at: startedAt,
      }),
      await user.db.from("session_exercises").insert({
        id: exId, session_id: sessionId, exercise_id: bench!.id, exercise_name_snapshot: "Barbell Bench Press", position: 0,
      }),
      await user.db.from("workout_sets").insert(sets.map((s, i) => ({ id: randomUUID(), session_exercise_id: exId, position: i, ...s, is_warmup: s.is_warmup ?? false }))),
    ]) expect(error).toBeNull();
  };
  await past("2026-10-20T10:00:00Z", "Push A", [{ reps: 5, weight_kg: 80 }, { reps: 8, weight_kg: 70 }]);
  await past("2026-11-03T10:00:00Z", "Upper", [{ reps: 10, weight_kg: 100, is_warmup: true }, { reps: 8, weight_kg: 60 }, { reps: 6, weight_kg: 65 }]);

  // A brand new routine still finds the bench history.
  await startRoutine(page, user);
  const card = page.getByRole("region", { name: "1. Barbell Bench Press" });
  // 80 × 5 beats the later 65 × 6 and the 100 kg warm-up.
  await expect(card.getByText(/^Best 80 kg × 5 · /)).toBeVisible();
  await expect(card.getByText("Last time")).toHaveCount(0);

  // An exercise never logged before says so.
  await page.getByRole("button", { name: "Add exercise" }).click();
  await page.getByRole("dialog").getByLabel("Search exercises").fill("pull-up");
  await page.getByRole("dialog").getByRole("button", { name: /^Pull-Up/ }).click();
  await expect(page.getByRole("region", { name: "2. Pull-Up" }).getByText("First time logging this exercise")).toBeVisible();
  await expectNoA11yViolations(page);
  await user.cleanup();
});

test("workouts start from routines only: the dashboard lists the most recently used first", async ({ page }) => {
  const user = await signInAsNewUser(page, "wk-start");
  // Nothing to start yet: one clear next step.
  await expect(page.getByRole("link", { name: "Create your first routine" })).toHaveAttribute("href", "/workouts/routines/new");
  await expect(page.getByRole("button", { name: /^Start/ })).toHaveCount(0);

  const push = await createRoutine(user, "Push", "Barbell Bench Press");
  const legs = await createRoutine(user, "Legs", "Barbell Back Squat");
  await createRoutine(user, "Never done", "Barbell Curl");
  await createRoutine(user, "Also never done", "Barbell Curl");
  for (const [routine_id, at] of [[push, "2026-11-01T10:00:00Z"], [legs, "2026-11-03T10:00:00Z"]]) {
    const { error } = await user.db.from("workout_sessions").insert({ id: randomUUID(), routine_id, status: "completed", started_at: at, completed_at: at });
    expect(error).toBeNull();
  }

  await page.reload();
  const starts = page.getByRole("region", { name: "Start a workout" }).getByRole("button", { name: /^Start/ });
  await expect(starts).toHaveCount(3);
  await expect(starts.nth(0)).toHaveAccessibleName("Start Legs");
  await expect(starts.nth(1)).toHaveAccessibleName("Start Push");
  await expect(page.getByRole("link", { name: "All routines" })).toBeVisible();

  await starts.nth(0).click();
  await page.waitForURL("**/workouts/active");
  await expect(page.getByText(/from Legs/)).toBeVisible();
  await user.cleanup();
});
