import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import {
  appendAuditLog,
  applyReplenishmentStatusTransition,
  createNotificationIfMissing,
  createSessionToken,
  evaluateSystemNotifications,
  hashPassword,
  loadDatabase,
  resetDemoDatabase,
  sanitizeUser,
  saveDatabase,
  toPublicState,
  verifyPassword,
  verifySessionToken,
} from './server/store.ts';
import type {
  AiInsightsReport,
  Ambulance,
  InventoryCategory,
  InventoryItem,
  ReplenishmentPriority,
  ReplenishmentRequest,
  ReplenishmentStatus,
  UserRole,
  VerificationRecord,
} from './src/types/rescuesync.ts';
import {
  calculateAmbulanceReadiness,
  calculateExpiryInfo,
  generateRuleBasedInsights,
} from './src/utils/inventoryLogic.ts';

interface AuthenticatedRequest extends Request {
  authUser?: {
    id: string;
    name: string;
    email: string;
    role: UserRole;
  };
}

const VALID_ROLES: UserRole[] = [
  'Administrator',
  'Ambulance Manager',
  'Emergency Medical Technician (EMT)',
  'Inventory Manager',
];

const VALID_CATEGORIES: InventoryCategory[] = [
  'Emergency medicines',
  'First-aid supplies',
  'IV fluids',
  'Medical consumables',
  'Diagnostic supplies',
  'Resuscitation supplies',
  'Protective equipment',
];

function authenticate(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  const db = loadDatabase();
  const user = db.users.find((u) => u.id === payload.userId);
  if (!user) {
    res.status(401).json({ error: 'User account not found.' });
    return;
  }
  req.authUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };
  next();
}

function requireRole(allowed: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser || !allowed.includes(req.authUser.role)) {
      res.status(403).json({
        error: `Access denied. Required role: ${allowed.join(' or ')}.`,
      });
      return;
    }
    next();
  };
}

