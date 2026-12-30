"use client";

import { LineChart, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { fmtNutrient } from "@/components/nutrition/format";
import { formatDay, signed } from "@/components/progress/weight-section";
import { ButtonLink, Card } from "@/components/ui";
import { describeSet } from "@/components/workouts/workout-history-card";
import { changeOver, isoDaysAgo, since, weekStart } from "@/lib/body/trend";
import { toLocalIsoDate } from "@/lib/dates";
import { useToday } from "@/lib/hooks/use-today";
import { dayTotals, remainingFor } from "@/lib/nutrition/totals";
import { useWeightEntries } from "@/lib/queries/body";
import { useDiaryDay, useTargetForDate } from "@/lib/queries/nutrition";
import { useCompletedWorkouts } from "@/lib/queries/workouts";
import { exerciseLogs, newBests } from "@/lib/workouts/progress";
import { formatWeight, weightFromKg, weightUnitLabel, type UnitSystem } from "@/lib/units";

export function NutritionTodayCard() {
  const today = useToday();
  return (
    <Card aria-labelledby="today-nutrition">
      <div className="flex items-center gap-3">
        <UtensilsCrossed aria-hidden className="size-5 text-accent" />
        <h2 id="today-nutrition" className="text-lg font-semibold">Nutrition today</h2>
      </div>
      {today ? <NutritionToday date={today} /> : <p className="mt-2 text-sm text-muted">Loading…</p>}
    </Card>
  );
}

function NutritionToday({ date }: { date: string }) {
  const entries = useDiaryDay(date);
  const target = useTargetForDate(date);
  if (!entries.data) return <p className="mt-2 text-sm text-muted">{entries.error ? "Couldn't load your diary." : "Loading…"}</p>;
  const totals = dayTotals(entries.data.map((e) => ({ ...e, quantity: Number(e.quantity) })));
  const kcalTarget = target.data?.calories_kcal ?? null;
  const rem = remainingFor(kcalTarget, totals.calories_kcal);
  const p = (k: keyof typeof totals) => `${totals[k].partial && totals[k].total != null ? "≥ " : ""}${fmtNutrient(totals[k].total ?? (totals[k].missing ? null : 0), k)}`;

  return (
    <div className="mt-2 space-y-3">
      {entries.data.length === 0 ? (
        <p className="text-sm text-muted">Nothing logged yet today.</p>
      ) : (
        <>
          <p className="text-sm">
            <strong className="text-lg">{p("calories_kcal")}</strong>
            {kcalTarget != null && (
              <span className="text-muted">
                {" "}
                of {fmtNutrient(kcalTarget, "calories_kcal")} · {rem.over ? `${fmtNutrient(-rem.remaining!, "calories_kcal")} over` : `${fmtNutrient(rem.remaining!, "calories_kcal")} left`}
              </span>
            )}
          </p>
          <p className="text-sm text-muted">
            Protein {p("protein_g")} · Carbs {p("carbs_g")} · Fat {p("fat_g")}
          </p>
        </>
      )}
      <ButtonLink href="/nutrition" variant="secondary">Open diary</ButtonLink>
    </div>
  );
}

export function RecentProgressCard({ units }: { units: UnitSystem }) {
  const entries = useWeightEntries();
  const workouts = useCompletedWorkouts();
  const today = useToday();
  const all = (entries.data ?? []).map((e) => ({ date: e.measured_on, value: e.weight_kg }));
  const latest = all[all.length - 1];
  const change = today ? changeOver(since(all, isoDaysAgo(today, 30))) : null;
  const unit = weightUnitLabel(units);

  const done = workouts.data ?? [];
  const thisWeek = today ? done.filter((w) => toLocalIsoDate(new Date(w.started_at)) >= weekStart(today)).length : 0;
  const best = newBests(exerciseLogs(done)).at(-1);
  const failed = entries.error || workouts.error;

  return (
    <Card aria-labelledby="recent-progress">
      <div className="flex items-center gap-3">
        <LineChart aria-hidden className="size-5 text-accent" />
        <h2 id="recent-progress" className="text-lg font-semibold">Recent progress</h2>
      </div>
      {entries.isPending || workouts.isPending || !today ? (
        <p className="mt-2 text-sm text-muted">Loading…</p>
      ) : failed ? (
        <p className="mt-2 text-sm text-muted">Couldn&apos;t load your progress.</p>
      ) : (
        <dl className="mt-3 space-y-2 text-sm">
          <Row label="This week">
            {thisWeek} {thisWeek === 1 ? "workout" : "workouts"}
          </Row>
          {best && (
            <Row label="Latest new best" note={formatDay(best.date)}>
              {best.name} {describeSet(best.set, { load_type_snapshot: best.loadType }, units)}
            </Row>
          )}
          {latest && (
            <Row
              label="Body weight"
              note={change ? `${signed(weightFromKg(change.delta, units), 1)} ${unit} in the last 30 days` : formatDay(latest.date)}
            >
              {formatWeight(latest.value, units)}
            </Row>
          )}
        </dl>
      )}
      <div className="mt-2 flex flex-wrap gap-x-5">
        <Link href="/progress" className="inline-flex min-h-11 items-center text-sm text-accent underline underline-offset-4">
          See gym progress
        </Link>
        <Link href="/progress/body" className="inline-flex min-h-11 items-center text-sm text-accent underline underline-offset-4">
          Log your weight
        </Link>
      </div>
    </Card>
  );
}

function Row({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 text-right">
        <span className="font-semibold">{children}</span>
        {note && <span className="block text-xs text-muted">{note}</span>}
      </dd>
    </div>
  );
}
