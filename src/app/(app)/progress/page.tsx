"use client";

import { GymOverviewSection } from "@/components/progress/gym-overview";
import { ProgressShell } from "@/components/progress/progress-shell";

export default function GymProgressPage() {
  return <ProgressShell tab="gym">{({ from }) => <GymOverviewSection from={from} />}</ProgressShell>;
}
