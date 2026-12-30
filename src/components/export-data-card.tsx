"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { Alert, Button, Card } from "@/components/ui";
import { todayIsoDate } from "@/lib/dates";
import { exportAllData } from "@/lib/export";
import { getSupabase } from "@/lib/supabase/client";

function downloadJson(filename: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  // Some phone browsers read the file a moment after the click.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function ExportDataCard() {
  const [status, setStatus] = useState<"idle" | "working" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  async function onExport() {
    setStatus("working");
    setError(null);
    try {
      downloadJson(`macrolift-${todayIsoDate()}.json`, await exportAllData(getSupabase()));
      setStatus("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Check your connection and try again.");
      setStatus("idle");
    }
  }

  return (
    <Card aria-labelledby="export-heading">
      <h2 id="export-heading" className="text-lg font-semibold">Export my data</h2>
      <p className="mb-4 mt-1 text-sm text-muted">
        Download a copy of everything you&apos;ve logged as one file. Do it now and then, and keep it somewhere private.
      </p>
      {error && <Alert tone="error" title="Couldn't export your data" className="mb-4">{error}</Alert>}
      {status === "done" && <Alert tone="success" className="mb-4">Your file is ready. Check your downloads.</Alert>}
      <Button variant="secondary" loading={status === "working"} onClick={onExport}>
        <Download aria-hidden className="size-4" /> Export my data
      </Button>
    </Card>
  );
}
