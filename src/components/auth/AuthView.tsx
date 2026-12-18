import React, { useState } from 'react';
import { ArrowRight, Lock, Mail, ShieldCheck, Stethoscope, UserPlus } from 'lucide-react';
import { DEMO_USERS } from '../../data/demoData.ts';
import type { UserAccount, UserRole } from '../../types/rescuesync.ts';
import { loginUser, registerUser } from '../../services/api.ts';

const ROLES: UserRole[] = [
  'Administrator',
  'Ambulance Manager',
  'Emergency Medical Technician (EMT)',
  'Inventory Manager',
];

export function AuthView({
  onAuthenticated,
}: {
  onAuthenticated: (user: UserAccount) => void;
}) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('admin@rescuesync.demo');
  const [password, setPassword] = useState('RescueAdmin!2026');
  const [name, setName] = useState('');
  const [role, setRole] = useState<UserRole>('Emergency Medical Technician (EMT)');
  const [station, setStation] = useState('Metro Central Station');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await loginUser(email, password);
        onAuthenticated(res.user);
      } else {
        const res = await registerUser({ name, email, password, role, station });
        onAuthenticated(res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleQuickDemoLogin(demoEmail: string, demoPassword: string) {
    setMode('login');
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError(null);
    setLoading(true);
    try {
      const res = await loginUser(demoEmail, demoPassword);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col justify-center p-4 sm:p-6 lg:p-10">
      <div className="mx-auto w-full max-w-6xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Left Visual & Identity Panel */}
        <div className="lg:col-span-5 relative bg-[#0B1F3A] text-white flex flex-col justify-between min-h-[260px] lg:min-h-[640px]">
          {!imgFailed ? (
            <img
              src="/src/assets/images/ambulance_supply_bay_1797584320910.jpg"
              alt="Modern emergency medical ambulance supply bay"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="absolute inset-0 h-full w-full object-cover opacity-40"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-[#0B1F3A] via-[#0F2D52] to-[#0D5C63] opacity-90" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B1F3A] via-[#0B1F3A]/75 to-[#0B1F3A]/50" />

          <div className="relative z-10 p-6 sm:p-8">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-teal-600 text-white">
                <Stethoscope className="h-5 w-5" />
              </div>
              <span className="font-display text-xl font-bold tracking-tight text-white">
                RESCUESYNC
              </span>
            </div>
            <p className="mt-4 text-sm font-medium text-teal-200">
              Every Second Matters. Every Supply Counts.
            </p>
          </div>

          <div className="relative z-10 p-6 sm:p-8 space-y-4">
            <h1 className="text-2xl sm:text-3xl font-bold leading-tight text-white">
              Ambulance Medicine Inventory &amp; Emergency Readiness
            </h1>
            <p className="text-sm text-slate-200 leading-relaxed">
              Track batch expiry dates, verify pre-departure medical kits via QR code, manage
              replenishment workflows, and monitor fleet supply readiness in real time.
            </p>
            <div className="border-t border-white/15 pt-4 text-xs text-slate-300 space-y-1">
              <p className="font-medium text-white">Fictional Prototype Environment</p>
              <p>
                All preloaded ambulances, batches, personnel, and station names are fictional
                demonstration data for software evaluation.
              </p>
            </div>
          </div>
        </div>

        {/* Right Form & Demo Credentials Panel */}
        <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  {mode === 'login' ? 'Sign in to Operations Console' : 'Create Personnel Account'}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Role-based access control for Administrators, Fleet Managers, EMTs, and Inventory Staff
                </p>
              </div>
              <div className="inline-flex rounded-lg bg-slate-100 p-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    mode === 'login'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    mode === 'register'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Register
                </button>
              </div>
            </div>

            {error ? (
              <div
                role="alert"
                className="mt-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              >
                {error}
              </div>
            ) : null}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {mode === 'register' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="auth-name" className="block text-xs font-semibold text-slate-700">
                      Full Name
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Alex Morgan"
                      className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="auth-station" className="block text-xs font-semibold text-slate-700">
                      Assigned Station / Depot
                    </label>
                    <input
                      id="auth-station"
                      type="text"
                      required
                      value={station}
                      onChange={(e) => setStation(e.target.value)}
                      placeholder="Metro Station 02"
                      className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                </div>
              ) : null}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="auth-email" className="block text-xs font-semibold text-slate-700">
                    Work Email
                  </label>
                  <div className="relative mt-1.5">
                    <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      id="auth-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@rescuesync.demo"
                      className="w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="auth-password" className="block text-xs font-semibold text-slate-700">
                    Password
                  </label>
                  <div className="relative mt-1.5">
                    <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      id="auth-password"
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      className="w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {mode === 'register' ? (
                <div>
                  <label htmlFor="auth-role" className="block text-xs font-semibold text-slate-700">
                    Operational Role
                  </label>
                  <select
                    id="auth-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 transition-colors"
              >
                {mode === 'login' ? (
                  <>
                    <ShieldCheck className="h-4 w-4" />
                    <span>{loading ? 'Signing in...' : 'Sign In to RESCUESYNC'}</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="h-4 w-4" />
                    <span>{loading ? 'Creating account...' : 'Register & Sign In'}</span>
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Demo Accounts Quick Access */}
          <div className="mt-8 border-t border-slate-200 pt-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold tracking-wide text-slate-700">
                Demo Credentials (Fictional Test Accounts)
              </h3>
              <span className="text-xs text-slate-500">One-click role testing</span>
            </div>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {DEMO_USERS.map((demo) => (
                <button
                  key={demo.id}
                  type="button"
                  disabled={loading}
                  onClick={() => handleQuickDemoLogin(demo.email, demo.demoPassword)}
                  className="group flex items-center justify-between gap-3 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-left hover:border-teal-600 hover:bg-teal-50/40 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">{demo.role}</div>
                    <div className="mt-0.5 font-mono-tabular text-[11px] text-slate-600 truncate">
                      {demo.email} · {demo.demoPassword}
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-teal-700" />
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
