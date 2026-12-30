"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useState } from "react";
import { BackLink } from "@/components/back-link";
import { TrendChart } from "@/components/charts/trend-chart";
import { formatDay } from "@/components/progress/weight-section";
import { Button, ButtonLink, Card, EmptyState, PageHeader, QueryState } from "@/components/ui";
import { describeSet } from "@/components/workouts/workout-history-card";
import { toLocalIsoDate } from "@/lib/dates";
import { useUnitSystem } from "@/lib/queries/profile";
import { useCompletedWorkouts } from "@/lib/queries/workouts";
import { distanceFromM, distanceUnitLabel, roundTo, weightFromKg, weightUnitLabel, type UnitSystem } from "@/lib/units";
import { exerciseLogs, metricFor, progressPoints, type Metric } from "@/lib/workouts/progress";
import { exerciseBest } from "@/lib/workouts/records";

const VISIBLE_DAYS = 10;

type MetricInfo = { title: string; help: string; unit: string; toDisplay: (value: number) => number };

function metricInfo(metric: Metric, units: UnitSystem): MetricInfo {
  const weight = { unit: weightUnitLabel(units), toDisplay: (kg: number) => weightFromKg(kg, units) };
  const same = (n: number) => n;
  switch (metric) {
    case "strength":
      return { ...weight, title: "Strength", help: "The most you could probably lift once, estimated from your weight and reps." };
    case "added":
      return { ...weight, title: "Added weight", help: "The most weight you added each day." };
    case "assist":
      return { ...weight, title: "Assistance", help: "The least help you used each day. Lower is better." };
    case "reps":
      return { title: "Reps", help: "Your most reps in one set each day.", unit: "reps", toDisplay: same };
    case "distance":
      return { title: "Distance", help: "Your longest distance each day.", unit: distanceUnitLabel(units), toDisplay: (m) => distanceFromM(m, units) };
    case "time":
      return { title: "Time", help: "Your longest time each day.", unit: "min", toDisplay: (s) => s / 60 };
  }
}

export default function ExerciseProgressPage() {
  return (
    <>
      <BackLink href="/progress" label="Progress" />
      <Suspense>
        <ExerciseProgress />
      </Suspense>
    </>
  );
}

function ExerciseProgress() {
  const { id } = useParams<{ id: string }>();
  const workouts = useCompletedWorkouts();
  const units = useUnitSystem();
  const [showAll, setShowAll] = useState(false);

  if (!workouts.data) {
    return <QueryState isPending={workouts.isPending} error={workouts.error} onRetry={() => workouts.refetch()} loadingLabel="Loading exercise" />;
  }
  const log = exerciseLogs(workouts.data).find((l) => l.id === id);
  const best = log && exerciseBest(log.appearances, log.loadType);
  if (!log || !best) {
    return (
      <EmptyState title="Nothing logged yet" action={<ButtonLink href="/progress">Back to progress</ButtonLink>}>
        Finish a workout with this exercise to see its progress.
      </EmptyState>
    );
  }

  const metric = metricFor(log);
  const info = metricInfo(metric, units);
  const points = progressPoints(log.appearances, metric).map((p) => ({ date: p.date, value: roundTo(info.toDisplay(p.value), metric === "distance" ? 2 : 1) }));
  const ex = { load_type_snapshot: log.loadType };
  const newestFirst = [...log.appearances].reverse();

  return (
    <>
      <PageHeader title={log.name} />
      <div className="space-y-5">
        <Card aria-labelledby="best-heading">
          <h2 id="best-heading" className="text-sm text-muted">Best set</h2>
          <p className="mt-1 text-2xl font-bold">{describeSet(best.set, ex, units)}</p>
          <p className="text-sm text-muted">{formatDay(toLocalIsoDate(new Date(best.date)))}</p>
        </Card>

        <Card aria-labelledby="chart-heading">
          <h2 id="chart-heading" className="text-lg font-semibold">{info.title}</h2>
          <p className="mb-3 mt-1 text-sm text-muted">{info.help}</p>
          {points.length > 1 ? (
            <TrendChart
              points={points}
              unit={info.unit}
              decimals={metric === "distance" ? 2 : 1}
              label={`${log.name} ${info.title.toLowerCase()}, ${points.length} days from ${formatDay(points[0].date)} to ${formatDay(points[points.length - 1].date)}, ${points[0].value} to ${points[points.length - 1].value} ${info.unit}`}
            />
          ) : (
            <p className="text-sm">Your chart appears after you do this exercise on two different days.</p>
          )}
        </Card>

        <Card aria-labelledby="sessions-heading">
          <h2 id="sessions-heading" className="text-lg font-semibold">Past workouts</h2>
          <table className="mt-2 w-full text-sm">
            <caption className="sr-only">{log.name} by workout, newest first</caption>
            <thead className="text-left text-xs text-muted">
              <tr>
                <th scope="col" className="py-2 pr-3 font-medium">Date</th>
                <th scope="col" className="py-2 font-medium">Sets</th>
              </tr>
            </thead>
            <tbody>
              {(showAll ? newestFirst : newestFirst.slice(0, VISIBLE_DAYS)).map((a, i) => (
                <tr key={`${a.workout_id}-${i}`} className="border-t border-border align-top">
                  <td className="whitespace-nowrap py-1 pr-3">
                    <Link href={`/workouts/history/${a.workout_id}`} className="inline-flex min-h-9 items-center text-accent underline underline-offset-4">
                      {formatDay(a.date)}
                    </Link>
                  </td>
                  <td className="py-2.5 tabular-nums">
                    {a.sets.map((s, n) => (
                      <span key={n} className="block">{describeSet(s, ex, units)}</span>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {newestFirst.length > VISIBLE_DAYS && !showAll && (
            <Button variant="secondary" className="mt-3 w-full" onClick={() => setShowAll(true)}>
              Show all {newestFirst.length}
            </Button>
          )}
        </Card>
      </div>
    </>
  );
}
