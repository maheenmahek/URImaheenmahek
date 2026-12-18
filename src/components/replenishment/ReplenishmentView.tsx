import React, { useMemo, useState } from 'react';
import { Check, PackageCheck, Plus, Truck, X } from 'lucide-react';
import type {
  InventoryItem,
  ReplenishmentPriority,
  ReplenishmentStatus,
  SystemState,
  UserRole,
} from '../../types/rescuesync.ts';
import { getRolePermissions } from '../../utils/rbac.ts';
import {
  formatIsoDateTime,
  Modal,
  priorityToTone,
  replenishmentStatusToTone,
  SectionHeader,
  StatusLabel,
} from '../ui/SharedUI.tsx';

export function ReplenishmentView({
  state,
  userRole,
  prefillItem,
  onClearPrefill,
  onCreateRequest,
  onUpdateStatus,
}: {
  state: SystemState;
  userRole: UserRole;
  prefillItem: InventoryItem | null;
  onClearPrefill: () => void;
  onCreateRequest: (payload: {
    ambulanceId: string;
    inventoryItemId?: string;
    itemName: string;
    requiredQuantity: number;
    unit: string;
    reason: string;
    priority: ReplenishmentPriority;
  }) => Promise<void>;
  onUpdateStatus: (id: string, status: ReplenishmentStatus) => Promise<void>;
}) {
  const perms = getRolePermissions(userRole);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState<boolean>(Boolean(prefillItem));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    ambulanceId: prefillItem?.ambulanceId || state.ambulances[0]?.id || 'AMB-101',
    inventoryItemId: prefillItem?.id || '',
    itemName: prefillItem?.name || '',
    requiredQuantity: prefillItem
      ? Math.max(1, prefillItem.minStockLevel * 2 - prefillItem.quantity)
      : 4,
    unit: prefillItem?.unit || 'units',
    reason: prefillItem
      ? `Restock requested for ${prefillItem.name} (current: ${prefillItem.quantity}, min: ${prefillItem.minStockLevel})`
      : '',
    priority: (prefillItem && prefillItem.quantity === 0 ? 'Critical' : 'High') as ReplenishmentPriority,
  });

  const filteredRequests = useMemo(() => {
    return state.replenishments.filter((r) =>
      statusFilter === 'all' ? true : r.status === statusFilter
    );
  }, [state.replenishments, statusFilter]);

  function openNewRequest() {
    onClearPrefill();
    setFormError(null);
    setFormData({
      ambulanceId: state.ambulances[0]?.id || 'AMB-101',
      inventoryItemId: '',
      itemName: '',
      requiredQuantity: 4,
      unit: 'units',
      reason: '',
      priority: 'Normal',
    });
    setModalOpen(true);
  }

  function handleSelectExistingItem(itemId: string) {
    const found = state.inventory.find((i) => i.id === itemId);
    if (found) {
      setFormData({
        ambulanceId: found.ambulanceId,
        inventoryItemId: found.id,
        itemName: found.name,
        requiredQuantity: Math.max(1, found.minStockLevel - found.quantity + 2),
        unit: found.unit,
        reason: `Replenishment for ${found.id} (${found.batchNumber})`,
        priority: found.quantity === 0 ? 'Critical' : 'High',
      });
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (formData.requiredQuantity <= 0) {
      setFormError('Required quantity must be greater than 0.');
      return;
    }
    setSaving(true);
    try {
      await onCreateRequest({
        ambulanceId: formData.ambulanceId,
        inventoryItemId: formData.inventoryItemId || undefined,
        itemName: formData.itemName,
        requiredQuantity: formData.requiredQuantity,
        unit: formData.unit,
        reason: formData.reason,
        priority: formData.priority,
      });
      setModalOpen(false);
      onClearPrefill();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to submit replenishment request.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Replenishment & Restock Workflow"
        subtitle="Submit restock requests for low, missing, damaged, or expired supplies. Fulfilled requests update ambulance inventory automatically."
        actions={
          <button
            type="button"
            onClick={openNewRequest}
            className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>New Replenishment Request</span>
          </button>
        }
      />

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          {['all', 'Pending', 'Approved', 'Processing', 'Fulfilled', 'Rejected'].map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                statusFilter === tab
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab === 'all' ? 'All Requests' : tab}
            </button>
          ))}
        </div>

        <span className="text-xs font-mono-tabular text-slate-500">
          {filteredRequests.length} request(s)
        </span>
      </div>

      {/* Requests Table */}
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Request ID</th>
                <th className="px-4 py-3">Ambulance &amp; Item</th>
                <th className="px-4 py-3 text-right">Quantity</th>
                <th className="px-4 py-3">Priority</th>
                <th className="px-4 py-3">Requested By</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Workflow Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRequests.map((req) => (
                <tr key={req.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 align-top font-mono-tabular font-bold text-slate-900">
                    {req.id}
                  </td>
                  <td className="px-4 py-3 align-top">
                    <div className="font-mono-tabular font-semibold text-teal-800">
                      {req.ambulanceId}
                    </div>
                    <div className="mt-0.5 text-sm font-semibold text-slate-900">{req.itemName}</div>
                    <div className="text-slate-500">{req.reason}</div>
                  </td>
                  <td className="px-4 py-3 align-top text-right font-mono-tabular font-bold text-slate-900 whitespace-nowrap">
                    {req.requiredQuantity} {req.unit}
                  </td>
                  <td className="px-4 py-3 align-top">
                    <StatusLabel tone={priorityToTone(req.priority)} label={req.priority} />
                  </td>
                  <td className="px-4 py-3 align-top">
                    <div className="font-medium text-slate-800">{req.requestingUser}</div>
                    <div className="font-mono-tabular text-[11px] text-slate-500">
                      {formatIsoDateTime(req.requestDate)}
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top">
                    <StatusLabel
                      tone={replenishmentStatusToTone(req.status)}
                      label={req.status}
                    />
                    {req.reviewedBy ? (
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        By {req.reviewedBy}
                      </div>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 align-top text-right">
                    {perms.canApproveReplenishment &&
                    req.status !== 'Fulfilled' &&
                    req.status !== 'Rejected' ? (
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        {req.status === 'Pending' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => onUpdateStatus(req.id, 'Approved')}
                              className="inline-flex items-center gap-1 rounded bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800"
                            >
                              <Check className="h-3 w-3" />
                              <span>Approve</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onUpdateStatus(req.id, 'Rejected')}
                              className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                            >
                              <X className="h-3 w-3" />
                              <span>Reject</span>
                            </button>
                          </>
                        ) : null}
                        {req.status === 'Approved' ? (
                          <button
                            type="button"
                            onClick={() => onUpdateStatus(req.id, 'Processing')}
                            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Truck className="h-3 w-3" />
                            <span>Mark Processing</span>
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => onUpdateStatus(req.id, 'Fulfilled')}
                          className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
                        >
                          <PackageCheck className="h-3 w-3" />
                          <span>Confirm Fulfilled</span>
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] text-slate-400">
                        {req.status === 'Fulfilled' || req.status === 'Rejected'
                          ? 'Finalized'
                          : 'Awaiting Manager'}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {filteredRequests.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500">
                    No replenishment requests in this status view.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Request Modal */}
      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          onClearPrefill();
        }}
        title="Create Replenishment Request"
        subtitle="Request stock replacement from the central pharmacy depot"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError ? (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {formError}
            </div>
          ) : null}

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Link Existing Inventory Record (Optional)
            </label>
            <select
              value={formData.inventoryItemId}
              onChange={(e) => handleSelectExistingItem(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">-- Custom / Manual Item Entry --</option>
              {state.inventory.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.ambulanceId} · {i.name} (Qty: {i.quantity}/{i.minStockLevel})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Ambulance ID</label>
              <select
                value={formData.ambulanceId}
                onChange={(e) => setFormData({ ...formData, ambulanceId: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              >
                {state.ambulances.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.id} — {a.type}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Priority</label>
              <select
                value={formData.priority}
                onChange={(e) =>
                  setFormData({ ...formData, priority: e.target.value as ReplenishmentPriority })
                }
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Normal">Normal</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700">
                Medicine / Supply Name
              </label>
              <input
                type="text"
                required
                value={formData.itemName}
                onChange={(e) => setFormData({ ...formData, itemName: e.target.value })}
                placeholder="Epinephrine 1mg/mL Auto-Injector"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Required Quantity
              </label>
              <input
                type="number"
                min={1}
                required
                value={formData.requiredQuantity}
                onChange={(e) =>
                  setFormData({ ...formData, requiredQuantity: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Unit</label>
              <input
                type="text"
                required
                value={formData.unit}
                onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                placeholder="vials, bags, boxes"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Reason / Notes</label>
            <textarea
              rows={2}
              required
              value={formData.reason}
              onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
              placeholder="Low stock alert, expired batch replacement, or incident consumption"
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setModalOpen(false);
                onClearPrefill();
              }}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {saving ? 'Submitting...' : 'Submit Request'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
