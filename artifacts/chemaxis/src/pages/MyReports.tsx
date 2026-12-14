import React, { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/lib/auth-context";
import { api, type GeneratedReport, type ReportMetrics } from "@/lib/api";
import { isInProgress, POLL_INTERVAL_MS } from "@/lib/use-generated-report";
import { LANGUAGE_LABELS } from "@/lib/languages";
import { FlaskConical, Download, FileText, Clock, CheckCircle2, AlertCircle, ArrowRight, LogOut, Zap, Cpu, Loader2, Eye, RefreshCw } from "lucide-react";

function MetricsPill({ metrics }: { metrics: ReportMetrics }) {
  const secs = metrics.generationMs != null ? (metrics.generationMs / 1000).toFixed(1) : null;
  const tokens = metrics.totalTokens ?? null;
  const model = metrics.modelUsed?.split("/").pop() ?? null;
  const retried = (metrics.retryCount ?? 0) > 0;
  if (!secs && !tokens) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 mt-3">
      {secs && (
        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#64748B] bg-[#F1F5F9] border border-[#E2E8F0] px-2 py-0.5 rounded-full">
          <Zap className="w-3 h-3 text-amber-500" /> {secs}s generation
        </span>
      )}
      {tokens && (
        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#64748B] bg-[#F1F5F9] border border-[#E2E8F0] px-2 py-0.5 rounded-full">
          <Cpu className="w-3 h-3 text-purple-400" /> {tokens.toLocaleString()} tokens
        </span>
      )}
      {model && (
        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#64748B] bg-[#F1F5F9] border border-[#E2E8F0] px-2 py-0.5 rounded-full">
          {model}
        </span>
      )}
      {retried && (
        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
          retried ×{metrics.retryCount}
        </span>
      )}
    </div>
  );
}

function summaryPreview(r: GeneratedReport): string {
  const text = r.content?.visualReport?.executiveSummary
    ?? r.content?.sections?.["Executive Summary"]
    ?? Object.values(r.content?.sections ?? {})[0]
    ?? "";
  return text.length > 300 ? `${text.substring(0, 300)}…` : text;
}

