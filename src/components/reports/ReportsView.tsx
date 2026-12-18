import React, { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import type { SystemState } from '../../types/rescuesync.ts';
import { downloadCsvFile } from '../../utils/csv.ts';
import {
  calculateAmbulanceReadiness,
  calculateExpiryInfo,
  calculateStockStatus,
  calculateUsableQuantity,
} from '../../utils/inventoryLogic.ts';
import { SectionHeader } from '../ui/SharedUI.tsx';

type ReportType =
  | 'complete-inventory'
  | 'expired-medicines'
  | 'upcoming-expiry'
  | 'low-stock'
  | 'ambulance-readiness'
  | 'verification'
  | 'replenishment';

const REPORT_TABS: Array<{ id: ReportType; label: string }> = [
  { id: 'complete-inventory', label: 'Complete Inventory' },
  { id: 'expired-medicines', label: 'Expired Medicines' },
  { id: 'upcoming-expiry', label: 'Upcoming Expiry' },
  { id: 'low-stock', label: 'Low-Stock Medicines' },
  { id: 'ambulance-readiness', label: 'Ambulance Readiness' },
  { id: 'verification', label: 'Inventory Verification' },
  { id: 'replenishment', label: 'Replenishment History' },
];

export function ReportsView({ state }: { state: SystemState }) {
  const [selectedReport, setSelectedReport] = useState<ReportType>('complete-inventory');
  const now = new Date();

  const reportData = useMemo(() => {
    switch (selectedReport) {
      case 'complete-inventory':
        return {
          title: 'Complete Fleet Inventory Report',
          filename: 'rescuesync-complete-inventory.csv',
          headers: [
            'Item ID',
            'Name',
            'Generic Name',
            'Category',
            'Batch Number',
            'Ambulance',
            'Quantity',
            'Usable Qty',
            'Min Stock',
            'Unit',
            'Expiry Date',
            'Expiry Status',
            'Stock Status',
            'Supplier',
          ],
          rows: state.inventory.map((i) => {
            const exp = calculateExpiryInfo(i.expiryDate, now);
            return [
              i.id,
              i.name,
              i.genericName,
              i.category,
              i.batchNumber,
              i.ambulanceId,
              i.quantity,
              calculateUsableQuantity(i, now),
              i.minStockLevel,
              i.unit,
              i.expiryDate,
              exp.status,
              calculateStockStatus(i, now),
              i.supplier,
            ];
          }),
        };

      case 'expired-medicines':
        return {
          title: 'Expired Medicines & Supplies Quarantine Report',
          filename: 'rescuesync-expired-medicines.csv',
          headers: [
            'Item ID',
            'Name',
            'Category',
            'Batch Number',
            'Ambulance',
            'Quarantined Qty',
            'Unit',
            'Expiry Date',
            'Days Overdue',
            'Safety Action',
          ],
          rows: state.inventory
            .filter((i) => calculateExpiryInfo(i.expiryDate, now).isExpired)
            .map((i) => {
              const exp = calculateExpiryInfo(i.expiryDate, now);
              return [
                i.id,
                i.name,
                i.category,
                i.batchNumber,
                i.ambulanceId,
                i.quantity,
                i.unit,
                i.expiryDate,
                Math.abs(exp.daysUntilExpiry),
                'Do NOT administer — Quarantine & Replace',
              ];
            }),
        };

      case 'upcoming-expiry':
        return {
          title: 'Upcoming Expiry Monitoring Report (Within 90 Days)',
          filename: 'rescuesync-upcoming-expiry.csv',
          headers: [
            'Item ID',
            'Name',
            'Batch Number',
            'Ambulance',
            'Usable Qty',
            'Unit',
            'Expiry Date',
            'Days Remaining',
            'Alert Tier',
          ],
          rows: state.inventory
            .filter((i) => {
              const exp = calculateExpiryInfo(i.expiryDate, now);
              return !exp.isExpired && exp.daysUntilExpiry <= 90;
            })
            .sort((a, b) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime())
            .map((i) => {
              const exp = calculateExpiryInfo(i.expiryDate, now);
              return [
                i.id,
                i.name,
                i.batchNumber,
                i.ambulanceId,
                i.quantity,
                i.unit,
                i.expiryDate,
                exp.daysUntilExpiry,
                exp.status,
              ];
            }),
        };

      case 'low-stock':
        return {
          title: 'Low-Stock & Depleted Supplies Report',
          filename: 'rescuesync-low-stock.csv',
          headers: [
            'Item ID',
            'Name',
            'Ambulance',
            'Usable Qty',
            'Min Threshold',
            'Deficit',
            'Unit',
            'Status',
            'Supplier',
          ],
          rows: state.inventory
            .filter((i) => {
              const st = calculateStockStatus(i, now);
              return st === 'Low Stock' || st === 'Out of Stock';
            })
            .map((i) => {
              const usable = calculateUsableQuantity(i, now);
              return [
                i.id,
                i.name,
                i.ambulanceId,
                usable,
                i.minStockLevel,
                Math.max(0, i.minStockLevel - usable),
                i.unit,
                calculateStockStatus(i, now),
                i.supplier,
              ];
            }),
        };

      case 'ambulance-readiness':
        return {
          title: 'Ambulance Fleet Supply Readiness Report',
          filename: 'rescuesync-ambulance-readiness.csv',
          headers: [
            'Ambulance ID',
            'Registration',
            'Type',
            'Location',
            'Assigned EMT',
            'Operational Status',
            'Readiness Score %',
            'Readiness Status',
            'Expired Batches',
            'Shortages',
            'Unresolved Discrepancies',
          ],
          rows: state.ambulances.map((amb) => {
            const r = calculateAmbulanceReadiness(
              amb,
              state.inventory,
              state.verifications,
              state.readinessConfig,
              now
            );
            return [
              amb.id,
              amb.registrationNumber,
              amb.type,
              amb.assignedLocation,
              amb.assignedEmt,
              amb.operationalStatus,
              r.score,
              r.status,
              r.expiredCount,
              r.lowStockCount + r.outOfStockCount,
              r.unresolvedDiscrepancies,
            ];
          }),
        };

      case 'verification':
        return {
          title: 'Inventory Verification & Discrepancy Report',
          filename: 'rescuesync-verification-log.csv',
          headers: [
            'Verification ID',
            'Ambulance',
            'Item Name',
            'Check Type',
            'Expected Qty',
            'Verified Qty',
            'Missing/Damaged',
            'Status',
            'Resolved',
            'Verified By',
            'Timestamp',
          ],
          rows: state.verifications.map((v) => [
            v.id,
            v.ambulanceId,
            v.itemName,
            v.checkType,
            v.expectedQuantity,
            v.physicallyVerifiedQuantity,
            v.missingOrDamagedCount,
            v.status,
            v.discrepancyResolved ? 'Yes' : 'No',
            v.verifiedBy,
            v.verifiedAt,
          ]),
        };

      case 'replenishment':
        return {
          title: 'Replenishment Request History Report',
          filename: 'rescuesync-replenishment-history.csv',
          headers: [
            'Request ID',
            'Ambulance',
            'Item Name',
            'Required Qty',
            'Unit',
            'Priority',
            'Status',
            'Requested By',
            'Request Date',
            'Reviewed By',
          ],
          rows: state.replenishments.map((r) => [
            r.id,
            r.ambulanceId,
            r.itemName,
            r.requiredQuantity,
            r.unit,
            r.priority,
            r.status,
            r.requestingUser,
            r.requestDate,
            r.reviewedBy || 'Pending',
          ]),
        };
    }
  }, [selectedReport, state]);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Reports & Compliance Exports"
        subtitle="Generate printable summaries and CSV downloads across inventory, expiry, readiness, verification, and replenishment records."
        actions={
          <>
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Printer className="h-4 w-4" />
              <span>Print Report</span>
            </button>
            <button
              type="button"
              onClick={() =>
                downloadCsvFile(reportData.filename, reportData.headers, reportData.rows)
              }
              className="no-print inline-flex items-center gap-2 rounded-md bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
            >
              <Download className="h-4 w-4" />
              <span>Download CSV</span>
            </button>
          </>
        }
      />

      {/* Report Selector Tabs */}
      <div className="no-print flex flex-wrap gap-1.5 rounded-lg bg-slate-100 p-1.5">
        {REPORT_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSelectedReport(tab.id)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              selectedReport === tab.id
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Report Preview Table */}
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-4 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">{reportData.title}</h2>
            <p className="text-xs text-slate-500">
              Generated {now.toLocaleString()} · {reportData.rows.length} record(s)
            </p>
          </div>
          <span className="font-mono-tabular text-xs text-slate-500">{reportData.filename}</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <tr>
                {reportData.headers.map((header) => (
                  <th key={header} className="px-4 py-3 whitespace-nowrap">
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reportData.rows.map((row, idx) => (
                <tr key={idx} className="hover:bg-slate-50/70">
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-4 py-2.5 font-mono-tabular text-slate-800">
                      {String(cell)}
                    </td>
                  ))}
                </tr>
              ))}
              {reportData.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={reportData.headers.length}
                    className="px-4 py-10 text-center text-sm text-slate-500"
                  >
                    No records match this report criteria right now.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
