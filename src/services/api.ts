import { createDemoSeedState, DEMO_USERS } from '../data/demoData.ts';
import type {
  AiInsightsReport,
  Ambulance,
  InventoryItem,
  ReadinessConfig,
  ReplenishmentPriority,
  ReplenishmentStatus,
  SystemState,
  UserAccount,
  UserRole,
  VerificationRecord,
} from '../types/rescuesync.ts';
import { generateRuleBasedInsights } from '../utils/inventoryLogic.ts';

const OFFLINE_STORAGE_KEY = 'rescuesync_local_fallback_v1';

// Auth token kept strictly in JS memory (never localStorage/sessionStorage)
let memoryToken: string | null = null;
let offlineMode = false;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function isOfflineFallbackActive(): boolean {
  return offlineMode;
}

function getLocalFallbackState(): SystemState {
  try {
    const raw = localStorage.getItem(OFFLINE_STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as SystemState;
    }
  } catch {
    // ignore storage errors
  }
  const seed = createDemoSeedState();
  saveLocalFallbackState(seed);
  return seed;
}

function saveLocalFallbackState(state: SystemState): void {
  try {
    localStorage.setItem(OFFLINE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('BACKEND_UNAVAILABLE');
  }

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  offlineMode = false;
  return data as T;
}

export async function loginUser(
  email: string,
  password: string
): Promise<{ token: string; user: UserAccount }> {
  try {
    const data = await apiRequest<{ token: string; user: UserAccount }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setAuthToken(data.token);
    return data;
  } catch (err) {
    if (err instanceof Error && err.message === 'BACKEND_UNAVAILABLE') {
      offlineMode = true;
      const demo = DEMO_USERS.find(
        (u) => u.email.toLowerCase() === email.trim().toLowerCase() && u.demoPassword === password
      );
      if (!demo) {
        throw new Error('Invalid email or password.');
      }
      const { demoPassword: _pw, ...user } = demo;
      const token = `local-demo-${user.id}`;
      setAuthToken(token);
      return { token, user };
    }
    throw err;
  }
}

export async function registerUser(payload: {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  station: string;
}): Promise<{ token: string; user: UserAccount }> {
  try {
    const data = await apiRequest<{ token: string; user: UserAccount }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setAuthToken(data.token);
    return data;
  } catch (err) {
    if (err instanceof Error && err.message === 'BACKEND_UNAVAILABLE') {
      offlineMode = true;
      const state = getLocalFallbackState();
      const newUser: UserAccount = {
        id: `USR-${Date.now().toString().slice(-5)}`,
        name: payload.name,
        email: payload.email.toLowerCase(),
        role: payload.role,
        badgeId: `OPS-${Math.floor(100 + Math.random() * 900)}`,
        station: payload.station || 'Metro Station',
      };
      state.users.push(newUser);
      saveLocalFallbackState(state);
      const token = `local-demo-${newUser.id}`;
      setAuthToken(token);
      return { token, user: newUser };
    }
    throw err;
  }
}

export async function fetchBootstrapState(): Promise<SystemState> {
  if (offlineMode) {
    return getLocalFallbackState();
  }
  try {
    return await apiRequest<SystemState>('/api/bootstrap');
  } catch (err) {
    if (err instanceof Error && err.message === 'BACKEND_UNAVAILABLE') {
      offlineMode = true;
      return getLocalFallbackState();
    }
    throw err;
  }
}

export async function createAmbulanceApi(
  payload: Omit<Ambulance, 'id'> & { id?: string }
): Promise<SystemState> {
  if (!offlineMode) {
    const res = await apiRequest<{ state: SystemState }>('/api/ambulances', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.state;
  }
  const state = getLocalFallbackState();
  const id = payload.id?.trim().toUpperCase() || `AMB-${100 + state.ambulances.length + 1}`;
  state.ambulances.push({ ...payload, id });
  saveLocalFallbackState(state);
  return state;
}

export async function updateAmbulanceApi(
  id: string,
  payload: Partial<Ambulance>
): Promise<SystemState> {
  if (!offlineMode) {
    const res = await apiRequest<{ state: SystemState }>(`/api/ambulances/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return res.state;
  }
  const state = getLocalFallbackState();
  state.ambulances = state.ambulances.map((a) => (a.id === id ? { ...a, ...payload } : a));
  saveLocalFallbackState(state);
  return state;
}

export async function deleteAmbulanceApi(id: string): Promise<SystemState> {
  if (!offlineMode) {
    const res = await apiRequest<{ state: SystemState }>(`/api/ambulances/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return res.state;
  }
  const state = getLocalFallbackState();
  state.ambulances = state.ambulances.filter((a) => a.id !== id);
  state.inventory = state.inventory.filter((i) => i.ambulanceId !== id);
  saveLocalFallbackState(state);
  return state;
}

export async function createInventoryApi(
  payload: Omit<InventoryItem, 'id' | 'updatedAt'>
): Promise<SystemState> {
  if (!offlineMode) {
    const res = await apiRequest<{ state: SystemState }>('/api/inventory', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.state;
  }
  const state = getLocalFallbackState();
  state.inventory.unshift({
    ...payload,
    id: `INV-${1000 + state.inventory.length + 1}`,
    updatedAt: new Date().toISOString(),
  });
  saveLocalFallbackState(state);
  return state;
}

export async function updateInventoryApi(
  id: string,
  payload: Partial<InventoryItem>
): Promise<SystemState> {
  if (!offlineMode) {
    const res = await apiRequest<{ state: SystemState }>(`/api/inventory/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return res.state;
  }
  const state = getLocalFallbackState();
  state.inventory = state.inventory.map((i) =>
    i.id === id ? { ...i, ...payload, updatedAt: new Date().toISOString() } : i
  );
  saveLocalFallbackState(state);
  return state;
}

export async function deleteInventoryApi(id: string): Promise<SystemState> {
  if (!offlineMode) {
    const res = await apiRequest<{ state: SystemState }>(`/api/inventory/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return res.state;
  }
  const state = getLocalFallbackState();
  state.inventory = state.inventory.filter((i) => i.id !== id);
  saveLocalFallbackState(state);
  return state;
}

export async function submitVerificationApi(payload: {
  ambulanceId: string;
  inventoryItemId: string;
  checkType: 'Pre-Departure' | 'Post-Return';
  physicallyVerifiedQuantity: number;
  missingOrDamagedCount: number;
  remarks: string;
}): Promise<{ verification: VerificationRecord; state: SystemState }> {
  if (!offlineMode) {
    return apiRequest<{ verification: VerificationRecord; state: SystemState }>(
      '/api/verifications',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  }
  const state = getLocalFallbackState();
  const item = state.inventory.find((i) => i.id === payload.inventoryItemId)!;
  const mismatch = payload.physicallyVerifiedQuantity !== item.quantity;
  const damaged = payload.missingOrDamagedCount > 0;
  const rec: VerificationRecord = {
    id: `VER-${Date.now().toString().slice(-5)}`,
    ambulanceId: payload.ambulanceId,
    inventoryItemId: item.id,
    itemName: item.name,
    checkType: payload.checkType,
    expectedQuantity: item.quantity,
    physicallyVerifiedQuantity: payload.physicallyVerifiedQuantity,
    missingOrDamagedCount: payload.missingOrDamagedCount,
    status: damaged ? 'Damaged / Missing' : mismatch ? 'Discrepancy Flagged' : 'Verified',
    discrepancyFlagged: mismatch || damaged,
    discrepancyResolved: !(mismatch || damaged),
    verifiedBy: 'Offline Demo User',
    verifiedAt: new Date().toISOString(),
    remarks: payload.remarks,
  };
  state.verifications.unshift(rec);
  saveLocalFallbackState(state);
  return { verification: rec, state };
}

export async function resolveVerificationApi(
  id: string,
  reconcileStock: boolean
): Promise<SystemState> {
  if (!offlineMode) {
    const res = await apiRequest<{ state: SystemState }>(
      `/api/verifications/${encodeURIComponent(id)}/resolve`,
      {
        method: 'PATCH',
        body: JSON.stringify({ reconcileStock }),
      }
    );
    return res.state;
  }
  const state = getLocalFallbackState();
  const rec = state.verifications.find((v) => v.id === id);
  if (rec) {
    rec.discrepancyResolved = true;
    if (reconcileStock) {
      const item = state.inventory.find((i) => i.id === rec.inventoryItemId);
      if (item) item.quantity = rec.physicallyVerifiedQuantity;
    }
  }
  saveLocalFallbackState(state);
  return state;
}

export async function createReplenishmentApi(payload: {
  ambulanceId: string;
  inventoryItemId?: string;
  itemName: string;
  requiredQuantity: number;
  unit: string;
  reason: string;
  priority: ReplenishmentPriority;
}): Promise<SystemState> {
  if (!offlineMode) {
    const res = await apiRequest<{ state: SystemState }>('/api/replenishments', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.state;
  }
  const state = getLocalFallbackState();
  state.replenishments.unshift({
    id: `REQ-${5000 + state.replenishments.length + 1}`,
    ...payload,
    requestingUser: 'Offline Demo User',
    requestDate: new Date().toISOString(),
    status: 'Pending',
  });
  saveLocalFallbackState(state);
  return state;
}

export async function updateReplenishmentStatusApi(
  id: string,
  status: ReplenishmentStatus
): Promise<SystemState> {
  if (!offlineMode) {
    const res = await apiRequest<{ state: SystemState }>(
      `/api/replenishments/${encodeURIComponent(id)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }
    );
    return res.state;
  }
  const state = getLocalFallbackState();
  const req = state.replenishments.find((r) => r.id === id);
  if (req) {
    req.status = status;
    if (status === 'Fulfilled') {
      const item = state.inventory.find((i) => i.id === req.inventoryItemId);
      if (item) item.quantity += req.requiredQuantity;
    }
  }
  saveLocalFallbackState(state);
  return state;
}

export async function markNotificationReadApi(id: string): Promise<SystemState> {
  if (!offlineMode) {
    const res = await apiRequest<{ state: SystemState }>(
      `/api/notifications/${encodeURIComponent(id)}/read`,
      { method: 'PATCH' }
    );
    return res.state;
  }
  const state = getLocalFallbackState();
  const n = state.notifications.find((x) => x.id === id);
  if (n) n.read = true;
  saveLocalFallbackState(state);
  return state;
}

export async function markAllNotificationsReadApi(): Promise<SystemState> {
  if (!offlineMode) {
    const res = await apiRequest<{ state: SystemState }>('/api/notifications/read-all', {
      method: 'POST',
    });
    return res.state;
  }
  const state = getLocalFallbackState();
  state.notifications.forEach((n) => {
    n.read = true;
  });
  saveLocalFallbackState(state);
  return state;
}

export async function updateReadinessConfigApi(
  config: ReadinessConfig
): Promise<SystemState> {
  if (!offlineMode) {
    const res = await apiRequest<{ state: SystemState }>('/api/settings/readiness', {
      method: 'PUT',
      body: JSON.stringify(config),
    });
    return res.state;
  }
  const state = getLocalFallbackState();
  state.readinessConfig = config;
  saveLocalFallbackState(state);
  return state;
}

export async function resetDemoDataApi(): Promise<SystemState> {
  if (!offlineMode) {
    const res = await apiRequest<{ state: SystemState }>('/api/demo/reset', {
      method: 'POST',
    });
    return res.state;
  }
  const fresh = createDemoSeedState();
  saveLocalFallbackState(fresh);
  return fresh;
}

export async function generateAiInsightsApi(currentState: SystemState): Promise<AiInsightsReport> {
  if (!offlineMode) {
    return apiRequest<AiInsightsReport>('/api/ai/insights', { method: 'POST' });
  }
  return generateRuleBasedInsights(currentState);
}
