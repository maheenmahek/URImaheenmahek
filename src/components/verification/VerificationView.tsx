import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardCheck, ShieldAlert } from 'lucide-react';
import type { CheckType, SystemState, UserRole } from '../../types/rescuesync.ts';
import { calculateExpiryInfo } from '../../utils/inventoryLogic.ts';
import { getRolePermissions } from '../../utils/rbac.ts';
import { formatIsoDateTime, SectionHeader, StatusLabel } from '../ui/SharedUI.tsx';

export function VerificationView({
  state,
  userRole,
  preselectedItemId,
  onClearPreselect,
  onSubmitVerification,
  onResolveDiscrepancy,
}: {
  state: SystemState;
  userRole: UserRole;
  preselectedItemId: string | null;
  onClearPreselect: () => void;
  onSubmitVerification: (payload: {
    ambulanceId: string;
    inventoryItemId: string;
    checkType: CheckType;
    physicallyVerifiedQuantity: number;
    missingOrDamagedCount: number;
    remarks: string;
  }) => Promise<void>;
  onResolveDiscrepancy: (id: string, reconcileStock: boolean) => Promise<void>;
}) {
  const perms = getRolePermissions(userRole);
  const preItem = preselectedItemId
    ? state.inventory.find((i) => i.id === preselectedItemId)
    : null;

  const [ambulanceId, setAmbulanceId] = useState<string>(
    preItem?.ambulanceId || state.ambulances[0]?.id || 'AMB-101'
  );
  const ambulanceItems = useMemo(
    () => state.inventory.filter((i) => i.ambulanceId === ambulanceId),
    [state.inventory, ambulanceId]
  );

  const [inventoryItemId, setInventoryItemId] = useState<string>(
    preItem?.id || ambulanceItems[0]?.id || ''
  );
  const [checkType, setCheckType] = useState<CheckType>('Pre-Departure');
  const [verifiedQty, setVerifiedQty] = useState<number>(preItem?.quantity ?? 0);
  const [damagedCount, setDamagedCount] = useState<number>(0);
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedItem =
    ambulanceItems.find((i) => i.id === inventoryItemId) || ambulanceItems[0] || null;

  function handleAmbulanceChange(nextAmbId: string) {
    setAmbulanceId(nextAmbId);
    onClearPreselect();
    const first = state.inventory.find((i) => i.ambulanceId === nextAmbId);
    if (first) {
      setInventoryItemId(first.id);
      setVerifiedQty(first.quantity);
    } else {
      setInventoryItemId('');
      setVerifiedQty(0);
    }
  }

  function handleItemChange(nextItemId: string) {
    setInventoryItemId(nextItemId);
    onClearPreselect();
    const found = ambulanceItems.find((i) => i.id === nextItemId);
    if (found) {
      setVerifiedQty(found.quantity);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedItem) {
      setError('Select an inventory item to verify.');
      return;
    }
    if (verifiedQty < 0 || damagedCount < 0) {
      setError('Quantities cannot be negative.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onSubmitVerification({
        ambulanceId,
        inventoryItemId: selectedItem.id,
        checkType,
        physicallyVerifiedQuantity: verifiedQty,
        missingOrDamagedCount: damagedCount,
        remarks,
      });
      setDamagedCount(0);
      setRemarks('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to log verification.');
    } finally {
      setSubmitting(false);
    }
  }

  const expectedQty = selectedItem?.quantity ?? 0;
  const willFlagDiscrepancy =
    selectedItem !== null && (verifiedQty !== expectedQty || damagedCount > 0);
  const selectedExp = selectedItem ? calculateExpiryInfo(selectedItem.expiryDate) : null;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Digital Inventory Verification"
        subtitle="Conduct Pre-Departure and Post-Return physical supply checks. Discrepancies are flagged automatically without silently overwriting records."
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Verification Form */}
        <div className="lg:col-span-5 rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <ClipboardCheck className="h-4 w-4 text-teal-700" />
            <h2 className="text-base font-bold text-slate-900">Record Physical Check</h2>
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            {error ? (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                {error}
              </div>
            ) : null}

            <div>
              <label className="block text-xs font-semibold text-slate-700">Check Type</label>
              <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
                {(['Pre-Departure', 'Post-Return'] as CheckType[]).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setCheckType(type)}
                    className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
                      checkType === type
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Ambulance Unit</label>
              <select
                value={ambulanceId}
                onChange={(e) => handleAmbulanceChange(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              >
                {state.ambulances.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.id} — {a.type} ({a.assignedLocation})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Medicine or Supply Item
              </label>
              <select
                value={selectedItem?.id || ''}
                onChange={(e) => handleItemChange(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              >
                {ambulanceItems.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} ({item.id} · Batch {item.batchNumber})
                  </option>
                ))}
              </select>
            </div>

            {selectedItem && selectedExp?.isExpired ? (
              <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  This batch expired on {selectedItem.expiryDate}. Quarantine and replace it—never
                  approve expired medicines for clinical use.
                </span>
              </div>
            ) : null}

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500">Expected Qty</label>
                <input
                  type="text"
                  readOnly
                  value={selectedItem ? `${expectedQty} ${selectedItem.unit}` : '0'}
                  className="mt-1 w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-mono-tabular text-slate-700"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Verified Qty
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={verifiedQty}
                  onChange={(e) => setVerifiedQty(Number(e.target.value))}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Missing / Damaged
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={damagedCount}
                  onChange={(e) => setDamagedCount(Number(e.target.value))}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono-tabular"
                />
              </div>
            </div>

            {willFlagDiscrepancy ? (
              <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  Discrepancy detected: verified count differs from expected stock or damaged units
                  were reported. This record will be flagged for supervisor reconciliation.
                </span>
              </div>
            ) : null}

            <div>
              <label className="block text-xs font-semibold text-slate-700">Remarks</label>
              <textarea
                rows={2}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Note seal integrity, incident call number, or damage details..."
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || !selectedItem}
              className="w-full rounded-md bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {submitting ? 'Submitting Check...' : 'Submit Verification Record'}
            </button>
          </form>
        </div>

        {/* Verification Log */}
        <div className="lg:col-span-7 rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 px-5 py-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Verification History &amp; Discrepancies</h2>
              <p className="text-xs text-slate-500">
                {state.verifications.filter((v) => v.discrepancyFlagged && !v.discrepancyResolved).length}{' '}
                unresolved discrepancy(ies) requiring review
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-100 max-h-[640px] overflow-y-auto">
            {state.verifications.map((ver) => (
              <div key={ver.id} className="p-4 hover:bg-slate-50/70">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono-tabular font-bold text-slate-900">{ver.id}</span>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono-tabular font-semibold text-teal-800">
                        {ver.ambulanceId}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="text-slate-600">{ver.checkType}</span>
                    </div>
                    <div className="mt-1 text-sm font-semibold text-slate-900">{ver.itemName}</div>
                  </div>
                  <StatusLabel
                    tone={
                      ver.discrepancyFlagged && !ver.discrepancyResolved
                        ? 'critical'
                        : ver.discrepancyFlagged
                          ? 'warning'
                          : 'nominal'
                    }
                    label={
                      ver.discrepancyFlagged && !ver.discrepancyResolved
                        ? `${ver.status} (Unresolved)`
                        : ver.discrepancyFlagged
                          ? `${ver.status} (Resolved)`
                          : 'Verified'
                    }
                  />
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono-tabular text-slate-600">
                  <span>Expected: {ver.expectedQuantity}</span>
                  <span>Verified: {ver.physicallyVerifiedQuantity}</span>
                  <span>Missing/Damaged: {ver.missingOrDamagedCount}</span>
                </div>

                <p className="mt-1.5 text-xs text-slate-600">{ver.remarks}</p>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>
                    Verified by {ver.verifiedBy} · {formatIsoDateTime(ver.verifiedAt)}
                  </span>

                  {ver.discrepancyFlagged && !ver.discrepancyResolved && perms.canResolveDiscrepancies ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onResolveDiscrepancy(ver.id, true)}
                        className="inline-flex items-center gap-1 rounded border border-teal-700 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-100"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        <span>Reconcile Stock to {ver.physicallyVerifiedQuantity}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onResolveDiscrepancy(ver.id, false)}
                        className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Mark Reviewed
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
