export type UserRole =
  | 'Administrator'
  | 'Ambulance Manager'
  | 'Emergency Medical Technician (EMT)'
  | 'Inventory Manager';

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  badgeId: string;
  station: string;
  isDemo?: boolean;
}

export type AmbulanceType =
  | 'ALS Unit'
  | 'BLS Unit'
  | 'Critical Care Transport'
  | 'Rapid Response'
  | 'Neonatal Transport';

export type OperationalStatus = 'Active' | 'In Transit' | 'Maintenance' | 'Standby';

export interface Ambulance {
  id: string;
  registrationNumber: string;
  type: AmbulanceType;
  assignedLocation: string;
  assignedEmt: string;
  operationalStatus: OperationalStatus;
  lastInspectionDate: string;
  notes?: string;
}

export type InventoryCategory =
  | 'Emergency medicines'
  | 'First-aid supplies'
  | 'IV fluids'
  | 'Medical consumables'
  | 'Diagnostic supplies'
  | 'Resuscitation supplies'
  | 'Protective equipment';

export type ExpiryStatus =
  | 'Expired'
  | 'Expiring in 7 Days'
  | 'Expiring in 30 Days'
  | 'Expiring in 90 Days'
  | 'Valid';

export type StockStatus = 'Expired' | 'Out of Stock' | 'Low Stock' | 'Optimal';

export interface InventoryItem {
  id: string;
  name: string;
  genericName: string;
  category: InventoryCategory;
  batchNumber: string;
  quantity: number;
  minStockLevel: number;
  unit: string;
  manufacturingDate: string;
  expiryDate: string;
  supplier: string;
  ambulanceId: string;
  storageLocation: string;
  updatedAt: string;
}

export type CheckType = 'Pre-Departure' | 'Post-Return';
export type VerificationStatus = 'Verified' | 'Discrepancy Flagged' | 'Damaged / Missing';

export interface VerificationRecord {
  id: string;
  ambulanceId: string;
  inventoryItemId: string;
  itemName: string;
  checkType: CheckType;
  expectedQuantity: number;
  physicallyVerifiedQuantity: number;
  missingOrDamagedCount: number;
  status: VerificationStatus;
  discrepancyFlagged: boolean;
  discrepancyResolved: boolean;
  verifiedBy: string;
  verifiedAt: string;
  remarks: string;
}

export type ReplenishmentPriority = 'Critical' | 'High' | 'Normal';
export type ReplenishmentStatus = 'Pending' | 'Approved' | 'Rejected' | 'Processing' | 'Fulfilled';

export interface ReplenishmentRequest {
  id: string;
  ambulanceId: string;
  inventoryItemId?: string;
  itemName: string;
  requiredQuantity: number;
  unit: string;
  reason: string;
  requestingUser: string;
  requestDate: string;
  priority: ReplenishmentPriority;
  status: ReplenishmentStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  fulfilledAt?: string;
}

export type NotificationType =
  | 'Critical Expiry Alert'
  | 'Low-Stock Alert'
  | 'Missing Inventory'
  | 'Damaged Inventory'
  | 'Pending Replenishment'
  | 'Verification Reminder'
  | 'Readiness Warning';

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  relatedEntityId?: string;
  ambulanceId?: string;
  severity: 'critical' | 'warning' | 'info';
  createdAt: string;
  read: boolean;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  actorRole: UserRole | 'System';
  action: string;
  entityType: 'Ambulance' | 'Inventory' | 'Verification' | 'Replenishment' | 'Settings' | 'Auth';
  entityId: string;
  details: string;
  quantityDelta?: number;
}

export interface ReadinessConfig {
  availabilityWeight: number;
  verificationWeight: number;
  shortagePenalty: number;
  expiredPenalty: number;
  discrepancyPenalty: number;
  readyThreshold: number;
  attentionThreshold: number;
}

export type ReadinessStatus = 'Ready' | 'Needs Attention' | 'Not Ready';

export interface AmbulanceReadinessScore {
  ambulanceId: string;
  score: number;
  status: ReadinessStatus;
  totalItems: number;
  adequateItems: number;
  lowStockCount: number;
  outOfStockCount: number;
  expiredCount: number;
  expiringSoonCount: number;
  unresolvedDiscrepancies: number;
  recentVerificationComplete: boolean;
  latestVerificationAt: string | null;
  breakdown: {
    availabilityPoints: number;
    verificationPoints: number;
    shortageDeduction: number;
    expiredDeduction: number;
    discrepancyDeduction: number;
  };
}

export interface AiInsightItem {
  id: string;
  category:
    | 'Depleted Supplies'
    | 'Recurring Shortages'
    | 'Expiry Risk'
    | 'Fleet Problem Unit'
    | 'Replenishment Trend'
    | 'Distribution Pattern';
  severity: 'critical' | 'warning' | 'advisory';
  title: string;
  finding: string;
  recommendation: string;
  affectedUnits: string[];
}

export interface AiInsightsReport {
  generatedAt: string;
  engine: 'Gemini AI (gemini-4-hydrogen)' | 'Rule-Based Analytical Engine';
  summary: string;
  insights: AiInsightItem[];
  disclaimer: string;
}

export interface SystemState {
  ambulances: Ambulance[];
  inventory: InventoryItem[];
  verifications: VerificationRecord[];
  replenishments: ReplenishmentRequest[];
  notifications: AppNotification[];
  auditLogs: AuditLogEntry[];
  readinessConfig: ReadinessConfig;
  users: UserAccount[];
}

export type AppSection =
  | 'dashboard'
  | 'ambulances'
  | 'inventory'
  | 'qr'
  | 'verification'
  | 'replenishment'
  | 'insights'
  | 'reports'
  | 'notifications'
  | 'settings';
