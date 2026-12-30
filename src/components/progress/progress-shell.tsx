"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { cx, PageHeader } from "@/components/ui";
import { isoDaysAgo } from "@/lib/body/trend";
import { useToday } from "@/lib/hooks/use-today";

const TABS = [
  { id: "gym", href: "/progress", label: "Gym" },
  { id: "body", href: "/progress/body", label: "Body" },
] as const;

const RANGES = [
  { id: "30", label: "30 days", days: 30, phrase: "in the last 30 days" },
  { id: "90", label: "90 days", days: 90, phrase: "in the last 90 days" },
  { id: "365", label: "1 year", days: 365, phrase: "in the last year" },
  { id: "all", label: "All", days: null, phrase: "overall" },
] as const;

/** `from` is the first day of the period, or null for all time. */
export type Period = { from: string | null; phrase: string };

/** Heading, Gym / Body tabs and the period filter shared by both progress pages. */
export function ProgressShell({ tab, children }: { tab: (typeof TABS)[number]["id"]; children: (period: Period) => ReactNode }) {
  const today = useToday();
  const [rangeId, setRangeId] = useState<(typeof RANGES)[number]["id"]>("90");
  const range = RANGES.find((r) => r.id === rangeId)!;
  const from = range.days && today ? isoDaysAgo(today, range.days) : null;

  return (
    <>
      <PageHeader title="Progress" />
      <nav aria-label="Progress" className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-border bg-surface p-1">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={t.href}
            aria-current={t.id === tab ? "page" : undefined}
            className={cx(
              "flex min-h-11 items-center justify-center rounded-lg text-sm font-semibold",
              t.id === tab ? "bg-accent text-accent-ink" : "text-muted hover:text-text",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {/* One filter row above everything it scopes. */}
      <fieldset className="mb-5">
        <legend className="mb-1.5 text-sm font-medium">Period</legend>
        <div className="flex flex-wrap gap-2">
          {RANGES.map((r) => (
            <label
              key={r.id}
              className={cx(
                "inline-flex min-h-11 cursor-pointer items-center rounded-xl border px-3 text-sm font-medium has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-accent",
                rangeId === r.id ? "border-accent bg-accent/10 text-text" : "border-border-strong bg-surface-2 text-muted",
              )}
            >
              <input type="radio" name="range" className="sr-only" checked={rangeId === r.id} onChange={() => setRangeId(r.id)} />
              {r.label}
            </label>
          ))}
        </div>
      </fieldset>

      {children({ from, phrase: range.phrase })}
    </>
  );
}
