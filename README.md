# RESCUESYNC

**An Intelligent Ambulance Medicine Inventory and Emergency Readiness Management System**  
*Every Second Matters. Every Supply Counts.*

> **Demo Notice:** All preloaded accounts, ambulances, suppliers, batch records, and station names in RESCUESYNC are **fictional demonstration data** for testing and evaluation.

---

## 1. Overview

RESCUESYNC is a software-only emergency healthcare logistics platform built with React, TypeScript, Tailwind CSS, Express, and `@google/genai`. It enables Administrators, Ambulance Managers, Emergency Medical Technicians (EMTs), and Inventory Managers to track ambulance supply batches, automate expiry and low-stock detection, verify pre-departure/post-return kits via QR codes, manage replenishment approvals, and evaluate transparent fleet supply readiness.

---

## 2. Demo Login Credentials

Use the quick-login cards on the Sign In page or enter these fictional test credentials manually:

| Role | Email | Password |
| :--- | :--- | :--- |
| **Administrator** | `admin@rescuesync.demo` | `RescueAdmin!2026` |
| **Ambulance Manager** | `manager@rescuesync.demo` | `FleetMgr!2026` |
| **Emergency Medical Technician (EMT)** | `emt@rescuesync.demo` | `EmtField!2026` |
| **Inventory Manager** | `inventory@rescuesync.demo` | `SupplyOps!2026` |

---

## 3. Project Architecture

- **Frontend (`/src`)**:
  - `components/auth/AuthView.tsx` — Sign In, Registration, and 1-click demo role access.
  - `components/layout/AppShell.tsx` — Responsive sidebar navigation, role-filtered menu, top breadcrumb bar, and live toast feedback.
  - `components/dashboard/DashboardView.tsx` — 8 real-time KPIs, category distribution chart, expiry timeline chart, fleet readiness table, critical alerts, and audit log.
  - `components/ambulances/AmbulancesView.tsx` — Fleet CRUD, unit inspection modal, and readiness score breakdown.
  - `components/inventory/InventoryView.tsx` — 30-item inventory table across 7 categories, multi-criteria filtering, expiry safety flags, and batch stock history.
  - `components/qr/QrManagementView.tsx` — `qrcode` label generation, PNG download, `jsqr` camera/image scanning, and manual ID lookup.
  - `components/verification/VerificationView.tsx` — Pre-departure & post-return physical checks with non-destructive discrepancy flagging and supervisor reconciliation.
  - `components/replenishment/ReplenishmentView.tsx` — Request creation, approval/rejection workflow, and stock-updating fulfilment.
  - `components/insights/AiInsightsView.tsx` — Server-side Gemini AI (`gemini-4-hydrogen`) logistics insights with deterministic rule-based fallback.
  - `components/reports/ReportsView.tsx` — 7 printable & CSV-downloadable compliance reports.
  - `components/notifications/NotificationsView.tsx` — Read/unread alert centre.
  - `components/settings/SettingsView.tsx` — Configurable readiness formula weights, par levels, and demo dataset reset.
- **Backend (`/server.ts` & `/server/store.ts`)**:
  - Express REST API with Vite middleware in development and static serving in production.
  - Persistent disk storage (`data/rescuesync-db.json`) with atomic writes and a client-side `localStorage` fallback (`src/services/api.ts`) if offline.
  - Server-side `crypto.scryptSync` password hashing and HMAC-SHA256 Bearer session verification.
  - Role-based access control (`requireRole`) and immutable audit logging (`auditLogs`).

---

## 4. Database Schema Summary

1. **Users**: `id`, `name`, `email`, `role`, `badgeId`, `station`, `passwordHash`
2. **Ambulances**: `id`, `registrationNumber`, `type`, `assignedLocation`, `assignedEmt`, `operationalStatus`, `lastInspectionDate`, `notes`
3. **Inventory**: `id`, `name`, `genericName`, `category`, `batchNumber`, `quantity`, `minStockLevel`, `unit`, `manufacturingDate`, `expiryDate`, `supplier`, `ambulanceId`, `storageLocation`, `updatedAt`
4. **Verifications**: `id`, `ambulanceId`, `inventoryItemId`, `itemName`, `checkType`, `expectedQuantity`, `physicallyVerifiedQuantity`, `missingOrDamagedCount`, `status`, `discrepancyFlagged`, `discrepancyResolved`, `verifiedBy`, `verifiedAt`, `remarks`
5. **Replenishments**: `id`, `ambulanceId`, `inventoryItemId`, `itemName`, `requiredQuantity`, `unit`, `reason`, `requestingUser`, `requestDate`, `priority`, `status`, `reviewedBy`, `reviewedAt`, `fulfilledAt`
6. **Notifications**: `id`, `type`, `title`, `message`, `relatedEntityId`, `ambulanceId`, `severity`, `createdAt`, `read`
7. **AuditLogs**: `id`, `timestamp`, `actor`, `actorRole`, `action`, `entityType`, `entityId`, `details`, `quantityDelta`
8. **ReadinessConfig**: `availabilityWeight`, `verificationWeight`, `shortagePenalty`, `expiredPenalty`, `discrepancyPenalty`, `readyThreshold`, `attentionThreshold`

---

## 5. Setup & Execution

```bash
# 1. Install dependencies
npm install

# 2. Start the full-stack development server (port 3000)
npm run dev

# 3. Type-check and build for production
npm run lint
npm run build
```

Optional environment variables (configured via `.env` or runtime Secrets):
- `GEMINI_API_KEY`: Enables Gemini `gemini-4-hydrogen` AI fleet insights (falls back automatically to the built-in rule-based engine if omitted).
- `SESSION_SECRET`: Optional HMAC signing secret for session tokens.
