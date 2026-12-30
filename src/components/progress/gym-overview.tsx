"use client";

import { ArrowDown, ArrowRight, ArrowUp, ChevronRight, Dumbbell } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Button, ButtonLink, Card, cx, EmptyState, QueryState } from "@/components/ui";
import { describeSet } from "@/components/workouts/workout-history-card";
import { useToday } from "@/lib/hooks/use-today";
import { useExercises } from "@/lib/queries/exercises";
import { useUnitSystem } from "@/lib/queries/profile";
import { useCompletedWorkouts } from "@/lib/queries/workouts";
import { roundTo } from "@/lib/units";
import { gymOverview, type GymOverview, type Trend } from "@/lib/workouts/progress";

const VISIBLE_EXERCISES = 6;

const TRENDS: Record<Trend, { label: string; Icon: typeof ArrowUp; className: string }> = {
  up: { label: "Improving", Icon: ArrowUp, className: "text-ok" },
  steady: { label: "Steady", Icon: ArrowRight, className: "text-muted" },
  down: { label: "Down", Icon: ArrowDown, className: "text-warn" },
};

function TrendLabel({ trend }: { trend: Trend | null }) {
  if (!trend) return <span className="text-xs text-muted">Too early to tell</span>;
  const { label, Icon, className } = TRENDS[trend];
  return (
    <span className={cx("inline-flex items-center gap-1 text-sm font-medium", className)}>
      <Icon aria-hidden className="size-4" /> {label}
    </span>
  );
}

export function GymOverviewSection({ from }: { from: string | null }) {
  const workouts = useCompletedWorkouts();
  const catalog = useExercises();
  const today = useToday();

  const overview = useMemo(() => {
    if (!workouts.data || !catalog.data || !today) return null;
    const muscles = new Map(catalog.data.map((e) => [e.id, e.muscles]));
    return gymOverview({ workouts: workouts.data, musclesOf: (id) => muscles.get(id) ?? [], from, today });
  }, [workouts.data, catalog.data, today, from]);

  if (!overview) {
    return (
      <QueryState
        isPending={!workouts.error && !catalog.error}
        error={workouts.error ?? catalog.error}
        onRetry={() => void Promise.all([workouts.refetch(), catalog.refetch()])}
        loadingLabel="Loading gym progress"
      />
    );
  }
  if (overview.workouts === 0) {
    const never = workouts.data?.length === 0;
    return (
      <EmptyState
        icon={<Dumbbell aria-hidden className="size-8" />}
        title={never ? "No finished workouts yet" : "No workouts in this period"}
        action={never && <ButtonLink href="/workouts">Go to workouts</ButtonLink>}
      >
        {never ? "Finish a workout and your progress shows up here." : "Choose a longer period above."}
      </EmptyState>
    );
  }

  return (
    <div className="space-y-5">
      <Stats overview={overview} />
      {overview.exercises.length > 0 && <ExerciseList exercises={overview.exercises} />}
      <Muscles muscles={overview.muscles} />
    </div>
  );
}

function Stats({ overview }: { overview: GymOverview }) {
  const items = [
    { label: overview.workouts === 1 ? "Workout" : "Workouts", value: overview.workouts },
    { label: "Per week", value: roundTo(overview.perWeek, 1) },
    { label: overview.newBests === 1 ? "New best" : "New bests", value: overview.newBests },
  ];
  return (
    <dl className="grid grid-cols-3 gap-2">
      {items.map((i) => (
        <div key={i.label} className="flex flex-col-reverse rounded-2xl border border-border bg-surface px-3 py-3 text-center">
          <dt className="text-xs text-muted">{i.label}</dt>
          <dd className="text-2xl font-bold tabular-nums">{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function ExerciseList({ exercises }: { exercises: GymOverview["exercises"] }) {
  const units = useUnitSystem();
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? exercises : exercises.slice(0, VISIBLE_EXERCISES);
  return (
    <Card aria-labelledby="exercise-progress">
      <h2 id="exercise-progress" className="text-lg font-semibold">Your exercises</h2>
      <p className="mt-1 text-sm text-muted">Tap one to see its chart.</p>
      <ul className="mt-2 divide-y divide-border">
        {visible.map((e) => (
          <li key={e.id}>
            <Link href={`/progress/exercises/${e.id}`} className="flex min-h-14 items-center gap-3 rounded-lg py-2 hover:bg-surface-2/50">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{e.name}</span>
                <span className="block text-sm text-muted">Best {describeSet(e.best.set, { load_type_snapshot: e.loadType }, units)}</span>
              </span>
              <TrendLabel trend={e.trend} />
              <ChevronRight aria-hidden className="size-5 shrink-0 text-muted" />
            </Link>
          </li>
        ))}
      </ul>
      {exercises.length > VISIBLE_EXERCISES && (
        <Button variant="secondary" className="mt-3 w-full" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>
          {showAll ? "Show fewer" : `Show all ${exercises.length}`}
        </Button>
      )}
    </Card>
  );
}

function Muscles({ muscles }: { muscles: GymOverview["muscles"] }) {
  const max = Math.max(...muscles.map((m) => m.setsPerWeek));
  if (max === 0) return null;
  return (
    <Card aria-labelledby="muscle-sets">
      <h2 id="muscle-sets" className="text-lg font-semibold">Weekly sets per muscle</h2>
      <p className="mt-1 text-sm text-muted">Around 10 a week is a common target for building muscle.</p>
      <ul className="mt-4 space-y-2.5">
        {muscles.map((m) => (
          <li key={m.label} className="grid grid-cols-[6rem_1fr_2.5rem] items-center gap-3 text-sm">
            <span>{m.label}</span>
            <span aria-hidden className="h-2.5 overflow-hidden rounded-full bg-surface-2">
              <span className="block h-full rounded-full bg-chart-1" style={{ width: `${(m.setsPerWeek / max) * 100}%` }} />
            </span>
            <span className="text-right font-semibold tabular-nums">
              {roundTo(m.setsPerWeek, m.setsPerWeek < 10 ? 1 : 0)}
              <span className="sr-only"> sets a week</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-muted">A set counts for every muscle the exercise trains. Warm-ups don&apos;t count.</p>
    </Card>
  );
}
