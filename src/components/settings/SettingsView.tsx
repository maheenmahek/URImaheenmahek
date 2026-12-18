import React, { useState } from 'react';
import { RotateCcw, Save, ShieldCheck } from 'lucide-react';
import type { ReadinessConfig, SystemState, UserRole } from '../../types/rescuesync.ts';
import { getRolePermissions } from '../../utils/rbac.ts';
import { ConfirmDialog, SectionHeader } from '../ui/SharedUI.tsx';

export function SettingsView({
  state,
  userRole,
  onSaveReadinessConfig,
  onUpdateItemMinStock,
  onResetDemo,
}: {
  state: SystemState;
  userRole: UserRole;
  onSaveReadinessConfig: (cfg: ReadinessConfig) => Promise<void>;
  onUpdateItemMinStock: (itemId: string, minStockLevel: number) => Promise<void>;
  onResetDemo: () => Promise<void>;
}) {
  const perms = getRolePermissions(userRole);
  const [cfg, setCfg] = useState<ReadinessConfig>(state.readinessConfig);
  const [savingCfg, setSavingCfg] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSavingCfg(true);
    try {
      await onSaveReadinessConfig(cfg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update readiness configuration.');
    } finally {
      setSavingCfg(false);
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title="System Settings & Readiness Thresholds"
        subtitle="Configure ambulance readiness scoring weights, minimum inventory par levels, and prototype dataset management."
        actions={
          perms.canResetDemo ? (
            <button
              type="button"
              onClick={() => setResetConfirmOpen(true)}
              className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Reset Demo Dataset</span>
            </button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Readiness Formula Configuration */}
        <div className="lg:col-span-6 rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-bold text-slate-900">
              Ambulance Readiness Scoring Formula
            </h2>
            <p className="text-xs text-slate-500">
              Transparent, configurable supply scoring logic ({perms.canConfigureReadiness ? 'Editable by Administrator' : 'Read-only for your role'})
            </p>
          </div>

          {error ? (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {error}
            </div>
          ) : null}

          <form onSubmit={handleSaveConfig} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Stock Availability Weight (%)
                </label>
                <input
                  type="number"
                  min={10}
                  max={80}
                  disabled={!perms.canConfigureReadiness}
                  value={cfg.availabilityWeight}
                  onChange={(e) =>
                    setCfg({ ...cfg, availabilityWeight: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono-tabular disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Verification Completion Weight (%)
                </label>
                <input
                  type="number"
                  min={5}
                  max={50}
                  disabled={!perms.canConfigureReadiness}
                  value={cfg.verificationWeight}
                  onChange={(e) =>
                    setCfg({ ...cfg, verificationWeight: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono-tabular disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Critical Shortage Penalty (pts/item)
                </label>
                <input
                  type="number"
                  min={0}
                  max={40}
                  disabled={!perms.canConfigureReadiness}
                  value={cfg.shortagePenalty}
                  onChange={(e) => setCfg({ ...cfg, shortagePenalty: Number(e.target.value) })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono-tabular disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Expired Batch Penalty (pts/batch)
                </label>
                <input
                  type="number"
                  min={0}
                  max={40}
                  disabled={!perms.canConfigureReadiness}
                  value={cfg.expiredPenalty}
                  onChange={(e) => setCfg({ ...cfg, expiredPenalty: Number(e.target.value) })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono-tabular disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Unresolved Discrepancy Penalty (pts)
                </label>
                <input
                  type="number"
                  min={0}
                  max={40}
                  disabled={!perms.canConfigureReadiness}
                  value={cfg.discrepancyPenalty}
                  onChange={(e) =>
                    setCfg({ ...cfg, discrepancyPenalty: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono-tabular disabled:bg-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Ready &ge; %</label>
                  <input
                    type="number"
                    min={50}
                    max={100}
                    disabled={!perms.canConfigureReadiness}
                    value={cfg.readyThreshold}
                    onChange={(e) => setCfg({ ...cfg, readyThreshold: Number(e.target.value) })}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono-tabular disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Attention &ge; %
                  </label>
                  <input
                    type="number"
                    min={20}
                    max={95}
                    disabled={!perms.canConfigureReadiness}
                    value={cfg.attentionThreshold}
                    onChange={(e) =>
                      setCfg({ ...cfg, attentionThreshold: Number(e.target.value) })
                    }
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono-tabular disabled:bg-slate-100"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
              <ShieldCheck className="h-4 w-4 text-teal-700 shrink-0 mt-0.5" />
              <span>
                Score = Availability Points + Verification Points + Baseline Remainder - Shortage,
                Expired, and Discrepancy Penalties. A high inventory score never replaces clinical
                or mechanical inspection.
              </span>
            </div>

            {perms.canConfigureReadiness ? (
              <button
                type="submit"
                disabled={savingCfg}
                className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{savingCfg ? 'Saving Formula...' : 'Save Readiness Formula'}</span>
              </button>
            ) : null}
          </form>
        </div>

        {/* Minimum Stock Threshold Quick Manager */}
        <div className="lg:col-span-6 rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-base font-bold text-slate-900">
              Minimum Stock Thresholds (Par Levels)
            </h2>
            <p className="text-xs text-slate-500">
              Adjust low-stock trigger levels per ambulance supply batch
            </p>
          </div>
          <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100">
            {state.inventory.slice(0, 15).map((item) => (
              <div
                key={item.id}
                className="px-5 py-3 flex items-center justify-between gap-4 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 truncate">{item.name}</div>
                  <div className="font-mono-tabular text-slate-500">
                    {item.id} · {item.ambulanceId} · Current: {item.quantity} {item.unit}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <label className="text-slate-500" htmlFor={`min-${item.id}`}>
                    Min:
                  </label>
                  <input
                    id={`min-${item.id}`}
                    type="number"
                    min={0}
                    disabled={!perms.canManageInventory}
                    defaultValue={item.minStockLevel}
                    onBlur={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val) && val >= 0 && val !== item.minStockLevel) {
                        onUpdateItemMinStock(item.id, val);
                      }
                    }}
                    className="w-20 rounded border border-slate-300 px-2 py-1 text-right font-mono-tabular disabled:bg-slate-100"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={resetConfirmOpen}
        title="Reset Fictional Demo Dataset"
        message="This will restore the 5 fictional ambulances, 30 demo inventory records, sample verifications, and replenishment requests back to their initial state."
        confirmLabel="Reset Demo Data"
        onCancel={() => setResetConfirmOpen(false)}
        onConfirm={async () => {
          await onResetDemo();
          setResetConfirmOpen(false);
        }}
      />
    </div>
  );
}
