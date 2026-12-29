import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Boxes,
  CheckCircle2,
  Clock,
  Droplets,
  Eye,
  Navigation,
  Package,
  Plus,
  Printer,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  Truck,
  Users,
  Wallet,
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
import { buildGoogleMapsUrl, downloadSaleInvoicePDF, formatDate, formatNum, formatPKR, labelize } from '../lib/format';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  cardCls,
  chartTooltipProps,
  EmptyState,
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

// ── 1. Plant Dashboard (WaterPro Reference Suite) ────────────────────────────
export function PlantDashboard({
  onNavigate,
  userName = 'Plant Manager',
}: {
  onNavigate: (k: string) => void;
  userName?: string;
}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState<'today' | 'last_7' | 'this_month' | 'last_30'>('this_month');
  const [recentTab, setRecentTab] = useState<'orders' | 'sales'>('orders');

  useEffect(() => {
    setLoading(true);
    apiFetch(`/api/plant/dashboard?range=${range}`)
      .then(setData)
      .finally(() => setLoading(false));
  }, [range]);

  if (loading && !data) return <TableSkeleton rows={6} />;
  if (!data) return null;
  const s = data.stats;
  const orderStatusRows: Array<{ name: string; value: number; color: string }> = data.charts.orderStatus || [];
  const hasOrderData = orderStatusRows.some((r) => r.value > 0);
  const pieData = hasOrderData
    ? orderStatusRows.filter((r) => r.value > 0)
    : [{ name: 'No Orders', value: 1, color: '#DCE8F6' }];

  const firstName = userName.split(' ')[0] || 'Manager';

  return (
    <div className="space-y-5">
      {/* Greeting Header + Period Dropdown matching reference */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
        <div className="min-w-0">
          <h1 className="text-[22px] sm:text-[28px] font-extrabold tracking-tight text-[#0A204C] truncate">
            Welcome, {firstName}!
          </h1>
          <p className="text-[13px] sm:text-sm text-[#4A648C] mt-0.5">
            Here&apos;s your plant performance overview.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <select
            aria-label="Dashboard period"
            value={range}
            onChange={(e) => setRange(e.target.value as any)}
            className="h-10 px-3.5 rounded-xl bg-white border border-[#CFE2F7] text-xs font-bold text-[#0D214A] shadow-[0_2px_8px_-4px_rgba(0,75,165,0.16)] focus:outline-none focus:ring-4 focus:ring-[#0066E6]/12 focus:border-[#0066E6] cursor-pointer"
          >
            <option value="today">Today</option>
            <option value="last_7">Last 7 Days</option>
            <option value="this_month">This Month</option>
            <option value="last_30">Last 30 Days</option>
          </select>
          <button type="button" onClick={() => onNavigate('pos')} className={btnPrimaryCls}>
            <ShoppingCart className="w-4 h-4" /> POS Sale
          </button>
        </div>
      </div>

      {/* Primary 4-Column Reference KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Total Orders"
          value={formatNum(s.totalOrdersRange)}
          hint={`${s.todayOrders} orders today`}
          icon={Package}
          tone="blue"
        />
        <StatCard
          label="Water Dispatched"
          value={`${formatNum(s.waterDispatchedLiters)} L`}
          hint={`${formatNum(s.filledBottles)} filled in stock`}
          icon={Droplets}
          tone="green"
        />
        <StatCard
          label="Pending Orders"
          value={formatNum(s.pendingOrdersRange)}
          hint={`${s.totalRiders} active riders`}
          icon={Clock}
          tone="purple"
        />
        <StatCard
          label="Completed"
          value={formatNum(s.completedOrdersRange)}
          hint={`${s.orderCompletionPct}% completion rate`}
          icon={CheckCircle2}
          tone="amber"
        />
      </div>

      {/* Middle Analytics Row: Production BarChart + Order Status Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className={`lg:col-span-7 xl:col-span-8 ${cardCls} p-5 min-w-0`}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-[15px] font-bold text-[#0A204C]">Production Analytics</h3>
              <p className="text-xs text-[#5A759E]">Daily water dispatched in liters (last 7 days)</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#0066E6] hover:text-[#0044A8] cursor-pointer"
            >
              Inventory <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-[245px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.weeklyProduction} margin={{ top: 6, right: 6, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="wpPlantBarGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0088FF" />
                    <stop offset="100%" stopColor="#0052BA" />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E3EEF9" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#5A759E' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#5A759E' }} axisLine={false} tickLine={false} />
                <Tooltip {...chartTooltipProps} formatter={(val: any) => [`${formatNum(val)} L`, 'Dispatched']} />
                <Bar dataKey="liters" fill="url(#wpPlantBarGrad)" radius={[8, 8, 2, 2]} maxBarSize={36} animationDuration={650} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className={`lg:col-span-5 xl:col-span-4 ${cardCls} p-5 flex flex-col justify-between min-w-0`}>
          <div>
            <h3 className="text-[15px] font-bold text-[#0A204C]">Order Status</h3>
            <p className="text-xs text-[#5A759E]">Breakdown for selected period</p>
          </div>
          <div className="my-3 flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center justify-center gap-4">
            <div className="relative w-[166px] h-[166px] shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={55}
                    outerRadius={76}
                    paddingAngle={hasOrderData ? 3 : 0}
                    stroke="none"
                    animationDuration={650}
                  >
                    {pieData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  {hasOrderData && <Tooltip {...chartTooltipProps} />}
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-[26px] font-extrabold text-[#0A204C] tabular-nums leading-none">
                  {s.orderCompletionPct}%
                </span>
                <span className="text-[10px] font-semibold text-[#5A759E] mt-1">Done</span>
              </div>
            </div>
            <div className="space-y-2.5 w-full max-w-[155px]">
              {orderStatusRows.map((row) => (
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
            <span className="text-[#5A759E]">Empty / Damaged</span>
            <span className="font-bold text-[#0A204C] tabular-nums">
              {formatNum(s.emptyPlantBottles)} empty · {formatNum(s.damagedBottles)} dmg
            </span>
          </div>
        </div>
      </div>

      {/* Recent Orders Table (with Mobile Card View & POS Sales toggle) */}
      <div className={`${cardCls} p-5 min-w-0`}>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-3 flex-wrap">
            <h3 className="text-[15px] font-bold text-[#0A204C]">
              {recentTab === 'orders' ? 'Recent Orders' : 'Recent Counter Sales'}
            </h3>
            <div className={filterBarCls}>
              <button type="button" onClick={() => setRecentTab('orders')} className={filterBtnCls(recentTab === 'orders')}>
                Orders
              </button>
              <button type="button" onClick={() => setRecentTab('sales')} className={filterBtnCls(recentTab === 'sales')}>
                POS Sales
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate(recentTab === 'orders' ? 'deliveries' : 'pos')}
            className="inline-flex items-center gap-1 text-xs font-bold text-[#0066E6] hover:text-[#0044A8] cursor-pointer"
          >
            View All <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {recentTab === 'orders' ? (
          (data.recentOrders || []).length === 0 ? (
            <p className="text-xs text-[#5A759E] py-8 text-center">No delivery orders scheduled yet. Create your first delivery order to track dispatches here.</p>
          ) : (
            <>
              {/* Mobile stacked cards */}
              <div className="space-y-2.5 sm:hidden">
                {data.recentOrders.map((o: any) => (
                  <div key={o.id} className="p-3.5 rounded-xl bg-[#F6FAFF] border border-[#E1ECF8] flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-[#0052BA]">{o.order_no}</span>
                      <StatusText value={o.status} />
                    </div>
                    <div className="text-sm font-bold text-[#0A204C]">{o.customer_name}</div>
                    <div className="flex items-center justify-between text-xs text-[#4A648C] tabular-nums">
                      <span>{o.requested_water_qty} refills · {o.requested_bottle_qty} new</span>
                      <span>{formatDate(o.scheduled_date)}</span>
                    </div>
                  </div>
                ))}
              </div>
              {/* Tablet / Desktop table */}
              <div className="hidden sm:block overflow-x-auto rounded-xl border border-[#E6EFF9]">
                <table className="w-full text-sm">
                  <thead>
                    <tr className={tableHeadRowCls}>
                      <th className="py-2.5 px-4">Order #</th>
                      <th className="py-2.5 px-3">Customer</th>
                      <th className="py-2.5 px-3">Quantity</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-4 text-right">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF3FA]">
                    {data.recentOrders.map((o: any) => (
                      <tr key={o.id} className={tableRowCls}>
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-[#0052BA]">{o.order_no}</td>
                        <td className="py-3 px-3 font-semibold text-[#0A204C]">{o.customer_name}</td>
                        <td className="py-3 px-3 text-xs text-[#3B5680] tabular-nums">
                          {o.requested_water_qty} Bottles{o.requested_bottle_qty > 0 ? ` + ${o.requested_bottle_qty} new` : ''}
                        </td>
                        <td className="py-3 px-3"><StatusText value={o.status} /></td>
                        <td className="py-3 px-4 text-right text-xs text-[#5A759E] tabular-nums whitespace-nowrap">{formatDate(o.scheduled_date)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )
        ) : (
          (data.recentSales || []).length === 0 ? (
            <p className="text-xs text-[#5A759E] py-8 text-center">No sales recorded yet. Use the POS Counter to record your first 19L bottle or refill sale.</p>
          ) : (
            <>
              <div className="space-y-2.5 sm:hidden">
                {data.recentSales.map((r: any) => (
                  <div key={r.id} className="p-3.5 rounded-xl bg-[#F6FAFF] border border-[#E1ECF8] flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-[#0052BA]">{r.invoice_no}</span>
                      <StatusText value={r.payment_status} />
                    </div>
                    <div className="text-sm font-bold text-[#0A204C]">{r.customer_name}</div>
                    <div className="flex items-center justify-between text-xs text-[#4A648C] tabular-nums">
                      <span>{r.water_qty} refills · {r.bottle_qty} new</span>
                      <span className="font-bold text-[#0A204C]">{formatPKR(r.total_amount)}</span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="hidden sm:block overflow-x-auto rounded-xl border border-[#E6EFF9]">
                <table className="w-full text-sm">
                  <thead>
                    <tr className={tableHeadRowCls}>
                      <th className="py-2.5 px-4">Invoice</th>
                      <th className="py-2.5 px-3">Customer</th>
                      <th className="py-2.5 px-3">Qty</th>
                      <th className="py-2.5 px-3 text-right">Total</th>
                      <th className="py-2.5 px-3 text-right">Due</th>
                      <th className="py-2.5 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF3FA]">
                    {data.recentSales.map((r: any) => (
                      <tr key={r.id} className={tableRowCls}>
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-[#0052BA]">{r.invoice_no}</td>
                        <td className="py-3 px-3 font-semibold text-[#0A204C]">{r.customer_name}</td>
                        <td className="py-3 px-3 text-xs text-[#3B5680] tabular-nums">{r.water_qty} refills · {r.bottle_qty} new</td>
                        <td className="py-3 px-3 text-right font-bold tabular-nums text-[#0A204C]">{formatPKR(r.total_amount)}</td>
                        <td className="py-3 px-3 text-right tabular-nums text-rose-600">{Number(r.due_amount) > 0 ? formatPKR(r.due_amount) : '—'}</td>
                        <td className="py-3 px-4"><StatusText value={r.payment_status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )
        )}
      </div>

      {/* Financial & Receivables Strip (preserving every existing Plant metric) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard label="Today's Sales" value={formatPKR(s.todaySales)} hint={`Monthly: ${formatPKR(s.monthlyRevenue)}`} icon={TrendingUp} tone="blue" />
        <StatCard label="Today's Expenses" value={formatPKR(s.todayExpenses)} hint={`Monthly: ${formatPKR(s.monthlyExpenses)}`} icon={TrendingDown} tone="rose" />
        <StatCard label="Today's Net Cashflow" value={formatPKR(s.todayNet)} hint={`Collected: ${formatPKR(s.monthlyCollected)}`} icon={Wallet} tone="green" />
        <StatCard label="Receivables" value={formatPKR(s.outstandingBalances)} hint={`${s.totalCustomers} customers`} icon={Banknote} tone="aqua" />
      </div>

      {/* Daily Sales vs Expenses Trend */}
      <div className={`${cardCls} p-5 min-w-0`}>
        <h3 className="text-[15px] font-bold text-[#0A204C]">Daily Sales vs Expenses (14 Days)</h3>
        <p className="text-xs text-[#5A759E] mb-4">Transaction-backed daily cashflow</p>
        <div className="h-[240px] w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data.charts.dailySeries} margin={{ top: 6, right: 6, left: -12, bottom: 0 }}>
              <defs>
                <linearGradient id="wpPlantSalesGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#007BFF" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#06B6D4" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="wpPlantExpGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#7C3AED" stopOpacity={0.2} />
                  <stop offset="95%" stopColor="#7C3AED" stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#E3EEF9" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#5A759E' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#5A759E' }} axisLine={false} tickLine={false} />
              <Tooltip {...chartTooltipProps} formatter={(val: any) => formatPKR(val)} />
              <Area type="monotone" dataKey="sales" stroke="#0066E6" fill="url(#wpPlantSalesGrad)" strokeWidth={2.5} name="Sales" animationDuration={650} />
              <Area type="monotone" dataKey="expenses" stroke="#7C3AED" fill="url(#wpPlantExpGrad)" strokeWidth={2} name="Expenses" animationDuration={650} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

// ── 2. Customers ─────────────────────────────────────────────────────────────
export function CustomersPage({ search }: { search: string }) {
  const { toast } = useToast();
  const [rows, setRows] = useState<any[]>([]);
  const [riders, setRiders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState<any>(null);
  const [payModal, setPayModal] = useState<any>(null);
  const [payForm, setPayForm] = useState({ amount: 0, method: 'cash', reference_no: '', notes: '' });
  const [form, setForm] = useState({
    id: '', name: '', phone: '', secondary_phone: '', address: '', lat: '', lng: '',
    customer_type: 'home', delivery_preference: 'on_demand', assigned_rider_id: '', owned_bottles: 0, notes: '', status: 'active',
  });

  async function load() {
    setLoading(true);
    try {
      const q = new URLSearchParams();
      if (search) q.set('search', search);
      if (typeFilter) q.set('type', typeFilter);
      const [c, r] = await Promise.all([
        apiFetch<any[]>(`/api/plant/customers?${q}`),
        apiFetch<any[]>('/api/plant/riders').catch(() => []),
      ]);
      setRows(c);
      setRiders(r);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { setPage(1); load(); }, [search, typeFilter]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        lat: form.lat ? Number(form.lat) : null,
        lng: form.lng ? Number(form.lng) : null,
        assigned_rider_id: form.assigned_rider_id || null,
        owned_bottles: Number(form.owned_bottles),
      };
      if (form.id) {
        await apiFetch(`/api/plant/customers/${form.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        toast('Customer updated.', 'success');
      } else {
        await apiFetch('/api/plant/customers', { method: 'POST', body: JSON.stringify(payload) });
        toast('Customer registered.', 'success');
      }
      setOpen(false);
      load();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  }

  async function collectPayment(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch(`/api/plant/customers/${payModal.id}/collect-payment`, {
        method: 'POST',
        body: JSON.stringify({ ...payForm, amount: Number(payForm.amount) }),
      });
      toast('Payment recorded and ledger updated.', 'success');
      setPayModal(null);
      load();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Customers"
        subtitle="Manage home, office, walk-in, and refill customers with separate bottle ownership."
        actions={
          <button
            type="button"
            onClick={() => {
              setForm({ id: '', name: '', phone: '', secondary_phone: '', address: '', lat: '', lng: '', customer_type: 'home', delivery_preference: 'on_demand', assigned_rider_id: '', owned_bottles: 0, notes: '', status: 'active' });
              setOpen(true);
            }}
            className={btnPrimaryCls}
          >
            <Plus className="w-4 h-4" /> Add Customer
          </button>
        }
      />

      <div className={filterBarCls}>
        {[{ k: '', l: 'All' }, { k: 'home', l: 'Home' }, { k: 'office', l: 'Office' }, { k: 'refill', l: 'Refill' }, { k: 'walk_in', l: 'Walk-in' }].map((t) => (
          <button key={t.k} type="button" onClick={() => setTypeFilter(t.k)} className={filterBtnCls(typeFilter === t.k)}>
            {t.l}
          </button>
        ))}
      </div>

      {loading ? <TableSkeleton /> : rows.length === 0 ? (
        <EmptyState icon={Users} title="No customers registered" description="Add home delivery, office, or refill customers to track bottle ownership and outstanding balances." actionLabel="Add First Customer" onAction={() => setOpen(true)} />
      ) : (
        <div className={tableWrapCls}>
          <table className="w-full text-sm">
            <thead>
              <tr className={tableHeadRowCls}>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Assigned Rider</th>
                <th className="py-3 px-4 text-right">Owned Bottles</th>
                <th className="py-3 px-4 text-right">Total Paid</th>
                <th className="py-3 px-4 text-right">Outstanding</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.slice((page - 1) * 10, page * 10).map((c) => {
                const maps = buildGoogleMapsUrl(c.address, c.lat, c.lng);
                return (
                  <tr key={c.id} className={tableRowCls}>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#172033]">{c.name}</div>
                      <div className="text-xs text-slate-500">{c.phone} {c.address ? `· ${c.address}` : ''}</div>
                    </td>
                    <td className="py-3 px-4 text-xs">{labelize(c.customer_type)}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">{c.rider_name || 'Unassigned'}</td>
                    <td className="py-3 px-4 text-right tabular-nums font-medium">{c.owned_bottles}</td>
                    <td className="py-3 px-4 text-right tabular-nums text-[#16A34A] font-medium">{formatPKR(c.total_payments)}</td>
                    <td className="py-3 px-4 text-right tabular-nums font-semibold text-rose-600">{Number(c.outstanding_balance) > 0 ? formatPKR(c.outstanding_balance) : '—'}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                      {maps && <a href={maps} target="_blank" rel="noreferrer" className="inline-flex p-1.5 text-slate-500 hover:text-[#2563EB] hover:bg-blue-50 rounded-lg transition-all" title="Open Google Maps"><Navigation className="w-4 h-4" /></a>}
                      <button type="button" onClick={async () => setProfile(await apiFetch(`/api/plant/customers/${c.id}/profile`))} className="inline-flex p-1.5 text-slate-500 hover:text-[#2563EB] hover:bg-blue-50 rounded-lg active:scale-95 transition-all cursor-pointer" title="Customer Ledger"><Eye className="w-4 h-4" /></button>
                      {Number(c.outstanding_balance) > 0 && (
                        <button type="button" onClick={() => { setPayModal(c); setPayForm({ amount: c.outstanding_balance, method: 'cash', reference_no: '', notes: '' }); }} className="px-2 py-1 text-xs font-semibold text-[#16A34A] hover:bg-emerald-50 active:scale-95 rounded-lg transition-all cursor-pointer">Collect</button>
                      )}
                      <button type="button" onClick={() => { setForm({ ...c, lat: c.lat ?? '', lng: c.lng ?? '', assigned_rider_id: c.assigned_rider_id || '' }); setOpen(true); }} className="px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 active:scale-95 rounded-lg transition-all cursor-pointer">Edit</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <TablePagination total={rows.length} page={page} pageSize={10} onPageChange={setPage} />
        </div>
      )}

      <Modal open={open} title={form.id ? 'Edit Customer' : 'Add Customer'} onClose={() => setOpen(false)} maxWidth="max-w-2xl">
        <form onSubmit={save} className="space-y-3.5">
          <div className="grid sm:grid-cols-2 gap-3">
            <div><label className={labelCls}>Customer Name</label><input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></div>
            <div><label className={labelCls}>Phone Number</label><input className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required /></div>
            <div><label className={labelCls}>Secondary Phone</label><input className={inputCls} value={form.secondary_phone} onChange={(e) => setForm({ ...form, secondary_phone: e.target.value })} /></div>
            <div>
              <label className={labelCls}>Customer Type</label>
              <select className={inputCls} value={form.customer_type} onChange={(e) => setForm({ ...form, customer_type: e.target.value })}>
                <option value="home">Home Delivery</option>
                <option value="office">Office Delivery</option>
                <option value="refill">Refill Customer</option>
                <option value="walk_in">Walk-in Customer</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Assigned Rider</label>
              <select className={inputCls} value={form.assigned_rider_id} onChange={(e) => setForm({ ...form, assigned_rider_id: e.target.value })}>
                <option value="">Unassigned</option>
                {riders.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </div>
            <div><label className={labelCls}>Existing Customer-Owned Bottles</label><input type="number" min={0} className={inputCls} value={form.owned_bottles} onChange={(e) => setForm({ ...form, owned_bottles: Number(e.target.value) })} /></div>
          </div>
          <div><label className={labelCls}>Delivery Address</label><input className={inputCls} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div><label className={labelCls}>Latitude (optional for Maps pin)</label><input className={inputCls} placeholder="31.5204" value={form.lat} onChange={(e) => setForm({ ...form, lat: e.target.value })} /></div>
            <div><label className={labelCls}>Longitude (optional for Maps pin)</label><input className={inputCls} placeholder="74.3587" value={form.lng} onChange={(e) => setForm({ ...form, lng: e.target.value })} /></div>
          </div>
          <div><label className={labelCls}>Notes</label><input className={inputCls} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Save Customer</button></div>
        </form>
      </Modal>

      <Modal open={!!profile} title={profile?.customer?.name || 'Customer Ledger'} subtitle={`${profile?.customer?.phone || ''} · Owns ${profile?.customer?.owned_bottles || 0} bottles`} onClose={() => setProfile(null)} maxWidth="max-w-3xl">
        {profile && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="bg-slate-50 rounded-xl p-3"><div className="text-xs text-slate-500">Water Bought</div><div className="text-lg font-bold tabular-nums">{profile.customer.total_water_purchased}</div></div>
              <div className="bg-slate-50 rounded-xl p-3"><div className="text-xs text-slate-500">Bottles Owned</div><div className="text-lg font-bold tabular-nums">{profile.customer.owned_bottles}</div></div>
              <div className="bg-slate-50 rounded-xl p-3"><div className="text-xs text-slate-500">Total Paid</div><div className="text-base font-bold text-[#16A34A] tabular-nums">{formatPKR(profile.customer.total_payments)}</div></div>
              <div className="bg-slate-50 rounded-xl p-3"><div className="text-xs text-slate-500">Balance Due</div><div className="text-base font-bold text-rose-600 tabular-nums">{formatPKR(profile.customer.outstanding_balance)}</div></div>
            </div>
            <div>
              <h4 className="text-xs font-semibold text-slate-500 mb-2">Purchase History</h4>
              <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto text-xs">
                {profile.sales.length === 0 ? <p className="text-slate-400 py-4">No purchases yet.</p> : profile.sales.map((s: any) => (
                  <div key={s.id} className="py-2 flex items-center justify-between">
                    <span><span className="font-mono">{s.invoice_no}</span> · {s.water_qty} refills · {s.bottle_qty} new</span>
                    <span className="font-semibold tabular-nums">{formatPKR(s.total_amount)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!payModal} title={`Collect Balance · ${payModal?.name || ''}`} onClose={() => setPayModal(null)} maxWidth="max-w-md">
        <form onSubmit={collectPayment} className="space-y-3.5">
          <div><label className={labelCls}>Amount (PKR)</label><input type="number" min={1} className={inputCls} value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: Number(e.target.value) })} required /></div>
          <div>
            <label className={labelCls}>Payment Method</label>
            <select className={inputCls} value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}>
              <option value="cash">Cash</option><option value="bank_transfer">Bank Transfer</option><option value="jazzcash">JazzCash</option><option value="easypaisa">Easypaisa</option>
            </select>
          </div>
          <div><label className={labelCls}>Reference #</label><input className={inputCls} value={payForm.reference_no} onChange={(e) => setPayForm({ ...payForm, reference_no: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setPayModal(null)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Record Payment</button></div>
        </form>
      </Modal>
    </div>
  );
}

// ── 3. POS Counter & Water Sales ─────────────────────────────────────────────
export function POSPage({ plant }: { plant: any }) {
  const { toast } = useToast();
  const [customers, setCustomers] = useState<any[]>([]);
  const [recentSales, setRecentSales] = useState<any[]>([]);
  const [customerId, setCustomerId] = useState('');
  const [walkInName, setWalkInName] = useState('');
  const [walkInPhone, setWalkInPhone] = useState('');
  const [bottleMode, setBottleMode] = useState<'customer_owned_refill' | 'new_bottle_only' | 'new_bottle_with_water'>('customer_owned_refill');
  const [waterQty, setWaterQty] = useState(1);
  const [bottleQty, setBottleQty] = useState(1);
  const [deliveryCharge, setDeliveryCharge] = useState(0);
  const [discount, setDiscount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'bank_transfer' | 'jazzcash' | 'easypaisa' | 'credit'>('cash');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const waterPrice = Number(plant?.water_price || 50);
  const bottlePrice = Number(plant?.bottle_price || 1000);
  const effectiveWaterQty = bottleMode === 'new_bottle_only' ? 0 : Math.max(0, Number(waterQty));
  const effectiveBottleQty = bottleMode === 'customer_owned_refill' ? 0 : Math.max(0, Number(bottleQty));
  const waterAmt = effectiveWaterQty * waterPrice;
  const bottleAmt = effectiveBottleQty * bottlePrice;
  const total = Math.max(0, waterAmt + bottleAmt + Number(deliveryCharge || 0) - Number(discount || 0));

  async function load() {
    const [c, s] = await Promise.all([
      apiFetch<any[]>('/api/plant/customers').catch(() => []),
      apiFetch<any[]>('/api/plant/sales?range=last_7'),
    ]);
    setCustomers(c);
    setRecentSales(s);
  }
  useEffect(() => { load(); }, []);

  async function completeSale(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ sale: any; items: any[] }>('/api/plant/sales', {
        method: 'POST',
        body: JSON.stringify({
          customer_id: customerId || null,
          walk_in_name: !customerId ? (walkInName || 'Walk-in Customer') : undefined,
          walk_in_phone: !customerId && walkInPhone ? walkInPhone : undefined,
          bottle_mode: bottleMode,
          water_qty: effectiveWaterQty,
          bottle_qty: effectiveBottleQty,
          delivery_charge: Number(deliveryCharge || 0),
          discount_amount: Number(discount || 0),
          payment_method: paymentMethod,
          paid_amount: paymentMethod === 'credit' ? 0 : total,
          notes,
        }),
      });
      toast(`Invoice ${res.sale.invoice_no} recorded.`, 'success');
      downloadSaleInvoicePDF(res.sale, res.items, plant);
      setWaterQty(1);
      setBottleQty(1);
      setDiscount(0);
      setDeliveryCharge(0);
      setNotes('');
      load();
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function printInvoice(id: string) {
    const res = await apiFetch<{ sale: any; items: any[]; plant: any }>(`/api/plant/sales/${id}`);
    downloadSaleInvoicePDF(res.sale, res.items, res.plant);
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Point of Sale (POS)" subtitle="Separate billing for 19L water refills vs. new bottle ownership transfers." />
      <div className="grid lg:grid-cols-12 gap-6">
        <form onSubmit={completeSale} className={`lg:col-span-7 ${cardCls} p-6 space-y-4`}>
          <div>
            <label className={labelCls}>Bottle Ownership Mode</label>
            <div className="grid sm:grid-cols-3 gap-2.5">
              {[
                { k: 'customer_owned_refill', l: 'Refill Only', sub: `${formatPKR(waterPrice)} / bottle` },
                { k: 'new_bottle_only', l: 'New Bottle Only', sub: `${formatPKR(bottlePrice)} / bottle` },
                { k: 'new_bottle_with_water', l: 'New Bottle + Water', sub: `${formatPKR(bottlePrice + waterPrice)} / set` },
              ].map((m) => (
                <button
                  key={m.k}
                  type="button"
                  onClick={() => setBottleMode(m.k as any)}
                  className={`p-3 rounded-xl border text-left transition-all duration-150 hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer ${
                    bottleMode === m.k
                      ? 'border-[#2563EB] bg-gradient-to-br from-blue-50 to-cyan-50/70 shadow-[0_6px_16px_-6px_rgba(37,99,235,0.28)]'
                      : 'border-slate-200 hover:border-blue-200 hover:bg-slate-50/80'
                  }`}
                >
                  <div className="text-xs font-bold text-[#172033]">{m.l}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">{m.sub}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3.5">
            <div>
              <label className={labelCls}>Existing Customer (optional)</label>
              <select className={inputCls} value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                <option value="">Walk-in Customer</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.owned_bottles} owned)</option>)}
              </select>
            </div>
            {!customerId && (
              <div>
                <label className={labelCls}>Walk-in Name</label>
                <input className={inputCls} placeholder="Walk-in Customer" value={walkInName} onChange={(e) => setWalkInName(e.target.value)} />
              </div>
            )}
          </div>
          {!customerId && (
            <div><label className={labelCls}>Walk-in Phone (saves customer record if provided)</label><input className={inputCls} placeholder="0300-0000000" value={walkInPhone} onChange={(e) => setWalkInPhone(e.target.value)} /></div>
          )}

          <div className="grid sm:grid-cols-2 gap-3.5">
            {bottleMode !== 'new_bottle_only' && (
              <div><label className={labelCls}>Water Refill Quantity</label><input type="number" min={1} className={inputCls} value={waterQty} onChange={(e) => setWaterQty(Number(e.target.value))} /></div>
            )}
            {bottleMode !== 'customer_owned_refill' && (
              <div><label className={labelCls}>New Bottle Quantity</label><input type="number" min={1} className={inputCls} value={bottleQty} onChange={(e) => setBottleQty(Number(e.target.value))} /></div>
            )}
            <div><label className={labelCls}>Delivery Charges (PKR)</label><input type="number" min={0} className={inputCls} value={deliveryCharge} onChange={(e) => setDeliveryCharge(Number(e.target.value))} /></div>
            <div><label className={labelCls}>Discount (PKR)</label><input type="number" min={0} className={inputCls} value={discount} onChange={(e) => setDiscount(Number(e.target.value))} /></div>
          </div>

          <div>
            <label className={labelCls}>Payment Method</label>
            <div className="flex flex-wrap gap-1.5">
              {[
                { k: 'cash', l: 'Cash' },
                { k: 'bank_transfer', l: 'Bank Transfer' },
                { k: 'jazzcash', l: 'JazzCash' },
                { k: 'easypaisa', l: 'Easypaisa' },
                { k: 'credit', l: 'Credit / Due' },
              ].map((pm) => (
                <button
                  key={pm.k}
                  type="button"
                  onClick={() => setPaymentMethod(pm.k as any)}
                  className={`px-3 py-2 text-xs font-semibold rounded-xl border transition-all duration-150 active:scale-[0.97] cursor-pointer ${
                    paymentMethod === pm.k
                      ? 'border-[#2563EB] bg-gradient-to-r from-[#2563EB] to-[#06B6D4] text-white shadow-[0_6px_14px_-6px_rgba(37,99,235,0.5)]'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-blue-200 hover:text-[#2563EB]'
                  }`}
                >
                  {pm.l}
                </button>
              ))}
            </div>
          </div>

          <div><label className={labelCls}>Notes</label><input className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>

          <button type="submit" disabled={saving} className={`${btnPrimaryCls} w-full py-3`}>
            <Printer className="w-4 h-4" />
            {saving ? 'Processing Sale...' : `Complete Sale & Download Invoice (${formatPKR(total)})`}
          </button>
        </form>

        <div className="lg:col-span-5 space-y-5">
          <div className={`${cardCls} overflow-hidden`}>
            <div className="h-[2.5px] bg-gradient-to-r from-[#2563EB] via-[#06B6D4] to-[#7C3AED]" />
            <div className="p-6">
              <h3 className="text-sm font-bold text-[#172033] mb-4">Order Summary</h3>
              <div className="space-y-2.5 text-sm">
                <div className="flex justify-between"><span className="text-slate-600">Water Filling ({effectiveWaterQty} × {formatPKR(waterPrice)})</span><span className="tabular-nums font-medium">{formatPKR(waterAmt)}</span></div>
                <div className="flex justify-between"><span className="text-slate-600">New 19L Bottles ({effectiveBottleQty} × {formatPKR(bottlePrice)})</span><span className="tabular-nums font-medium">{formatPKR(bottleAmt)}</span></div>
                <div className="flex justify-between"><span className="text-slate-600">Delivery Charge</span><span className="tabular-nums font-medium">{formatPKR(deliveryCharge)}</span></div>
                {Number(discount) > 0 && <div className="flex justify-between text-[#16A34A]"><span>Discount</span><span className="tabular-nums">−{formatPKR(discount)}</span></div>}
                <div className="flex justify-between pt-3 border-t border-slate-200 text-lg font-bold"><span>Total Payable</span><span className="tabular-nums bg-gradient-to-r from-[#2563EB] to-[#06B6D4] bg-clip-text text-transparent">{formatPKR(total)}</span></div>
              </div>
            </div>
          </div>

          <div className={`${cardCls} p-5`}>
            <h3 className="text-sm font-bold text-[#172033] mb-3">Recent Sales (7 Days)</h3>
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto text-xs">
              {recentSales.length === 0 ? <p className="text-slate-400 py-4 text-center">No sales yet.</p> : recentSales.map((s) => (
                <div key={s.id} className="py-2.5 px-2 -mx-2 rounded-lg flex items-center justify-between gap-2 transition-colors hover:bg-blue-50/45">
                  <div>
                    <div className="font-semibold text-[#172033]">{s.customer_name}</div>
                    <div className="text-slate-500 font-mono">{s.invoice_no} · {formatPKR(s.total_amount)}</div>
                  </div>
                  <button type="button" onClick={() => printInvoice(s.id)} className="px-2.5 py-1 text-[#2563EB] hover:bg-blue-50 active:scale-95 rounded-lg font-semibold transition-all cursor-pointer">PDF</button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── 4. Deliveries ────────────────────────────────────────────────────────────
export function DeliveriesPage() {
  const { toast } = useToast();
  const [rows, setRows] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [riders, setRiders] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [form, setForm] = useState({ customer_id: '', rider_id: '', schedule_type: 'one_time', scheduled_date: new Date().toISOString().slice(0, 10), requested_water_qty: 2, requested_bottle_qty: 0, notes: '' });

  async function load() {
    const [d, c, r] = await Promise.all([
      apiFetch<any[]>(`/api/plant/deliveries${statusFilter ? `?status=${statusFilter}` : ''}`),
      apiFetch<any[]>('/api/plant/customers').catch(() => []),
      apiFetch<any[]>('/api/plant/riders').catch(() => []),
    ]);
    setRows(d);
    setCustomers(c);
    setRiders(r);
    if (!form.customer_id && c[0]) setForm((f) => ({ ...f, customer_id: c[0].id }));
  }
  useEffect(() => { load(); }, [statusFilter]);

  async function createOrder(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/plant/deliveries', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          rider_id: form.rider_id || null,
          requested_water_qty: Number(form.requested_water_qty),
          requested_bottle_qty: Number(form.requested_bottle_qty),
        }),
      });
      toast('Delivery order scheduled.', 'success');
      setOpen(false);
      load();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  }

  async function quickStatus(order: any, status: string) {
    try {
      await apiFetch(`/api/plant/deliveries/${order.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          collected_amount: status === 'delivered' ? order.total_amount : undefined,
          returned_empty_qty: status === 'delivered' ? order.requested_water_qty : undefined,
        }),
      });
      toast(`Order ${labelize(status)}.`, 'success');
      load();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Delivery Management" subtitle="Schedule one-time or recurring deliveries and assign riders." actions={<button type="button" onClick={() => setOpen(true)} className={btnPrimaryCls}><Plus className="w-4 h-4" /> New Order</button>} />
      <div className={filterBarCls}>
        {['', 'pending', 'assigned', 'out_for_delivery', 'delivered', 'cancelled'].map((s) => (
          <button key={s} type="button" onClick={() => setStatusFilter(s)} className={filterBtnCls(statusFilter === s)}>
            {s ? labelize(s) : 'All Orders'}
          </button>
        ))}
      </div>

      {rows.length === 0 ? <EmptyState icon={Truck} title="No delivery orders" description="Create delivery orders and dispatch them to your riders." actionLabel="Create First Order" onAction={() => setOpen(true)} /> : (
        <div className={tableWrapCls}>
          <table className="w-full text-sm">
            <thead>
              <tr className={tableHeadRowCls}>
                <th className="py-3 px-4">Order</th><th className="py-3 px-4">Customer</th><th className="py-3 px-4">Rider</th><th className="py-3 px-4">Date & Type</th><th className="py-3 px-4">Qty</th><th className="py-3 px-4 text-right">Total</th><th className="py-3 px-4">Status</th><th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((d) => {
                const maps = buildGoogleMapsUrl(d.customer_address, d.lat, d.lng);
                return (
                  <tr key={d.id} className={tableRowCls}>
                    <td className="py-3 px-4 font-mono text-xs">{d.order_no}</td>
                    <td className="py-3 px-4"><div className="font-semibold text-[#172033]">{d.customer_name}</div><div className="text-xs text-slate-500">{d.customer_address || d.customer_phone}</div></td>
                    <td className="py-3 px-4 text-xs">{d.rider_name || 'Unassigned'}</td>
                    <td className="py-3 px-4 text-xs tabular-nums">{formatDate(d.scheduled_date)} · {labelize(d.schedule_type)}</td>
                    <td className="py-3 px-4 text-xs tabular-nums">{d.requested_water_qty}W / {d.requested_bottle_qty}B</td>
                    <td className="py-3 px-4 text-right tabular-nums font-semibold">{formatPKR(d.total_amount)}</td>
                    <td className="py-3 px-4"><StatusText value={d.status} /></td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                      {maps && <a href={maps} target="_blank" rel="noreferrer" className="inline-flex p-1.5 text-slate-500 hover:text-[#2563EB] hover:bg-blue-50 rounded-lg transition-all"><Navigation className="w-3.5 h-3.5" /></a>}
                      {['pending', 'assigned', 'out_for_delivery'].includes(d.status) && (
                        <>
                          <button type="button" onClick={() => quickStatus(d, 'delivered')} className="px-2 py-1 text-xs font-semibold text-[#16A34A] hover:bg-emerald-50 active:scale-95 rounded-lg transition-all cursor-pointer">Deliver</button>
                          <button type="button" onClick={() => quickStatus(d, 'cancelled')} className="px-2 py-1 text-xs text-rose-600 hover:bg-rose-50 active:scale-95 rounded-lg transition-all cursor-pointer">Cancel</button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={open} title="Schedule Delivery Order" onClose={() => setOpen(false)}>
        <form onSubmit={createOrder} className="space-y-3.5">
          <div><label className={labelCls}>Customer</label><select className={inputCls} value={form.customer_id} onChange={(e) => setForm({ ...form, customer_id: e.target.value })} required>{customers.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.phone})</option>)}</select></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls}>Assign Rider</label><select className={inputCls} value={form.rider_id} onChange={(e) => setForm({ ...form, rider_id: e.target.value })}><option value="">Leave Unassigned</option>{riders.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
            <div><label className={labelCls}>Schedule</label><select className={inputCls} value={form.schedule_type} onChange={(e) => setForm({ ...form, schedule_type: e.target.value })}><option value="one_time">One-Time</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="custom">Custom</option></select></div>
            <div><label className={labelCls}>Date</label><input type="date" className={inputCls} value={form.scheduled_date} onChange={(e) => setForm({ ...form, scheduled_date: e.target.value })} /></div>
            <div><label className={labelCls}>Water Refills Qty</label><input type="number" min={0} className={inputCls} value={form.requested_water_qty} onChange={(e) => setForm({ ...form, requested_water_qty: Number(e.target.value) })} /></div>
            <div><label className={labelCls}>New Bottles Qty</label><input type="number" min={0} className={inputCls} value={form.requested_bottle_qty} onChange={(e) => setForm({ ...form, requested_bottle_qty: Number(e.target.value) })} /></div>
          </div>
          <div><label className={labelCls}>Delivery Notes</label><input className={inputCls} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Create Order</button></div>
        </form>
      </Modal>
    </div>
  );
}

// ── 5. Riders & Reconciliation ───────────────────────────────────────────────
export function RidersPage() {
  const { toast } = useToast();
  const [riders, setRiders] = useState<any[]>([]);
  const [recons, setRecons] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [reconOpen, setReconOpen] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', address: '', cnic: '', salary: 0, area: '', login_email: '', login_password: '' });
  const [rForm, setRForm] = useState({ rider_id: '', issued_filled: 50, delivered_qty: 45, returned_empty: 40, cash_expected: 0, cash_collected: 0, notes: '' });

  async function load() {
    const [r, rc] = await Promise.all([apiFetch<any[]>('/api/plant/riders'), apiFetch<any[]>('/api/plant/reconciliations')]);
    setRiders(r);
    setRecons(rc);
    if (!rForm.rider_id && r[0]) setRForm((f) => ({ ...f, rider_id: r[0].id }));
  }
  useEffect(() => { load(); }, []);

  async function saveRider(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/plant/riders', { method: 'POST', body: JSON.stringify({ ...form, salary: Number(form.salary) }) });
      toast('Rider added.', 'success');
      setOpen(false);
      setForm({ name: '', phone: '', address: '', cnic: '', salary: 0, area: '', login_email: '', login_password: '' });
      load();
    } catch (err: any) { toast(err.message, 'error'); }
  }

  async function saveRecon(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<{ remainingFilled: number; withCustomers: number }>('/api/plant/reconciliations', {
        method: 'POST',
        body: JSON.stringify({
          rider_id: rForm.rider_id,
          issued_filled: Number(rForm.issued_filled),
          delivered_qty: Number(rForm.delivered_qty),
          returned_empty: Number(rForm.returned_empty),
          cash_expected: Number(rForm.cash_expected),
          cash_collected: Number(rForm.cash_collected),
          notes: rForm.notes,
        }),
      });
      toast(`Reconciled: ${res.remainingFilled} filled left, ${res.withCustomers} with customers.`, 'success');
      setReconOpen(false);
      load();
    } catch (err: any) { toast(err.message, 'error'); }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Riders & Bottle Reconciliation"
        subtitle="Manage delivery riders, optional mobile logins, and daily bottle/cash reconciliation."
        actions={
          <>
            <button type="button" onClick={() => setReconOpen(true)} className={btnSecondaryCls}>Reconcile Stock</button>
            <button type="button" onClick={() => setOpen(true)} className={btnPrimaryCls}><Plus className="w-4 h-4" /> Add Rider</button>
          </>
        }
      />
      {riders.length === 0 ? <EmptyState icon={Truck} title="No riders added" description="Add riders to assign deliveries and reconcile issued/returned bottles." actionLabel="Add First Rider" onAction={() => setOpen(true)} /> : (
        <div className={tableWrapCls}>
          <table className="w-full text-sm">
            <thead>
              <tr className={tableHeadRowCls}>
                <th className="py-3 px-4">Rider</th><th className="py-3 px-4">Area</th><th className="py-3 px-4 text-right">Salary</th><th className="py-3 px-4 text-right">Today Pending</th><th className="py-3 px-4 text-right">Cash Today</th><th className="py-3 px-4">Mobile Login</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {riders.map((r) => (
                <tr key={r.id} className={tableRowCls}>
                  <td className="py-3 px-4"><div className="font-semibold text-[#172033]">{r.name}</div><div className="text-xs text-slate-500">{r.phone}</div></td>
                  <td className="py-3 px-4 text-xs">{r.area || '—'}</td>
                  <td className="py-3 px-4 text-right tabular-nums">{formatPKR(r.salary)}</td>
                  <td className="py-3 px-4 text-right tabular-nums">{r.pending_today || 0}</td>
                  <td className="py-3 px-4 text-right tabular-nums font-semibold text-[#16A34A]">{formatPKR(r.cash_today)}</td>
                  <td className="py-3 px-4 text-xs text-slate-500">{r.login_email || 'None'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {recons.length > 0 && (
        <div className={tableWrapCls}>
          <div className="px-4 py-3 border-b border-slate-100 text-sm font-bold text-[#172033]">Reconciliation History</div>
          <table className="w-full text-xs">
            <thead>
              <tr className={tableHeadRowCls}>
                <th className="py-2.5 px-4">Date</th><th className="py-2.5 px-4">Rider</th><th className="py-2.5 px-4 text-right">Issued</th><th className="py-2.5 px-4 text-right">Delivered</th><th className="py-2.5 px-4 text-right">Returned</th><th className="py-2.5 px-4 text-right">Remaining</th><th className="py-2.5 px-4 text-right">W/ Customers</th><th className="py-2.5 px-4 text-right">Cash Due</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recons.map((rc) => (
                <tr key={rc.id} className={tableRowCls}>
                  <td className="py-2.5 px-4 tabular-nums">{formatDate(rc.recon_date)}</td>
                  <td className="py-2.5 px-4 font-medium">{rc.rider_name}</td>
                  <td className="py-2.5 px-4 text-right tabular-nums">{rc.issued_filled}</td>
                  <td className="py-2.5 px-4 text-right tabular-nums">{rc.delivered_qty}</td>
                  <td className="py-2.5 px-4 text-right tabular-nums">{rc.returned_empty}</td>
                  <td className="py-2.5 px-4 text-right tabular-nums">{rc.remaining_filled}</td>
                  <td className="py-2.5 px-4 text-right tabular-nums font-semibold text-[#2563EB]">{rc.with_customers}</td>
                  <td className="py-2.5 px-4 text-right tabular-nums text-rose-600">{formatPKR(rc.cash_outstanding)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={open} title="Add Delivery Rider" onClose={() => setOpen(false)}>
        <form onSubmit={saveRider} className="space-y-3.5">
          <div className="grid sm:grid-cols-2 gap-3">
            <div><label className={labelCls}>Name</label><input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></div>
            <div><label className={labelCls}>Phone</label><input className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required /></div>
            <div><label className={labelCls}>Area</label><input className={inputCls} value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} /></div>
            <div><label className={labelCls}>Salary (PKR)</label><input type="number" min={0} className={inputCls} value={form.salary} onChange={(e) => setForm({ ...form, salary: Number(e.target.value) })} /></div>
            <div><label className={labelCls}>CNIC (optional)</label><input className={inputCls} value={form.cnic} onChange={(e) => setForm({ ...form, cnic: e.target.value })} /></div>
            <div><label className={labelCls}>Address</label><input className={inputCls} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
          </div>
          <div className="border-t border-slate-100 pt-3 grid sm:grid-cols-2 gap-3">
            <div><label className={labelCls}>Mobile Portal Email (optional)</label><input type="email" className={inputCls} value={form.login_email} onChange={(e) => setForm({ ...form, login_email: e.target.value })} /></div>
            <div><label className={labelCls}>Mobile Password (min 8 chars)</label><input type="password" minLength={8} className={inputCls} value={form.login_password} onChange={(e) => setForm({ ...form, login_password: e.target.value })} /></div>
          </div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Save Rider</button></div>
        </form>
      </Modal>

      <Modal open={reconOpen} title="Daily Rider Stock Reconciliation" onClose={() => setReconOpen(false)}>
        <form onSubmit={saveRecon} className="space-y-3.5">
          <div><label className={labelCls}>Rider</label><select className={inputCls} value={rForm.rider_id} onChange={(e) => setRForm({ ...rForm, rider_id: e.target.value })} required>{riders.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
          <div className="grid grid-cols-3 gap-2.5">
            <div><label className={labelCls}>Issued Filled</label><input type="number" min={0} className={inputCls} value={rForm.issued_filled} onChange={(e) => setRForm({ ...rForm, issued_filled: Number(e.target.value) })} /></div>
            <div><label className={labelCls}>Delivered</label><input type="number" min={0} className={inputCls} value={rForm.delivered_qty} onChange={(e) => setRForm({ ...rForm, delivered_qty: Number(e.target.value) })} /></div>
            <div><label className={labelCls}>Returned Empty</label><input type="number" min={0} className={inputCls} value={rForm.returned_empty} onChange={(e) => setRForm({ ...rForm, returned_empty: Number(e.target.value) })} /></div>
          </div>
          <div className="bg-slate-50 rounded-xl p-3 text-xs text-slate-600 tabular-nums">
            Remaining Filled: <strong>{Math.max(0, rForm.issued_filled - rForm.delivered_qty)}</strong> · With Customers: <strong>{Math.max(0, rForm.delivered_qty - rForm.returned_empty)}</strong>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls}>Cash Expected (PKR)</label><input type="number" min={0} className={inputCls} value={rForm.cash_expected} onChange={(e) => setRForm({ ...rForm, cash_expected: Number(e.target.value) })} /></div>
            <div><label className={labelCls}>Cash Collected (PKR)</label><input type="number" min={0} className={inputCls} value={rForm.cash_collected} onChange={(e) => setRForm({ ...rForm, cash_collected: Number(e.target.value) })} /></div>
          </div>
          <div><label className={labelCls}>Notes</label><input className={inputCls} value={rForm.notes} onChange={(e) => setRForm({ ...rForm, notes: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setReconOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Save Reconciliation</button></div>
        </form>
      </Modal>
    </div>
  );
}

// ── 6. Bottle Inventory ──────────────────────────────────────────────────────
export function InventoryPage() {
  const { toast } = useToast();
  const [data, setData] = useState<any>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ tx_type: 'fill_batch', quantity: 20, notes: '' });

  async function load() { setData(await apiFetch('/api/plant/inventory')); }
  useEffect(() => { load(); }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/plant/inventory/action', { method: 'POST', body: JSON.stringify({ ...form, quantity: Number(form.quantity) }) });
      toast('Inventory updated.', 'success');
      setOpen(false);
      load();
    } catch (err: any) { toast(err.message, 'error'); }
  }

  if (!data) return <TableSkeleton rows={5} />;
  const inv = data.inventory || {};

  return (
    <div className="space-y-6">
      <PageHeader title="Bottle Inventory" subtitle="Customer-owned bottles are strictly separated from plant-owned stock." actions={<button type="button" onClick={() => setOpen(true)} className={btnPrimaryCls}><Plus className="w-4 h-4" /> Record Stock Action</button>} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="New Plant-Owned Stock" value={formatNum(inv.new_bottle_stock)} hint={`Total sold: ${formatNum(inv.sold_bottles)}`} icon={Package} tone="blue" />
        <StatCard label="Filled Ready Bottles" value={formatNum(inv.filled_bottles)} hint="Ready for counter/delivery" icon={Droplets} tone="aqua" />
        <StatCard label="Empty Plant Bottles" value={formatNum(inv.empty_plant_bottles)} hint={`Opening: ${formatNum(inv.opening_stock)}`} icon={Boxes} tone="purple" />
        <StatCard label="Customer-Owned (Separate)" value={formatNum(data.customerOwnedBottles)} hint={`Damaged: ${inv.damaged_bottles} · Missing: ${inv.missing_bottles}`} icon={Users} tone="green" />
      </div>

      <div className={tableWrapCls}>
        <div className="px-4 py-3 border-b border-slate-100 text-sm font-bold text-[#172033]">Bottle Movement Ledger</div>
        <table className="w-full text-sm">
          <thead>
            <tr className={tableHeadRowCls}>
              <th className="py-2.5 px-4">Date</th><th className="py-2.5 px-4">Movement</th><th className="py-2.5 px-4">Direction</th><th className="py-2.5 px-4 text-right">Qty</th><th className="py-2.5 px-4">Notes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.transactions.length === 0 ? (
              <tr><td colSpan={5} className="py-8 text-center text-xs text-slate-500">No bottle movements yet.</td></tr>
            ) : data.transactions.map((t: any) => (
              <tr key={t.id} className={tableRowCls}>
                <td className="py-2.5 px-4 text-xs tabular-nums">{formatDate(t.tx_date)}</td>
                <td className="py-2.5 px-4 text-xs font-medium">{labelize(t.tx_type)}</td>
                <td className="py-2.5 px-4 text-xs">{labelize(t.direction)}</td>
                <td className="py-2.5 px-4 text-right tabular-nums font-semibold">{t.quantity}</td>
                <td className="py-2.5 px-4 text-xs text-slate-500">{t.notes || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={open} title="Record Bottle Inventory Movement" onClose={() => setOpen(false)}>
        <form onSubmit={submit} className="space-y-3.5">
          <div>
            <label className={labelCls}>Action Type</label>
            <select className={inputCls} value={form.tx_type} onChange={(e) => setForm({ ...form, tx_type: e.target.value })}>
              <option value="opening">Opening Plant Empty Stock</option>
              <option value="purchase_new">Purchase New Bottles (Plant Stock)</option>
              <option value="fill_batch">Fill Batch (Empty → Filled)</option>
              <option value="issue_rider">Issue Filled to Rider</option>
              <option value="return_empty_rider">Return Empty from Rider</option>
              <option value="damaged">Mark Damaged</option>
              <option value="missing">Mark Missing</option>
              <option value="adjustment">Positive Adjustment</option>
            </select>
          </div>
          <div><label className={labelCls}>Quantity</label><input type="number" min={1} className={inputCls} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })} required /></div>
          <div><label className={labelCls}>Notes</label><input className={inputCls} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Save Movement</button></div>
        </form>
      </Modal>
    </div>
  );
}
