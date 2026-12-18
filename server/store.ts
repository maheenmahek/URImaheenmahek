import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createDemoSeedState, DEMO_USERS } from '../src/data/demoData.ts';
import type {
  Ambulance,
  AppNotification,
  AuditLogEntry,
  InventoryItem,
  ReadinessConfig,
  ReplenishmentRequest,
  ReplenishmentStatus,
  SystemState,
  UserAccount,
  UserRole,
  VerificationRecord,
} from '../src/types/rescuesync.ts';
import {
  calculateAmbulanceReadiness,
  calculateExpiryInfo,
  calculateStockStatus,
} from '../src/utils/inventoryLogic.ts';

interface StoredUser extends UserAccount {
  passwordHash: string;
}

interface PersistedDatabase {
  ambulances: Ambulance[];
  inventory: InventoryItem[];
  verifications: VerificationRecord[];
  replenishments: ReplenishmentRequest[];
  notifications: AppNotification[];
  auditLogs: AuditLogEntry[];
  readinessConfig: ReadinessConfig;
  users: StoredUser[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'rescuesync-db.json');

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export interface SessionTokenPayload {
  userId: string;
  email: string;
  role: UserRole;
  exp: number;
}

export function createSessionToken(user: UserAccount): string {
  const payload: SessionTokenPayload = {
    userId: user.id,
    email: user.email,
    role: user.role,
    exp: Date.now() + 1000 * 60 * 60 * 12, // 12 hours
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

export function verifySessionToken(token: string): SessionTokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, providedSig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(encoded)
      .digest('base64url');
    const a = Buffer.from(providedSig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionTokenPayload;
    if (!parsed.userId || !parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function buildInitialPersistedDb(): PersistedDatabase {
  const seed = createDemoSeedState();
  const users: StoredUser[] = DEMO_USERS.map(({ demoPassword, ...account }) => ({
    ...account,
    passwordHash: hashPassword(demoPassword),
  }));
  return {
    ambulances: seed.ambulances,
    inventory: seed.inventory,
    verifications: seed.verifications,
    replenishments: seed.replenishments,
    notifications: seed.notifications,
    auditLogs: seed.auditLogs,
    readinessConfig: seed.readinessConfig,
    users,
  };
}

let dbCache: PersistedDatabase | null = null;

export function loadDatabase(): PersistedDatabase {
  if (dbCache) return dbCache;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    const initial = buildInitialPersistedDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf8');
    dbCache = initial;
    return dbCache;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    dbCache = JSON.parse(raw) as PersistedDatabase;
    return dbCache;
  } catch {
    const initial = buildInitialPersistedDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf8');
    dbCache = initial;
    return dbCache;
  }
}

export function saveDatabase(db: PersistedDatabase): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  dbCache = db;
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

export function resetDemoDatabase(): PersistedDatabase {
  const fresh = buildInitialPersistedDb();
  saveDatabase(fresh);
  return fresh;
}

export function sanitizeUser(u: StoredUser): UserAccount {
  const { passwordHash: _hash, ...safe } = u;
  return safe;
}

export function toPublicState(db: PersistedDatabase): SystemState {
  return {
    ambulances: db.ambulances,
    inventory: db.inventory,
    verifications: db.verifications,
    replenishments: db.replenishments,
    notifications: db.notifications,
    auditLogs: db.auditLogs,
    readinessConfig: db.readinessConfig,
    users: db.users.map(sanitizeUser),
  };
}

export function appendAuditLog(
  db: PersistedDatabase,
  entry: Omit<AuditLogEntry, 'id' | 'timestamp'>
): void {
  const next: AuditLogEntry = {
    id: `AUD-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  db.auditLogs.unshift(next);
  if (db.auditLogs.length > 250) {
    db.auditLogs = db.auditLogs.slice(0, 250);
  }
}

export function createNotificationIfMissing(
  db: PersistedDatabase,
  notification: Omit<AppNotification, 'id' | 'createdAt' | 'read'>
): void {
  const duplicate = db.notifications.find(
    (n) =>
      !n.read &&
      n.type === notification.type &&
      n.relatedEntityId === notification.relatedEntityId &&
      n.title === notification.title
  );
  if (duplicate) return;

  db.notifications.unshift({
    id: `NTF-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}`,
    createdAt: new Date().toISOString(),
    read: false,
    ...notification,
  });
  if (db.notifications.length > 100) {
    db.notifications = db.notifications.slice(0, 100);
  }
}

export function evaluateSystemNotifications(db: PersistedDatabase): void {
  const now = new Date();
  for (const item of db.inventory) {
    const exp = calculateExpiryInfo(item.expiryDate, now);
    if (exp.isExpired) {
      createNotificationIfMissing(db, {
        type: 'Critical Expiry Alert',
        title: `Expired Batch: ${item.name} (${item.ambulanceId})`,
        message: `Batch ${item.batchNumber} expired on ${item.expiryDate}. Quarantine immediately and exclude from usable stock.`,
        relatedEntityId: item.id,
        ambulanceId: item.ambulanceId,
        severity: 'critical',
      });
    } else if (exp.daysUntilExpiry <= 7) {
      createNotificationIfMissing(db, {
        type: 'Critical Expiry Alert',
        title: `Expiring Within 7 Days: ${item.name}`,
        message: `Batch ${item.batchNumber} on ${item.ambulanceId} expires on ${item.expiryDate} (${exp.daysUntilExpiry}d remaining).`,
        relatedEntityId: item.id,
        ambulanceId: item.ambulanceId,
        severity: 'warning',
      });
    }

    const stockStatus = calculateStockStatus(item, now);
    if (stockStatus === 'Out of Stock' || stockStatus === 'Low Stock') {
      createNotificationIfMissing(db, {
        type: 'Low-Stock Alert',
        title: `${stockStatus}: ${item.name} on ${item.ambulanceId}`,
        message: `Current quantity ${item.quantity} ${item.unit} is below minimum threshold of ${item.minStockLevel}.`,
        relatedEntityId: item.id,
        ambulanceId: item.ambulanceId,
        severity: stockStatus === 'Out of Stock' ? 'critical' : 'warning',
      });
    }
  }

  for (const amb of db.ambulances) {
    const score = calculateAmbulanceReadiness(
      amb,
      db.inventory,
      db.verifications,
      db.readinessConfig,
      now
    );
    if (score.status === 'Not Ready') {
      createNotificationIfMissing(db, {
        type: 'Readiness Warning',
        title: `${amb.id} Flagged Not Ready (${score.score}%)`,
        message: `${amb.registrationNumber} has ${score.expiredCount} expired item(s), ${score.outOfStockCount + score.lowStockCount} shortage(s), and ${score.unresolvedDiscrepancies} unresolved discrepancy(ies).`,
        relatedEntityId: amb.id,
        ambulanceId: amb.id,
        severity: 'critical',
      });
    }
  }
}

export function applyReplenishmentStatusTransition(
  db: PersistedDatabase,
  request: ReplenishmentRequest,
  newStatus: ReplenishmentStatus,
  actorName: string,
  actorRole: UserRole
): { ok: boolean; error?: string } {
  const previousStatus = request.status;
  if (previousStatus === 'Fulfilled' || previousStatus === 'Rejected') {
    return { ok: false, error: `Request ${request.id} is already finalized as ${previousStatus}.` };
  }

  const nowIso = new Date().toISOString();
  request.status = newStatus;
  request.reviewedBy = actorName;
  request.reviewedAt = nowIso;

  if (newStatus === 'Fulfilled') {
    request.fulfilledAt = nowIso;
    let targetItem = request.inventoryItemId
      ? db.inventory.find((i) => i.id === request.inventoryItemId)
      : db.inventory.find(
          (i) =>
            i.ambulanceId === request.ambulanceId &&
            i.name.toLowerCase() === request.itemName.toLowerCase()
        );

    if (targetItem) {
      targetItem.quantity += request.requiredQuantity;
      targetItem.updatedAt = nowIso;
      appendAuditLog(db, {
        actor: actorName,
        actorRole,
        action: 'Fulfilled Replenishment & Updated Stock',
        entityType: 'Inventory',
        entityId: targetItem.id,
        details: `Fulfilled ${request.id}: +${request.requiredQuantity} ${request.unit} of ${targetItem.name} on ${request.ambulanceId}.`,
        quantityDelta: request.requiredQuantity,
      });
    } else {
      appendAuditLog(db, {
        actor: actorName,
        actorRole,
        action: 'Fulfilled Replenishment',
        entityType: 'Replenishment',
        entityId: request.id,
        details: `Marked ${request.id} (${request.requiredQuantity} ${request.unit} of ${request.itemName}) fulfilled for ${request.ambulanceId}.`,
      });
    }
  } else {
    appendAuditLog(db, {
      actor: actorName,
      actorRole,
      action: `Replenishment ${newStatus}`,
      entityType: 'Replenishment',
      entityId: request.id,
      details: `${request.id} (${request.itemName} for ${request.ambulanceId}) changed from ${previousStatus} to ${newStatus}.`,
    });
  }

  return { ok: true };
}
