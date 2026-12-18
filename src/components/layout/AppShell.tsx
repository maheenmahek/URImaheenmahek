import React, { useState } from 'react';
import {
  Activity,
  Ambulance as AmbulanceIcon,
  Bell,
  ClipboardCheck,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  QrCode,
  RefreshCw,
  Settings,
  Sparkles,
  Stethoscope,
  X,
} from 'lucide-react';
import type { AppSection, UserAccount } from '../../types/rescuesync.ts';
import { getRolePermissions } from '../../utils/rbac.ts';

interface NavItem {
  id: AppSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'ambulances', label: 'Ambulances', icon: AmbulanceIcon },
  { id: 'inventory', label: 'Inventory', icon: Package },
  { id: 'qr', label: 'QR Lookup & Scan', icon: QrCode },
  { id: 'verification', label: 'Verification', icon: ClipboardCheck },
  { id: 'replenishment', label: 'Replenishment', icon: RefreshCw },
  { id: 'insights', label: 'AI Insights', icon: Sparkles },
  { id: 'reports', label: 'Reports', icon: FileSpreadsheet },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function AppShell({
  user,
  activeSection,
  onNavigate,
  unreadNotifications,
  pendingReplenishments,
  onLogout,
  onOpenQuickQr,
  toast,
  onDismissToast,
  children,
}: {
  user: UserAccount;
  activeSection: AppSection;
  onNavigate: (section: AppSection) => void;
  unreadNotifications: number;
  pendingReplenishments: number;
  onLogout: () => void;
  onOpenQuickQr: () => void;
  toast: { type: 'success' | 'error'; message: string } | null;
  onDismissToast: () => void;
  children: React.ReactNode;
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const perms = getRolePermissions(user.role);
  const visibleNav = NAV_ITEMS.filter((item) => perms.sections.includes(item.id));
  const activeLabel = NAV_ITEMS.find((n) => n.id === activeSection)?.label || 'Dashboard';

  function handleSelectSection(id: AppSection) {
    onNavigate(id);
    setMobileMenuOpen(false);
  }

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#0B1F3A] text-slate-100 border-r border-slate-800">
        <div className="flex items-center gap-3 px-5 h-16 border-b border-white/10 shrink-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-teal-600 text-white shrink-0">
            <Stethoscope className="h-4 w-4" />
          </div>
          <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap">
            RESCUESYNC
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Main navigation">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            const counter =
              item.id === 'notifications' && unreadNotifications > 0
                ? unreadNotifications
                : item.id === 'replenishment' && pendingReplenishments > 0
                  ? pendingReplenishments
                  : null;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectSection(item.id)}
                className={`w-full flex items-center justify-between gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {counter !== null ? (
                  <span className="font-mono-tabular text-xs font-semibold text-teal-200">
                    {counter}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-4 space-y-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white truncate">{user.name}</p>
            <p className="text-xs text-teal-300 truncate">{user.role}</p>
            <p className="mt-0.5 text-[11px] text-slate-400 truncate">
              {user.badgeId} · {user.station}
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full inline-flex items-center justify-center gap-2 rounded-md border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 transition-colors"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen ? (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-[#0B1F3A] text-slate-100 flex flex-col h-full">
            <div className="flex items-center justify-between px-5 h-16 border-b border-white/10">
              <span className="font-display text-base font-bold text-white">RESCUESYNC</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-md p-1.5 text-slate-300 hover:bg-white/10"
                aria-label="Close navigation"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectSection(item.id)}
                    className={`w-full flex items-center justify-between gap-3 rounded-md px-3 py-2.5 text-sm font-medium ${
                      active
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-white/10 p-4">
              <p className="text-sm font-semibold text-white">{user.name}</p>
              <p className="text-xs text-teal-300">{user.role}</p>
              <button
                type="button"
                onClick={onLogout}
                className="mt-3 w-full inline-flex items-center justify-center gap-2 rounded-md border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      ) : null}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb on left, concise action on right */}
        <header className="no-print sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-md p-2 text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="font-semibold text-slate-500 hidden sm:inline whitespace-nowrap">
                RESCUESYNC
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 truncate">{activeLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="relative rounded-md border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              aria-label="View notifications"
              title="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadNotifications > 0 ? (
                <span className="ml-1.5 font-mono-tabular text-xs font-bold text-red-600">
                  {unreadNotifications}
                </span>
              ) : null}
            </button>
            <button
              type="button"
              onClick={onOpenQuickQr}
              className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>Scan / Lookup QR</span>
            </button>
          </div>
        </header>

        {/* Feedback Toast */}
        {toast ? (
          <div className="no-print px-4 sm:px-6 lg:px-8 pt-4">
            <div
              role="status"
              className={`flex items-center justify-between gap-3 rounded-md border px-4 py-3 text-sm ${
                toast.type === 'error'
                  ? 'border-red-200 bg-red-50 text-red-800'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800'
              }`}
            >
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 shrink-0" />
                <span>{toast.message}</span>
              </div>
              <button
                type="button"
                onClick={onDismissToast}
                className="rounded p-1 hover:bg-black/5"
                aria-label="Dismiss notification"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        ) : null}

        <main className="print-full flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
