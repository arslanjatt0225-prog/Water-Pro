import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Ban,
  BarChart3,
  Bell,
  Bike,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  DollarSign,
  Edit3,
  Eye,
  KeyRound,
  LayoutDashboard,
  Layers,
  Percent,
  Plus,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShoppingBag,
  TrendingUp,
  UserCheck,
  User as UserIcon,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch } from '../lib/api';
import { formatDate, formatDateTime, formatNum, formatPKR, labelize } from '../lib/format';
import { AppShell, type NavItem } from '../components/AppShell';
import { WATERPRO_ASSETS, WaterProHeroBanner } from '../components/WaterProBrand';
import {
  btnNavyCls,
  btnPrimaryCls,
  btnSecondaryCls,
  cardCls,
  chartTooltipProps,
  ConfirmDialog,
  DateRangeFilter,
  EmptyState,
  ExportButtons,
  filterBarCls,
  filterBtnCls,
  inputCls,
  labelCls,
  Modal,
  PageHeader,
  StatCard,
  StatusText,
  tableHeadRowCls,
  TablePagination,
  tableRowCls,
  TableSkeleton,
  tableWrapCls,
  useToast,
} from '../components/ui';
import { ProfilePage } from './ProfilePage';
import type { AuthSession } from './AuthPage';

const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { key: 'plants', label: 'Plants', shortLabel: 'Plants', icon: Building2 },
  { key: 'admins', label: 'Users', shortLabel: 'Users', icon: Users },
  { key: 'riders', label: 'Riders', shortLabel: 'Riders', icon: Bike },
  { key: 'orders', label: 'Orders', shortLabel: 'Orders', icon: ShoppingBag },
  { key: 'reports', label: 'Reports', shortLabel: 'Reports', icon: BarChart3 },
  { key: 'subscriptions', label: 'Subscriptions', icon: Layers },
  { key: 'plans', label: 'Pricing Plans', icon: DollarSign },
  { key: 'billing', label: 'Billing & Payments', icon: CreditCard },
  { key: 'discounts', label: 'Discounts', icon: Percent },
  { key: 'extensions', label: 'Extensions & History', icon: CalendarClock },
  { key: 'suspended', label: 'Suspended Accounts', icon: Ban },
  { key: 'notifications', label: 'Notifications', icon: Bell },
  { key: 'audit', label: 'Audit Logs', icon: Activity },
  { key: 'settings', label: 'Settings', icon: Settings },
  { key: 'profile', label: 'My Profile', icon: UserIcon },
];

export function SuperAdminApp({
  session,
  onSessionUpdate,
  onLogout,
}: {
  session: AuthSession;
  onSessionUpdate: (data: any) => void;
  onLogout: () => void;
}) {
  const [active, setActive] = useState('dashboard');
  const [globalSearch, setGlobalSearch] = useState('');
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    apiFetch<any[]>('/api/super-admin/notifications')
      .then((rows) => setUnreadCount(rows.filter((r) => !r.is_read).length))
      .catch(() => {});
  }, [active]);

  return (
    <AppShell
      brandTitle="WaterPro"
      panelSubtitle="Admin Panel"
      sidebarTagline={'Pure Water\nBetter Tomorrow'}
      workspaceLabel="Super Admin"
      user={session.user}
      navItems={NAV_ITEMS}
      mobileNavKeys={['dashboard', 'plants', 'orders', 'reports']}
      activeKey={active}
      onSelect={setActive}
      onLogout={onLogout}
      unreadCount={unreadCount}
      onOpenNotifications={() => setActive('notifications')}
      searchValue={globalSearch}
      onSearchChange={setGlobalSearch}
    >
      {active === 'dashboard' && <SADashboard onNavigate={setActive} />}
      {active === 'plants' && <SAPlants search={globalSearch} />}
      {active === 'admins' && <SAAdmins search={globalSearch} />}
      {active === 'riders' && <SARiders search={globalSearch} />}
      {active === 'orders' && <SAOrders search={globalSearch} />}
      {active === 'subscriptions' && <SASubscriptions />}
      {active === 'plans' && <SAPlans />}
      {active === 'billing' && <SABilling />}
      {active === 'discounts' && <SADiscounts />}
      {active === 'extensions' && <SAExtensions />}
      {active === 'suspended' && <SAPlants search={globalSearch} forcedStatus="suspended" titleOverride="Suspended Accounts" />}
      {active === 'reports' && <SAReports />}
      {active === 'notifications' && <SANotifications onReadChange={setUnreadCount} />}
      {active === 'audit' && <SAAuditLogs />}
      {active === 'settings' && <SASettings />}
      {active === 'profile' && <ProfilePage user={session.user} onUpdated={(d) => onSessionUpdate(d)} />}
    </AppShell>
  );
}

