import React, { useState } from 'react';
import { Eye, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import type {
  Ambulance,
  AmbulanceType,
  OperationalStatus,
  SystemState,
  UserRole,
} from '../../types/rescuesync.ts';
import {
  calculateAmbulanceReadiness,
  calculateExpiryInfo,
  calculateStockStatus,
} from '../../utils/inventoryLogic.ts';
import { getRolePermissions } from '../../utils/rbac.ts';
import {
  ConfirmDialog,
  Modal,
  operationalStatusToTone,
  readinessToTone,
  SectionHeader,
  StatusLabel,
  stockStatusToTone,
} from '../ui/SharedUI.tsx';

const AMBULANCE_TYPES: AmbulanceType[] = [
  'ALS Unit',
  'BLS Unit',
  'Critical Care Transport',
  'Rapid Response',
  'Neonatal Transport',
];

const OPERATIONAL_STATUSES: OperationalStatus[] = [
  'Active',
  'In Transit',
  'Standby',
  'Maintenance',
];

export function AmbulancesView({
  state,
  userRole,
  inspectedAmbulanceId,
  onSelectInspect,
  onCreateAmbulance,
  onUpdateAmbulance,
  onDeleteAmbulance,
  onNavigateToInventory,
}: {
  state: SystemState;
  userRole: UserRole;
  inspectedAmbulanceId: string | null;
  onSelectInspect: (id: string | null) => void;
  onCreateAmbulance: (payload: Omit<Ambulance, 'id'> & { id?: string }) => Promise<void>;
  onUpdateAmbulance: (id: string, payload: Partial<Ambulance>) => Promise<void>;
  onDeleteAmbulance: (id: string) => Promise<void>;
  onNavigateToInventory: (ambulanceId: string) => void;
}) {
  const perms = getRolePermissions(userRole);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Ambulance | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Ambulance | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    id: '',
    registrationNumber: '',
    type: 'ALS Unit' as AmbulanceType,
    assignedLocation: '',
    assignedEmt: '',
    operationalStatus: 'Active' as OperationalStatus,
    lastInspectionDate: new Date().toISOString().slice(0, 10),
    notes: '',
  });

  function openAddModal() {
    setEditing(null);
    setFormError(null);
    setFormData({
      id: `AMB-${101 + state.ambulances.length}`,
      registrationNumber: '',
      type: 'ALS Unit',
      assignedLocation: '',
      assignedEmt: '',
      operationalStatus: 'Active',
      lastInspectionDate: new Date().toISOString().slice(0, 10),
      notes: '',
    });
    setFormOpen(true);
  }

  function openEditModal(amb: Ambulance) {
    setEditing(amb);
    setFormError(null);
    setFormData({
      id: amb.id,
      registrationNumber: amb.registrationNumber,
      type: amb.type,
      assignedLocation: amb.assignedLocation,
      assignedEmt: amb.assignedEmt,
      operationalStatus: amb.operationalStatus,
      lastInspectionDate: amb.lastInspectionDate,
      notes: amb.notes || '',
    });
    setFormOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      if (editing) {
        await onUpdateAmbulance(editing.id, {
          registrationNumber: formData.registrationNumber,
          type: formData.type,
          assignedLocation: formData.assignedLocation,
          assignedEmt: formData.assignedEmt,
          operationalStatus: formData.operationalStatus,
          lastInspectionDate: formData.lastInspectionDate,
          notes: formData.notes,
        });
      } else {
        await onCreateAmbulance(formData);
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save ambulance.');
    } finally {
      setSaving(false);
    }
  }

  const inspectedAmb = inspectedAmbulanceId
    ? state.ambulances.find((a) => a.id === inspectedAmbulanceId) || null
    : null;
  const inspectedItems = inspectedAmb
    ? state.inventory.filter((i) => i.ambulanceId === inspectedAmb.id)
    : [];
  const inspectedReadiness = inspectedAmb
    ? calculateAmbulanceReadiness(
        inspectedAmb,
        state.inventory,
        state.verifications,
        state.readinessConfig
      )
    : null;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Ambulance Fleet & Readiness"
        subtitle="Manage registered emergency vehicles, assigned EMTs, inspection dates, and unit-level supply readiness."
        actions={
          perms.canManageAmbulances ? (
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Register Ambulance</span>
            </button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {state.ambulances.map((amb) => {
          const readiness = calculateAmbulanceReadiness(
            amb,
            state.inventory,
            state.verifications,
            state.readinessConfig
          );
          const inventoryStatusLabel =
            readiness.expiredCount > 0 || readiness.outOfStockCount > 0
              ? 'Critical Attention'
              : readiness.lowStockCount > 0
                ? 'Low Stock Present'
                : 'Stocked Nominal';

          return (
            <div
              key={amb.id}
              className="rounded-lg border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-mono-tabular text-base font-bold text-slate-900">
                        {amb.id}
                      </h2>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-xs font-medium text-slate-600">{amb.type}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">{amb.registrationNumber}</p>
                  </div>
                  <StatusLabel
                    tone={operationalStatusToTone(amb.operationalStatus)}
                    label={amb.operationalStatus}
                  />
                </div>

                <div className="mt-4 space-y-1.5 text-xs text-slate-600 border-t border-slate-100 pt-3">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Location</span>
                    <span className="font-medium text-slate-900 text-right">
                      {amb.assignedLocation}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Assigned EMT</span>
                    <span className="font-medium text-slate-900 text-right">{amb.assignedEmt}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Last Inspection</span>
                    <span className="font-mono-tabular text-slate-900">
                      {amb.lastInspectionDate}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Inventory Status</span>
                    <span className="font-medium text-slate-900">
                      {inventoryStatusLabel} ({readiness.totalItems} batches)
                    </span>
                  </div>
                </div>

                {/* Readiness Score Bar */}
                <div className="mt-4 border-t border-slate-100 pt-3">
                  <div className="flex items-center justify-between text-xs">
                    <StatusLabel
                      tone={readinessToTone(readiness.status)}
                      label={`Readiness: ${readiness.status}`}
                    />
                    <span className="font-mono-tabular font-bold text-slate-900">
                      {readiness.score}%
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full rounded-sm bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-sm ${
                        readiness.status === 'Ready'
                          ? 'bg-emerald-600'
                          : readiness.status === 'Needs Attention'
                            ? 'bg-amber-500'
                            : 'bg-red-600'
                      }`}
                      style={{ width: `${readiness.score}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => onSelectInspect(amb.id)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-900"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>Inspect Readiness &amp; Stock</span>
                </button>

                <div className="flex items-center gap-2">
                  {perms.canManageAmbulances ? (
                    <button
                      type="button"
                      onClick={() => openEditModal(amb)}
                      className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                      title="Edit ambulance"
                      aria-label={`Edit ${amb.id}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                  {perms.canDeleteAmbulances ? (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(amb)}
                      className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700"
                      title="Delete ambulance"
                      aria-label={`Delete ${amb.id}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Inspect Ambulance Modal */}
      <Modal
        open={Boolean(inspectedAmb)}
        onClose={() => onSelectInspect(null)}
        title={inspectedAmb ? `${inspectedAmb.id} — Readiness & Onboard Inventory` : ''}
        subtitle={
          inspectedAmb
            ? `${inspectedAmb.type} · ${inspectedAmb.registrationNumber} · ${inspectedAmb.assignedLocation}`
            : undefined
        }
        maxWidth="max-w-3xl"
      >
        {inspectedAmb && inspectedReadiness ? (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-b border-slate-200 pb-4">
              <div>
                <div className="text-xs text-slate-500">Readiness Score</div>
                <div className="mt-1 font-mono-tabular text-xl font-bold text-slate-900">
                  {inspectedReadiness.score}%
                </div>
                <StatusLabel
                  tone={readinessToTone(inspectedReadiness.status)}
                  label={inspectedReadiness.status}
                />
              </div>
              <div>
                <div className="text-xs text-slate-500">Stock Availability</div>
                <div className="mt-1 font-mono-tabular text-sm font-semibold text-slate-900">
                  +{inspectedReadiness.breakdown.availabilityPoints} pts
                </div>
                <div className="text-xs text-slate-500">
                  {inspectedReadiness.adequateItems}/{inspectedReadiness.totalItems} adequate
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Verification Score</div>
                <div className="mt-1 font-mono-tabular text-sm font-semibold text-slate-900">
                  +{inspectedReadiness.breakdown.verificationPoints} pts
                </div>
                <div className="text-xs text-slate-500">
                  {inspectedReadiness.recentVerificationComplete ? 'Checked <48h' : 'Overdue'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Penalties Applied</div>
                <div className="mt-1 font-mono-tabular text-sm font-semibold text-red-700">
                  -
                  {inspectedReadiness.breakdown.shortageDeduction +
                    inspectedReadiness.breakdown.expiredDeduction +
                    inspectedReadiness.breakdown.discrepancyDeduction}{' '}
                  pts
                </div>
                <div className="text-xs text-slate-500">
                  {inspectedReadiness.expiredCount} exp · {inspectedReadiness.unresolvedDiscrepancies}{' '}
                  disc
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Onboard Medicine &amp; Supply Batches ({inspectedItems.length})
              </h3>
              <button
                type="button"
                onClick={() => {
                  const id = inspectedAmb.id;
                  onSelectInspect(null);
                  onNavigateToInventory(id);
                }}
                className="text-xs font-semibold text-teal-700 hover:text-teal-900"
              >
                Open in Inventory Module
              </button>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-md">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2.5">Item</th>
                    <th className="px-3 py-2.5">Batch</th>
                    <th className="px-3 py-2.5 text-right">Qty / Min</th>
                    <th className="px-3 py-2.5">Expiry</th>
                    <th className="px-3 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {inspectedItems.map((item) => {
                    const st = calculateStockStatus(item);
                    const exp = calculateExpiryInfo(item.expiryDate);
                    return (
                      <tr key={item.id}>
                        <td className="px-3 py-2.5 font-medium text-slate-900">{item.name}</td>
                        <td className="px-3 py-2.5 font-mono-tabular text-slate-600">
                          {item.batchNumber}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-tabular">
                          {item.quantity} / {item.minStockLevel} {item.unit}
                        </td>
                        <td className="px-3 py-2.5 font-mono-tabular">
                          {item.expiryDate} ({exp.status})
                        </td>
                        <td className="px-3 py-2.5">
                          <StatusLabel tone={stockStatusToTone(st)} label={st} />
                        </td>
                      </tr>
                    );
                  })}
                  {inspectedItems.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-6 text-center text-slate-500">
                        No supply items assigned to this unit yet.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>

            <div className="flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
              <ShieldCheck className="h-4 w-4 text-teal-700 shrink-0 mt-0.5" />
              <span>
                Transparency Note: Readiness scores evaluate supply availability and verification
                history only and do not guarantee clinical or mechanical ambulance readiness.
              </span>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Add / Edit Ambulance Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit Ambulance ${editing.id}` : 'Register New Ambulance'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError ? (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {formError}
            </div>
          ) : null}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Ambulance ID</label>
              <input
                type="text"
                required
                disabled={Boolean(editing)}
                value={formData.id}
                onChange={(e) => setFormData({ ...formData, id: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Registration Number
              </label>
              <input
                type="text"
                required
                value={formData.registrationNumber}
                onChange={(e) => setFormData({ ...formData, registrationNumber: e.target.value })}
                placeholder="EMS-4406"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Ambulance Type</label>
              <select
                value={formData.type}
                onChange={(e) =>
                  setFormData({ ...formData, type: e.target.value as AmbulanceType })
                }
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              >
                {AMBULANCE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Operational Status
              </label>
              <select
                value={formData.operationalStatus}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    operationalStatus: e.target.value as OperationalStatus,
                  })
                }
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              >
                {OPERATIONAL_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Assigned Location
              </label>
              <input
                type="text"
                required
                value={formData.assignedLocation}
                onChange={(e) => setFormData({ ...formData, assignedLocation: e.target.value })}
                placeholder="Metro Trauma Station 02"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Assigned EMT</label>
              <input
                type="text"
                required
                value={formData.assignedEmt}
                onChange={(e) => setFormData({ ...formData, assignedEmt: e.target.value })}
                placeholder="Taylor Brooks"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Last Inspection Date
              </label>
              <input
                type="date"
                required
                value={formData.lastInspectionDate}
                onChange={(e) => setFormData({ ...formData, lastInspectionDate: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Notes</label>
            <textarea
              rows={2}
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Register Ambulance'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Ambulance Record"
        message={
          deleteTarget
            ? `Are you sure you want to remove ${deleteTarget.id} (${deleteTarget.registrationNumber}) and its assigned inventory records? This action is logged.`
            : ''
        }
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await onDeleteAmbulance(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