function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Initialize database on startup
  loadDatabase();

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'RESCUESYNC', timestamp: new Date().toISOString() });
  });

  // Authentication endpoints
  app.post('/api/auth/login', (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const db = loadDatabase();
    const user = db.users.find((u) => u.email.toLowerCase() === email);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const safeUser = sanitizeUser(user);
    const token = createSessionToken(safeUser);
    appendAuditLog(db, {
      actor: safeUser.name,
      actorRole: safeUser.role,
      action: 'User Sign-In',
      entityType: 'Auth',
      entityId: safeUser.id,
      details: `${safeUser.email} signed in as ${safeUser.role}.`,
    });
    saveDatabase(db);

    res.json({ token, user: safeUser });
  });

  app.post('/api/auth/register', (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const role = req.body?.role as UserRole;
    const station =
      typeof req.body?.station === 'string' && req.body.station.trim()
        ? req.body.station.trim()
        : 'Metro Central Station';

    if (!name || name.length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }
    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'A valid email address is required.' });
      return;
    }
    if (!password || password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }
    if (!VALID_ROLES.includes(role)) {
      res.status(400).json({ error: 'Invalid user role selected.' });
      return;
    }

    const db = loadDatabase();
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const newUser = {
      id: `USR-${Date.now().toString().slice(-5)}`,
      name,
      email,
      role,
      badgeId: `OPS-${Math.floor(100 + Math.random() * 900)}`,
      station,
      isDemo: false,
      passwordHash: hashPassword(password),
    };
    db.users.push(newUser);
    const safeUser = sanitizeUser(newUser);
    const token = createSessionToken(safeUser);

    appendAuditLog(db, {
      actor: safeUser.name,
      actorRole: safeUser.role,
      action: 'Registered Account',
      entityType: 'Auth',
      entityId: safeUser.id,
      details: `New ${safeUser.role} account registered for ${safeUser.email}.`,
    });
    saveDatabase(db);

    res.status(201).json({ token, user: safeUser });
  });

  app.get('/api/auth/me', authenticate, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const user = db.users.find((u) => u.id === req.authUser!.id);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({ user: sanitizeUser(user) });
  });

  // Bootstrap full operational state
  app.get('/api/bootstrap', authenticate, (_req, res) => {
    const db = loadDatabase();
    evaluateSystemNotifications(db);
    saveDatabase(db);
    res.json(toPublicState(db));
  });

  // Ambulance routes
  app.post(
    '/api/ambulances',
    authenticate,
    requireRole(['Administrator', 'Ambulance Manager']),
    (req: AuthenticatedRequest, res) => {
      const {
        id,
        registrationNumber,
        type,
        assignedLocation,
        assignedEmt,
        operationalStatus,
        lastInspectionDate,
        notes,
      } = req.body ?? {};

      if (
        typeof registrationNumber !== 'string' ||
        !registrationNumber.trim() ||
        typeof assignedLocation !== 'string' ||
        !assignedLocation.trim() ||
        typeof assignedEmt !== 'string' ||
        !assignedEmt.trim()
      ) {
        res
          .status(400)
          .json({ error: 'Registration number, assigned location, and assigned EMT are required.' });
        return;
      }

      const db = loadDatabase();
      const newId =
        typeof id === 'string' && id.trim()
          ? id.trim().toUpperCase()
          : `AMB-${100 + db.ambulances.length + 1}`;
      if (db.ambulances.some((a) => a.id === newId)) {
        res.status(409).json({ error: `Ambulance ID ${newId} already exists.` });
        return;
      }

      const ambulance: Ambulance = {
        id: newId,
        registrationNumber: registrationNumber.trim(),
        type: type || 'ALS Unit',
        assignedLocation: assignedLocation.trim(),
        assignedEmt: assignedEmt.trim(),
        operationalStatus: operationalStatus || 'Standby',
        lastInspectionDate: lastInspectionDate || new Date().toISOString().slice(0, 10),
        notes: typeof notes === 'string' ? notes.trim() : '',
      };

      db.ambulances.push(ambulance);
      appendAuditLog(db, {
        actor: req.authUser!.name,
        actorRole: req.authUser!.role,
        action: 'Added Ambulance',
        entityType: 'Ambulance',
        entityId: ambulance.id,
        details: `Registered ${ambulance.id} (${ambulance.registrationNumber}, ${ambulance.type}) at ${ambulance.assignedLocation}.`,
      });
      saveDatabase(db);
      res.status(201).json({ ambulance, state: toPublicState(db) });
    }
  );

  app.put(
    '/api/ambulances/:id',
    authenticate,
    requireRole(['Administrator', 'Ambulance Manager']),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const idx = db.ambulances.findIndex((a) => a.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Ambulance not found.' });
        return;
      }
      const existing = db.ambulances[idx];
      const updated: Ambulance = {
        ...existing,
        registrationNumber:
          typeof req.body?.registrationNumber === 'string' && req.body.registrationNumber.trim()
            ? req.body.registrationNumber.trim()
            : existing.registrationNumber,
        type: req.body?.type || existing.type,
        assignedLocation:
          typeof req.body?.assignedLocation === 'string' && req.body.assignedLocation.trim()
            ? req.body.assignedLocation.trim()
            : existing.assignedLocation,
        assignedEmt:
          typeof req.body?.assignedEmt === 'string' && req.body.assignedEmt.trim()
            ? req.body.assignedEmt.trim()
            : existing.assignedEmt,
        operationalStatus: req.body?.operationalStatus || existing.operationalStatus,
        lastInspectionDate: req.body?.lastInspectionDate || existing.lastInspectionDate,
        notes: typeof req.body?.notes === 'string' ? req.body.notes.trim() : existing.notes,
      };
      db.ambulances[idx] = updated;
      appendAuditLog(db, {
        actor: req.authUser!.name,
        actorRole: req.authUser!.role,
        action: 'Updated Ambulance',
        entityType: 'Ambulance',
        entityId: updated.id,
        details: `Updated details for ${updated.id} (${updated.operationalStatus}, ${updated.assignedLocation}).`,
      });
      evaluateSystemNotifications(db);
      saveDatabase(db);
      res.json({ ambulance: updated, state: toPublicState(db) });
    }
  );

  app.delete(
    '/api/ambulances/:id',
    authenticate,
    requireRole(['Administrator', 'Ambulance Manager']),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const existing = db.ambulances.find((a) => a.id === req.params.id);
      if (!existing) {
        res.status(404).json({ error: 'Ambulance not found.' });
        return;
      }
      db.ambulances = db.ambulances.filter((a) => a.id !== req.params.id);
      db.inventory = db.inventory.filter((i) => i.ambulanceId !== req.params.id);
      appendAuditLog(db, {
        actor: req.authUser!.name,
        actorRole: req.authUser!.role,
        action: 'Deleted Ambulance',
        entityType: 'Ambulance',
        entityId: existing.id,
        details: `Removed ambulance ${existing.id} (${existing.registrationNumber}) and its assigned inventory records.`,
      });
      saveDatabase(db);
      res.json({ state: toPublicState(db) });
    }
  );

  // Inventory routes
  app.post(
    '/api/inventory',
    authenticate,
    requireRole(['Administrator', 'Inventory Manager', 'Ambulance Manager']),
    (req: AuthenticatedRequest, res) => {
      const body = req.body ?? {};
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const genericName = typeof body.genericName === 'string' ? body.genericName.trim() : '';
      const batchNumber = typeof body.batchNumber === 'string' ? body.batchNumber.trim() : '';
      const unit = typeof body.unit === 'string' ? body.unit.trim() : '';
      const supplier = typeof body.supplier === 'string' ? body.supplier.trim() : '';
      const ambulanceId = typeof body.ambulanceId === 'string' ? body.ambulanceId.trim() : '';
      const storageLocation =
        typeof body.storageLocation === 'string' ? body.storageLocation.trim() : '';
      const quantity = Number(body.quantity);
      const minStockLevel = Number(body.minStockLevel);
      const category = body.category as InventoryCategory;

      if (!name || !genericName || !batchNumber || !unit || !supplier || !ambulanceId) {
        res.status(400).json({ error: 'All required inventory fields must be completed.' });
        return;
      }
      if (!VALID_CATEGORIES.includes(category)) {
        res.status(400).json({ error: 'Invalid inventory category.' });
        return;
      }
      if (!Number.isFinite(quantity) || quantity < 0) {
        res.status(400).json({ error: 'Quantity cannot be negative.' });
        return;
      }
      if (!Number.isFinite(minStockLevel) || minStockLevel < 0) {
        res.status(400).json({ error: 'Minimum stock level cannot be negative.' });
        return;
      }
      if (!body.manufacturingDate || !body.expiryDate) {
        res.status(400).json({ error: 'Manufacturing date and expiry date are required.' });
        return;
      }

      const db = loadDatabase();
      if (!db.ambulances.some((a) => a.id === ambulanceId)) {
        res.status(400).json({ error: `Assigned ambulance ${ambulanceId} does not exist.` });
        return;
      }

      const newItem: InventoryItem = {
        id: `INV-${1000 + db.inventory.length + Math.floor(Math.random() * 90 + 10)}`,
        name,
        genericName,
        category,
        batchNumber,
        quantity: Math.floor(quantity),
        minStockLevel: Math.floor(minStockLevel),
        unit,
        manufacturingDate: String(body.manufacturingDate),
        expiryDate: String(body.expiryDate),
        supplier,
        ambulanceId,
        storageLocation: storageLocation || 'Main Compartment',
        updatedAt: new Date().toISOString(),
      };

      db.inventory.unshift(newItem);
      appendAuditLog(db, {
        actor: req.authUser!.name,
        actorRole: req.authUser!.role,
        action: 'Added Inventory Item',
        entityType: 'Inventory',
        entityId: newItem.id,
        details: `Added ${newItem.quantity} ${newItem.unit} of ${newItem.name} (${newItem.batchNumber}) to ${newItem.ambulanceId}.`,
        quantityDelta: newItem.quantity,
      });
      evaluateSystemNotifications(db);
      saveDatabase(db);
      res.status(201).json({ item: newItem, state: toPublicState(db) });
    }
  );

  app.put(
    '/api/inventory/:id',
    authenticate,
    requireRole(['Administrator', 'Inventory Manager', 'Ambulance Manager']),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const idx = db.inventory.findIndex((i) => i.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Inventory item not found.' });
        return;
      }
      const existing = db.inventory[idx];
      const body = req.body ?? {};
      const nextQty = body.quantity !== undefined ? Number(body.quantity) : existing.quantity;
      const nextMin =
        body.minStockLevel !== undefined ? Number(body.minStockLevel) : existing.minStockLevel;

      if (!Number.isFinite(nextQty) || nextQty < 0) {
        res.status(400).json({ error: 'Inventory quantity cannot be negative.' });
        return;
      }
      if (!Number.isFinite(nextMin) || nextMin < 0) {
        res.status(400).json({ error: 'Minimum stock level cannot be negative.' });
        return;
      }

      const updated: InventoryItem = {
        ...existing,
        name: typeof body.name === 'string' && body.name.trim() ? body.name.trim() : existing.name,
        genericName:
          typeof body.genericName === 'string' && body.genericName.trim()
            ? body.genericName.trim()
            : existing.genericName,
        category: VALID_CATEGORIES.includes(body.category) ? body.category : existing.category,
        batchNumber:
          typeof body.batchNumber === 'string' && body.batchNumber.trim()
            ? body.batchNumber.trim()
            : existing.batchNumber,
        quantity: Math.floor(nextQty),
        minStockLevel: Math.floor(nextMin),
        unit: typeof body.unit === 'string' && body.unit.trim() ? body.unit.trim() : existing.unit,
        manufacturingDate: body.manufacturingDate || existing.manufacturingDate,
        expiryDate: body.expiryDate || existing.expiryDate,
        supplier:
          typeof body.supplier === 'string' && body.supplier.trim()
            ? body.supplier.trim()
            : existing.supplier,
        ambulanceId:
          typeof body.ambulanceId === 'string' &&
          db.ambulances.some((a) => a.id === body.ambulanceId)
            ? body.ambulanceId
            : existing.ambulanceId,
        storageLocation:
          typeof body.storageLocation === 'string' && body.storageLocation.trim()
            ? body.storageLocation.trim()
            : existing.storageLocation,
        updatedAt: new Date().toISOString(),
      };

      const qtyDelta = updated.quantity - existing.quantity;
      db.inventory[idx] = updated;
      appendAuditLog(db, {
        actor: req.authUser!.name,
        actorRole: req.authUser!.role,
        action: 'Updated Inventory Item',
        entityType: 'Inventory',
        entityId: updated.id,
        details: `Updated ${updated.name} (${updated.batchNumber}) on ${updated.ambulanceId}. Quantity: ${existing.quantity} -> ${updated.quantity}.`,
        quantityDelta: qtyDelta !== 0 ? qtyDelta : undefined,
      });
      evaluateSystemNotifications(db);
      saveDatabase(db);
      res.json({ item: updated, state: toPublicState(db) });
    }
  );

  app.delete(
    '/api/inventory/:id',
    authenticate,
    requireRole(['Administrator', 'Inventory Manager']),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const existing = db.inventory.find((i) => i.id === req.params.id);
      if (!existing) {
        res.status(404).json({ error: 'Inventory item not found.' });
        return;
      }
      db.inventory = db.inventory.filter((i) => i.id !== req.params.id);
      appendAuditLog(db, {
        actor: req.authUser!.name,
        actorRole: req.authUser!.role,
        action: 'Deleted Inventory Item',
        entityType: 'Inventory',
        entityId: existing.id,
        details: `Removed ${existing.name} (Batch ${existing.batchNumber}) from ${existing.ambulanceId}.`,
        quantityDelta: -existing.quantity,
      });
      saveDatabase(db);
      res.json({ state: toPublicState(db) });
    }
  );

  // Verification routes
  app.post('/api/verifications', authenticate, (req: AuthenticatedRequest, res) => {
    const body = req.body ?? {};
    const ambulanceId = typeof body.ambulanceId === 'string' ? body.ambulanceId.trim() : '';
    const inventoryItemId =
      typeof body.inventoryItemId === 'string' ? body.inventoryItemId.trim() : '';
    const checkType = body.checkType === 'Post-Return' ? 'Post-Return' : 'Pre-Departure';
    const physicallyVerifiedQuantity = Number(body.physicallyVerifiedQuantity);
    const missingOrDamagedCount = Number(body.missingOrDamagedCount || 0);
    const remarks = typeof body.remarks === 'string' ? body.remarks.trim() : '';

    if (!ambulanceId || !inventoryItemId) {
      res.status(400).json({ error: 'Ambulance and inventory item are required.' });
      return;
    }
    if (!Number.isFinite(physicallyVerifiedQuantity) || physicallyVerifiedQuantity < 0) {
      res.status(400).json({ error: 'Physically verified quantity cannot be negative.' });
      return;
    }
    if (!Number.isFinite(missingOrDamagedCount) || missingOrDamagedCount < 0) {
      res.status(400).json({ error: 'Missing or damaged count cannot be negative.' });
      return;
    }

    const db = loadDatabase();
    const item = db.inventory.find(
      (i) => i.id === inventoryItemId && i.ambulanceId === ambulanceId
    );
    if (!item) {
      res.status(404).json({ error: 'Selected item not found on that ambulance.' });
      return;
    }

    const expectedQuantity = item.quantity;
    const hasQtyMismatch = Math.floor(physicallyVerifiedQuantity) !== expectedQuantity;
    const hasDamage = Math.floor(missingOrDamagedCount) > 0;
    const discrepancyFlagged = hasQtyMismatch || hasDamage;
    const status = hasDamage
      ? 'Damaged / Missing'
      : hasQtyMismatch
        ? 'Discrepancy Flagged'
        : 'Verified';

    const record: VerificationRecord = {
      id: `VER-${Date.now().toString().slice(-5)}`,
      ambulanceId,
      inventoryItemId: item.id,
      itemName: item.name,
      checkType,
      expectedQuantity,
      physicallyVerifiedQuantity: Math.floor(physicallyVerifiedQuantity),
      missingOrDamagedCount: Math.floor(missingOrDamagedCount),
      status,
      discrepancyFlagged,
      discrepancyResolved: !discrepancyFlagged,
      verifiedBy: req.authUser!.name,
      verifiedAt: new Date().toISOString(),
      remarks: remarks || (discrepancyFlagged ? 'Discrepancy reported during check.' : 'Matched system record.'),
    };

    // Never silently overwrite expected quantity on discrepancy! Flag & notify instead.
    db.verifications.unshift(record);
    appendAuditLog(db, {
      actor: req.authUser!.name,
      actorRole: req.authUser!.role,
      action: discrepancyFlagged ? 'Flagged Verification Discrepancy' : 'Completed Verification',
      entityType: 'Verification',
      entityId: record.id,
      details: `${checkType} check on ${ambulanceId} for ${item.name}: expected ${expectedQuantity}, verified ${record.physicallyVerifiedQuantity}, missing/damaged ${record.missingOrDamagedCount}.`,
    });

    if (discrepancyFlagged) {
      createNotificationIfMissing(db, {
        type: hasDamage ? 'Damaged Inventory' : 'Missing Inventory',
        title: `Verification Discrepancy on ${ambulanceId}: ${item.name}`,
        message: `Expected ${expectedQuantity} ${item.unit}, physically verified ${record.physicallyVerifiedQuantity} (${record.missingOrDamagedCount} missing/damaged). Requires review before reconciliation.`,
        relatedEntityId: record.id,
        ambulanceId,
        severity: 'critical',
      });
    }

    evaluateSystemNotifications(db);
    saveDatabase(db);
    res.status(201).json({ verification: record, state: toPublicState(db) });
  });

  app.patch(
    '/api/verifications/:id/resolve',
    authenticate,
    requireRole(['Administrator', 'Inventory Manager', 'Ambulance Manager']),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const record = db.verifications.find((v) => v.id === req.params.id);
      if (!record) {
        res.status(404).json({ error: 'Verification record not found.' });
        return;
      }
      const reconcileStock = Boolean(req.body?.reconcileStock);
      record.discrepancyResolved = true;

      if (reconcileStock) {
        const item = db.inventory.find((i) => i.id === record.inventoryItemId);
        if (item) {
          const prev = item.quantity;
          item.quantity = record.physicallyVerifiedQuantity;
          item.updatedAt = new Date().toISOString();
          appendAuditLog(db, {
            actor: req.authUser!.name,
            actorRole: req.authUser!.role,
            action: 'Reconciled Verification Discrepancy',
            entityType: 'Inventory',
            entityId: item.id,
            details: `Reconciled ${item.name} on ${item.ambulanceId} from ${prev} to ${item.quantity} per verification ${record.id}.`,
            quantityDelta: item.quantity - prev,
          });
        }
      } else {
        appendAuditLog(db, {
          actor: req.authUser!.name,
          actorRole: req.authUser!.role,
          action: 'Resolved Discrepancy Review',
          entityType: 'Verification',
          entityId: record.id,
          details: `Marked verification discrepancy ${record.id} reviewed without stock adjustment.`,
        });
      }

      evaluateSystemNotifications(db);
      saveDatabase(db);
      res.json({ verification: record, state: toPublicState(db) });
    }
  );

  // Replenishment routes
  app.post('/api/replenishments', authenticate, (req: AuthenticatedRequest, res) => {
    const body = req.body ?? {};
    const ambulanceId = typeof body.ambulanceId === 'string' ? body.ambulanceId.trim() : '';
    const itemName = typeof body.itemName === 'string' ? body.itemName.trim() : '';
    const inventoryItemId =
      typeof body.inventoryItemId === 'string' ? body.inventoryItemId.trim() : undefined;
    const unit = typeof body.unit === 'string' ? body.unit.trim() : 'units';
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    const requiredQuantity = Number(body.requiredQuantity);
    const priority: ReplenishmentPriority =
      body.priority === 'Critical' || body.priority === 'High' ? body.priority : 'Normal';

    if (!ambulanceId || !itemName) {
      res.status(400).json({ error: 'Ambulance ID and item name are required.' });
      return;
    }
    if (!Number.isFinite(requiredQuantity) || requiredQuantity <= 0) {
      res.status(400).json({ error: 'Required quantity must be greater than zero.' });
      return;
    }

    const db = loadDatabase();
    if (!db.ambulances.some((a) => a.id === ambulanceId)) {
      res.status(400).json({ error: 'Selected ambulance does not exist.' });
      return;
    }

    const reqRecord: ReplenishmentRequest = {
      id: `REQ-${5000 + db.replenishments.length + Math.floor(Math.random() * 90 + 10)}`,
      ambulanceId,
      inventoryItemId,
      itemName,
      requiredQuantity: Math.floor(requiredQuantity),
      unit,
      reason: reason || 'Low stock / operational restock needed',
      requestingUser: req.authUser!.name,
      requestDate: new Date().toISOString(),
      priority,
      status: 'Pending',
    };

    db.replenishments.unshift(reqRecord);
    appendAuditLog(db, {
      actor: req.authUser!.name,
      actorRole: req.authUser!.role,
      action: 'Created Replenishment Request',
      entityType: 'Replenishment',
      entityId: reqRecord.id,
      details: `Requested ${reqRecord.requiredQuantity} ${reqRecord.unit} of ${reqRecord.itemName} for ${reqRecord.ambulanceId} (${reqRecord.priority}).`,
    });
    createNotificationIfMissing(db, {
      type: 'Pending Replenishment',
      title: `New ${priority} Replenishment Request: ${reqRecord.itemName}`,
      message: `${req.authUser!.name} requested ${reqRecord.requiredQuantity} ${reqRecord.unit} for ${ambulanceId}.`,
      relatedEntityId: reqRecord.id,
      ambulanceId,
      severity: priority === 'Critical' ? 'critical' : 'warning',
    });

    saveDatabase(db);
    res.status(201).json({ request: reqRecord, state: toPublicState(db) });
  });

  app.patch(
    '/api/replenishments/:id/status',
    authenticate,
    requireRole(['Administrator', 'Inventory Manager']),
    (req: AuthenticatedRequest, res) => {
      const status = req.body?.status as ReplenishmentStatus;
      const validStatuses: ReplenishmentStatus[] = [
        'Approved',
        'Rejected',
        'Processing',
        'Fulfilled',
      ];
      if (!validStatuses.includes(status)) {
        res.status(400).json({ error: 'Invalid replenishment status transition.' });
        return;
      }

      const db = loadDatabase();
      const target = db.replenishments.find((r) => r.id === req.params.id);
      if (!target) {
        res.status(404).json({ error: 'Replenishment request not found.' });
        return;
      }

      const result = applyReplenishmentStatusTransition(
        db,
        target,
        status,
        req.authUser!.name,
        req.authUser!.role
      );
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }

      evaluateSystemNotifications(db);
      saveDatabase(db);
      res.json({ request: target, state: toPublicState(db) });
    }
  );

  // Notifications
  app.patch('/api/notifications/:id/read', authenticate, (req, res) => {
    const db = loadDatabase();
    const target = db.notifications.find((n) => n.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    target.read = true;
    saveDatabase(db);
    res.json({ state: toPublicState(db) });
  });

  app.post('/api/notifications/read-all', authenticate, (_req, res) => {
    const db = loadDatabase();
    for (const n of db.notifications) {
      n.read = true;
    }
    saveDatabase(db);
    res.json({ state: toPublicState(db) });
  });

  // Settings / Readiness config
  app.put(
    '/api/settings/readiness',
    authenticate,
    requireRole(['Administrator']),
    (req: AuthenticatedRequest, res) => {
      const body = req.body ?? {};
      const availabilityWeight = Number(body.availabilityWeight);
      const verificationWeight = Number(body.verificationWeight);
      const shortagePenalty = Number(body.shortagePenalty);
      const expiredPenalty = Number(body.expiredPenalty);
      const discrepancyPenalty = Number(body.discrepancyPenalty);
      const readyThreshold = Number(body.readyThreshold);
      const attentionThreshold = Number(body.attentionThreshold);

      if (
        !Number.isFinite(availabilityWeight) ||
        !Number.isFinite(verificationWeight) ||
        availabilityWeight + verificationWeight > 100 ||
        availabilityWeight < 10 ||
        verificationWeight < 5 ||
        readyThreshold <= attentionThreshold ||
        readyThreshold > 100 ||
        attentionThreshold < 20
      ) {
        res.status(400).json({
          error:
            'Invalid readiness weights or thresholds. Availability + Verification weights must be <= 100, and Ready threshold must exceed Needs Attention threshold.',
        });
        return;
      }

      const db = loadDatabase();
      db.readinessConfig = {
        availabilityWeight,
        verificationWeight,
        shortagePenalty: Math.max(0, shortagePenalty),
        expiredPenalty: Math.max(0, expiredPenalty),
        discrepancyPenalty: Math.max(0, discrepancyPenalty),
        readyThreshold,
        attentionThreshold,
      };

      appendAuditLog(db, {
        actor: req.authUser!.name,
        actorRole: req.authUser!.role,
        action: 'Updated Readiness Scoring Model',
        entityType: 'Settings',
        entityId: 'READINESS-CONFIG',
        details: `Updated scoring thresholds (Ready >= ${readyThreshold}%, Attention >= ${attentionThreshold}%).`,
      });
      saveDatabase(db);
      res.json({ readinessConfig: db.readinessConfig, state: toPublicState(db) });
    }
  );

  // Reset Demo Data (Admin only)
  app.post(
    '/api/demo/reset',
    authenticate,
    requireRole(['Administrator']),
    (_req: AuthenticatedRequest, res) => {
      const fresh = resetDemoDatabase();
      res.json({ state: toPublicState(fresh) });
    }
  );

  // AI Insights Endpoint (Gemini API with deterministic rule-based fallback)
  app.post('/api/ai/insights', authenticate, async (_req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const publicState = toPublicState(db);
    const now = new Date();
    const fallbackReport = generateRuleBasedInsights(publicState, now);

    const ai = getGeminiClient();
    if (!ai) {
      res.json(fallbackReport);
      return;
    }

    try {
      const condensedInventory = publicState.inventory.map((i) => ({
        id: i.id,
        name: i.name,
        category: i.category,
        ambulanceId: i.ambulanceId,
        qty: i.quantity,
        min: i.minStockLevel,
        expiryDate: i.expiryDate,
        expiryStatus: calculateExpiryInfo(i.expiryDate, now).status,
      }));
      const readinessSummary = publicState.ambulances.map((a) =>
        calculateAmbulanceReadiness(
          a,
          publicState.inventory,
          publicState.verifications,
          publicState.readinessConfig,
          now
        )
      );

      const promptData = JSON.stringify({
        currentDate: now.toISOString().slice(0, 10),
        readinessSummary,
        inventory: condensedInventory,
        openReplenishments: publicState.replenishments.filter((r) => r.status !== 'Fulfilled'),
        unresolvedDiscrepancies: publicState.verifications.filter(
          (v) => v.discrepancyFlagged && !v.discrepancyResolved
        ),
      });

      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction:
          'You are an emergency medical logistics operations analyst for RESCUESYNC. Analyze ambulance inventory levels, expiry risks, recurring shortages, fleet readiness scores, and replenishment trends. Provide strictly operational, administrative, and supply-chain recommendations. NEVER prescribe medicines, recommend administering expired items, determine medical treatments, or make clinical decisions.',
        input: `Analyze this live ambulance fleet inventory snapshot and produce 4 to 6 actionable operational insights:\n${promptData}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              insights: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    category: {
                      type: 'string',
                      enum: [
                        'Depleted Supplies',
                        'Recurring Shortages',
                        'Expiry Risk',
                        'Fleet Problem Unit',
                        'Replenishment Trend',
                        'Distribution Pattern',
                      ],
                    },
                    severity: { type: 'string', enum: ['critical', 'warning', 'advisory'] },
                    title: { type: 'string' },
                    finding: { type: 'string' },
                    recommendation: { type: 'string' },
                    affectedUnits: { type: 'array', items: { type: 'string' } },
                  },
                  required: [
                    'category',
                    'severity',
                    'title',
                    'finding',
                    'recommendation',
                    'affectedUnits',
                  ],
                },
              },
            },
            required: ['summary', 'insights'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.json(fallbackReport);
        return;
      }

      const parsed = JSON.parse(rawText) as {
        summary: string;
        insights: Array<Omit<AiInsightsReport['insights'][number], 'id'>>;
      };

      const aiReport: AiInsightsReport = {
        generatedAt: now.toISOString(),
        engine: 'Gemini AI (gemini-4-hydrogen)',
        summary: parsed.summary,
        insights: parsed.insights.map((item, idx) => ({
          id: `AI-${idx + 1}`,
          ...item,
        })),
        disclaimer: fallbackReport.disclaimer,
      };

      res.json(aiReport);
    } catch (err) {
      console.warn('Gemini AI insights unavailable, falling back to rule-based engine:', err);
      res.json(fallbackReport);
    }
  });

  // Frontend serving (Vite dev middleware or built dist/)
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`RESCUESYNC server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start RESCUESYNC server:', err);
  process.exit(1);
});
