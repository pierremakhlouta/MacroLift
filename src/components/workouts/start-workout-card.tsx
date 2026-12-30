"use client";

import { Dumbbell, Play, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Button, ButtonLink, Card, QueryState } from "@/components/ui";
import { SyncStatusBadge } from "@/components/workouts/sync-status";
import { formatWorkoutDate } from "@/components/workouts/workout-history-card";
import { useRoutines, type Routine } from "@/lib/queries/routines";
import { useCompletedWorkouts } from "@/lib/queries/workouts";
import { activeWorkoutStore, useActiveWorkout } from "@/lib/workouts/active-store";
import { useNow } from "@/lib/hooks/use-now";
import { routineLastDone } from "@/lib/workouts/progress";
import { formatDuration } from "@/lib/workouts/summary";
import { sortedExercises } from "@/lib/workouts/sync-core";

/** Start a workout from a routine; if one exists already, resume it instead. */
export function useStartWorkout() {
  const router = useRouter();
  const { workout } = useActiveWorkout();
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  async function start(routine: Routine) {
    setError(null);
    if (workout) {
      router.push("/workouts/active");
      return;
    }
    setStarting(true);
    try {
      // Another device may have started one since this page loaded.
      if (navigator.onLine && (await activeWorkoutStore.serverHasActive())) {
        await activeWorkoutStore.reconcile();
        router.push("/workouts/active");
        return;
      }
      activeWorkoutStore.start({
        routine: {
          id: routine.id,
          name: routine.name,
          exercises: routine.items
            .filter((i) => i.exercise)
            .map((i) => ({
              id: i.exercise!.id,
              name: i.exercise!.name,
              load_type: i.exercise!.load_type,
              target_sets: i.target_sets,
              target_reps_min: i.target_reps_min,
              target_reps_max: i.target_reps_max,
            })),
        },
      });
      router.push("/workouts/active");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't start the workout.");
    } finally {
      setStarting(false);
    }
  }

  return { start, starting, error, hasActive: Boolean(workout) };
}

/** The workout in progress, if there is one. */
export function ResumeWorkoutCard() {
  const { workout, status } = useActiveWorkout();
  const now = useNow();
  if (!workout) return null;

  return (
    <Card aria-labelledby="resume-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Dumbbell aria-hidden className="size-5 text-accent" />
          <h2 id="resume-heading" className="text-lg font-semibold">Workout in progress</h2>
        </div>
        <SyncStatusBadge status={status} compact />
      </div>
      <div className="mt-3 space-y-3">
        <p className="text-sm text-muted">
          {workout.session.name || workout.session.routine_name_snapshot || "Workout"} · started{" "}
          {formatDuration(now - Date.parse(workout.session.started_at))} ago · {sortedExercises(workout).length} exercises
        </p>
        <ButtonLink href="/workouts/active" className="w-full sm:w-auto">
          <Play aria-hidden className="size-4" /> Resume workout
        </ButtonLink>
      </div>
    </Card>
  );
}

const QUICK_ROUTINES = 3;

/** Dashboard: resume the current workout, or start one of the most recently used routines. */
export function StartWorkoutCard() {
  const { workout } = useActiveWorkout();
  const routines = useRoutines();
  const workouts = useCompletedWorkouts();
  if (workout) return <ResumeWorkoutCard />;

  const lastDone = routineLastDone(workouts.data ?? []);
  const doneAt = (r: Routine) => Date.parse(lastDone.get(r.id) ?? "") || 0;
  const recent = [...(routines.data ?? [])].sort((a, b) => doneAt(b) - doneAt(a));

  return (
    <Card aria-labelledby="start-heading">
      <div className="flex items-center gap-3">
        <Dumbbell aria-hidden className="size-5 text-accent" />
        <h2 id="start-heading" className="text-lg font-semibold">Start a workout</h2>
      </div>
      <div className="mt-3">
        {/* Wait for both, so the buttons never reorder under a finger. */}
        {routines.isPending || workouts.isPending || routines.error ? (
          <QueryState
            isPending={routines.isPending || workouts.isPending}
            error={routines.error}
            onRetry={() => routines.refetch()}
            loadingLabel="Loading routines"
          />
        ) : recent.length === 0 ? (
          <div className="space-y-3">
            <p className="text-sm text-muted">A routine is your list of exercises. Save it once, then start it with one tap.</p>
            <CreateFirstRoutineLink />
          </div>
        ) : (
          <>
            <ul className="divide-y divide-border">
              {recent.slice(0, QUICK_ROUTINES).map((r) => {
                const last = lastDone.get(r.id);
                return (
                  <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{r.name}</p>
                      <p className="text-xs text-muted">{last ? `Last done ${formatWorkoutDate(last)}` : "Not done yet"}</p>
                    </div>
                    <StartRoutineButton routine={r} />
                  </li>
                );
              })}
            </ul>
            {recent.length > QUICK_ROUTINES && (
              <Link href="/workouts" className="mt-1 inline-flex min-h-11 items-center text-sm text-accent underline underline-offset-4">
                All routines
              </Link>
            )}
          </>
        )}
      </div>
    </Card>
  );
}

export function CreateFirstRoutineLink() {
  return (
    <ButtonLink href="/workouts/routines/new">
      <Plus aria-hidden className="size-4" /> Create your first routine
    </ButtonLink>
  );
}

export function StartRoutineButton({ routine }: { routine: Routine }) {
  const { start, starting, error, hasActive } = useStartWorkout();
  const { loaded } = useActiveWorkout();
  return (
    <div className="shrink-0">
      <Button
        loading={starting}
        disabled={!loaded || hasActive || routine.items.length === 0}
        onClick={() => start(routine)}
        aria-label={`Start ${routine.name}`}
        title={hasActive ? "Finish or discard your current workout first" : undefined}
      >
        <Play aria-hidden className="size-4" /> Start
      </Button>
      {error && <Alert tone="error" className="mt-2 max-w-56">{error}</Alert>}
    </div>
  );
}

