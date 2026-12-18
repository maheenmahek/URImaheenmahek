import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  ExpiryStatus,
  OperationalStatus,
  ReadinessStatus,
  ReplenishmentPriority,
  ReplenishmentStatus,
  StockStatus,
} from '../../types/rescuesync.ts';

export function SectionHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200 pb-4">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
        <p className="mt-1 text-sm text-slate-600">{subtitle}</p>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div> : null}
    </div>
  );
}

export function StatusLabel({
  tone,
  label,
  icon = true,
}: {
  tone: 'critical' | 'warning' | 'nominal' | 'info' | 'neutral';
  label: string;
  icon?: boolean;
}) {
  const styles: Record<typeof tone, string> = {
    critical: 'text-red-700 font-semibold',
    warning: 'text-amber-700 font-semibold',
    nominal: 'text-emerald-700 font-semibold',
    info: 'text-teal-700 font-medium',
    neutral: 'text-slate-600 font-medium',
  };

  const IconComp =
    tone === 'critical'
      ? ShieldAlert
      : tone === 'warning'
        ? AlertTriangle
        : tone === 'nominal'
          ? CheckCircle2
          : Clock;

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs whitespace-nowrap ${styles[tone]}`}>
      {icon ? <IconComp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : null}
      <span>{label}</span>
    </span>
  );
}

export function expiryStatusToTone(
  status: ExpiryStatus
): 'critical' | 'warning' | 'nominal' | 'info' {
  if (status === 'Expired' || status === 'Expiring in 7 Days') return 'critical';
  if (status === 'Expiring in 30 Days') return 'warning';
  if (status === 'Expiring in 90 Days') return 'info';
  return 'nominal';
}

export function stockStatusToTone(
  status: StockStatus
): 'critical' | 'warning' | 'nominal' {
  if (status === 'Expired' || status === 'Out of Stock') return 'critical';
  if (status === 'Low Stock') return 'warning';
  return 'nominal';
}

export function readinessToTone(
  status: ReadinessStatus
): 'critical' | 'warning' | 'nominal' {
  if (status === 'Not Ready') return 'critical';
  if (status === 'Needs Attention') return 'warning';
  return 'nominal';
}

export function operationalStatusToTone(
  status: OperationalStatus
): 'critical' | 'warning' | 'nominal' | 'info' {
  if (status === 'Maintenance') return 'critical';
  if (status === 'Standby') return 'warning';
  if (status === 'In Transit') return 'info';
  return 'nominal';
}

export function replenishmentStatusToTone(
  status: ReplenishmentStatus
): 'critical' | 'warning' | 'nominal' | 'info' | 'neutral' {
  if (status === 'Rejected') return 'critical';
  if (status === 'Pending') return 'warning';
  if (status === 'Processing' || status === 'Approved') return 'info';
  return 'nominal';
}

export function priorityToTone(
  priority: ReplenishmentPriority
): 'critical' | 'warning' | 'neutral' {
  if (priority === 'Critical') return 'critical';
  if (priority === 'High') return 'warning';
  return 'neutral';
}

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  children,
  maxWidth = 'max-w-xl',
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxWidth} max-h-[90vh] overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">{title}</h2>
            {subtitle ? <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-teal-600"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm Delete',
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal open={open} title={title} onClose={onCancel} maxWidth="max-w-md">
      <p className="text-sm text-slate-700 leading-relaxed">{message}</p>
      <div className="mt-6 flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="rounded-md bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function formatIsoDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Not recorded';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
