import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import type { AppSection, InventoryCategory, SystemState } from '../../types/rescuesync.ts';
import {
  calculateAmbulanceReadiness,
  calculateExpiryInfo,
  calculateStockStatus,
  calculateUsableQuantity,
} from '../../utils/inventoryLogic.ts';
import {
  formatIsoDateTime,
  readinessToTone,
  SectionHeader,
  StatusLabel,
} from '../ui/SharedUI.tsx';

const CATEGORIES: InventoryCategory[] = [
  'Emergency medicines',
  'First-aid supplies',
  'IV fluids',
  'Medical consumables',
  'Diagnostic supplies',
  'Resuscitation supplies',
  'Protective equipment',
];

export function DashboardView({
  state,
  onNavigate,
  onInspectAmbulance,
  onQuickReplenish,
}: {
  state: SystemState;
  onNavigate: (section: AppSection, filterHint?: string) => void;
  onInspectAmbulance: (ambulanceId: string) => void;
  onQuickReplenish: (itemId: string) => void;
}) {
  const now = new Date();

  const metrics = useMemo(() => {
    let usableStockUnits = 0;
    let lowStockCount = 0;
    let expiredCount = 0;
    let exp7Count = 0;
    let exp30Count = 0;
    let exp90Count = 0;
    let validCount = 0;

    const categoryStats: Record<InventoryCategory, { items: number; usableUnits: number }> = {
      'Emergency medicines': { items: 0, usableUnits: 0 },
      'First-aid supplies': { items: 0, usableUnits: 0 },
      'IV fluids': { items: 0, usableUnits: 0 },
      'Medical consumables': { items: 0, usableUnits: 0 },
      'Diagnostic supplies': { items: 0, usableUnits: 0 },
      'Resuscitation supplies': { items: 0, usableUnits: 0 },
      'Protective equipment': { items: 0, usableUnits: 0 },
    };

    for (const item of state.inventory) {
      const exp = calculateExpiryInfo(item.expiryDate, now);
      const stock = calculateStockStatus(item, now);
      const usable = calculateUsableQuantity(item, now);

      usableStockUnits += usable;
      if (stock === 'Low Stock' || stock === 'Out of Stock') {
        lowStockCount++;
      }

      if (exp.isExpired) expiredCount++;
      else if (exp.daysUntilExpiry <= 7) exp7Count++;
      else if (exp.daysUntilExpiry <= 30) exp30Count++;
      else if (exp.daysUntilExpiry <= 90) exp90Count++;
      else validCount++;

      if (categoryStats[item.category]) {
        categoryStats[item.category].items += 1;
        categoryStats[item.category].usableUnits += usable;
      }
    }

    const readinessScores = state.ambulances.map((amb) => ({
      ambulance: amb,
      readiness: calculateAmbulanceReadiness(
        amb,
        state.inventory,
        state.verifications,
        state.readinessConfig,
        now
      ),
    }));

    const avgReadiness =
      readinessScores.length > 0
        ? Math.round(
            readinessScores.reduce((acc, r) => acc + r.readiness.score, 0) / readinessScores.length
          )
        : 0;

    const pendingReplenishments = state.replenishments.filter(
      (r) => r.status === 'Pending' || r.status === 'Approved' || r.status === 'Processing'
    ).length;

    const criticalAlerts = state.inventory
      .filter((item) => {
        const exp = calculateExpiryInfo(item.expiryDate, now);
        const stock = calculateStockStatus(item, now);
        return exp.isExpired || exp.daysUntilExpiry <= 7 || stock === 'Out of Stock' || stock === 'Low Stock';
      })
      .slice(0, 6);

    return {
      totalAmbulances: state.ambulances.length,
      totalSupplies: state.inventory.length,
      usableStockUnits,
      lowStockCount,
      expiredCount,
      approachingExpiryCount: exp7Count + exp30Count + exp90Count,
      expBuckets: [
        { key: 'expired', label: 'Expired (Critical)', count: expiredCount, color: 'bg-red-600', text: 'text-red-700' },
        { key: 'exp7', label: 'Within 7 Days (High)', count: exp7Count, color: 'bg-red-400', text: 'text-red-700' },
        { key: 'exp30', label: 'Within 30 Days (Warn)', count: exp30Count, color: 'bg-amber-500', text: 'text-amber-700' },
        { key: 'exp90', label: 'Within 90 Days (Soon)', count: exp90Count, color: 'bg-teal-600', text: 'text-teal-700' },
        { key: 'valid', label: 'Valid (> 90 Days)', count: validCount, color: 'bg-emerald-600', text: 'text-emerald-700' },
      ],
      avgReadiness,
      pendingReplenishments,
      categoryStats,
      readinessScores,
      criticalAlerts,
    };
  }, [state]);

  const maxCategoryUnits = Math.max(
    1,
    ...CATEGORIES.map((c) => metrics.categoryStats[c].usableUnits)
  );
  const totalBatches = Math.max(1, state.inventory.length);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Fleet Operations & Emergency Readiness"
        subtitle="Real-time supply availability, expiry monitoring, and ambulance verification status across all units (Fictional Demo Dataset)."
        actions={
          <>
            <button
              type="button"
              onClick={() => onNavigate('verification')}
              className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Run Verification Check
            </button>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="rounded-md bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
            >
              Manage Inventory
            </button>
          </>
        }
      />

      {/* 8 Live KPI Cards (Flat, 1px hairline border, tabular numerals) */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('ambulances')}
          className="text-left rounded-lg border border-slate-200 bg-white p-4 hover:border-slate-300 transition-colors"
        >
          <div className="text-xs font-medium text-slate-500">Registered Ambulances</div>
          <div className="mt-2 font-mono-tabular text-2xl font-bold text-slate-900">
            {metrics.totalAmbulances}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {state.ambulances.filter((a) => a.operationalStatus === 'Active').length} active units
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="text-left rounded-lg border border-slate-200 bg-white p-4 hover:border-slate-300 transition-colors"
        >
          <div className="text-xs font-medium text-slate-500">Tracked Supply Batches</div>
          <div className="mt-2 font-mono-tabular text-2xl font-bold text-slate-900">
            {metrics.totalSupplies}
          </div>
          <div className="mt-1 text-xs text-slate-500">Across 7 clinical categories</div>
        </button>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Usable Stock Units</div>
          <div className="mt-2 font-mono-tabular text-2xl font-bold text-teal-700">
            {metrics.usableStockUnits}
          </div>
          <div className="mt-1 text-xs text-slate-500">Excludes expired batches</div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('inventory', 'low')}
          className="text-left rounded-lg border border-slate-200 bg-white p-4 hover:border-amber-300 transition-colors"
        >
          <div className="text-xs font-medium text-slate-500">Low / Out-of-Stock Items</div>
          <div className="mt-2 font-mono-tabular text-2xl font-bold text-amber-700">
            {metrics.lowStockCount}
          </div>
          <div className="mt-1 text-xs text-amber-700">Below minimum threshold</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inventory', 'expired')}
          className="text-left rounded-lg border border-slate-200 bg-white p-4 hover:border-red-300 transition-colors"
        >
          <div className="text-xs font-medium text-slate-500">Expired Medicines</div>
          <div className="mt-2 font-mono-tabular text-2xl font-bold text-red-700">
            {metrics.expiredCount}
          </div>
          <div className="mt-1 text-xs text-red-700">Quarantine required</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inventory', 'expiring')}
          className="text-left rounded-lg border border-slate-200 bg-white p-4 hover:border-amber-300 transition-colors"
        >
          <div className="text-xs font-medium text-slate-500">Approaching Expiry (&le;90d)</div>
          <div className="mt-2 font-mono-tabular text-2xl font-bold text-slate-900">
            {metrics.approachingExpiryCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">FEFO rotation priority</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('ambulances')}
          className="text-left rounded-lg border border-slate-200 bg-white p-4 hover:border-slate-300 transition-colors"
        >
          <div className="text-xs font-medium text-slate-500">Fleet Supply Readiness</div>
          <div className="mt-2 font-mono-tabular text-2xl font-bold text-slate-900">
            {metrics.avgReadiness}%
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {metrics.readinessScores.filter((r) => r.readiness.status === 'Ready').length} of{' '}
            {metrics.totalAmbulances} units ready
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('replenishment')}
          className="text-left rounded-lg border border-slate-200 bg-white p-4 hover:border-slate-300 transition-colors"
        >
          <div className="text-xs font-medium text-slate-500">Open Replenishments</div>
          <div className="mt-2 font-mono-tabular text-2xl font-bold text-slate-900">
            {metrics.pendingReplenishments}
          </div>
          <div className="mt-1 text-xs text-slate-500">Pending or in transit</div>
        </button>
      </div>

      {/* Charts Row: Inventory Distribution & Expiry Monitoring */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Inventory Distribution by Category
              </h2>
              <p className="text-xs text-slate-500">
                Usable non-expired unit volume across clinical supply groups
              </p>
            </div>
            <TrendingUp className="h-4 w-4 text-teal-700 shrink-0" />
          </div>

          <div className="mt-4 space-y-3.5">
            {CATEGORIES.map((category) => {
              const stat = metrics.categoryStats[category];
              const pct = Math.round((stat.usableUnits / maxCategoryUnits) * 100);
              return (
                <div key={category} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">{category}</span>
                    <span className="font-mono-tabular text-slate-600">
                      {stat.usableUnits} usable units · {stat.items} batches
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-sm bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-[#0B1F3A] rounded-sm transition-all duration-300"
                      style={{ width: `${Math.max(pct, stat.usableUnits > 0 ? 4 : 0)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-lg border border-slate-200 bg-white p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">Expiry Monitoring Timeline</h2>
                <p className="text-xs text-slate-500">
                  Automatic batch classification against today’s date
                </p>
              </div>
              <ShieldAlert className="h-4 w-4 text-red-600 shrink-0" />
            </div>

            <div className="mt-4 space-y-3">
              {metrics.expBuckets.map((bucket) => {
                const share = Math.round((bucket.count / totalBatches) * 100);
                return (
                  <button
                    key={bucket.key}
                    type="button"
                    onClick={() =>
                      onNavigate(
                        'inventory',
                        bucket.key === 'expired'
                          ? 'expired'
                          : bucket.key === 'valid'
                            ? 'all'
                            : 'expiring'
                      )
                    }
                    className="w-full text-left group rounded-md border border-slate-100 p-2.5 hover:border-slate-300 transition-colors"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className={`font-semibold ${bucket.text}`}>{bucket.label}</span>
                      <span className="font-mono-tabular font-semibold text-slate-900">
                        {bucket.count} batches ({share}%)
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full rounded-sm bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full ${bucket.color} rounded-sm`}
                        style={{ width: `${Math.max(share, bucket.count > 0 ? 5 : 0)}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <p className="mt-4 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
            Clinical Safety Rule: Expired batches are automatically excluded from usable stock and
            flagged so they are never recommended for administration.
          </p>
        </div>
      </div>

      {/* Ambulance Readiness Overview */}
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Ambulance Readiness Overview</h2>
            <p className="text-xs text-slate-500">
              Scores combine stock availability, expired exclusions, verification recency, and
              unresolved discrepancies
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('ambulances')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800 whitespace-nowrap"
          >
            <span>Open Fleet Directory</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3">Unit ID</th>
                <th className="px-5 py-3">Type &amp; Location</th>
                <th className="px-5 py-3">Assigned EMT</th>
                <th className="px-5 py-3 text-right">Readiness</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Shortages / Expired</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {metrics.readinessScores.map(({ ambulance, readiness }) => (
                <tr key={ambulance.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3 font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                    {ambulance.id}
                    <div className="font-sans text-xs font-normal text-slate-500">
                      {ambulance.registrationNumber}
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    <div className="font-medium text-slate-900">{ambulance.type}</div>
                    <div className="text-xs text-slate-500">{ambulance.assignedLocation}</div>
                  </td>
                  <td className="px-5 py-3 text-slate-700">{ambulance.assignedEmt}</td>
                  <td className="px-5 py-3 text-right font-mono-tabular font-bold text-slate-900">
                    {readiness.score}%
                  </td>
                  <td className="px-5 py-3">
                    <StatusLabel
                      tone={readinessToTone(readiness.status)}
                      label={readiness.status}
                    />
                  </td>
                  <td className="px-5 py-3 text-right font-mono-tabular text-xs text-slate-600">
                    {readiness.lowStockCount + readiness.outOfStockCount} low ·{' '}
                    {readiness.expiredCount} exp · {readiness.unresolvedDiscrepancies} disc
                  </td>
                  <td className="px-5 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => onInspectAmbulance(ambulance.id)}
                      className="text-xs font-semibold text-teal-700 hover:text-teal-900 whitespace-nowrap"
                    >
                      Inspect Unit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="border-t border-slate-100 bg-slate-50 px-5 py-2.5 text-xs text-slate-600">
          Operational notice: Readiness percentages reflect tracked supply inventory and
          verification records only; a high inventory score does not guarantee clinical or
          mechanical readiness.
        </div>
      </div>

      {/* Bottom Split: Critical Alert Notifications & Recent Activity Log */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-bold text-slate-900">Critical Supply Alerts</h2>
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="text-xs font-semibold text-teal-700 hover:text-teal-800"
            >
              View All Alerts
            </button>
          </div>
          {metrics.criticalAlerts.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">
              <CheckCircle2 className="mx-auto h-6 w-6 text-emerald-600 mb-2" />
              No critical expiry or stock alerts right now.
            </div>
          ) : (
            <div className="mt-3 divide-y divide-slate-100">
              {metrics.criticalAlerts.map((item) => {
                const exp = calculateExpiryInfo(item.expiryDate, now);
                const stock = calculateStockStatus(item, now);
                return (
                  <div key={item.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 truncate">
                        <AlertTriangle
                          className={`h-4 w-4 shrink-0 ${
                            exp.isExpired || stock === 'Out of Stock'
                              ? 'text-red-600'
                              : 'text-amber-600'
                          }`}
                        />
                        <span className="truncate">{item.name}</span>
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 font-mono-tabular">
                        {item.ambulanceId} · {item.batchNumber} · Qty {item.quantity}/{item.minStockLevel}{' '}
                        {item.unit} · Exp {item.expiryDate}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onQuickReplenish(item.id)}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      Restock
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-bold text-slate-900">Recent Activity &amp; Audit Log</h2>
            <ClipboardList className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-3 divide-y divide-slate-100">
            {state.auditLogs.slice(0, 6).map((log) => (
              <div key={log.id} className="py-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900">{log.action}</span>
                  <span className="font-mono-tabular text-slate-500">
                    {formatIsoDateTime(log.timestamp)}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">{log.details}</p>
                <div className="mt-1 text-[11px] text-slate-400">
                  {log.actor} · {log.actorRole} · {log.entityId}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
