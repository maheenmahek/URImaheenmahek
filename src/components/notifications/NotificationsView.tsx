import React, { useState } from 'react';
import { Bell, CheckCheck, CheckCircle2 } from 'lucide-react';
import type { SystemState } from '../../types/rescuesync.ts';
import { formatIsoDateTime, SectionHeader, StatusLabel } from '../ui/SharedUI.tsx';

export function NotificationsView({
  state,
  onMarkRead,
  onMarkAllRead,
}: {
  state: SystemState;
  onMarkRead: (id: string) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
}) {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const items = state.notifications.filter((n) => (filter === 'unread' ? !n.read : true));
  const unreadCount = state.notifications.filter((n) => !n.read).length;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Notification Centre"
        subtitle="Automated expiry alerts, low-stock warnings, verification discrepancies, and replenishment updates."
        actions={
          unreadCount > 0 ? (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <CheckCheck className="h-4 w-4" />
              <span>Mark All as Read ({unreadCount})</span>
            </button>
          ) : undefined
        }
      />

      <div className="flex items-center justify-between">
        <div className="inline-flex rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium ${
              filter === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            All Notifications ({state.notifications.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('unread')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium ${
              filter === 'unread' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Unread ({unreadCount})
          </button>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
        {items.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            <Bell className="mx-auto h-6 w-6 text-slate-300 mb-2" />
            No notifications in this view.
          </div>
        ) : (
          items.map((n) => (
            <div
              key={n.id}
              className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                n.read ? 'bg-white' : 'bg-slate-50/80'
              }`}
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <StatusLabel
                    tone={
                      n.severity === 'critical'
                        ? 'critical'
                        : n.severity === 'warning'
                          ? 'warning'
                          : 'info'
                    }
                    label={n.type}
                  />
                  <span className="text-slate-300">·</span>
                  <span className="font-mono-tabular text-slate-500">
                    {formatIsoDateTime(n.createdAt)}
                  </span>
                  {!n.read ? (
                    <>
                      <span className="text-slate-300">·</span>
                      <span className="font-semibold text-teal-700">Unread</span>
                    </>
                  ) : null}
                </div>
                <h3 className="text-sm font-bold text-slate-900">{n.title}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{n.message}</p>
              </div>

              {!n.read ? (
                <button
                  type="button"
                  onClick={() => onMarkRead(n.id)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 shrink-0"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-teal-700" />
                  <span>Mark Read</span>
                </button>
              ) : (
                <span className="text-xs text-slate-400 shrink-0">Read</span>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
