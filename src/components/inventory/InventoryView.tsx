import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  History,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import type {
  InventoryCategory,
  InventoryItem,
  SystemState,
  UserRole,
} from '../../types/rescuesync.ts';
import {
  calculateExpiryInfo,
  calculateStockStatus,
  calculateUsableQuantity,
} from '../../utils/inventoryLogic.ts';
import { getRolePermissions } from '../../utils/rbac.ts';
import {
  ConfirmDialog,
  expiryStatusToTone,
  formatIsoDateTime,
  Modal,
  SectionHeader,
  StatusLabel,
  stockStatusToTone,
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

export function InventoryView({
  state,
  userRole,
  initialAmbulanceFilter,
  initialAlertFilter,
  onClearInitialFilters,
  onCreateItem,
  onUpdateItem,
  onDeleteItem,
  onOpenQr,
  onRequestReplenish,
}: {
  state: SystemState;
  userRole: UserRole;
  initialAmbulanceFilter: string;
  initialAlertFilter: string;
  onClearInitialFilters: () => void;
  onCreateItem: (payload: Omit<InventoryItem, 'id' | 'updatedAt'>) => Promise<void>;
  onUpdateItem: (id: string, payload: Partial<InventoryItem>) => Promise<void>;
  onDeleteItem: (id: string) => Promise<void>;
  onOpenQr: (item: InventoryItem) => void;
  onRequestReplenish: (item: InventoryItem) => void;
}) {
  const perms = getRolePermissions(userRole);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [ambulanceFilter, setAmbulanceFilter] = useState<string>(initialAmbulanceFilter || 'all');
  const [alertFilter, setAlertFilter] = useState<string>(initialAlertFilter || 'all');
  const [sortBy, setSortBy] = useState<'expiry-asc' | 'expiry-desc' | 'qty-asc'>('expiry-asc');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<InventoryItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<InventoryItem | null>(null);
  const [historyTarget, setHistoryTarget] = useState<InventoryItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [formState, setFormState] = useState({
    name: '',
    genericName: '',
    category: 'Emergency medicines' as InventoryCategory,
    batchNumber: '',
    quantity: 4,
    minStockLevel: 2,
    unit: 'vials',
    manufacturingDate: '2026-01-15',
    expiryDate: '2028-01-15',
    supplier: '',
    ambulanceId: state.ambulances[0]?.id || 'AMB-101',
    storageLocation: '',
  });

  const now = new Date();

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.inventory
      .filter((item) => {
        if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
        if (ambulanceFilter !== 'all' && item.ambulanceId !== ambulanceFilter) return false;

        const exp = calculateExpiryInfo(item.expiryDate, now);
        const stock = calculateStockStatus(item, now);

        if (alertFilter === 'expired' && !exp.isExpired) return false;
        if (alertFilter === 'expiring' && (exp.isExpired || exp.daysUntilExpiry > 90)) return false;
        if (alertFilter === 'low' && stock !== 'Low Stock' && stock !== 'Out of Stock') return false;

        if (q) {
          const hay = `${item.id} ${item.name} ${item.genericName} ${item.batchNumber} ${item.supplier} ${item.ambulanceId}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'expiry-asc') {
          return new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime();
        }
        if (sortBy === 'expiry-desc') {
          return new Date(b.expiryDate).getTime() - new Date(a.expiryDate).getTime();
        }
        return calculateUsableQuantity(a, now) - calculateUsableQuantity(b, now);
      });
  }, [state.inventory, search, categoryFilter, ambulanceFilter, alertFilter, sortBy]);

  function openAddModal() {
    setEditing(null);
    setFormError(null);
    setFormState({
      name: '',
      genericName: '',
      category: 'Emergency medicines',
      batchNumber: '',
      quantity: 4,
      minStockLevel: 2,
      unit: 'vials',
      manufacturingDate: '2026-01-15',
      expiryDate: '2028-01-15',
      supplier: '',
      ambulanceId: state.ambulances[0]?.id || 'AMB-101',
      storageLocation: '',
    });
    setFormOpen(true);
  }

  function openEditModal(item: InventoryItem) {
    setEditing(item);
    setFormError(null);
    setFormState({
      name: item.name,
      genericName: item.genericName,
      category: item.category,
      batchNumber: item.batchNumber,
      quantity: item.quantity,
      minStockLevel: item.minStockLevel,
      unit: item.unit,
      manufacturingDate: item.manufacturingDate,
      expiryDate: item.expiryDate,
      supplier: item.supplier,
      ambulanceId: item.ambulanceId,
      storageLocation: item.storageLocation,
    });
    setFormOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (formState.quantity < 0 || formState.minStockLevel < 0) {
      setFormError('Quantities and minimum stock levels cannot be negative.');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await onUpdateItem(editing.id, formState);
      } else {
        await onCreateItem(formState);
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save inventory record.');
    } finally {
      setSaving(false);
    }
  }

  const historyLogs = historyTarget
    ? state.auditLogs.filter(
        (l) => l.entityId === historyTarget.id || l.details.includes(historyTarget.id)
      )
    : [];

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Medicine & Medical Supply Inventory"
        subtitle="Batch-level stock tracking, automatic expiry alerts, minimum thresholds, and QR labels."
        actions={
          perms.canManageInventory ? (
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Add Supply Batch</span>
            </button>
          ) : undefined
        }
      />

      {/* Filter & Search Bar */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search item, generic name, ID, batch, or supplier..."
              className="w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
          >
            <option value="all">All Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by ambulance"
            value={ambulanceFilter}
            onChange={(e) => {
              setAmbulanceFilter(e.target.value);
              onClearInitialFilters();
            }}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
          >
            <option value="all">All Ambulances</option>
            {state.ambulances.map((a) => (
              <option key={a.id} value={a.id}>
                {a.id} ({a.type})
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2">
            <ArrowUpDown className="h-4 w-4 text-slate-400 shrink-0" />
            <select
              aria-label="Sort inventory"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
            >
              <option value="expiry-asc">Expiry: Soonest First</option>
              <option value="expiry-desc">Expiry: Latest First</option>
              <option value="qty-asc">Usable Qty: Lowest First</option>
            </select>
          </div>
        </div>

        {/* Segmented Alert Filter Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
            {[
              { id: 'all', label: 'All Batches' },
              { id: 'expired', label: 'Expired Only' },
              { id: 'expiring', label: 'Expiring <= 90d' },
              { id: 'low', label: 'Low / Out of Stock' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setAlertFilter(tab.id);
                  onClearInitialFilters();
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  alertFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="text-xs font-mono-tabular text-slate-500">
            Showing {filteredItems.length} of {state.inventory.length} supply batches
          </div>
        </div>
      </div>

      {/* Inventory Table */}
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">ID &amp; Medicine / Supply</th>
                <th className="px-4 py-3">Category &amp; Batch</th>
                <th className="px-4 py-3">Ambulance &amp; Storage</th>
                <th className="px-4 py-3 text-right">Usable / Min</th>
                <th className="px-4 py-3">Dates &amp; Expiry Alert</th>
                <th className="px-4 py-3">Stock Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredItems.map((item) => {
                const exp = calculateExpiryInfo(item.expiryDate, now);
                const stock = calculateStockStatus(item, now);
                const usable = calculateUsableQuantity(item, now);
                const rowBg = exp.isExpired
                  ? 'bg-red-50/40'
                  : stock === 'Low Stock' || stock === 'Out of Stock'
                    ? 'bg-amber-50/40'
                    : '';

                return (
                  <tr key={item.id} className={`${rowBg} hover:bg-slate-50/80`}>
                    <td className="px-4 py-3 align-top">
                      <div className="font-mono-tabular text-[11px] font-semibold text-teal-800">
                        {item.id}
                      </div>
                      <div className="mt-0.5 text-sm font-semibold text-slate-900">{item.name}</div>
                      <div className="text-slate-500">
                        {item.genericName} · {item.supplier}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <div className="font-medium text-slate-800">{item.category}</div>
                      <div className="mt-0.5 font-mono-tabular text-slate-500">
                        {item.batchNumber}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <div className="font-mono-tabular font-semibold text-slate-900">
                        {item.ambulanceId}
                      </div>
                      <div className="mt-0.5 text-slate-500">{item.storageLocation}</div>
                    </td>
                    <td className="px-4 py-3 align-top text-right font-mono-tabular">
                      <div
                        className={`text-sm font-bold ${
                          usable < item.minStockLevel ? 'text-red-700' : 'text-slate-900'
                        }`}
                      >
                        {usable} {item.unit}
                      </div>
                      <div className="text-slate-500">
                        Min {item.minStockLevel} {item.unit}
                      </div>
                      {exp.isExpired && item.quantity > 0 ? (
                        <div className="text-[11px] text-red-700">
                          ({item.quantity} expired quarantined)
                        </div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <div className="font-mono-tabular text-slate-900">
                        Exp: {item.expiryDate}
                      </div>
                      <div className="font-mono-tabular text-[11px] text-slate-400">
                        Mfg: {item.manufacturingDate}
                      </div>
                      <div className="mt-1">
                        <StatusLabel
                          tone={expiryStatusToTone(exp.status)}
                          label={
                            exp.isExpired
                              ? 'EXPIRED — Do NOT administer'
                              : `${exp.status} (${exp.daysUntilExpiry}d)`
                          }
                        />
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <StatusLabel tone={stockStatusToTone(stock)} label={stock} />
                    </td>
                    <td className="px-4 py-3 align-top text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenQr(item)}
                          title="Generate / View QR Code"
                          className="rounded p-1.5 text-slate-600 hover:bg-slate-100 hover:text-teal-700"
                        >
                          <QrCode className="h-4 w-4" />
                        </button>
                        {(stock !== 'Optimal' || exp.isExpired || exp.daysUntilExpiry <= 30) ? (
                          <button
                            type="button"
                            onClick={() => onRequestReplenish(item)}
                            title="Request Replenishment"
                            className="rounded p-1.5 text-amber-700 hover:bg-amber-100"
                          >
                            <RefreshCw className="h-4 w-4" />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => setHistoryTarget(item)}
                          title="View Stock History"
                          className="rounded p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <History className="h-4 w-4" />
                        </button>
                        {perms.canManageInventory ? (
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            title="Edit Batch"
                            className="rounded p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        ) : null}
                        {perms.canDeleteInventory ? (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            title="Delete Batch"
                            className="rounded p-1.5 text-slate-600 hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500">
                    No inventory items match the selected search or filters.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Inventory Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit Supply Batch ${editing.id}` : 'Add Medicine or Medical Supply'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError ? (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {formError}
            </div>
          ) : null}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Medicine / Supply Name
              </label>
              <input
                type="text"
                required
                value={formState.name}
                onChange={(e) => setFormState({ ...formState, name: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Generic Name</label>
              <input
                type="text"
                required
                value={formState.genericName}
                onChange={(e) => setFormState({ ...formState, genericName: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Category</label>
              <select
                value={formState.category}
                onChange={(e) =>
                  setFormState({ ...formState, category: e.target.value as InventoryCategory })
                }
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Batch Number</label>
              <input
                type="text"
                required
                value={formState.batchNumber}
                onChange={(e) => setFormState({ ...formState, batchNumber: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Quantity Available
              </label>
              <input
                type="number"
                min={0}
                required
                value={formState.quantity}
                onChange={(e) => setFormState({ ...formState, quantity: Number(e.target.value) })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Minimum Stock Threshold
              </label>
              <input
                type="number"
                min={0}
                required
                value={formState.minStockLevel}
                onChange={(e) =>
                  setFormState({ ...formState, minStockLevel: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Unit of Measurement
              </label>
              <input
                type="text"
                required
                value={formState.unit}
                onChange={(e) => setFormState({ ...formState, unit: e.target.value })}
                placeholder="vials, bags, kits, boxes"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Assigned Ambulance
              </label>
              <select
                value={formState.ambulanceId}
                onChange={(e) => setFormState({ ...formState, ambulanceId: e.target.value })}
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
              <label className="block text-xs font-semibold text-slate-700">
                Manufacturing Date
              </label>
              <input
                type="date"
                required
                value={formState.manufacturingDate}
                onChange={(e) =>
                  setFormState({ ...formState, manufacturingDate: e.target.value })
                }
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Expiry Date</label>
              <input
                type="date"
                required
                value={formState.expiryDate}
                onChange={(e) => setFormState({ ...formState, expiryDate: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Supplier</label>
              <input
                type="text"
                required
                value={formState.supplier}
                onChange={(e) => setFormState({ ...formState, supplier: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Storage Compartment
              </label>
              <input
                type="text"
                required
                value={formState.storageLocation}
                onChange={(e) => setFormState({ ...formState, storageLocation: e.target.value })}
                placeholder="Narcotics Cabinet A1"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {calculateExpiryInfo(formState.expiryDate).isExpired ? (
            <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                The selected expiry date is in the past. This batch will be flagged Expired and
                excluded from usable stock.
              </span>
            </div>
          ) : null}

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
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Batch'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Stock History Modal */}
      <Modal
        open={Boolean(historyTarget)}
        onClose={() => setHistoryTarget(null)}
        title={historyTarget ? `Stock & Audit History — ${historyTarget.id}` : ''}
        subtitle={
          historyTarget
            ? `${historyTarget.name} · Batch ${historyTarget.batchNumber} · ${historyTarget.ambulanceId}`
            : undefined
        }
      >
        <div className="space-y-3">
          {historyLogs.length === 0 ? (
            <p className="text-sm text-slate-500 py-4 text-center">
              No adjustment logs recorded yet for this batch since initial seeding.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {historyLogs.map((log) => (
                <div key={log.id} className="py-3 text-xs">
                  <div className="flex items-center justify-between font-semibold text-slate-900">
                    <span>{log.action}</span>
                    <span className="font-mono-tabular text-slate-500">
                      {formatIsoDateTime(log.timestamp)}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-600">{log.details}</p>
                  <p className="mt-0.5 text-slate-400">
                    {log.actor} ({log.actorRole})
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Inventory Batch"
        message={
          deleteTarget
            ? `Delete ${deleteTarget.name} (Batch ${deleteTarget.batchNumber}) from ${deleteTarget.ambulanceId}?`
            : ''
        }
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await onDeleteItem(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