function StatusBadge({ status }: { status: string }) {
  const cfg: Record<string, { color: string; label: string; Icon: typeof Clock }> = {
    done: { color: "text-green-700 bg-green-50 border-green-200", label: "Ready to Download", Icon: CheckCircle2 },
    processing: { color: "text-amber-700 bg-amber-50 border-amber-200", label: "Generating…", Icon: Clock },
    pending: { color: "text-blue-700 bg-blue-50 border-blue-200", label: "Queued", Icon: Clock },
    error: { color: "text-red-700 bg-red-50 border-red-200", label: "Failed", Icon: AlertCircle },
  };
  const c = cfg[status] ?? { color: "text-gray-600 bg-gray-50 border-gray-200", label: status, Icon: Clock };
  const Icon = c.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-semibold ${c.color}`}>
      <Icon className="w-3.5 h-3.5" /> {c.label}
    </span>
  );
}

export default function MyReports() {
  const { user, logout, loading: authLoading } = useAuth();
  const [, setLocation] = useLocation();
  const [reports, setReports] = useState<GeneratedReport[]>([]);
  const [purchases, setPurchases] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState("");
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const anyInProgress = reports.some(r => isInProgress(r.status));

  useEffect(() => {
    if (!authLoading && !user) setLocation("/login");
  }, [user, authLoading]);

  useEffect(() => {
    if (!user) return;
    Promise.all([api.generate.myReports(), api.purchase.list()])
      .then(([gens, purch]) => {
        setReports(gens);
        setPurchases(new Set(purch.map(p => p.reportId)));
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [user]);

  // While any report is still generating, refresh the list so its status updates on its own.
  useEffect(() => {
    if (!user || !anyInProgress) return;
    const timer = setInterval(() => {
      api.generate.myReports().then(setReports).catch(() => {});
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [user, anyInProgress]);

  const handleRetry = async (r: GeneratedReport) => {
    setRetryingId(r.id);
    setDownloadError("");
    try {
      await api.generate.start(r.reportId, r.targetLanguage, r.customNotes ?? undefined);
      setReports(await api.generate.myReports());
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : "Failed to start a new generation");
    } finally {
      setRetryingId(null);
    }
  };

  const handleLogout = async () => { await logout(); setLocation("/"); };

  const handleDownload = async (id: string) => {
    setDownloadingId(id);
    setDownloadError("");
    try {
      await api.generate.download(id);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : "Failed to download the report");
    } finally {
      setDownloadingId(null);
    }
  };

  if (authLoading || !user) return <div className="min-h-screen bg-[#FAFAF8] flex items-center justify-center"><div className="w-8 h-8 border-4 border-[#2D4A46] border-t-transparent rounded-full animate-spin" /></div>;

  return (
    <div className="min-h-screen bg-[#FAFAF8]">
      <nav className="bg-white border-b border-[#E2E8F0] px-6 py-4 flex items-center justify-between">
        <a href="/" className="flex items-center gap-2 text-[#2D4A46] font-bold text-lg">
          <FlaskConical className="w-6 h-6" /> ChemAxis
        </a>
        <div className="flex items-center gap-4">
          <a href="/dashboard" className="text-sm text-[#64748B] hover:text-[#2D4A46] font-medium">Dashboard</a>
          <a href="/reports" className="text-sm text-[#64748B] hover:text-[#2D4A46] font-medium">Browse Reports</a>
          <button onClick={handleLogout} className="flex items-center gap-1.5 text-sm text-[#64748B] hover:text-red-600">
            <LogOut className="w-4 h-4" /> Sign Out
          </button>
        </div>
      </nav>

      <div className="max-w-4xl mx-auto px-6 py-10">
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-[#1E293B] mb-1">My Reports</h1>
          <p className="text-[#64748B] text-sm">All your reports are listed here. Open one to read it in the app, or click "Download PDF" to save it to your device.</p>
        </div>

        {downloadError && (
          <div className="mb-6 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" /> {downloadError}
          </div>
        )}

        {loading ? (
          <div className="py-20 flex justify-center"><div className="w-8 h-8 border-4 border-[#2D4A46] border-t-transparent rounded-full animate-spin" /></div>
        ) : reports.length === 0 ? (
          <div className="py-20 text-center bg-white rounded-2xl border border-[#E2E8F0]">
            <FileText className="w-12 h-12 text-[#CBD5E1] mx-auto mb-3" />
            <h3 className="font-bold text-[#1E293B] mb-2">No reports yet</h3>
            <p className="text-[#64748B] text-sm mb-6">Browse our reports and order your first one — it only takes a few minutes.</p>
            <a href="/reports" className="inline-flex items-center gap-2 bg-[#2D4A46] text-white font-semibold px-5 py-2.5 rounded-xl hover:bg-[#1E3330]">
              Browse Reports <ArrowRight className="w-4 h-4" />
            </a>
          </div>
        ) : (
          <div className="space-y-4">
            {reports.map(r => {
              const isPurchased = purchases.has(r.reportId);
              const canDownload = r.status === "done" && isPurchased;
              return (
                <div key={r.id} className="bg-white rounded-2xl border border-[#E2E8F0] p-6">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        {r.status === "done" ? (
                          <a href={`/my-reports/${r.id}`} className="font-bold text-[#1E293B] hover:text-[#2D4A46] hover:underline">{r.reportTitle ?? "Report"}</a>
                        ) : (
                          <h3 className="font-bold text-[#1E293B]">{r.reportTitle ?? "Report"}</h3>
                        )}
                        <span className="text-xs bg-[#F1F5F9] text-[#64748B] px-2 py-0.5 rounded-full">{r.reportCategory}</span>
                      </div>
                      <div className="flex items-center gap-4 text-xs text-[#94A3B8] mt-1">
                        <span>Generated {new Date(r.createdAt).toLocaleDateString()}</span>
                        <span>Language: {LANGUAGE_LABELS[r.targetLanguage] ?? r.targetLanguage.toUpperCase()}</span>
                        {r.customNotes && <span className="truncate max-w-[200px]">Focus: {r.customNotes}</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <StatusBadge status={r.status} />
                      {r.status === "done" && (
                        <a
                          href={`/my-reports/${r.id}`}
                          className="flex items-center gap-1.5 border border-[#E2E8F0] text-[#475569] text-sm font-semibold px-4 py-2 rounded-xl hover:border-[#2D4A46] hover:text-[#2D4A46] transition-colors"
                        >
                          <Eye className="w-4 h-4" /> View
                        </a>
                      )}
                      {r.status === "error" && (
                        <button
                          onClick={() => handleRetry(r)}
                          disabled={retryingId !== null}
                          className="flex items-center gap-1.5 bg-[#2D4A46] text-white text-sm font-semibold px-4 py-2 rounded-xl hover:bg-[#1E3330] transition-colors disabled:opacity-60"
                        >
                          {retryingId === r.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />} Try Again
                        </button>
                      )}
                      {canDownload ? (
                        <button
                          onClick={() => handleDownload(r.id)}
                          disabled={downloadingId === r.id}
                          className="flex items-center gap-1.5 bg-[#2D4A46] text-white text-sm font-semibold px-4 py-2 rounded-xl hover:bg-[#1E3330] transition-colors disabled:opacity-60"
                        >
                          {downloadingId === r.id ? <><Loader2 className="w-4 h-4 animate-spin" /> Downloading…</> : <><Download className="w-4 h-4" /> Download PDF</>}
                        </button>
                      ) : r.status === "done" && !isPurchased ? (
                        <a
                          href={`/reports/${r.reportId}`}
                          className="flex items-center gap-1.5 bg-[#B0C4B1] text-[#2D4A46] text-sm font-semibold px-4 py-2 rounded-xl hover:bg-[#9AB59B] transition-colors"
                        >
                          Buy to Download
                        </a>
                      ) : null}
                    </div>
                  </div>

                  {r.metrics && <MetricsPill metrics={r.metrics} />}

                  {r.status === "done" && summaryPreview(r) && (
                    <div className="mt-4 p-4 bg-[#FAFAF8] rounded-xl border border-[#E2E8F0]">
                      <p className="text-xs font-semibold text-[#94A3B8] uppercase tracking-wider mb-2">Summary Preview</p>
                      <p className="text-sm text-[#475569] leading-relaxed">{summaryPreview(r)}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-8">
          <a href="/reports" className="inline-flex items-center gap-2 text-[#2D4A46] font-semibold hover:underline text-sm">
            <ArrowRight className="w-4 h-4" /> See more reports
          </a>
        </div>
      </div>
    </div>
  );
}
