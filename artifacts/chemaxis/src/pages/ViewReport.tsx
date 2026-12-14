import React, { useEffect, useState } from "react";
import { useRoute, useLocation } from "wouter";
import { useAuth } from "@/lib/auth-context";
import { api, type GeneratedReport, type Purchase } from "@/lib/api";
import { useGeneratedReportPolling } from "@/lib/use-generated-report";
import { LANGUAGE_LABELS } from "@/lib/languages";
import { VisualReportPreview } from "@/components/VisualReportPreview";
import {
  FlaskConical, ArrowLeft, Download, Loader2, AlertCircle, RefreshCw, ShoppingCart, LogOut, Printer,
} from "lucide-react";

export default function ViewReport() {
  const [, params] = useRoute("/my-reports/:id");
  const { user, logout, loading: authLoading } = useAuth();
  const [, setLocation] = useLocation();
  const [initial, setInitial] = useState<GeneratedReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [purchased, setPurchased] = useState(false);
  const [busy, setBusy] = useState<"download" | "buy" | "retry" | null>(null);
  const [error, setError] = useState("");

  const id = params?.id ?? "";
  const gen = useGeneratedReportPolling(initial);

  useEffect(() => {
    if (!authLoading && !user) setLocation("/login");
  }, [user, authLoading]);

  useEffect(() => {
    if (!user || !id) return;
    setLoading(true);
    setNotFound(false);
    api.generate.get(id)
      .then(async g => {
        setInitial(g);
        const p = await api.purchase.list().catch((): Purchase[] => []);
        setPurchased(p.some(x => x.reportId === g.reportId));
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
  }, [user, id]);

  const handleLogout = async () => { await logout(); setLocation("/"); };

  const run = async (kind: "download" | "buy" | "retry", fn: () => Promise<void>, fallback: string) => {
    setBusy(kind);
    setError("");
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : fallback);
    } finally {
      setBusy(null);
    }
  };

  const handleDownload = () => gen && run("download", () => api.generate.download(gen.id), "Failed to download the report");
  const handleBuy = () => gen && run("buy", async () => {
    await api.purchase.buy(gen.reportId, gen.id);
    setPurchased(true);
  }, "Purchase failed");
  const handleRetry = () => gen && run("retry", async () => {
    const { id: newId } = await api.generate.start(gen.reportId, gen.targetLanguage, gen.customNotes ?? undefined);
    setLocation(`/my-reports/${newId}`);
  }, "Failed to start a new generation");

  if (authLoading || !user || loading) {
    return <div className="min-h-screen bg-[#FAFAF8] flex items-center justify-center"><div className="w-8 h-8 border-4 border-[#2D4A46] border-t-transparent rounded-full animate-spin" /></div>;
  }

  const title = gen?.content?.reportTitle ?? gen?.reportTitle ?? "Report";
  const languageLabel = gen ? (LANGUAGE_LABELS[gen.targetLanguage] ?? gen.targetLanguage.toUpperCase()) : "";
  const visual = gen?.status === "done" ? gen.content?.visualReport : null;

  return (
    <div className="min-h-screen bg-[#FAFAF8]">
      <nav className="bg-white border-b border-[#E2E8F0] px-6 py-4 flex items-center justify-between print:hidden">
        <a href="/" className="flex items-center gap-2 text-[#2D4A46] font-bold text-lg">
          <FlaskConical className="w-6 h-6" /> ChemAxis
        </a>
        <div className="flex items-center gap-4">
          <a href="/dashboard" className="text-sm text-[#64748B] hover:text-[#2D4A46] font-medium">Dashboard</a>
          <a href="/my-reports" className="text-sm text-[#64748B] hover:text-[#2D4A46] font-medium">My Reports</a>
          <button onClick={handleLogout} className="flex items-center gap-1.5 text-sm text-[#64748B] hover:text-red-600">
            <LogOut className="w-4 h-4" /> Sign Out
          </button>
        </div>
      </nav>

      <div className="max-w-4xl mx-auto px-6 py-10">
        <a href="/my-reports" className="inline-flex items-center gap-1.5 text-sm text-[#64748B] hover:text-[#2D4A46] mb-6 print:hidden">
          <ArrowLeft className="w-4 h-4" /> Back to My Reports
        </a>

        {notFound || !gen ? (
          <div className="py-20 text-center bg-white rounded-2xl border border-[#E2E8F0]">
            <AlertCircle className="w-10 h-10 text-[#CBD5E1] mx-auto mb-3" />
            <p className="text-[#64748B]">We could not find this report.</p>
          </div>
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-6">
              <div>
                <h1 className="text-2xl font-bold text-[#1E293B] leading-tight">{title}</h1>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#94A3B8] mt-2">
                  {gen.reportCategory && <span>{gen.reportCategory}</span>}
                  <span>Generated {new Date(gen.content?.generatedAt ?? gen.createdAt).toLocaleString()}</span>
                  <span>Language: {languageLabel}</span>
                </div>
                {gen.customNotes && <p className="text-sm text-[#64748B] mt-2">Focus: {gen.customNotes}</p>}
              </div>

              {gen.status === "done" && (
                <div className="flex items-center gap-2 shrink-0 print:hidden">
                  {purchased && (
                    <button onClick={() => window.print()}
                      className="flex items-center gap-1.5 border border-[#E2E8F0] bg-white text-[#475569] text-sm font-semibold px-4 py-2 rounded-xl hover:border-[#2D4A46] hover:text-[#2D4A46]">
                      <Printer className="w-4 h-4" /> Print
                    </button>
                  )}
                  {purchased ? (
                    <button onClick={handleDownload} disabled={busy !== null}
                      className="flex items-center gap-1.5 bg-[#2D4A46] text-white text-sm font-semibold px-4 py-2 rounded-xl hover:bg-[#1E3330] disabled:opacity-60">
                      {busy === "download" ? <><Loader2 className="w-4 h-4 animate-spin" /> Downloading…</> : <><Download className="w-4 h-4" /> Download PDF</>}
                    </button>
                  ) : (
                    <button onClick={handleBuy} disabled={busy !== null}
                      className="flex items-center gap-1.5 bg-[#2D4A46] text-white text-sm font-semibold px-4 py-2 rounded-xl hover:bg-[#1E3330] disabled:opacity-60">
                      {busy === "buy" ? <><Loader2 className="w-4 h-4 animate-spin" /> Processing…</> : <><ShoppingCart className="w-4 h-4" /> Buy to Download PDF</>}
                    </button>
                  )}
                </div>
              )}
            </div>

            {error && (
              <div className="mb-6 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 print:hidden">
                <AlertCircle className="h-4 w-4 shrink-0" /> {error}
              </div>
            )}

            {gen.status === "processing" || gen.status === "pending" ? (
              <div className="py-16 text-center bg-white rounded-2xl border border-[#E2E8F0]">
                <Loader2 className="w-8 h-8 animate-spin text-[#2D4A46] mx-auto mb-3" />
                <p className="font-semibold text-[#1E293B]">We are creating your report…</p>
                <p className="text-[#64748B] text-sm mt-1">This page updates on its own. It usually takes about a minute.</p>
              </div>
            ) : gen.status === "error" ? (
              <div className="py-16 text-center bg-white rounded-2xl border border-red-200">
                <AlertCircle className="w-8 h-8 text-red-500 mx-auto mb-3" />
                <p className="font-semibold text-[#1E293B]">This report could not be generated.</p>
                <p className="text-[#64748B] text-sm mt-1 mb-5">You can try again with the same language and focus.</p>
                <button onClick={handleRetry} disabled={busy !== null}
                  className="inline-flex items-center gap-2 bg-[#2D4A46] text-white text-sm font-semibold px-5 py-2.5 rounded-xl hover:bg-[#1E3330] disabled:opacity-60">
                  {busy === "retry" ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />} Try Again
                </button>
              </div>
            ) : visual ? (
              <VisualReportPreview report={visual} />
            ) : gen.content?.sections ? (
              <div className="bg-white rounded-2xl border border-[#E2E8F0] p-6 space-y-6">
                {Object.entries(gen.content.sections).map(([name, body]) => (
                  <div key={name}>
                    <h3 className="font-bold text-[#2D4A46] mb-2">{name}</h3>
                    <p className="text-[#475569] text-sm leading-relaxed whitespace-pre-wrap">{body}</p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-16 text-center bg-white rounded-2xl border border-[#E2E8F0]">
                <p className="text-[#64748B]">This report has no content to show.</p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
