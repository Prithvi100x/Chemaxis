import { useEffect, useState } from "react";
import { api, type GeneratedReport } from "@/lib/api";

export const POLL_INTERVAL_MS = 3000;

export function isInProgress(status: string | undefined): boolean {
  return status === "processing" || status === "pending";
}

/**
 * Keeps a generated report fresh: while it is still being generated, refetch it
 * every few seconds until it finishes or fails. Returns the latest copy.
 */
export function useGeneratedReportPolling(initial: GeneratedReport | null): GeneratedReport | null {
  const [report, setReport] = useState<GeneratedReport | null>(initial);

  useEffect(() => { setReport(initial); }, [initial]);

  const id = report?.id;
  const status = report?.status;
  useEffect(() => {
    if (!id || !isInProgress(status)) return;
    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const next = await api.generate.get(id);
        if (!cancelled) setReport(next);
      } catch {
        // ignore transient poll errors; the next tick retries
      }
    }, POLL_INTERVAL_MS);
    return () => { cancelled = true; clearInterval(timer); };
  }, [id, status]);

  return report;
}
