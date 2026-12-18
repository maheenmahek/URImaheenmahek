/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useCallback, useEffect, useState } from 'react';
import type {
  Ambulance,
  AppSection,
  CheckType,
  InventoryItem,
  ReadinessConfig,
  ReplenishmentPriority,
  ReplenishmentStatus,
  SystemState,
  UserAccount,
} from './types/rescuesync.ts';
import {
  createAmbulanceApi,
  createInventoryApi,
  createReplenishmentApi,
  deleteAmbulanceApi,
  deleteInventoryApi,
  fetchBootstrapState,
  generateAiInsightsApi,
  markAllNotificationsReadApi,
  markNotificationReadApi,
  resetDemoDataApi,
  resolveVerificationApi,
  setAuthToken,
  submitVerificationApi,
  updateAmbulanceApi,
  updateInventoryApi,
  updateReadinessConfigApi,
  updateReplenishmentStatusApi,
} from './services/api.ts';
import { AuthView } from './components/auth/AuthView.tsx';
import { AppShell } from './components/layout/AppShell.tsx';
import { DashboardView } from './components/dashboard/DashboardView.tsx';
import { AmbulancesView } from './components/ambulances/AmbulancesView.tsx';
import { InventoryView } from './components/inventory/InventoryView.tsx';
import { QrManagementView } from './components/qr/QrManagementView.tsx';
import { VerificationView } from './components/verification/VerificationView.tsx';
import { ReplenishmentView } from './components/replenishment/ReplenishmentView.tsx';
import { AiInsightsView } from './components/insights/AiInsightsView.tsx';
import { ReportsView } from './components/reports/ReportsView.tsx';
import { NotificationsView } from './components/notifications/NotificationsView.tsx';
import { SettingsView } from './components/settings/SettingsView.tsx';
import { getRolePermissions } from './utils/rbac.ts';

