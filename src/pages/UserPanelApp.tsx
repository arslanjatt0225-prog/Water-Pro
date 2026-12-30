import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Bell,
  Boxes,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Droplets,
  HelpCircle,
  LayoutDashboard,
  Mail,
  MapPin,
  Phone,
  PlusCircle,
  RefreshCw,
  ShoppingBag,
  User as UserIcon,
  Users,
  Wallet,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatDate, formatPKR, labelize } from '../lib/format';
import { AppShell, type NavItem } from '../components/AppShell';
import { CircularProgressRing, WATERPRO_ASSETS, WaterProHeroBanner } from '../components/WaterProBrand';
import {
  btnNavyCls,
  btnPrimaryCls,
  btnSecondaryCls,
  cardCls,
  EmptyState,
  PageHeader,
  StatCard,
  StatusText,
  tableHeadRowCls,
  TablePagination,
  TableSkeleton,
  tableRowCls,
  tableWrapCls,
} from '../components/ui';
import { CustomersPage, InventoryPage, POSPage } from './PlantCoreModules';
import { PlantNotificationsPage } from './PlantAdminModules';
import { ProfilePage } from './ProfilePage';
import type { AuthSession } from './AuthPage';

interface UserDashboardPayload {
  stats: {
    totalOrders: number;
    myOrders: number;
    totalSpent: number;
    mySalesTotal: number;
    totalRefills: number;
    nextDelivery: {
      id: string;
      order_no: string;
      scheduled_date: string;
      requested_water_qty: number;
      requested_bottle_qty: number;
      status: string;
      customer_name: string;
    } | null;
    profileCompletionPct: number;
    unreadNotifications: number;
  };
  orderHistory: Array<{
    id: string;
    order_no: string;
    customer_name: string;
    water_qty: number;
    bottle_qty: number;
    total_amount: number;
    paid_amount: number;
    due_amount: number;
    status: string;
    order_date: string;
    channel: string;
  }>;
  notifications: Array<{
    id: string;
    title: string;
    message: string;
    type: string;
    is_read: number;
    created_at: string;
  }>;
}

const USER_NAV: Array<NavItem & { perm?: string }> = [
  { key: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard, perm: 'view_dashboard' },
  { key: 'pos', label: 'Place Order', shortLabel: 'Order', icon: PlusCircle, perm: 'create_sales' },
  { key: 'orders', label: 'My Orders', shortLabel: 'Orders', icon: ClipboardList, perm: 'view_dashboard' },
  { key: 'customers', label: 'Customers', icon: Users, perm: 'manage_customers' },
  { key: 'inventory', label: 'Inventory', icon: Boxes, perm: 'manage_inventory' },
  { key: 'notifications', label: 'Notifications', shortLabel: 'Alerts', icon: Bell },
  { key: 'profile', label: 'Profile', icon: UserIcon },
  { key: 'support', label: 'Support', icon: HelpCircle },
];

export function UserPanelApp({
  session,
  onSessionUpdate,
  onLogout,
}: {
  session: AuthSession;
  onSessionUpdate: (data: any) => void;
  onLogout: () => void;
}) {
  const navItems = useMemo(
    () => USER_NAV.filter((n) => !n.perm || session.user.permissions.includes(n.perm)),
    [session.user.permissions],
  );
  const [active, setActive] = useState(navItems[0]?.key || 'dashboard');
  const [search, setSearch] = useState('');
  const [unreadCount, setUnreadCount] = useState(0);
  const [data, setData] = useState<UserDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadDashboard() {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<UserDashboardPayload>('/api/plant/user/dashboard');
      setData(res);
      setUnreadCount(res.stats.unreadNotifications || 0);
    } catch (err: any) {
      setError(err.message || 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (active === 'dashboard' || active === 'orders') {
      void loadDashboard();
    }
  }, [active]);

  useEffect(() => {
    apiFetch<any[]>('/api/plant/notifications')
      .then((rows) => setUnreadCount(rows.filter((r) => !r.is_read).length))
      .catch(() => {});
  }, [active]);

  return (
    <AppShell
      brandTitle="WaterPro"
      panelSubtitle="User Panel"
      sidebarTagline={'Pure Water\nBetter Tomorrow'}
      workspaceLabel={session.plant?.name || 'WaterPro Plant'}
      user={session.user}
      navItems={navItems}
      mobileNavKeys={['dashboard', 'pos', 'orders', 'notifications']}
      activeKey={active}
      onSelect={setActive}
      onLogout={onLogout}
      unreadCount={unreadCount}
      onOpenNotifications={() => setActive('notifications')}
      searchValue={search}
      onSearchChange={setSearch}
    >
      {active === 'dashboard' && (
        <UserDashboardView
          session={session}
          data={data}
          loading={loading}
          error={error}
          onRefresh={loadDashboard}
          onNavigate={setActive}
        />
      )}
      {active === 'pos' && <POSPage plant={session.plant} />}
      {active === 'orders' && (
        <UserOrdersView
          orders={data?.orderHistory || []}
          loading={loading}
          error={error}
          search={search}
          onRefresh={loadDashboard}
          onNewOrder={() => setActive('pos')}
        />
      )}
      {active === 'customers' && <CustomersPage search={search} />}
      {active === 'inventory' && <InventoryPage />}
      {active === 'notifications' && <PlantNotificationsPage onReadChange={setUnreadCount} />}
      {active === 'profile' && (
        <ProfilePage
          user={session.user}
          onUpdated={(d) => onSessionUpdate({ ...session, ...d })}
        />
      )}
      {active === 'support' && <SupportPanel plant={session.plant} />}
    </AppShell>
  );
}