// ── 1. Super Admin Dashboard (WaterPro Reference Suite) ──────────────────────
function SADashboard({ onNavigate }: { onNavigate: (k: string) => void }) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [chartMetric, setChartMetric] = useState<'orders' | 'revenue'>('orders');

  useEffect(() => {
    apiFetch('/api/super-admin/dashboard')
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <TableSkeleton rows={6} />;
  if (!data) return null;
  const s = data.stats;
  const statusRows: Array<{ name: string; value: number; color: string }> = data.charts.statusDistribution || [];
  const hasStatusData = statusRows.some((r) => r.value > 0);
  const pieData = hasStatusData
    ? statusRows.filter((r) => r.value > 0)
    : [{ name: 'No Plants', value: 1, color: '#DCE8F6' }];

  return (
    <div className="space-y-5">
      {/* WaterPro Hero Banner matching reference */}
      <WaterProHeroBanner
        imageSrc={WATERPRO_ASSETS.adminBanner}
        imageAlt="WaterPro 19-liter water filtration bottle splash"
        imagePosition="right center"
        title={
          <>
            Welcome Back,
            <span className="block">Super Admin!</span>
          </>
        }
        subtitle="Manage your entire water filtration system from one place."
        action={
          <>
            <button type="button" onClick={() => onNavigate('reports')} className={btnNavyCls}>
              View Reports <ArrowRight className="w-4 h-4" />
            </button>
            <button type="button" onClick={() => onNavigate('plants')} className={btnSecondaryCls}>
              <Plus className="w-4 h-4" /> Add Plant
            </button>
          </>
        }
      />

      {/* Primary 4-Column Reference KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Total Plants"
          value={formatNum(s.totalPlants)}
          hint={`${s.newRegistrations} added this month`}
          icon={Building2}
          tone="blue"
        />
        <StatCard
          label="Total Users"
          value={formatNum(s.totalUsers)}
          hint={`${s.activePlants} active plants`}
          icon={Users}
          tone="green"
        />
        <StatCard
          label="Total Orders"
          value={formatNum(s.totalOrders)}
          hint={`${s.totalDeliveries} deliveries · ${s.totalSalesOrders} POS`}
          icon={ShoppingBag}
          tone="purple"
        />
        <StatCard
          label="Total Riders"
          value={formatNum(s.totalRiders)}
          hint={`${s.trialAccounts} plants on trial`}
          icon={Bike}
          tone="amber"
        />
      </div>

      {/* Main Analytics Row matching reference */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className={`lg:col-span-7 xl:col-span-8 ${cardCls} p-5 min-w-0`}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-[15px] font-bold text-[#0A204C]">
                {chartMetric === 'orders' ? 'Monthly Orders Overview' : 'Monthly SaaS Revenue'}
              </h3>
              <p className="text-xs text-[#5A759E]">
                {chartMetric === 'orders'
                  ? 'Platform-wide deliveries and POS sales (6 months)'
                  : 'Collected subscription revenue (6 months)'}
              </p>
            </div>
            <div className={filterBarCls}>
              <button
                type="button"
                onClick={() => setChartMetric('orders')}
                className={filterBtnCls(chartMetric === 'orders')}
              >
                Orders
              </button>
              <button
                type="button"
                onClick={() => setChartMetric('revenue')}
                className={filterBtnCls(chartMetric === 'revenue')}
              >
                Revenue
              </button>
            </div>
          </div>
          <div className="h-[260px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.charts.monthlySeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="wpAdminAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#007BFF" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#00C2E8" stopOpacity={0.03} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E3EEF9" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#5A759E' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={chartMetric === 'revenue'} tick={{ fontSize: 11, fill: '#5A759E' }} axisLine={false} tickLine={false} />
                <Tooltip
                  {...chartTooltipProps}
                  formatter={(val: any) => (chartMetric === 'revenue' ? formatPKR(val) : `${formatNum(val)} orders`)}
                />
                <Area
                  type="monotone"
                  dataKey={chartMetric}
                  stroke="#0066E6"
                  strokeWidth={3}
                  dot={{ r: 4, fill: '#0066E6', stroke: '#FFFFFF', strokeWidth: 2 }}
                  activeDot={{ r: 6, fill: '#004BB5', stroke: '#FFFFFF', strokeWidth: 2 }}
                  fill="url(#wpAdminAreaGrad)"
                  name={chartMetric === 'orders' ? 'Orders' : 'Revenue'}
                  animationDuration={650}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* System Overview Donut Card */}
        <div className={`lg:col-span-5 xl:col-span-4 ${cardCls} p-5 flex flex-col justify-between min-w-0`}>
          <div>
            <h3 className="text-[15px] font-bold text-[#0A204C]">System Overview</h3>
            <p className="text-xs text-[#5A759E]">Active plant status distribution</p>
          </div>
          <div className="my-3 flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center justify-center gap-4">
            <div className="relative w-[170px] h-[170px] shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={56}
                    outerRadius={78}
                    paddingAngle={hasStatusData ? 3 : 0}
                    stroke="none"
                    animationDuration={650}
                  >
                    {pieData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  {hasStatusData && <Tooltip {...chartTooltipProps} />}
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-[26px] font-extrabold text-[#0A204C] tabular-nums leading-none">
                  {s.activeRatePct}%
                </span>
                <span className="text-[10px] font-semibold text-[#5A759E] mt-1">Active</span>
              </div>
            </div>
            <div className="space-y-2.5 w-full max-w-[180px]">
              {statusRows.slice(0, 4).map((row) => (
                <div key={row.name} className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: row.color }} />
                    <span className="font-medium text-[#2A446E] truncate">{row.name}</span>
                  </div>
                  <span className="font-bold text-[#0A204C] tabular-nums">{row.value}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="pt-3 border-t border-[#EBF2FA] flex items-center justify-between text-xs">
            <span className="text-[#5A759E]">Pending Renewals</span>
            <span className="font-bold text-[#0066E6] tabular-nums">
              {formatPKR(s.pendingPaymentsAmount)} ({s.pendingPaymentsCount})
            </span>
          </div>
        </div>
      </div>

      {/* Revenue & Subscription Insight Row (preserving all existing metrics) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard label="Monthly Revenue" value={formatPKR(s.monthlyRevenue)} hint={`Yearly: ${formatPKR(s.yearlyRevenue)}`} icon={TrendingUp} tone="aqua" />
        <StatCard label="Suspended / Expired" value={formatNum(s.suspendedPlants + s.expiredSubscriptions)} hint={`${s.suspendedPlants} suspended · ${s.expiredSubscriptions} expired`} icon={ShieldAlert} tone="rose" />
        <StatCard label="Upcoming Renewals" value={formatNum(s.upcomingRenewals)} hint="Due within the next 14 days" icon={Clock} tone="blue" />
      </div>

      {/* Secondary Row: Registrations/Renewals Chart & Recent Plants */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className={`lg:col-span-6 ${cardCls} p-5 min-w-0`}>
          <h3 className="text-[15px] font-bold text-[#0A204C]">New Registrations & Renewals</h3>
          <p className="text-xs text-[#5A759E] mb-4">6-month onboarding and retention trend</p>
          <div className="h-[225px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.monthlySeries} margin={{ top: 4, right: 6, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E3EEF9" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#5A759E' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#5A759E' }} axisLine={false} tickLine={false} />
                <Tooltip {...chartTooltipProps} />
                <Bar dataKey="registrations" fill="#0066E6" radius={[6, 6, 0, 0]} name="Registrations" animationDuration={650} />
                <Bar dataKey="renewals" fill="#06B6D4" radius={[6, 6, 0, 0]} name="Renewals" animationDuration={650} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className={`lg:col-span-6 ${cardCls} p-5 min-w-0`}>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-[15px] font-bold text-[#0A204C]">Recent Water Plants</h3>
            <button
              type="button"
              onClick={() => onNavigate('plants')}
              className="inline-flex items-center gap-1 text-xs text-[#0066E6] hover:text-[#0044A8] font-bold cursor-pointer"
            >
              View All <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {data.recentPlants.length === 0 ? (
            <p className="text-xs text-[#5A759E] py-8 text-center">No plants registered yet. Create your first water filtration plant to get started.</p>
          ) : (
            <div className="divide-y divide-[#EDF3FA]">
              {data.recentPlants.map((p: any) => (
                <div key={p.id} className="py-3 px-2 -mx-2 rounded-xl flex items-center justify-between gap-3 text-sm transition-colors hover:bg-[#F3F8FE]">
                  <div className="min-w-0">
                    <div className="font-bold text-[#0A204C] truncate">{p.name}</div>
                    <div className="text-xs text-[#5A759E] truncate">{p.city} · {p.plan_name || '—'} · Exp {formatDate(p.end_date)}</div>
                  </div>
                  <StatusText value={p.sub_status || p.status} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Cross-Plant Riders Directory (Read-Only for Super Admin) ─────────────────
function SARiders({ search }: { search: string }) {
  const { toast } = useToast();
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const q = search ? `?search=${encodeURIComponent(search)}` : '';
    apiFetch<any[]>(`/api/super-admin/riders${q}`)
      .then(setRows)
      .catch((err: any) => toast(err.message || 'Failed to load riders', 'error'))
      .finally(() => setLoading(false));
  }, [search]);

  return (
    <div className="space-y-5">
      <PageHeader title="Riders Directory" subtitle="All delivery riders registered across water filtration plants." />
      {loading ? <TableSkeleton /> : rows.length === 0 ? (
        <EmptyState icon={Bike} title="No riders found" description="Riders appear automatically once water plants add delivery staff." />
      ) : (
        <div className={tableWrapCls}>
          <table className="w-full text-sm min-w-[640px]">
            <thead>
              <tr className={tableHeadRowCls}>
                <th className="py-3 px-4">Rider</th>
                <th className="py-3 px-4">Plant</th>
                <th className="py-3 px-4">Area</th>
                <th className="py-3 px-4 text-right">Completed / Total</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF3FA]">
              {rows.map((r) => (
                <tr key={r.id} className={tableRowCls}>
                  <td className="py-3 px-4">
                    <div className="font-bold text-[#0A204C]">{r.name}</div>
                    <div className="text-xs text-[#5A759E]">{r.phone}</div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-medium text-[#0D214A]">{r.plant_name}</div>
                    <div className="text-xs text-[#5A759E]">{r.plant_city}</div>
                  </td>
                  <td className="py-3 px-4 text-xs text-[#3B5680]">{r.area || '—'}</td>
                  <td className="py-3 px-4 text-right tabular-nums font-semibold text-[#0A204C]">
                    {r.completed_deliveries} / {r.total_deliveries}
                  </td>
                  <td className="py-3 px-4"><StatusText value={r.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Cross-Plant Orders Directory (Read-Only for Super Admin) ─────────────────
function SAOrders({ search }: { search: string }) {
  const { toast } = useToast();
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const q = search ? `?search=${encodeURIComponent(search)}` : '';
    apiFetch<any[]>(`/api/super-admin/orders${q}`)
      .then(setRows)
      .catch((err: any) => toast(err.message || 'Failed to load orders', 'error'))
      .finally(() => setLoading(false));
  }, [search]);

  return (
    <div className="space-y-5">
      <PageHeader title="Platform Orders" subtitle="Recent delivery orders across all registered water filtration plants." />
      {loading ? <TableSkeleton /> : rows.length === 0 ? (
        <EmptyState icon={ShoppingBag} title="No orders yet" description="Orders appear once water plants schedule customer deliveries." />
      ) : (
        <div className={tableWrapCls}>
          <table className="w-full text-sm min-w-[700px]">
            <thead>
              <tr className={tableHeadRowCls}>
                <th className="py-3 px-4">Order #</th>
                <th className="py-3 px-4">Plant</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Quantity</th>
                <th className="py-3 px-4 text-right">Amount</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF3FA]">
              {rows.map((o) => (
                <tr key={o.id} className={tableRowCls}>
                  <td className="py-3 px-4 font-mono text-xs font-semibold text-[#0052BA]">{o.order_no}</td>
                  <td className="py-3 px-4 font-medium text-[#0D214A]">{o.plant_name}</td>
                  <td className="py-3 px-4 text-[#0D214A]">{o.customer_name}</td>
                  <td className="py-3 px-4 text-xs text-[#3B5680] tabular-nums">{o.requested_water_qty} refills · {o.requested_bottle_qty} new</td>
                  <td className="py-3 px-4 text-right tabular-nums font-bold text-[#0A204C]">{formatPKR(o.total_amount)}</td>
                  <td className="py-3 px-4"><StatusText value={o.status} /></td>
                  <td className="py-3 px-4 text-xs text-[#5A759E] tabular-nums whitespace-nowrap">{formatDate(o.scheduled_date)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── 2. Water Plants & Suspended Accounts ─────────────────────────────────────
function SAPlants({
  search,
  forcedStatus,
  titleOverride,
}: {
  search: string;
  forcedStatus?: string;
  titleOverride?: string;
}) {
  const { toast } = useToast();
  const [plants, setPlants] = useState<any[]>([]);
  const [plans, setPlans] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState(forcedStatus || '');
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [profilePlant, setProfilePlant] = useState<any>(null);
  const [confirmAction, setConfirmAction] = useState<{ plant: any; status: 'active' | 'suspended' } | null>(null);
  const [setupTokenModal, setSetupTokenModal] = useState<{ title: string; email?: string; secret: string; note: string } | null>(null);
  const [editPlantForm, setEditPlantForm] = useState<{ id: string; name: string; owner_name: string; phone: string; city: string; address: string } | null>(null);
  const [newAdminEmail, setNewAdminEmail] = useState('');

  const [form, setForm] = useState({
    name: '',
    owner_name: '',
    admin_email: '',
    admin_password: '',
    phone: '',
    city: '',
    address: '',
    plan_id: 'plan_professional',
    billing_cycle: 'monthly',
    duration_days: 30,
    account_status: 'active' as 'active' | 'paused' | 'suspended',
    is_trial: false,
    trial_days: 7,
    discount_type: 'none',
    discount_value: 0,
    record_payment: false,
    payment_method: 'bank_transfer',
  });

  async function load() {
    setLoading(true);
    try {
      const q = new URLSearchParams();
      if (search) q.set('search', search);
      if (forcedStatus || statusFilter) q.set('status', forcedStatus || statusFilter);
      const [pRows, plRows] = await Promise.all([
        apiFetch<any[]>(`/api/super-admin/plants?${q}`),
        apiFetch<any[]>('/api/super-admin/plans'),
      ]);
      setPlants(pRows);
      setPlans(plRows);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { setPage(1); load(); }, [search, statusFilter, forcedStatus]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        admin_password: form.admin_password.trim() || undefined,
        duration_days: Number(form.duration_days) || undefined,
        trial_days: Number(form.trial_days),
        discount_value: Number(form.discount_value),
      };
      const res = await apiFetch<{ id: string; adminEmail: string; tempPassword: string | null; message: string }>('/api/super-admin/plants', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      toast(res.message, 'success');
      setCreateOpen(false);
      setForm({
        name: '', owner_name: '', admin_email: '', admin_password: '', phone: '', city: '', address: '',
        plan_id: plans[1]?.id || 'plan_professional', billing_cycle: 'monthly', duration_days: 30, account_status: 'active',
        is_trial: false, trial_days: 7, discount_type: 'none', discount_value: 0, record_payment: false, payment_method: 'bank_transfer',
      });
      if (res.tempPassword) {
        setSetupTokenModal({
          title: 'Temporary Plant Admin Password',
          email: res.adminEmail,
          secret: res.tempPassword,
          note: 'Share this unique temporary password securely with the Plant Admin. It is shown ONLY ONCE and the admin will be forced to change it on first login.',
        });
      }
      load();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  }

  async function openProfile(id: string) {
    try {
      const data = await apiFetch<any>(`/api/super-admin/plants/${id}`);
      setProfilePlant(data);
      setNewAdminEmail(data?.plant?.admin_email || '');
      setEditPlantForm(null);
    } catch (err: any) {
      toast(err.message, 'error');
    }
  }

  async function savePlantInfo(e: React.FormEvent) {
    e.preventDefault();
    if (!editPlantForm) return;
    try {
      await apiFetch(`/api/super-admin/plants/${editPlantForm.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: editPlantForm.name,
          owner_name: editPlantForm.owner_name,
          phone: editPlantForm.phone,
          city: editPlantForm.city,
          address: editPlantForm.address,
        }),
      });
      toast('Plant details updated.', 'success');
      await openProfile(editPlantForm.id);
      load();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  }

  async function saveAdminEmail(e: React.FormEvent) {
    e.preventDefault();
    if (!profilePlant?.plant?.id) return;
    try {
      const res = await apiFetch<{ email: string }>(`/api/super-admin/plants/${profilePlant.plant.id}/admin-email`, {
        method: 'PATCH',
        body: JSON.stringify({ email: newAdminEmail.trim() }),
      });
      toast(`Admin email updated to ${res.email}. Active sessions signed out.`, 'success');
      await openProfile(profilePlant.plant.id);
      load();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  }

  async function issueAdminTempPassword(adminUser: any) {
    try {
      const res = await apiFetch<{ email: string; tempPassword: string }>(`/api/super-admin/users/${adminUser.id}/reset-password`, {
        method: 'POST',
      });
      setSetupTokenModal({
        title: `New Temporary Password · ${adminUser.name}`,
        email: res.email,
        secret: res.tempPassword,
        note: 'All existing sessions for this admin have been revoked. Share this temporary password securely — it is shown ONLY ONCE and must be changed on next login.',
      });
      toast('Temporary password generated.', 'success');
    } catch (err: any) {
      toast(err.message, 'error');
    }
  }

  async function executeStatusChange() {
    if (!confirmAction) return;
    try {
      await apiFetch(`/api/super-admin/plants/${confirmAction.plant.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: confirmAction.status }),
      });
      toast(`Plant ${confirmAction.status === 'active' ? 'reactivated' : 'suspended'}. All business records are preserved.`, 'success');
      setConfirmAction(null);
      load();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title={titleOverride || 'Water Plants'}
        subtitle="Manage multi-tenant plant accounts, subscriptions, and safe suspension/reactivation."
        actions={
          !forcedStatus && (
            <button type="button" onClick={() => setCreateOpen(true)} className={btnPrimaryCls}>
              <Plus className="w-4 h-4" />
              Create Plant
            </button>
          )
        }
      />

      {!forcedStatus && (
        <div className={filterBarCls}>
          {[
            { k: '', l: 'All Plants' },
            { k: 'active', l: 'Active' },
            { k: 'trial', l: 'Trial' },
            { k: 'expired', l: 'Expired' },
            { k: 'suspended', l: 'Suspended' },
          ].map((tab) => (
            <button
              key={tab.k}
              type="button"
              onClick={() => setStatusFilter(tab.k)}
              className={filterBtnCls(statusFilter === tab.k)}
            >
              {tab.l}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <TableSkeleton />
      ) : plants.length === 0 ? (
        <EmptyState
          icon={Building2}
          title={forcedStatus === 'suspended' ? 'No suspended accounts' : 'No water plants found'}
          description="Create a water filtration plant with its own Plant Admin account and subscription plan."
          actionLabel={forcedStatus ? undefined : 'Create First Plant'}
          onAction={forcedStatus ? undefined : () => setCreateOpen(true)}
        />
      ) : (
        <div className={tableWrapCls}>
          <table className="w-full text-sm">
            <thead>
              <tr className={tableHeadRowCls}>
                <th className="py-3 px-4">Plant</th>
                <th className="py-3 px-4">Owner / Admin</th>
                <th className="py-3 px-4">Plan & Cycle</th>
                <th className="py-3 px-4">Expiry</th>
                <th className="py-3 px-4 text-right">Customers</th>
                <th className="py-3 px-4 text-right">Plant Sales</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {plants.slice((page - 1) * 10, page * 10).map((p) => (
                <tr key={p.id} className={tableRowCls}>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-[#172033]">{p.name}</div>
                    <div className="text-xs text-slate-500">{p.city} · {p.phone}</div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="text-[#172033]">{p.owner_name}</div>
                    <div className="text-xs text-slate-500">{p.admin_email}</div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600">
                    <span className="font-semibold text-[#172033]">{p.plan_name || '—'}</span> · {labelize(p.billing_cycle)}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 tabular-nums whitespace-nowrap">{formatDate(p.end_date)}</td>
                  <td className="py-3 px-4 text-right tabular-nums">{formatNum(p.customer_count)}</td>
                  <td className="py-3 px-4 text-right tabular-nums font-semibold">{formatPKR(p.total_sales)}</td>
                  <td className="py-3 px-4"><StatusText value={p.status === 'suspended' ? 'suspended' : (p.sub_status || p.status)} /></td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button type="button" onClick={() => openProfile(p.id)} className="p-1.5 text-slate-500 hover:text-[#2563EB] rounded-lg hover:bg-blue-50 active:scale-95 transition-all cursor-pointer" title="View Profile">
                        <Eye className="w-4 h-4" />
                      </button>
                      {p.status === 'suspended' ? (
                        <button type="button" onClick={() => setConfirmAction({ plant: p, status: 'active' })} className="px-2.5 py-1 text-xs font-semibold text-[#16A34A] hover:bg-emerald-50 active:scale-95 rounded-lg transition-all cursor-pointer">
                          Reactivate
                        </button>
                      ) : (
                        <button type="button" onClick={() => setConfirmAction({ plant: p, status: 'suspended' })} className="px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 active:scale-95 rounded-lg transition-all cursor-pointer">
                          Suspend
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <TablePagination total={plants.length} page={page} pageSize={10} onPageChange={setPage} />
        </div>
      )}

      {/* Create Plant Modal */}
      <Modal open={createOpen} title="Create Water Filtration Plant" subtitle="Generates an isolated tenant workspace, inventory ledger, and Plant Admin account." onClose={() => setCreateOpen(false)} maxWidth="max-w-2xl">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3.5">
            <div>
              <label className={labelCls}>Plant Name</label>
              <input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </div>
            <div>
              <label className={labelCls}>Owner Name</label>
              <input className={inputCls} value={form.owner_name} onChange={(e) => setForm({ ...form, owner_name: e.target.value })} required />
            </div>
            <div>
              <label className={labelCls}>Admin Email</label>
              <input type="email" className={inputCls} value={form.admin_email} onChange={(e) => setForm({ ...form, admin_email: e.target.value })} required />
            </div>
            <div>
              <label className={labelCls}>Initial Password (optional — auto-generates unique temp password)</label>
              <input type="password" className={inputCls} minLength={8} placeholder="Leave blank to auto-generate securely" value={form.admin_password} onChange={(e) => setForm({ ...form, admin_password: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Contact Phone</label>
              <input className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
            </div>
            <div>
              <label className={labelCls}>City</label>
              <input className={inputCls} value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} required />
            </div>
          </div>
          <div>
            <label className={labelCls}>Plant Address</label>
            <input className={inputCls} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </div>
          <div className="grid sm:grid-cols-4 gap-3.5 pt-2 border-t border-slate-100">
            <div>
              <label className={labelCls}>Subscription Plan</label>
              <select className={inputCls} value={form.plan_id} onChange={(e) => setForm({ ...form, plan_id: e.target.value })}>
                {plans.map((pl) => (
                  <option key={pl.id} value={pl.id}>{pl.name} ({formatPKR(pl.monthly_price)}/mo)</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Billing Cycle</label>
              <select className={inputCls} value={form.billing_cycle} onChange={(e) => setForm({ ...form, billing_cycle: e.target.value, duration_days: e.target.value === 'yearly' ? 365 : 30 })}>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Duration (Days)</label>
              <input type="number" min={1} max={1095} className={inputCls} value={form.duration_days} onChange={(e) => setForm({ ...form, duration_days: Number(e.target.value) })} disabled={form.is_trial} />
            </div>
            <div>
              <label className={labelCls}>Account Status</label>
              <select className={inputCls} value={form.account_status} onChange={(e) => setForm({ ...form, account_status: e.target.value as any })}>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>
          </div>
          <div className="grid sm:grid-cols-4 gap-3.5">
            <div>
              <label className={labelCls}>Account Mode</label>
              <select className={inputCls} value={form.is_trial ? 'trial' : 'paid'} onChange={(e) => setForm({ ...form, is_trial: e.target.value === 'trial' })}>
                <option value="paid">Paid Subscription</option>
                <option value="trial">Free Trial ({form.trial_days}d)</option>
              </select>
            </div>
            {!form.is_trial ? (
              <>
                <div>
                  <label className={labelCls}>Discount Type</label>
                  <select className={inputCls} value={form.discount_type} onChange={(e) => setForm({ ...form, discount_type: e.target.value })}>
                    <option value="none">No Discount</option>
                    <option value="percentage">Percentage (%)</option>
                    <option value="fixed">Fixed (PKR)</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Discount Value</label>
                  <input type="number" min={0} className={inputCls} value={form.discount_value} onChange={(e) => setForm({ ...form, discount_value: Number(e.target.value) })} />
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700 pt-6">
                  <input type="checkbox" checked={form.record_payment} onChange={(e) => setForm({ ...form, record_payment: e.target.checked })} />
                  Payment received
                </label>
              </>
            ) : (
              <div>
                <label className={labelCls}>Trial Days</label>
                <input type="number" min={1} max={60} className={inputCls} value={form.trial_days} onChange={(e) => setForm({ ...form, trial_days: Number(e.target.value) })} />
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-3">
            <button type="button" onClick={() => setCreateOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Create Plant</button>
          </div>
        </form>
      </Modal>

      {/* Profile Modal */}
      <Modal open={!!profilePlant} title={profilePlant?.plant?.name || 'Plant Profile'} subtitle={`${profilePlant?.plant?.city || ''} · ${profilePlant?.plant?.admin_email || ''}`} onClose={() => { setProfilePlant(null); setEditPlantForm(null); }} maxWidth="max-w-3xl">
        {profilePlant && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="bg-slate-50 rounded-xl p-3"><div className="text-xs text-slate-500">Customers</div><div className="text-lg font-bold tabular-nums">{profilePlant.activity.customers}</div></div>
              <div className="bg-slate-50 rounded-xl p-3"><div className="text-xs text-slate-500">Riders</div><div className="text-lg font-bold tabular-nums">{profilePlant.activity.riders}</div></div>
              <div className="bg-slate-50 rounded-xl p-3"><div className="text-xs text-slate-500">Deliveries</div><div className="text-lg font-bold tabular-nums">{profilePlant.activity.deliveries_count}</div></div>
              <div className="bg-slate-50 rounded-xl p-3"><div className="text-xs text-slate-500">Sales Total</div><div className="text-base font-bold tabular-nums">{formatPKR(profilePlant.activity.sales_total)}</div></div>
            </div>

            <div className="border-t border-slate-100 pt-4">
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-semibold text-slate-500">Plant Information</h4>
                {!editPlantForm && (
                  <button
                    type="button"
                    onClick={() => setEditPlantForm({
                      id: profilePlant.plant.id,
                      name: profilePlant.plant.name || '',
                      owner_name: profilePlant.plant.owner_name || '',
                      phone: profilePlant.plant.phone || '',
                      city: profilePlant.plant.city || '',
                      address: profilePlant.plant.address || '',
                    })}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" /> Edit Details
                  </button>
                )}
              </div>
              {editPlantForm ? (
                <form onSubmit={savePlantInfo} className="grid sm:grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-xl">
                  <div><label className={labelCls}>Plant Name</label><input className={inputCls} value={editPlantForm.name} onChange={(e) => setEditPlantForm({ ...editPlantForm, name: e.target.value })} required /></div>
                  <div><label className={labelCls}>Owner Name</label><input className={inputCls} value={editPlantForm.owner_name} onChange={(e) => setEditPlantForm({ ...editPlantForm, owner_name: e.target.value })} required /></div>
                  <div><label className={labelCls}>Phone</label><input className={inputCls} value={editPlantForm.phone} onChange={(e) => setEditPlantForm({ ...editPlantForm, phone: e.target.value })} required /></div>
                  <div><label className={labelCls}>City</label><input className={inputCls} value={editPlantForm.city} onChange={(e) => setEditPlantForm({ ...editPlantForm, city: e.target.value })} required /></div>
                  <div className="sm:col-span-2"><label className={labelCls}>Address</label><input className={inputCls} value={editPlantForm.address} onChange={(e) => setEditPlantForm({ ...editPlantForm, address: e.target.value })} /></div>
                  <div className="sm:col-span-2 flex justify-end gap-2">
                    <button type="button" onClick={() => setEditPlantForm(null)} className={btnSecondaryCls}>Cancel</button>
                    <button type="submit" className={btnPrimaryCls}>Save Plant</button>
                  </div>
                </form>
              ) : (
                <div className="text-xs text-slate-600 grid sm:grid-cols-2 gap-2">
                  <div>Owner: <strong className="text-[#172033]">{profilePlant.plant.owner_name}</strong></div>
                  <div>Phone: <strong className="text-[#172033]">{profilePlant.plant.phone}</strong></div>
                  <div className="sm:col-span-2">Address: <strong className="text-[#172033]">{profilePlant.plant.address || '—'}</strong></div>
                </div>
              )}
            </div>

            <div className="border-t border-slate-100 pt-4 space-y-2.5">
              <h4 className="text-xs font-semibold text-slate-500">Admin Credentials &amp; Security</h4>
              <form onSubmit={saveAdminEmail} className="flex flex-wrap items-end gap-2">
                <div className="flex-1 min-w-[200px]">
                  <label className={labelCls}>Plant Admin Login Email</label>
                  <input type="email" className={inputCls} value={newAdminEmail} onChange={(e) => setNewAdminEmail(e.target.value)} required />
                </div>
                <button type="submit" className={btnSecondaryCls}>Update Email</button>
              </form>
              {(profilePlant.admins || []).map((adm: any) => (
                <div key={adm.id} className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-3 py-2 rounded-xl text-xs">
                  <div><strong className="text-[#172033]">{adm.name}</strong> · {adm.email}{adm.phone ? ` · ${adm.phone}` : ''}</div>
                  <button
                    type="button"
                    onClick={() => issueAdminTempPassword(adm)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-[#2563EB] bg-white border border-blue-200 rounded-lg hover:bg-blue-50 cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" /> Reset Temp Password
                  </button>
                </div>
              ))}
            </div>

            <div className="border-t border-slate-100 pt-4">
              <h4 className="text-xs font-semibold text-slate-500 mb-2">Subscription Details</h4>
              <div className="text-sm text-[#172033]">
                Plan: <strong>{profilePlant.subscription?.plan_name}</strong> ({labelize(profilePlant.subscription?.billing_cycle)}) · Status: <StatusText value={profilePlant.subscription?.status || ''} /> · Expiry: <span className="tabular-nums">{formatDate(profilePlant.subscription?.end_date)}</span>
              </div>
            </div>
            <div className="border-t border-slate-100 pt-4">
              <h4 className="text-xs font-semibold text-slate-500 mb-2">Subscription History</h4>
              <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto text-xs">
                {profilePlant.history.map((h: any) => (
                  <div key={h.id} className="py-2 flex items-center justify-between gap-2">
                    <div><span className="font-medium text-[#172033]">{labelize(h.action)}</span> · {h.notes || '—'}</div>
                    <span className="text-slate-500 tabular-nums whitespace-nowrap">{formatDateTime(h.created_at)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!setupTokenModal} title={setupTokenModal?.title || ''} onClose={() => setSetupTokenModal(null)} maxWidth="max-w-lg">
        <p className="text-xs text-slate-600 mb-3">{setupTokenModal?.note}</p>
        {setupTokenModal?.email && (
          <div className="text-xs text-slate-700 mb-2">
            Login Email: <strong className="font-mono">{setupTokenModal.email}</strong>
          </div>
        )}
        <div className="flex items-center justify-between gap-2 p-3 bg-slate-100 rounded-xl font-mono text-sm font-bold break-all select-all text-[#0A204C]">
          <span>{setupTokenModal?.secret}</span>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(setupTokenModal?.secret || '').then(() => toast('Copied to clipboard.', 'success')).catch(() => {});
            }}
            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-sans font-semibold bg-white border border-slate-200 rounded-lg hover:bg-blue-50 text-[#0066E6] cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" /> Copy
          </button>
        </div>
        <div className="flex justify-end mt-4">
          <button type="button" onClick={() => setSetupTokenModal(null)} className={btnPrimaryCls}>I&apos;ve Saved It</button>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!confirmAction}
        title={confirmAction?.status === 'suspended' ? 'Suspend Water Plant?' : 'Reactivate Water Plant?'}
        message={
          confirmAction?.status === 'suspended'
            ? `Suspending ${confirmAction?.plant.name} blocks login access immediately, while preserving 100% of their customer, sales, and inventory records.`
            : `Reactivating ${confirmAction?.plant.name} immediately restores full access to their preserved records.`
        }
        confirmLabel={confirmAction?.status === 'suspended' ? 'Suspend Plant' : 'Reactivate'}
        danger={confirmAction?.status === 'suspended'}
        onConfirm={executeStatusChange}
        onClose={() => setConfirmAction(null)}
      />
    </div>
  );
}

// ── 3. Plant Admin Accounts ──────────────────────────────────────────────────
function SAAdmins({ search }: { search: string }) {
  const { toast } = useToast();
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [tokenInfo, setTokenInfo] = useState<{ name: string; email?: string; secret: string; note: string } | null>(null);

  async function load() {
    setLoading(true);
    try {
      setRows(await apiFetch('/api/super-admin/plant-admins'));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []);

  async function toggleActive(id: string) {
    try {
      await apiFetch(`/api/super-admin/users/${id}/toggle-active`, { method: 'PATCH' });
      toast('Account status updated.', 'success');
      load();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  }

  async function issueReset(u: any) {
    try {
      const res = await apiFetch<{ email: string; tempPassword: string }>(`/api/super-admin/users/${u.id}/reset-password`, { method: 'POST' });
      setTokenInfo({
        name: u.name,
        email: res.email,
        secret: res.tempPassword,
        note: 'All existing sessions were revoked. Share this temporary password once securely — the user must change it on next login.',
      });
      toast('Temporary password generated.', 'success');
    } catch (err: any) {
      toast(err.message, 'error');
    }
  }

  const filtered = rows.filter((r) => !search || `${r.name} ${r.email} ${r.plant_name}`.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="space-y-5">
      <PageHeader title="Plant Admin Accounts" subtitle="Manage login access and issue secure one-time temporary passwords." />
      {loading ? <TableSkeleton /> : (
        <div className={tableWrapCls}>
          <table className="w-full text-sm">
            <thead>
              <tr className={tableHeadRowCls}>
                <th className="py-3 px-4">Administrator</th>
                <th className="py-3 px-4">Assigned Plant</th>
                <th className="py-3 px-4">Last Login</th>
                <th className="py-3 px-4">Account Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((u) => (
                <tr key={u.id} className={tableRowCls}>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-[#172033]">{u.name}</div>
                    <div className="text-xs text-slate-500">{u.email}{u.phone ? ` · ${u.phone}` : ''}</div>
                  </td>
                  <td className="py-3 px-4">{u.plant_name} · <span className="text-xs text-slate-500">{u.plant_city}</span></td>
                  <td className="py-3 px-4 text-xs text-slate-500 tabular-nums">{formatDateTime(u.last_login_at)}</td>
                  <td className="py-3 px-4"><StatusText value={u.is_active ? 'active' : 'inactive'} /></td>
                  <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                    <button type="button" onClick={() => issueReset(u)} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#2563EB] hover:bg-blue-50 active:scale-95 rounded-lg transition-all cursor-pointer">
                      <KeyRound className="w-3.5 h-3.5" /> Reset Password
                    </button>
                    <button type="button" onClick={() => toggleActive(u.id)} className={`px-2.5 py-1 text-xs font-semibold rounded-lg active:scale-95 transition-all cursor-pointer ${u.is_active ? 'text-rose-600 hover:bg-rose-50' : 'text-[#16A34A] hover:bg-emerald-50'}`}>
                      {u.is_active ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Modal open={!!tokenInfo} title={`Temporary Password for ${tokenInfo?.name || ''}`} onClose={() => setTokenInfo(null)} maxWidth="max-w-lg">
        <p className="text-xs text-slate-600 mb-3">{tokenInfo?.note}</p>
        {tokenInfo?.email && (
          <div className="text-xs text-slate-700 mb-2">Login Email: <strong className="font-mono">{tokenInfo.email}</strong></div>
        )}
        <div className="flex items-center justify-between gap-2 p-3 bg-slate-100 rounded-xl font-mono text-sm font-bold break-all select-all text-[#0A204C]">
          <span>{tokenInfo?.secret}</span>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(tokenInfo?.secret || '').then(() => toast('Copied to clipboard.', 'success')).catch(() => {});
            }}
            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-sans font-semibold bg-white border border-slate-200 rounded-lg hover:bg-blue-50 text-[#0066E6] cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" /> Copy
          </button>
        </div>
      </Modal>
    </div>
  );
}

// ── 4. Subscription Management ───────────────────────────────────────────────
function SASubscriptions() {
  const { toast } = useToast();
  const [subs, setSubs] = useState<any[]>([]);
  const [plans, setPlans] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<any>(null);
  const [action, setAction] = useState('extend');
  const [planId, setPlanId] = useState('');
  const [cycle, setCycle] = useState('monthly');
  const [days, setDays] = useState(30);
  const [discType, setDiscType] = useState('none');
  const [discVal, setDiscVal] = useState(0);
  const [graceDays, setGraceDays] = useState(3);
  const [notes, setNotes] = useState('');

  async function load() {
    setLoading(true);
    try {
      const [s, p] = await Promise.all([
        apiFetch<any[]>('/api/super-admin/subscriptions'),
        apiFetch<any[]>('/api/super-admin/plans'),
      ]);
      setSubs(s);
      setPlans(p);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []);

  async function submitMod(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    try {
      await apiFetch(`/api/super-admin/subscriptions/${editing.plant_id}/modify`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          plan_id: planId || editing.plan_id,
          billing_cycle: cycle,
          days: Number(days),
          discount_type: discType,
          discount_value: Number(discVal),
          grace_days: Number(graceDays),
          notes,
        }),
      });
      toast('Subscription updated and logged.', 'success');
      setEditing(null);
      load();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Subscription Management" subtitle="Change plans, extend/reduce durations, pause, resume, or apply custom plant discounts." />
      {loading ? <TableSkeleton /> : subs.length === 0 ? (
        <EmptyState icon={Layers} title="No subscriptions yet" description="Subscriptions appear automatically when water plants register or are created." />
      ) : (
        <div className={tableWrapCls}>
          <table className="w-full text-sm">
            <thead>
              <tr className={tableHeadRowCls}>
                <th className="py-3 px-4">Plant</th>
                <th className="py-3 px-4">Plan</th>
                <th className="py-3 px-4">Billing</th>
                <th className="py-3 px-4 text-right">Final Price</th>
                <th className="py-3 px-4">Expiry</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Manage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {subs.map((s) => (
                <tr key={s.id} className={tableRowCls}>
                  <td className="py-3 px-4 font-semibold text-[#172033]">{s.plant_name}</td>
                  <td className="py-3 px-4">{s.plan_name}</td>
                  <td className="py-3 px-4 text-xs text-slate-600">{labelize(s.billing_cycle)}</td>
                  <td className="py-3 px-4 text-right tabular-nums">
                    {formatPKR(s.final_amount)}
                    {Number(s.discount_amount) > 0 && <div className="text-[11px] text-[#16A34A]">−{formatPKR(s.discount_amount)}</div>}
                  </td>
                  <td className="py-3 px-4 text-xs tabular-nums">{formatDate(s.end_date)}</td>
                  <td className="py-3 px-4"><StatusText value={s.status} /></td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(s);
                        setAction('extend');
                        setPlanId(s.plan_id);
                        setCycle(s.billing_cycle);
                        setDiscType(s.discount_type || 'none');
                        setDiscVal(s.discount_value || 0);
                        setGraceDays(s.grace_days || 3);
                        setNotes('');
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-[#2563EB] hover:bg-blue-50 rounded-lg"
                    >
                      Modify
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={!!editing} title={`Manage Subscription · ${editing?.plant_name || ''}`} onClose={() => setEditing(null)}>
        <form onSubmit={submitMod} className="space-y-4">
          <div>
            <label className={labelCls}>Action</label>
            <select className={inputCls} value={action} onChange={(e) => setAction(e.target.value)}>
              <option value="extend">Extend Subscription</option>
              <option value="reduce">Reduce Duration</option>
              <option value="change_plan">Change Plan / Billing Cycle</option>
              <option value="apply_discount">Apply Custom Discount</option>
              <option value="activate">Activate Subscription</option>
              <option value="pause">Pause Subscription</option>
              <option value="resume">Resume Subscription</option>
              <option value="suspend">Suspend Subscription</option>
            </select>
          </div>
          {(action === 'extend' || action === 'reduce' || action === 'activate') && (
            <div>
              <label className={labelCls}>Days</label>
              <input type="number" min={1} max={1095} className={inputCls} value={days} onChange={(e) => setDays(Number(e.target.value))} />
            </div>
          )}
          {action === 'change_plan' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>New Plan</label>
                <select className={inputCls} value={planId} onChange={(e) => setPlanId(e.target.value)}>
                  {plans.map((pl) => <option key={pl.id} value={pl.id}>{pl.name}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls}>Billing Cycle</label>
                <select className={inputCls} value={cycle} onChange={(e) => setCycle(e.target.value)}>
                  <option value="monthly">Monthly</option>
                  <option value="yearly">Yearly</option>
                </select>
              </div>
            </div>
          )}
          {(action === 'apply_discount' || action === 'change_plan') && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Discount Type</label>
                <select className={inputCls} value={discType} onChange={(e) => setDiscType(e.target.value)}>
                  <option value="none">None</option>
                  <option value="percentage">Percentage (%)</option>
                  <option value="fixed">Fixed (PKR)</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Discount Value</label>
                <input type="number" min={0} className={inputCls} value={discVal} onChange={(e) => setDiscVal(Number(e.target.value))} />
              </div>
            </div>
          )}
          <div>
            <label className={labelCls}>Grace Period (Days)</label>
            <input type="number" min={0} max={60} className={inputCls} value={graceDays} onChange={(e) => setGraceDays(Number(e.target.value))} />
          </div>
          <div>
            <label className={labelCls}>Audit Note</label>
            <input className={inputCls} placeholder="Reason for subscription change" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditing(null)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Save Change</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// ── 5. Pricing Plans ─────────────────────────────────────────────────────────
function SAPlans() {
  const { toast } = useToast();
  const [plans, setPlans] = useState<any[]>([]);
  const [editing, setEditing] = useState<any>(null);

  async function load() {
    try {
      setPlans(await apiFetch('/api/super-admin/plans'));
    } catch (err: any) {
      toast(err.message || 'Failed to load plans', 'error');
    }
  }
  useEffect(() => { load(); }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch(`/api/super-admin/plans/${editing.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: editing.name,
          description: editing.description,
          monthly_price: Number(editing.monthly_price),
          yearly_price: Number(editing.yearly_price),
          yearly_discount_pct: Number(editing.yearly_discount_pct),
          trial_days: Number(editing.trial_days),
          max_customers: Number(editing.max_customers),
          max_riders: Number(editing.max_riders),
          max_staff: Number(editing.max_staff),
        }),
      });
      toast('Pricing plan updated.', 'success');
      setEditing(null);
      load();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Pricing Plans" subtitle="Configure the three SaaS subscription tiers, yearly pricing, trial durations, and plant limits." />
      <div className="grid md:grid-cols-3 gap-5">
        {plans.map((pl, idx) => {
          const accents = [
            { bar: 'from-[#06B6D4] to-[#2563EB]', hover: 'hover:border-cyan-300/80 hover:shadow-[0_20px_38px_-14px_rgba(6,182,212,0.28)]', price: 'text-[#0891B2]' },
            { bar: 'from-[#2563EB] via-[#4F46E5] to-[#7C3AED]', hover: 'hover:border-blue-300/90 hover:shadow-[0_20px_38px_-14px_rgba(37,99,235,0.3)]', price: 'text-[#2563EB]' },
            { bar: 'from-[#7C3AED] to-[#06B6D4]', hover: 'hover:border-violet-300/80 hover:shadow-[0_20px_38px_-14px_rgba(124,58,237,0.28)]', price: 'text-[#7C3AED]' },
          ][idx % 3];
          return (
            <div key={pl.id} className={`group relative overflow-hidden bg-white rounded-2xl border border-slate-200/80 p-6 flex flex-col shadow-[0_2px_12px_-6px_rgba(15,23,42,0.08)] transition-all duration-200 hover:-translate-y-1.5 ${accents.hover}`}>
              <div className={`absolute top-0 inset-x-0 h-1 bg-gradient-to-r ${accents.bar}`} />
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-lg font-bold text-[#172033]">{pl.name}</h3>
                  <p className="text-xs text-slate-500 mt-1">{pl.description}</p>
                </div>
                <button type="button" onClick={() => setEditing({ ...pl })} className="p-2 text-slate-400 hover:text-[#2563EB] hover:bg-blue-50 active:scale-95 rounded-xl transition-all cursor-pointer" title="Edit Plan">
                  <Edit3 className="w-4 h-4" />
                </button>
              </div>
              <div className="mt-5 pb-5 border-b border-slate-100">
                <div className={`text-3xl font-bold tabular-nums ${accents.price}`}>{formatPKR(pl.monthly_price)}<span className="text-xs font-medium text-slate-500"> / mo</span></div>
                <div className="text-xs text-slate-500 mt-1.5 tabular-nums">
                  Yearly: {formatPKR(pl.yearly_price)} ({pl.yearly_discount_pct}% discount) · {pl.trial_days}-day trial
                </div>
              </div>
              <div className="mt-4 space-y-2.5 text-xs text-slate-600 flex-1">
                {(pl.features || []).map((f: string) => (
                  <div key={f} className="flex items-center gap-2"><CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A] shrink-0 transition-transform duration-150 group-hover:scale-110" /> {f}</div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <Modal open={!!editing} title={`Edit ${editing?.name || ''} Plan`} onClose={() => setEditing(null)}>
        {editing && (
          <form onSubmit={save} className="space-y-3.5">
            <div><label className={labelCls}>Plan Name</label><input className={inputCls} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} required /></div>
            <div><label className={labelCls}>Description</label><input className={inputCls} value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className={labelCls}>Monthly Price (PKR)</label><input type="number" className={inputCls} value={editing.monthly_price} onChange={(e) => setEditing({ ...editing, monthly_price: e.target.value })} /></div>
              <div><label className={labelCls}>Yearly Price (PKR)</label><input type="number" className={inputCls} value={editing.yearly_price} onChange={(e) => setEditing({ ...editing, yearly_price: e.target.value })} /></div>
              <div><label className={labelCls}>Yearly Discount (%)</label><input type="number" className={inputCls} value={editing.yearly_discount_pct} onChange={(e) => setEditing({ ...editing, yearly_discount_pct: e.target.value })} /></div>
              <div><label className={labelCls}>Free Trial Days</label><input type="number" className={inputCls} value={editing.trial_days} onChange={(e) => setEditing({ ...editing, trial_days: e.target.value })} /></div>
              <div><label className={labelCls}>Max Customers</label><input type="number" className={inputCls} value={editing.max_customers} onChange={(e) => setEditing({ ...editing, max_customers: e.target.value })} /></div>
              <div><label className={labelCls}>Max Riders</label><input type="number" className={inputCls} value={editing.max_riders} onChange={(e) => setEditing({ ...editing, max_riders: e.target.value })} /></div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditing(null)} className={btnSecondaryCls}>Cancel</button>
              <button type="submit" className={btnPrimaryCls}>Save Plan</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

// ── 6. Billing & Payments ────────────────────────────────────────────────────
function SABilling() {
  const { toast } = useToast();
  const [payments, setPayments] = useState<any[]>([]);
  const [plants, setPlants] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ plant_id: '', amount: 2000, payment_method: 'bank_transfer', reference_no: '', status: 'paid', extend_days: 30, notes: '' });

  async function load() {
    const [p, pl] = await Promise.all([
      apiFetch<any[]>('/api/super-admin/payments'),
      apiFetch<any[]>('/api/super-admin/plants'),
    ]);
    setPayments(p);
    setPlants(pl);
    if (!form.plant_id && pl[0]) setForm((f) => ({ ...f, plant_id: pl[0].id }));
  }
  useEffect(() => { load(); }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/super-admin/payments', {
        method: 'POST',
        body: JSON.stringify({ ...form, amount: Number(form.amount), extend_days: Number(form.extend_days) }),
      });
      toast('Payment recorded successfully.', 'success');
      setOpen(false);
      load();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Billing & Payments"
        subtitle="Record SaaS subscription payments and optionally auto-extend plant access."
        actions={
          <button type="button" onClick={() => setOpen(true)} className={btnPrimaryCls}>
            <Plus className="w-4 h-4" /> Record Payment
          </button>
        }
      />
      {payments.length === 0 ? (
        <EmptyState icon={CreditCard} title="No subscription payments yet" description="Record bank transfers, JazzCash, or Easypaisa payments from subscribed water plants." actionLabel="Record First Payment" onAction={() => setOpen(true)} />
      ) : (
        <div className={tableWrapCls}>
          <table className="w-full text-sm">
            <thead>
              <tr className={tableHeadRowCls}>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Plant</th>
                <th className="py-3 px-4">Plan</th>
                <th className="py-3 px-4">Method</th>
                <th className="py-3 px-4">Reference</th>
                <th className="py-3 px-4 text-right">Amount</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payments.map((p) => (
                <tr key={p.id} className={tableRowCls}>
                  <td className="py-3 px-4 text-xs tabular-nums">{formatDate(p.payment_date)}</td>
                  <td className="py-3 px-4 font-medium">{p.plant_name}</td>
                  <td className="py-3 px-4 text-xs text-slate-600">{p.plan_name}</td>
                  <td className="py-3 px-4 text-xs">{labelize(p.payment_method)}</td>
                  <td className="py-3 px-4 text-xs font-mono text-slate-500">{p.reference_no || '—'}</td>
                  <td className="py-3 px-4 text-right font-semibold tabular-nums">{formatPKR(p.amount)}</td>
                  <td className="py-3 px-4"><StatusText value={p.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={open} title="Record Subscription Payment" onClose={() => setOpen(false)}>
        <form onSubmit={submit} className="space-y-3.5">
          <div>
            <label className={labelCls}>Plant</label>
            <select className={inputCls} value={form.plant_id} onChange={(e) => setForm({ ...form, plant_id: e.target.value })} required>
              {plants.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.city})</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls}>Amount (PKR)</label><input type="number" min={1} className={inputCls} value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} required /></div>
            <div><label className={labelCls}>Extend Days (if Paid)</label><input type="number" min={0} className={inputCls} value={form.extend_days} onChange={(e) => setForm({ ...form, extend_days: Number(e.target.value) })} /></div>
            <div>
              <label className={labelCls}>Method</label>
              <select className={inputCls} value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value })}>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="jazzcash">JazzCash</option>
                <option value="easypaisa">Easypaisa</option>
                <option value="cash">Cash</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Status</label>
              <select className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="paid">Paid</option>
                <option value="pending">Pending</option>
                <option value="refunded">Refunded</option>
              </select>
            </div>
          </div>
          <div><label className={labelCls}>Reference / Receipt #</label><input className={inputCls} value={form.reference_no} onChange={(e) => setForm({ ...form, reference_no: e.target.value })} /></div>
          <div><label className={labelCls}>Notes</label><input className={inputCls} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Save Payment</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// ── 7. Discounts ─────────────────────────────────────────────────────────────
function SADiscounts() {
  const { toast } = useToast();
  const [rows, setRows] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ code: '', title: '', type: 'percentage', value: 10, valid_until: '' });

  async function load() { setRows(await apiFetch('/api/super-admin/discounts')); }
  useEffect(() => { load(); }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/super-admin/discounts', {
        method: 'POST',
        body: JSON.stringify({ ...form, value: Number(form.value), valid_until: form.valid_until || null }),
      });
      toast('Discount created.', 'success');
      setOpen(false);
      setForm({ code: '', title: '', type: 'percentage', value: 10, valid_until: '' });
      load();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Discount Management" subtitle="Create fixed or percentage discount offers for subscriptions." actions={<button type="button" onClick={() => setOpen(true)} className={btnPrimaryCls}><Plus className="w-4 h-4" /> New Discount</button>} />
      {rows.length === 0 ? (
        <EmptyState icon={Percent} title="No discounts created" description="Create promotional or partner discounts for monthly and yearly plans." actionLabel="Create Discount" onAction={() => setOpen(true)} />
      ) : (
        <div className={tableWrapCls}>
          <table className="w-full text-sm">
            <thead>
              <tr className={tableHeadRowCls}>
                <th className="py-3 px-4">Code</th><th className="py-3 px-4">Title</th><th className="py-3 px-4">Value</th><th className="py-3 px-4">Valid Until</th><th className="py-3 px-4">Status</th><th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((d) => (
                <tr key={d.id} className={tableRowCls}>
                  <td className="py-3 px-4 font-mono font-semibold">{d.code}</td>
                  <td className="py-3 px-4">{d.title}</td>
                  <td className="py-3 px-4 tabular-nums">{d.type === 'percentage' ? `${d.value}%` : formatPKR(d.value)}</td>
                  <td className="py-3 px-4 text-xs">{formatDate(d.valid_until)}</td>
                  <td className="py-3 px-4"><StatusText value={d.is_active ? 'active' : 'inactive'} /></td>
                  <td className="py-3 px-4 text-right">
                    <button type="button" onClick={async () => { await apiFetch(`/api/super-admin/discounts/${d.id}/toggle`, { method: 'PATCH' }); load(); }} className="text-xs text-[#2563EB] hover:underline font-medium">
                      {d.is_active ? 'Disable' : 'Enable'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Modal open={open} title="Create Discount Code" onClose={() => setOpen(false)}>
        <form onSubmit={submit} className="space-y-3.5">
          <div><label className={labelCls}>Code</label><input className={`${inputCls} font-mono uppercase`} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} required /></div>
          <div><label className={labelCls}>Title</label><input className={inputCls} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls}>Type</label><select className={inputCls} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}><option value="percentage">Percentage (%)</option><option value="fixed">Fixed (PKR)</option></select></div>
            <div><label className={labelCls}>Value</label><input type="number" min={1} className={inputCls} value={form.value} onChange={(e) => setForm({ ...form, value: Number(e.target.value) })} required /></div>
          </div>
          <div><label className={labelCls}>Valid Until (optional)</label><input type="date" className={inputCls} value={form.valid_until} onChange={(e) => setForm({ ...form, valid_until: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Save Discount</button></div>
        </form>
      </Modal>
    </div>
  );
}

// ── 8. Subscription History & Extensions ─────────────────────────────────────
function SAExtensions() {
  const { toast } = useToast();
  const [rows, setRows] = useState<any[]>([]);
  useEffect(() => {
    apiFetch<any[]>('/api/super-admin/subscription-history')
      .then(setRows)
      .catch((err: any) => toast(err.message || 'Failed to load history', 'error'));
  }, []);
  return (
    <div className="space-y-5">
      <PageHeader title="Subscription Extensions & History" subtitle="Complete audit trail of plan changes, renewals, extensions, suspensions, and reactivations." />
      {rows.length === 0 ? <EmptyState icon={CalendarClock} title="No subscription history yet" description="Every subscription modification is automatically logged here." /> : (
        <div className={tableWrapCls}>
          <table className="w-full text-sm">
            <thead>
              <tr className={tableHeadRowCls}>
                <th className="py-3 px-4">Timestamp</th><th className="py-3 px-4">Plant</th><th className="py-3 px-4">Action</th><th className="py-3 px-4">Expiry Shift</th><th className="py-3 px-4">Actor</th><th className="py-3 px-4">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((h) => (
                <tr key={h.id} className={tableRowCls}>
                  <td className="py-3 px-4 text-xs tabular-nums whitespace-nowrap">{formatDateTime(h.created_at)}</td>
                  <td className="py-3 px-4 font-medium">{h.plant_name}</td>
                  <td className="py-3 px-4 text-xs font-semibold text-[#2563EB]">{labelize(h.action)}</td>
                  <td className="py-3 px-4 text-xs tabular-nums">{formatDate(h.previous_end_date)} → {formatDate(h.new_end_date)}</td>
                  <td className="py-3 px-4 text-xs text-slate-600">{h.actor_name}</td>
                  <td className="py-3 px-4 text-xs text-slate-500">{h.notes || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── 10. Revenue Reports ──────────────────────────────────────────────────────
function SAReports() {
  const { toast } = useToast();
  const [filter, setFilter] = useState({ range: 'this_month', from: '', to: '' });
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    const q = new URLSearchParams({ range: filter.range });
    if (filter.range === 'custom') { q.set('from', filter.from); q.set('to', filter.to); }
    apiFetch(`/api/super-admin/reports/revenue?${q}`)
      .then(setData)
      .catch((err: any) => toast(err.message || 'Failed to load revenue report', 'error'));
  }, [filter]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Revenue Reports"
        subtitle="Real SaaS subscription collections filtered by date range."
        actions={data && <ExportButtons title="SaaS Revenue Report" subtitle={`${data.range.start} to ${data.range.end}`} rows={data.rows} filename={`saas-revenue-${filter.range}`} />}
      />
      <DateRangeFilter range={filter.range} from={filter.from} to={filter.to} onChange={setFilter} />
      {data && (
        <>
          <div className="grid sm:grid-cols-4 gap-4">
            <StatCard label="Paid Revenue" value={formatPKR(data.summary.paid_total)} icon={CheckCircle2} tone="green" />
            <StatCard label="Pending Amount" value={formatPKR(data.summary.pending_total)} icon={Clock} tone="amber" />
            <StatCard label="Refunded" value={formatPKR(data.summary.refunded_total)} icon={RefreshCw} tone="rose" />
            <StatCard label="Transactions" value={formatNum(data.summary.transactions)} icon={BarChart3} tone="blue" />
          </div>
          <div className={tableWrapCls}>
            <table className="w-full text-sm">
              <thead>
                <tr className={tableHeadRowCls}>
                  <th className="py-3 px-4">Date</th><th className="py-3 px-4">Plant</th><th className="py-3 px-4">Plan</th><th className="py-3 px-4">Method</th><th className="py-3 px-4 text-right">Amount</th><th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.rows.length === 0 ? (
                  <tr><td colSpan={6} className="py-10 text-center text-xs text-slate-500">No transactions in this period.</td></tr>
                ) : data.rows.map((r: any) => (
                  <tr key={r.id} className={tableRowCls}>
                    <td className="py-3 px-4 text-xs tabular-nums">{formatDate(r.payment_date)}</td>
                    <td className="py-3 px-4 font-medium">{r.plant_name}</td>
                    <td className="py-3 px-4 text-xs">{r.plan_name}</td>
                    <td className="py-3 px-4 text-xs">{labelize(r.payment_method)}</td>
                    <td className="py-3 px-4 text-right font-semibold tabular-nums">{formatPKR(r.amount)}</td>
                    <td className="py-3 px-4"><StatusText value={r.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

// ── 11. Notifications ────────────────────────────────────────────────────────
function SANotifications({ onReadChange }: { onReadChange: (n: number) => void }) {
  const [rows, setRows] = useState<any[]>([]);
  async function load() {
    const r = await apiFetch<any[]>('/api/super-admin/notifications');
    setRows(r);
    onReadChange(r.filter((x) => !x.is_read).length);
  }
  useEffect(() => { load(); }, []);

  return (
    <div className="space-y-5 max-w-4xl">
      <PageHeader
        title="Platform Notifications"
        subtitle="New plant registrations, password reset requests, and billing events."
        actions={<button type="button" onClick={async () => { await apiFetch('/api/super-admin/notifications/read-all', { method: 'POST' }); load(); }} className={btnSecondaryCls}>Mark all read</button>}
      />
      {rows.length === 0 ? <EmptyState icon={Bell} title="All caught up" description="No platform notifications right now." /> : (
        <div className={`${cardCls} divide-y divide-slate-100 overflow-hidden`}>
          {rows.map((n) => (
            <div key={n.id} className={`p-4 flex items-start justify-between gap-4 transition-colors duration-150 hover:bg-blue-50/40 ${n.is_read ? '' : 'bg-blue-50/45'}`}>
              <div>
                <div className="text-sm font-semibold text-[#172033]">{n.title}</div>
                <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                <div className="text-[11px] text-slate-400 mt-1 tabular-nums">{formatDateTime(n.created_at)}</div>
              </div>
              {!n.is_read && (
                <button type="button" onClick={async () => { await apiFetch(`/api/super-admin/notifications/${n.id}/read`, { method: 'POST' }); load(); }} className="text-xs text-[#2563EB] hover:underline whitespace-nowrap shrink-0">
                  Mark read
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── 12. Audit Logs ───────────────────────────────────────────────────────────
function SAAuditLogs() {
  const { toast } = useToast();
  const [rows, setRows] = useState<any[]>([]);
  useEffect(() => {
    apiFetch<any[]>('/api/super-admin/audit-logs')
      .then(setRows)
      .catch((err: any) => toast(err.message || 'Failed to load audit logs', 'error'));
  }, []);
  return (
    <div className="space-y-5">
      <PageHeader title="Audit Logs" subtitle="Immutable trail of administrative actions across all tenants." />
      <div className={tableWrapCls}>
        <table className="w-full text-sm">
          <thead>
            <tr className={tableHeadRowCls}>
              <th className="py-3 px-4">Time</th><th className="py-3 px-4">Actor</th><th className="py-3 px-4">Plant</th><th className="py-3 px-4">Action</th><th className="py-3 px-4">Entity</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((a) => (
              <tr key={a.id} className={tableRowCls}>
                <td className="py-2.5 px-4 text-xs tabular-nums whitespace-nowrap">{formatDateTime(a.created_at)}</td>
                <td className="py-2.5 px-4 text-xs font-medium">{a.actor_name} · <span className="text-slate-500">{labelize(a.actor_role)}</span></td>
                <td className="py-2.5 px-4 text-xs text-slate-600">{a.plant_name || 'Platform'}</td>
                <td className="py-2.5 px-4 text-xs font-mono text-[#2563EB]">{a.action}</td>
                <td className="py-2.5 px-4 text-xs text-slate-500">{a.entity_type}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── 13. System Settings ──────────────────────────────────────────────────────
function SASettings() {
  const { toast } = useToast();
  const [settings, setSettings] = useState<any>(null);
  const [integrations, setIntegrations] = useState<any>(null);

  useEffect(() => {
    apiFetch('/api/super-admin/settings')
      .then((d) => {
        setSettings(d.settings);
        setIntegrations(d.integrations);
      })
      .catch((err: any) => toast(err.message || 'Failed to load settings', 'error'));
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch('/api/super-admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          platform_name: settings.platform_name,
          support_email: settings.support_email,
          support_phone: settings.support_phone || '',
          default_trial_days: Number(settings.default_trial_days),
          default_grace_days: Number(settings.default_grace_days),
          default_yearly_discount_pct: Number(settings.default_yearly_discount_pct),
          payment_instructions: settings.payment_instructions || '',
        }),
      });
      setSettings(res.settings);
      toast('System settings saved.', 'success');
    } catch (err: any) {
      toast(err.message, 'error');
    }
  }

  if (!settings) return <TableSkeleton rows={4} />;

  return (
    <div className="space-y-6 max-w-3xl">
      <PageHeader title="System Settings" subtitle="Platform branding, subscription rules, and external integration status." />
      <form onSubmit={save} className={`${cardCls} p-6 space-y-4`}>
        <div className="grid sm:grid-cols-2 gap-4">
          <div><label className={labelCls}>Platform Name</label><input className={inputCls} value={settings.platform_name} onChange={(e) => setSettings({ ...settings, platform_name: e.target.value })} required /></div>
          <div><label className={labelCls}>Support Email</label><input type="email" className={inputCls} value={settings.support_email} onChange={(e) => setSettings({ ...settings, support_email: e.target.value })} required /></div>
          <div><label className={labelCls}>Support Phone</label><input className={inputCls} value={settings.support_phone} onChange={(e) => setSettings({ ...settings, support_phone: e.target.value })} /></div>
          <div><label className={labelCls}>Default Trial Days</label><input type="number" className={inputCls} value={settings.default_trial_days} onChange={(e) => setSettings({ ...settings, default_trial_days: e.target.value })} /></div>
          <div><label className={labelCls}>Default Grace Period (Days)</label><input type="number" className={inputCls} value={settings.default_grace_days} onChange={(e) => setSettings({ ...settings, default_grace_days: e.target.value })} /></div>
          <div><label className={labelCls}>Default Yearly Discount (%)</label><input type="number" className={inputCls} value={settings.default_yearly_discount_pct} onChange={(e) => setSettings({ ...settings, default_yearly_discount_pct: e.target.value })} /></div>
        </div>
        <div>
          <label className={labelCls}>Payment Instructions for Plants</label>
          <textarea rows={3} className={inputCls} value={settings.payment_instructions} onChange={(e) => setSettings({ ...settings, payment_instructions: e.target.value })} />
        </div>
        <button type="submit" className={btnPrimaryCls}>Save Settings</button>
      </form>

      <div className={`${cardCls} p-6`}>
        <h3 className="text-sm font-semibold text-[#172033] mb-3">External Integration Status</h3>
        <div className="divide-y divide-slate-100 text-xs">
          <div className="py-2.5 flex items-center justify-between">
            <span>Persistent Database (SQLite WAL active; optional MONGODB_URI)</span>
            <StatusText value="active" />
          </div>
          <div className="py-2.5 flex items-center justify-between">
            <span>Google Maps Embed API (VITE_GOOGLE_MAPS_API_KEY)</span>
            <StatusText value={integrations?.googleMaps?.configured ? 'active' : 'not_configured'} />
          </div>
          <div className="py-2.5 flex items-center justify-between">
            <span>WhatsApp Cloud API (WHATSAPP_API_URL / WHATSAPP_API_TOKEN)</span>
            <StatusText value={integrations?.whatsapp?.configured ? 'active' : 'not_configured'} />
          </div>
        </div>
      </div>
    </div>
  );
}
