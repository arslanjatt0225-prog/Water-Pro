import React, { useEffect, useState } from 'react';
import { MotionConfig, motion } from 'framer-motion';
import { ShieldAlert, LogOut } from 'lucide-react';
import { apiFetch, setAccessToken, setUnauthorizedHandler } from './lib/api';
import { ToastProvider, btnSecondaryCls } from './components/ui';
import { OfflineIndicator } from './components/PWAWidgets';
import { WaterProDroplet } from './components/WaterProBrand';
import { AuthPage, type AuthSession } from './pages/AuthPage';
import { SuperAdminApp } from './pages/SuperAdminApp';
import { PlantAdminApp } from './pages/PlantAdminApp';
import { UserPanelApp } from './pages/UserPanelApp';
import { RiderPortal } from './pages/RiderPortal';

interface PlatformStatus {
  needsSetup: boolean;
  platformName: string;
  trialDays: number;
  plans: Array<{ id: string; code: string; name: string; description: string; monthly_price: number; features: string[] }>;
}

function AppInner() {
  const [booting, setBooting] = useState(true);
  const [status, setStatus] = useState<PlatformStatus>({
    needsSetup: false,
    platformName: 'WaterPro SaaS',
    trialDays: 7,
    plans: [],
  });
  const [session, setSession] = useState<AuthSession | null>(null);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setAccessToken(null);
      setSession(null);
    });

    async function boot() {
      try {
        const st = await apiFetch<PlatformStatus>('/api/auth/status', {}, false);
        setStatus(st);
        if (!st.needsSetup) {
          try {
            const refreshed = await apiFetch<AuthSession>('/api/auth/refresh', { method: 'POST' }, false);
            if (refreshed?.accessToken) {
              setAccessToken(refreshed.accessToken);
              setSession(refreshed);
            }
          } catch {
            // No active cookie session — show login screen
          }
        }
      } finally {
        setBooting(false);
      }
    }
    boot();
  }, []);

  async function handleLogout() {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' }, false);
    } catch {
      // ignore
    }
    setAccessToken(null);
    setSession(null);
    try {
      const st = await apiFetch<PlatformStatus>('/api/auth/status', {}, false);
      setStatus(st);
    } catch {
      // ignore
    }
  }

  if (booting) {
    return (
      <div className="min-h-screen bg-[#EDF4FC] flex items-center justify-center">
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.25 }}
          className="flex flex-col items-center gap-3.5"
        >
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#00347A] to-[#0052BA] flex items-center justify-center shadow-[0_14px_30px_-8px_rgba(0,52,122,0.45)]">
            <WaterProDroplet className="w-9 h-9" />
          </div>
          <div className="flex items-center gap-2.5 text-sm font-semibold text-[#1D355E]">
            <div className="w-4 h-4 rounded-full border-2 border-[#0066E6] border-t-transparent animate-spin" />
            Loading WaterPro SaaS...
          </div>
        </motion.div>
      </div>
    );
  }

  if (!session) {
    return (
      <AuthPage
        needsSetup={status.needsSetup}
        platformName={status.platformName}
        trialDays={status.trialDays}
        plans={status.plans}
        onAuthenticated={(s) => {
          setStatus((prev) => ({ ...prev, needsSetup: false }));
          setSession(s);
        }}
      />
    );
  }

  // Verified backend role-based routing
  if (session.user.role === 'super_admin') {
    return (
      <SuperAdminApp
        session={session}
        onSessionUpdate={(d) => setSession((prev) => (prev ? { ...prev, ...d } : prev))}
        onLogout={handleLogout}
      />
    );
  }

  // Backend-synced suspension / expiration gate (all business data preserved!)
  const plantSuspended = session.plant?.status === 'suspended' || session.plant?.status === 'paused';
  const subExpired = session.subscription && (
    session.subscription.status === 'expired' ||
    session.subscription.status === 'suspended' ||
    session.subscription.status === 'paused'
  );

  if (plantSuspended || subExpired) {
    return (
      <div className="min-h-screen bg-[#EDF4FC] flex items-center justify-center p-6">
        <motion.div
          initial={{ opacity: 0, y: 14, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="max-w-md w-full bg-white rounded-2xl border border-[#DCE8F6] overflow-hidden text-center shadow-[0_20px_50px_-20px_rgba(0,45,110,0.2)]"
        >
          <div className="h-1 bg-gradient-to-r from-[#00347A] via-[#007BFF] to-[#00C8E8]" />
          <div className="p-8">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-rose-50 to-pink-50 ring-1 ring-inset ring-rose-500/20 text-rose-600 flex items-center justify-center mx-auto mb-4">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-extrabold text-[#0A204C]">
              {plantSuspended ? 'Account Suspended' : 'Subscription Inactive'}
            </h2>
            <p className="text-sm text-[#4A648C] mt-2 leading-relaxed">
              Access for <strong>{session.plant?.name}</strong> is currently restricted ({session.subscription?.status || session.plant?.status}). All customer, sales, bottle inventory, and accounting records remain safely preserved. Contact platform administration to reactivate or renew.
            </p>
            <div className="mt-6">
              <button type="button" onClick={handleLogout} className={btnSecondaryCls}>
                <LogOut className="w-4 h-4" /> Sign Out
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    );
  }

  if (session.user.role === 'rider') {
    return (
      <RiderPortal
        session={session}
        onSessionUpdate={(d) => setSession((prev) => (prev ? { ...prev, ...d } : prev))}
        onLogout={handleLogout}
      />
    );
  }

  if (session.user.role === 'staff') {
    return (
      <UserPanelApp
        session={session}
        onSessionUpdate={(d) => setSession((prev) => (prev ? { ...prev, ...d } : prev))}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <PlantAdminApp
      session={session}
      onSessionUpdate={(d) => setSession((prev) => (prev ? { ...prev, ...d } : prev))}
      onLogout={handleLogout}
    />
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <AppInner />
        <OfflineIndicator />
      </ToastProvider>
    </MotionConfig>
  );
}
