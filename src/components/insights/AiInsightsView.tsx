import React, { useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';
import type { AiInsightsReport, SystemState } from '../../types/rescuesync.ts';
import { generateRuleBasedInsights } from '../../utils/inventoryLogic.ts';
import { formatIsoDateTime, SectionHeader, StatusLabel } from '../ui/SharedUI.tsx';

export function AiInsightsView({
  state,
  onRunAiAnalysis,
}: {
  state: SystemState;
  onRunAiAnalysis: () => Promise<AiInsightsReport>;
}) {
  const [report, setReport] = useState<AiInsightsReport>(() => generateRuleBasedInsights(state));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setReport(generateRuleBasedInsights(state));
  }, [state]);

  async function handleRefreshAnalysis() {
    setLoading(true);
    setError(null);
    try {
      const next = await onRunAiAnalysis();
      setReport(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run AI analysis.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title="AI Logistics & Readiness Insights"
        subtitle="Automated analysis of depletion patterns, recurring shortages, expiry risks, and fleet supply distribution."
        actions={
          <button
            type="button"
            disabled={loading}
            onClick={handleRefreshAnalysis}
            className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap"
          >
            {loading ? (
              <RefreshCw className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            <span>{loading ? 'Analyzing Fleet Data...' : 'Run AI Fleet Analysis'}</span>
          </button>
        }
      />

      {error ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      ) : null}

      {/* Executive Summary Banner */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="text-xs font-semibold text-teal-800">{report.engine}</div>
          <div className="font-mono-tabular text-xs text-slate-500">
            Generated {formatIsoDateTime(report.generatedAt)}
          </div>
        </div>
        <p className="text-sm text-slate-800 leading-relaxed">{report.summary}</p>
        <div className="flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
          <ShieldCheck className="h-4 w-4 text-teal-700 shrink-0 mt-0.5" />
          <span>{report.disclaimer}</span>
        </div>
      </div>

      {/* Insight Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {report.insights.map((insight) => (
          <div
            key={insight.id}
            className="rounded-lg border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-500">{insight.category}</span>
                <StatusLabel
                  tone={
                    insight.severity === 'critical'
                      ? 'critical'
                      : insight.severity === 'warning'
                        ? 'warning'
                        : 'info'
                  }
                  label={
                    insight.severity === 'critical'
                      ? 'Critical Priority'
                      : insight.severity === 'warning'
                        ? 'Warning'
                        : 'Advisory'
                  }
                />
              </div>
              <h3 className="text-base font-bold text-slate-900">{insight.title}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">{insight.finding}</p>
            </div>

            <div className="border-t border-slate-100 pt-3 space-y-2">
              <div className="text-xs">
                <span className="font-semibold text-slate-900">Recommended Action: </span>
                <span className="text-slate-700">{insight.recommendation}</span>
              </div>
              {insight.affectedUnits.length > 0 ? (
                <div className="font-mono-tabular text-[11px] text-slate-500">
                  Affected units: {insight.affectedUnits.join(' · ')}
                </div>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
