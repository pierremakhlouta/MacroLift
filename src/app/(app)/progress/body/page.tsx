"use client";

import { MeasurementsSection } from "@/components/progress/measurements-section";
import { ProgressShell } from "@/components/progress/progress-shell";
import { WeightSection } from "@/components/progress/weight-section";
import { useUnitSystem } from "@/lib/queries/profile";

export default function BodyProgressPage() {
  const units = useUnitSystem();
  return (
    <ProgressShell tab="body">
      {({ from, phrase }) => (
        <div className="space-y-5">
          <WeightSection from={from} rangeLabel={phrase} units={units} />
          <MeasurementsSection from={from} rangeLabel={phrase} units={units} />
        </div>
      )}
    </ProgressShell>
  );
}