function UserDashboardView({
  session,
  data,
  loading,
  error,
  onRefresh,
  onNavigate,
}: {
  session: AuthSession;
  data: UserDashboardPayload | null;
  loading: boolean;
  error: string;
  onRefresh: () => void;
  onNavigate: (key: string) => void;
}) {
  const firstName = (session.user.name || 'User').trim();
  const s = data?.stats;
  const recentOrders = (data?.orderHistory || []).slice(0, 6);
  const nextDate = s?.nextDelivery?.scheduled_date
    ? formatDate(s.nextDelivery.scheduled_date)
    : 'None scheduled';
  const nextHint = s?.nextDelivery
    ? `${s.nextDelivery.requested_water_qty} refills · ${labelize(s.nextDelivery.status)}`
    : 'No upcoming deliveries';

  return (
    <div className="space-y-5">
      <WaterProHeroBanner
        title={<>Welcome, {firstName}!</>}
        subtitle="Stay hydrated, stay healthy. Track orders, place new refills, and stay updated with your plant."
        imageSrc={WATERPRO_ASSETS.userBanner}
        imageAlt="Pure drinking water glass on cyan waves"
        imagePosition="right center"
        action={
          <button
            type="button"
            onClick={() => onNavigate('pos')}
            className={btnNavyCls}
          >
            Place New Order <ArrowRight className="w-4 h-4" />
          </button>
        }
      />

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 text-sm rounded-2xl p-4 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button type="button" onClick={onRefresh} className={btnSecondaryCls}>
            <RefreshCw className="w-4 h-4" /> Retry
          </button>
        </div>
      )}

      {loading && !data ? (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-[104px] rounded-[20px] skeleton-shimmer" />
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-8 h-72 rounded-[20px] skeleton-shimmer" />
            <div className="lg:col-span-4 h-72 rounded-[20px] skeleton-shimmer" />
          </div>
        </div>
      ) : (
        <>
          {/* 3 Reference KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <StatCard
              label="My Orders"
              value={s?.totalOrders ?? 0}
              hint={`${s?.myOrders ?? 0} created by you`}
              icon={ShoppingBag}
              tone="blue"
            />
            <StatCard
              label="Total Spent"
              value={formatPKR(s?.totalSpent ?? 0)}
              hint={`${s?.totalRefills ?? 0} refills processed`}
              icon={Wallet}
              tone="green"
            />
            <StatCard
              label="Next Delivery"
              value={nextDate}
              hint={nextHint}
              icon={CalendarClock}
              tone="purple"
            />
          </div>

          {/* Bottom Split: Order History + Account Overview */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <div className={`${cardCls} lg:col-span-8 flex flex-col overflow-hidden min-w-0`}>
              <div className="px-5 py-4 border-b border-[#EBF2FA] flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-[16px] font-extrabold text-[#0A204C]">Order History</h2>
                  <p className="text-xs text-[#5A759E]">Latest 19L bottle and refill orders</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('orders')}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#0066E6] hover:text-[#0044A8] transition-colors whitespace-nowrap cursor-pointer"
                >
                  View All <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {recentOrders.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#5A759E] flex-1 flex flex-col items-center justify-center">
                  <Droplets className="w-8 h-8 text-[#6BB6FF] mb-2" />
                  <p className="font-semibold text-[#0A204C]">No orders placed yet</p>
                  <p className="text-xs mt-1">Create your first order to see history here.</p>
                </div>
              ) : (
                <>
                  {/* Desktop / Tablet Table */}
                  <div className="hidden md:block overflow-x-auto flex-1">
                    <table className="w-full text-sm">
                      <thead className={tableHeadRowCls}>
                        <tr>
                          <th className="px-5 py-3">Order #</th>
                          <th className="px-4 py-3">Customer</th>
                          <th className="px-4 py-3">Quantity</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-5 py-3 text-right">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EEF4FB]">
                        {recentOrders.map((o) => {
                          const totalQty = (o.water_qty || 0) + (o.bottle_qty || 0);
                          return (
                            <tr key={o.id} className={tableRowCls}>
                              <td className="px-5 py-3.5 font-mono text-xs font-semibold text-[#0066E6] whitespace-nowrap">
                                #{o.order_no}
                              </td>
                              <td className="px-4 py-3.5 font-semibold text-[#0D214A] truncate max-w-[180px]">
                                {o.customer_name}
                              </td>
                              <td className="px-4 py-3.5 text-[#3B5680] tabular-nums whitespace-nowrap">
                                {totalQty} {totalQty === 1 ? 'Bottle' : 'Bottles'}
                              </td>
                              <td className="px-4 py-3.5 whitespace-nowrap">
                                <StatusText value={o.status} />
                              </td>
                              <td className="px-5 py-3.5 text-right text-xs text-[#5A759E] whitespace-nowrap">
                                {formatDate(o.order_date)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Stacked Cards */}
                  <div className="md:hidden divide-y divide-[#EEF4FB]">
                    {recentOrders.map((o) => {
                      const totalQty = (o.water_qty || 0) + (o.bottle_qty || 0);
                      return (
                        <div key={o.id} className="p-4 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-bold text-[#0066E6]">#{o.order_no}</span>
                              <span className="text-[11px] text-[#5A759E]">{formatDate(o.order_date)}</span>
                            </div>
                            <div className="text-sm font-bold text-[#0A204C] truncate mt-0.5">{o.customer_name}</div>
                            <div className="text-xs text-[#4A648C] mt-0.5 tabular-nums">
                              {totalQty} {totalQty === 1 ? 'Bottle' : 'Bottles'} · {formatPKR(o.total_amount)}
                            </div>
                          </div>
                          <StatusText value={o.status} />
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            {/* Right: Account Overview Card */}
            <div className={`${cardCls} lg:col-span-4 p-5 sm:p-6 flex flex-col justify-between`}>
              <div>
                <h2 className="text-[16px] font-extrabold text-[#0A204C]">Account Overview</h2>
                <p className="text-xs text-[#5A759E] mt-0.5">Profile readiness & active plant link</p>
              </div>

              <div className="py-5 flex items-center justify-center">
                <CircularProgressRing
                  percentage={s?.profileCompletionPct ?? 0}
                  size={152}
                  strokeWidth={15}
                  color="#00956E"
                  trackColor="#DCEBF8"
                  sublabel="Profile Complete"
                />
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F3F8FE] border border-[#E1ECF8]">
                  <span className="text-[#4A648C] font-medium">Plant</span>
                  <span className="font-bold text-[#0A204C] truncate">{session.plant?.name || 'Connected'}</span>
                </div>
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F3F8FE] border border-[#E1ECF8]">
                  <span className="text-[#4A648C] font-medium">Alerts</span>
                  <span className="font-bold text-[#0066E6] tabular-nums">{s?.unreadNotifications ?? 0} unread</span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('profile')}
                  className={`${btnSecondaryCls} w-full text-xs mt-1`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#059669]" /> Manage Profile
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function UserOrdersView({
  orders,
  loading,
  error,
  search,
  onRefresh,
  onNewOrder,
}: {
  orders: UserDashboardPayload['orderHistory'];
  loading: boolean;
  error: string;
  search: string;
  onRefresh: () => void;
  onNewOrder: () => void;
}) {
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter(
      (o) =>
        o.order_no.toLowerCase().includes(q) ||
        o.customer_name.toLowerCase().includes(q) ||
        o.status.toLowerCase().includes(q),
    );
  }, [orders, search]);

  useEffect(() => {
    setPage(1);
  }, [search]);

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="space-y-5">
      <PageHeader
        title="My Orders"
        subtitle="Review bottle orders, payment status, and order dates."
        actions={
          <>
            <button type="button" onClick={onRefresh} className={btnSecondaryCls}>
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button type="button" onClick={onNewOrder} className={btnPrimaryCls}>
              <PlusCircle className="w-4 h-4" /> Place Order
            </button>
          </>
        }
      />

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 text-sm rounded-2xl p-4">{error}</div>
      )}

      {loading && orders.length === 0 ? (
        <TableSkeleton rows={6} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No orders found"
          description={search ? 'No orders matched your current search term.' : 'Create your first bottle or refill order to get started.'}
          actionLabel="Place New Order"
          onAction={onNewOrder}
        />
      ) : (
        <div className={tableWrapCls}>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead className={tableHeadRowCls}>
                <tr>
                  <th className="px-5 py-3.5">Order #</th>
                  <th className="px-4 py-3.5">Customer</th>
                  <th className="px-4 py-3.5">Channel</th>
                  <th className="px-4 py-3.5 text-right">Refills / New</th>
                  <th className="px-4 py-3.5 text-right">Total</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF4FB]">
                {paginated.map((o) => (
                  <tr key={o.id} className={tableRowCls}>
                    <td className="px-5 py-3.5 font-mono text-xs font-semibold text-[#0066E6] whitespace-nowrap">
                      #{o.order_no}
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-[#0D214A]">{o.customer_name}</td>
                    <td className="px-4 py-3.5 text-xs text-[#4A648C] capitalize">{labelize(o.channel)}</td>
                    <td className="px-4 py-3.5 text-right tabular-nums text-[#3B5680]">
                      {o.water_qty} / {o.bottle_qty}
                    </td>
                    <td className="px-4 py-3.5 text-right font-bold tabular-nums text-[#0A204C]">
                      {formatPKR(o.total_amount)}
                    </td>
                    <td className="px-4 py-3.5"><StatusText value={o.status} /></td>
                    <td className="px-5 py-3.5 text-right text-xs text-[#5A759E] whitespace-nowrap">
                      {formatDate(o.order_date)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="md:hidden divide-y divide-[#EEF4FB]">
            {paginated.map((o) => (
              <div key={o.id} className="p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-xs font-bold text-[#0066E6]">#{o.order_no}</div>
                    <div className="text-sm font-bold text-[#0A204C]">{o.customer_name}</div>
                  </div>
                  <StatusText value={o.status} />
                </div>
                <div className="flex items-center justify-between text-xs text-[#4A648C] tabular-nums">
                  <span>{o.water_qty} refills · {o.bottle_qty} new · {formatDate(o.order_date)}</span>
                  <span className="font-bold text-[#0A204C]">{formatPKR(o.total_amount)}</span>
                </div>
              </div>
            ))}
          </div>

          <TablePagination total={filtered.length} page={page} pageSize={pageSize} onPageChange={setPage} />
        </div>
      )}
    </div>
  );
}

function SupportPanel({ plant }: { plant: any }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="space-y-5"
    >
      <PageHeader
        title="Plant Support"
        subtitle="Reach your filtration plant administrator for order updates, billing, or delivery help."
      />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className={`${cardCls} p-5 flex items-start gap-3.5`}>
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#0084FF] to-[#0052BA] text-white flex items-center justify-center shrink-0">
            <Phone className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#5A759E]">Plant Phone</div>
            {plant?.phone ? (
              <a href={`tel:${plant.phone}`} className="text-sm font-bold text-[#0066E6] hover:underline break-all">
                {plant.phone}
              </a>
            ) : (
              <div className="text-sm font-bold text-[#0A204C]">Not configured</div>
            )}
          </div>
        </div>
        <div className={`${cardCls} p-5 flex items-start gap-3.5`}>
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#10B981] to-[#059669] text-white flex items-center justify-center shrink-0">
            <Mail className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#5A759E]">Plant Email</div>
            {(plant?.admin_email || plant?.email) ? (
              <a href={`mailto:${plant.admin_email || plant.email}`} className="text-sm font-bold text-[#0066E6] hover:underline break-all">
                {plant.admin_email || plant.email}
              </a>
            ) : (
              <div className="text-sm font-bold text-[#0A204C]">Contact office</div>
            )}
          </div>
        </div>
        <div className={`${cardCls} p-5 flex items-start gap-3.5`}>
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#8B5CF6] to-[#6D28D9] text-white flex items-center justify-center shrink-0">
            <MapPin className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#5A759E]">Plant Address</div>
            <div className="text-sm font-bold text-[#0A204C]">{plant?.address || plant?.city || 'Main Water Plant'}</div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
