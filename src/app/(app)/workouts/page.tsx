"use client";

import { BookOpen, ChevronRight, Dumbbell, History, Plus } from "lucide-react";
import { CreateFirstRoutineLink, ResumeWorkoutCard, StartRoutineButton } from "@/components/workouts/start-workout-card";
import Link from "next/link";
import { ButtonLink, EmptyState, PageHeader, QueryState } from "@/components/ui";
import { useRoutines } from "@/lib/queries/routines";
import { formatTarget } from "@/lib/routines/targets";

export default function WorkoutsPage() {
  const routines = useRoutines();

  return (
    <>
      <PageHeader
        title="Workouts"
        actions={
          <div className="flex flex-wrap gap-2">
            <ButtonLink href="/workouts/history" variant="secondary">
              <History aria-hidden className="size-4" /> History
            </ButtonLink>
            <ButtonLink href="/workouts/exercises" variant="secondary">
              <BookOpen aria-hidden className="size-4" /> Exercises
            </ButtonLink>
          </div>
        }
      />

      <div className="space-y-6">
        <ResumeWorkoutCard />

        <section aria-labelledby="routines-heading" className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 id="routines-heading" className="text-lg font-semibold">Routines</h2>
            {!!routines.data?.length && (
              <ButtonLink href="/workouts/routines/new" variant="secondary">
                <Plus aria-hidden className="size-4" /> New routine
              </ButtonLink>
            )}
          </div>

          <QueryState isPending={routines.isPending} error={routines.error} onRetry={() => routines.refetch()} loadingLabel="Loading routines" />

          {routines.data?.length === 0 && (
            <EmptyState icon={<Dumbbell aria-hidden className="size-8" />} title="No routines yet" action={<CreateFirstRoutineLink />}>
              Save a list of exercises with optional set and rep targets, then start it with one tap.
            </EmptyState>
          )}

          {!!routines.data?.length && (
            <ul className="space-y-3">
              {routines.data.map((r) => (
                <li key={r.id} className="flex items-center gap-2 rounded-2xl border border-border bg-surface p-2 pl-4 hover:border-border-strong">
                  <Link href={`/workouts/routines/${r.id}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl py-2">
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{r.name}</span>
                      <span className="block text-sm text-muted">
                        {r.items.length} {r.items.length === 1 ? "exercise" : "exercises"}
                      </span>
                      {r.items.length > 0 && (
                        <span className="mt-1 block truncate text-xs text-muted">
                          {r.items
                            .slice(0, 4)
                            .map((i) => {
                              const t = formatTarget(i.target_sets, { min: i.target_reps_min, max: i.target_reps_max });
                              return `${i.exercise?.name ?? "Unknown"}${t ? ` (${t})` : ""}`;
                            })
                            .join(", ")}
                          {r.items.length > 4 ? ", …" : ""}
                        </span>
                      )}
                    </span>
                    <ChevronRight aria-hidden className="size-5 shrink-0 text-muted" />
                    <span className="sr-only">Edit routine</span>
                  </Link>
                  <StartRoutineButton routine={r} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