export default function App() {
  const [user, setUser] = useState<UserAccount | null>(null);
  const [state, setState] = useState<SystemState | null>(null);
  const [loadingState, setLoadingState] = useState(false);
  const [activeSection, setActiveSection] = useState<AppSection>('dashboard');

  // Cross-module contextual navigation state
  const [inspectedAmbulanceId, setInspectedAmbulanceId] = useState<string | null>(null);
  const [inventoryAmbFilter, setInventoryAmbFilter] = useState<string>('all');
  const [inventoryAlertFilter, setInventoryAlertFilter] = useState<string>('all');
  const [selectedQrItemId, setSelectedQrItemId] = useState<string | null>(null);
  const [verifyPreselectItemId, setVerifyPreselectItemId] = useState<string | null>(null);
  const [replenishPrefillItem, setReplenishPrefillItem] = useState<InventoryItem | null>(null);

  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const loadAppState = useCallback(async () => {
    setLoadingState(true);
    try {
      const next = await fetchBootstrapState();
      setState(next);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to load RESCUESYNC data.');
    } finally {
      setLoadingState(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (user) {
      loadAppState();
    }
  }, [user, loadAppState]);

  function handleNavigate(section: AppSection, filterHint?: string) {
    if (!user) return;
    const perms = getRolePermissions(user.role);
    if (!perms.sections.includes(section)) {
      showToast('error', `Your role (${user.role}) does not have access to that section.`);
      return;
    }
    if (section === 'inventory' && filterHint) {
      setInventoryAlertFilter(filterHint);
      setInventoryAmbFilter('all');
    }
    setActiveSection(section);
  }

  function handleLogout() {
    setAuthToken(null);
    setUser(null);
    setState(null);
    setActiveSection('dashboard');
  }

  if (!user) {
    return (
      <AuthView
        onAuthenticated={(loggedInUser) => {
          setUser(loggedInUser);
          setActiveSection('dashboard');
        }}
      />
    );
  }

  if (!state || loadingState) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="rounded-lg border border-slate-200 bg-white px-6 py-5 text-sm text-slate-700">
          Loading RESCUESYNC operations console...
        </div>
      </div>
    );
  }

  const unreadNotifications = state.notifications.filter((n) => !n.read).length;
  const pendingReplenishments = state.replenishments.filter(
    (r) => r.status === 'Pending' || r.status === 'Approved' || r.status === 'Processing'
  ).length;

  return (
    <AppShell
      user={user}
      activeSection={activeSection}
      onNavigate={(s) => handleNavigate(s)}
      unreadNotifications={unreadNotifications}
      pendingReplenishments={pendingReplenishments}
      onLogout={handleLogout}
      onOpenQuickQr={() => setActiveSection('qr')}
      toast={toast}
      onDismissToast={() => setToast(null)}
    >
      {activeSection === 'dashboard' ? (
        <DashboardView
          state={state}
          onNavigate={handleNavigate}
          onInspectAmbulance={(id) => {
            setInspectedAmbulanceId(id);
            setActiveSection('ambulances');
          }}
          onQuickReplenish={(itemId) => {
            const item = state.inventory.find((i) => i.id === itemId) || null;
            setReplenishPrefillItem(item);
            setActiveSection('replenishment');
          }}
        />
      ) : null}

      {activeSection === 'ambulances' ? (
        <AmbulancesView
          state={state}
          userRole={user.role}
          inspectedAmbulanceId={inspectedAmbulanceId}
          onSelectInspect={setInspectedAmbulanceId}
          onCreateAmbulance={async (payload: Omit<Ambulance, 'id'> & { id?: string }) => {
            const next = await createAmbulanceApi(payload);
            setState(next);
            showToast('success', 'Ambulance registered successfully.');
          }}
          onUpdateAmbulance={async (id, payload) => {
            const next = await updateAmbulanceApi(id, payload);
            setState(next);
            showToast('success', `Updated ambulance ${id}.`);
          }}
          onDeleteAmbulance={async (id) => {
            const next = await deleteAmbulanceApi(id);
            setState(next);
            showToast('success', `Removed ambulance ${id}.`);
          }}
          onNavigateToInventory={(ambulanceId) => {
            setInventoryAmbFilter(ambulanceId);
            setInventoryAlertFilter('all');
            setActiveSection('inventory');
          }}
        />
      ) : null}

      {activeSection === 'inventory' ? (
        <InventoryView
          state={state}
          userRole={user.role}
          initialAmbulanceFilter={inventoryAmbFilter}
          initialAlertFilter={inventoryAlertFilter}
          onClearInitialFilters={() => {
            setInventoryAmbFilter('all');
            setInventoryAlertFilter('all');
          }}
          onCreateItem={async (payload) => {
            const next = await createInventoryApi(payload);
            setState(next);
            showToast('success', `Added ${payload.name} to ${payload.ambulanceId}.`);
          }}
          onUpdateItem={async (id, payload) => {
            const next = await updateInventoryApi(id, payload);
            setState(next);
            showToast('success', `Updated inventory batch ${id}.`);
          }}
          onDeleteItem={async (id) => {
            const next = await deleteInventoryApi(id);
            setState(next);
            showToast('success', `Deleted inventory record ${id}.`);
          }}
          onOpenQr={(item) => {
            setSelectedQrItemId(item.id);
            setActiveSection('qr');
          }}
          onRequestReplenish={(item) => {
            setReplenishPrefillItem(item);
            setActiveSection('replenishment');
          }}
        />
      ) : null}

      {activeSection === 'qr' ? (
        <QrManagementView
          state={state}
          selectedItemId={selectedQrItemId}
          onSelectItemId={setSelectedQrItemId}
          onVerifyItem={(item) => {
            setVerifyPreselectItemId(item.id);
            setActiveSection('verification');
          }}
          onRequestReplenish={(item) => {
            setReplenishPrefillItem(item);
            setActiveSection('replenishment');
          }}
        />
      ) : null}

      {activeSection === 'verification' ? (
        <VerificationView
          state={state}
          userRole={user.role}
          preselectedItemId={verifyPreselectItemId}
          onClearPreselect={() => setVerifyPreselectItemId(null)}
          onSubmitVerification={async (payload: {
            ambulanceId: string;
            inventoryItemId: string;
            checkType: CheckType;
            physicallyVerifiedQuantity: number;
            missingOrDamagedCount: number;
            remarks: string;
          }) => {
            const res = await submitVerificationApi(payload);
            setState(res.state);
            showToast(
              res.verification.discrepancyFlagged ? 'error' : 'success',
              res.verification.discrepancyFlagged
                ? `Discrepancy flagged on ${res.verification.ambulanceId} (${res.verification.id}).`
                : `Verification ${res.verification.id} recorded successfully.`
            );
          }}
          onResolveDiscrepancy={async (id, reconcileStock) => {
            const next = await resolveVerificationApi(id, reconcileStock);
            setState(next);
            showToast(
              'success',
              reconcileStock
                ? `Reconciled inventory quantity from verification ${id}.`
                : `Marked discrepancy ${id} as reviewed.`
            );
          }}
        />
      ) : null}

      {activeSection === 'replenishment' ? (
        <ReplenishmentView
          state={state}
          userRole={user.role}
          prefillItem={replenishPrefillItem}
          onClearPrefill={() => setReplenishPrefillItem(null)}
          onCreateRequest={async (payload: {
            ambulanceId: string;
            inventoryItemId?: string;
            itemName: string;
            requiredQuantity: number;
            unit: string;
            reason: string;
            priority: ReplenishmentPriority;
          }) => {
            const next = await createReplenishmentApi(payload);
            setState(next);
            showToast('success', `Replenishment request submitted for ${payload.ambulanceId}.`);
          }}
          onUpdateStatus={async (id: string, status: ReplenishmentStatus) => {
            const next = await updateReplenishmentStatusApi(id, status);
            setState(next);
            showToast(
              'success',
              status === 'Fulfilled'
                ? `Request ${id} fulfilled and ambulance stock updated.`
                : `Request ${id} updated to ${status}.`
            );
          }}
        />
      ) : null}

      {activeSection === 'insights' ? (
        <AiInsightsView
          state={state}
          onRunAiAnalysis={() => generateAiInsightsApi(state)}
        />
      ) : null}

      {activeSection === 'reports' ? <ReportsView state={state} /> : null}

      {activeSection === 'notifications' ? (
        <NotificationsView
          state={state}
          onMarkRead={async (id) => {
            const next = await markNotificationReadApi(id);
            setState(next);
          }}
          onMarkAllRead={async () => {
            const next = await markAllNotificationsReadApi();
            setState(next);
            showToast('success', 'All notifications marked as read.');
          }}
        />
      ) : null}

      {activeSection === 'settings' ? (
        <SettingsView
          state={state}
          userRole={user.role}
          onSaveReadinessConfig={async (cfg: ReadinessConfig) => {
            const next = await updateReadinessConfigApi(cfg);
            setState(next);
            showToast('success', 'Readiness scoring formula updated.');
          }}
          onUpdateItemMinStock={async (itemId, minStockLevel) => {
            const next = await updateInventoryApi(itemId, { minStockLevel });
            setState(next);
            showToast('success', `Updated minimum stock threshold for ${itemId}.`);
          }}
          onResetDemo={async () => {
            const next = await resetDemoDataApi();
            setState(next);
            showToast('success', 'Fictional demo dataset reset to initial state.');
          }}
        />
      ) : null}
    </AppShell>
  );
}
