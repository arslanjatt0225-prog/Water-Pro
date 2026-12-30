import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Boxes,
  CalendarClock,
  CheckCircle2,
  Clock,
  Droplets,
  Eye,
  History,
  MapPin,
  Navigation,
  Package,
  Plus,
  Printer,
  RotateCcw,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  Truck,
  Users,
  Wallet,
  XCircle,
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

      {/* Financial & Receivables Strip (Centralized Finance Service) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard label="Today's Sales" value={formatPKR(s.todaySales)} hint={`Period sales: ${formatPKR(data.finance?.totalSales ?? s.monthlyRevenue)}`} icon={TrendingUp} tone="blue" />
        <StatCard label="Cash Inflow (Period)" value={formatPKR(data.finance?.actualCashInflow ?? s.monthlyCollected)} hint={`Today exp: ${formatPKR(s.todayExpenses)}`} icon={Wallet} tone="green" />
        <StatCard
          label={s.monthlyIsLoss ? 'Net Loss (Month)' : 'Net Profit (Month)'}
          value={formatPKR(s.monthlyNetProfit ?? s.todayNet)}
          hint={`Expenses: ${formatPKR(s.monthlyExpenses)}`}
          icon={s.monthlyIsLoss ? TrendingDown : TrendingUp}
          tone={s.monthlyIsLoss ? 'rose' : 'aqua'}
        />
        <StatCard label="Receivables" value={formatPKR(s.outstandingBalances)} hint={`Payables: ${formatPKR(s.outstandingPayables || 0)}`} icon={Banknote} tone="purple" />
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

// ── 2. Customers & Multiple Locations ────────────────────────────────────────
const EMPTY_CUST_FORM = {
  id: '', name: '', short_name: '', phone: '', secondary_phone: '', whatsapp: '',
  address: '', area: '', house_no: '', landmark: '', maps_url: '', lat: '', lng: '',
  customer_type: 'home', delivery_preference: 'on_demand', assigned_rider_id: '',
  bottle_ownership_type: 'customer_owned', owned_bottles: 0, plant_bottles_held: 0,
  bottle_deposit: 0, bottle_preference: '', special_instructions: '',
  opening_balance: 0, notes: '', status: 'active',
};

const EMPTY_LOC_FORM = {
  id: '', label: 'Office Branch', short_name: '', location_type: 'office',
  address: '', area: '', house_no: '', landmark: '', contact_person: '',
  contact_phone: '', maps_url: '', lat: '', lng: '', instructions: '', is_primary: false, status: 'active',
};

export function CustomersPage({ search }: { search: string }) {
  const { toast } = useToast();
  const [rows, setRows] = useState<any[]>([]);
  const [riders, setRiders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState<any>(null);
  const [profileTab, setProfileTab] = useState<'overview' | 'locations' | 'schedules' | 'deliveries' | 'sales' | 'payments' | 'bottles'>('overview');
  const [locOpen, setLocOpen] = useState(false);
  const [locForm, setLocForm] = useState<any>(EMPTY_LOC_FORM);
  const [payModal, setPayModal] = useState<any>(null);
  const [payForm, setPayForm] = useState({ amount: 0, method: 'cash', reference_no: '', notes: '' });
  const [form, setForm] = useState<any>(EMPTY_CUST_FORM);

  async function load() {
    setLoading(true);
    try {
      const q = new URLSearchParams();
      if (search) q.set('search', search);
      if (typeFilter) q.set('type', typeFilter);
      const [c, r] = await Promise.all([
        apiFetch<any[]>(`/api/plant/customers?${q}`),
        apiFetch<any[]>('/api/plant/employees/options?group=rider').catch(() => []),
      ]);
      setRows(c);
      setRiders(r.filter((x) => x.linked_rider_id));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { setPage(1); load(); }, [search, typeFilter]);

  async function openProfile(custId: string, keepTab = false) {
    const data = await apiFetch<any>(`/api/plant/customers/${custId}/profile`);
    setProfile(data);
    if (!keepTab) setProfileTab('overview');
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      const payload = {
        name: form.name,
        short_name: form.short_name || form.name,
        phone: form.phone,
        secondary_phone: form.secondary_phone || '',
        whatsapp: form.whatsapp || '',
        address: form.address || '',
        area: form.area || '',
        house_no: form.house_no || '',
        landmark: form.landmark || '',
        maps_url: form.maps_url || '',
        lat: form.lat !== '' && form.lat !== null && form.lat !== undefined ? Number(form.lat) : null,
        lng: form.lng !== '' && form.lng !== null && form.lng !== undefined ? Number(form.lng) : null,
        customer_type: form.customer_type,
        delivery_preference: form.delivery_preference || 'on_demand',
        assigned_rider_id: form.assigned_rider_id || null,
        bottle_ownership_type: form.bottle_ownership_type || 'customer_owned',
        owned_bottles: Number(form.owned_bottles || 0),
        plant_bottles_held: Number(form.plant_bottles_held || 0),
        bottle_deposit: Number(form.bottle_deposit || 0),
        bottle_preference: form.bottle_preference || '',
        special_instructions: form.special_instructions || '',
        opening_balance: Number(form.opening_balance || 0),
        notes: form.notes || '',
        status: form.status || 'active',
      };
      if (form.id) {
        await apiFetch(`/api/plant/customers/${form.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        toast('Customer updated.', 'success');
      } else {
        await apiFetch('/api/plant/customers', { method: 'POST', body: JSON.stringify(payload) });
        toast('Customer registered with unique code & primary location.', 'success');
      }
      setOpen(false);
      load();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  }

  async function saveLocation(e: React.FormEvent) {
    e.preventDefault();
    if (!profile?.customer?.id) return;
    try {
      const payload = {
        label: locForm.label,
        short_name: locForm.short_name || '',
        location_type: locForm.location_type,
        address: locForm.address || '',
        area: locForm.area || '',
        house_no: locForm.house_no || '',
        landmark: locForm.landmark || '',
        contact_person: locForm.contact_person || '',
        contact_phone: locForm.contact_phone || '',
        maps_url: locForm.maps_url || '',
        lat: locForm.lat !== '' && locForm.lat !== null && locForm.lat !== undefined ? Number(locForm.lat) : null,
        lng: locForm.lng !== '' && locForm.lng !== null && locForm.lng !== undefined ? Number(locForm.lng) : null,
        instructions: locForm.instructions || '',
        is_primary: Boolean(locForm.is_primary),
        status: locForm.status || 'active',
      };
      if (locForm.id) {
        await apiFetch(`/api/plant/customers/${profile.customer.id}/locations/${locForm.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        toast('Location updated.', 'success');
      } else {
        await apiFetch(`/api/plant/customers/${profile.customer.id}/locations`, { method: 'POST', body: JSON.stringify(payload) });
        toast('Delivery location added.', 'success');
      }
      setLocOpen(false);
      await openProfile(profile.customer.id, true);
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
        subtitle="Centralized customer profiles with unique CUS codes, multiple LOC addresses, and separate bottle ownership."
        actions={
          <button
            type="button"
            onClick={() => { setForm(EMPTY_CUST_FORM); setOpen(true); }}
            className={btnPrimaryCls}
          >
            <Plus className="w-4 h-4" /> Add Customer
          </button>
        }
      />

      <div className={filterBarCls}>
        {[{ k: '', l: 'All' }, { k: 'home', l: 'Home' }, { k: 'office', l: 'Office' }, { k: 'shop', l: 'Shop' }, { k: 'refill', l: 'Refill' }, { k: 'walk_in', l: 'Walk-in' }].map((t) => (
          <button key={t.k} type="button" onClick={() => setTypeFilter(t.k)} className={filterBtnCls(typeFilter === t.k)}>
            {t.l}
          </button>
        ))}
      </div>

      {loading ? <TableSkeleton /> : rows.length === 0 ? (
        <EmptyState icon={Users} title="No customers registered" description="Add home delivery, office, or refill customers to track bottle ownership and outstanding balances." actionLabel="Add First Customer" onAction={() => { setForm(EMPTY_CUST_FORM); setOpen(true); }} />
      ) : (
        <div className={tableWrapCls}>
          <table className="w-full text-sm">
            <thead>
              <tr className={tableHeadRowCls}>
                <th className="py-3 px-4">Code &amp; Customer</th>
                <th className="py-3 px-4">Type / Area</th>
                <th className="py-3 px-4">Assigned Rider</th>
                <th className="py-3 px-4 text-right">Bottles</th>
                <th className="py-3 px-4 text-right">Total Paid</th>
                <th className="py-3 px-4 text-right">Outstanding</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.slice((page - 1) * 10, page * 10).map((c) => {
                const maps = c.maps_url || buildGoogleMapsUrl(c.address, c.lat, c.lng);
                return (
                  <tr key={c.id} className={tableRowCls}>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        {c.customer_code && <span className="font-mono text-[10.5px] font-bold text-[#0066E6] bg-blue-50 px-1.5 py-0.5 rounded">{c.customer_code}</span>}
                        <span className="font-semibold text-[#172033]">{c.name}</span>
                        {c.short_name && c.short_name !== c.name && <span className="text-[11px] text-slate-500">({c.short_name})</span>}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">{c.phone} {c.address ? `· ${c.address}` : ''}</div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div className="font-medium text-[#172033]">{labelize(c.customer_type)}</div>
                      <div className="text-slate-500">{c.area || '—'}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">{c.rider_name || 'Unassigned'}</td>
                    <td className="py-3 px-4 text-right text-xs tabular-nums">
                      <div><strong>{c.owned_bottles}</strong> owned</div>
                      {Number(c.plant_bottles_held) > 0 && <div className="text-amber-700">{c.plant_bottles_held} plant</div>}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums text-[#16A34A] font-medium">{formatPKR(c.total_payments)}</td>
                    <td className="py-3 px-4 text-right tabular-nums font-semibold text-rose-600">{Number(c.outstanding_balance) > 0 ? formatPKR(c.outstanding_balance) : '—'}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                      {maps && <a href={maps} target="_blank" rel="noreferrer" className="inline-flex p-1.5 text-slate-500 hover:text-[#2563EB] hover:bg-blue-50 rounded-lg transition-all" title="Open Google Maps"><Navigation className="w-4 h-4" /></a>}
                      <button type="button" onClick={() => openProfile(c.id)} className="inline-flex p-1.5 text-slate-500 hover:text-[#2563EB] hover:bg-blue-50 rounded-lg active:scale-95 transition-all cursor-pointer" title="Customer Profile & Locations"><Eye className="w-4 h-4" /></button>
                      {Number(c.outstanding_balance) > 0 && (
                        <button type="button" onClick={() => { setPayModal(c); setPayForm({ amount: c.outstanding_balance, method: 'cash', reference_no: '', notes: '' }); }} className="px-2 py-1 text-xs font-semibold text-[#16A34A] hover:bg-emerald-50 active:scale-95 rounded-lg transition-all cursor-pointer">Collect</button>
                      )}
                      <button type="button" onClick={() => { setForm({ ...EMPTY_CUST_FORM, ...c, lat: c.lat ?? '', lng: c.lng ?? '', assigned_rider_id: c.assigned_rider_id || '' }); setOpen(true); }} className="px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 active:scale-95 rounded-lg transition-all cursor-pointer">Edit</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <TablePagination total={rows.length} page={page} pageSize={10} onPageChange={setPage} />
        </div>
      )}

      {/* Add / Edit Customer Modal */}
      <Modal open={open} title={form.id ? `Edit Customer · ${form.customer_code || ''}` : 'Add Customer'} onClose={() => setOpen(false)} maxWidth="max-w-3xl">
        <form onSubmit={save} className="space-y-3.5 max-h-[75vh] overflow-y-auto pr-1">
          <div className="grid sm:grid-cols-3 gap-3">
            <div><label className={labelCls}>Full Name *</label><input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></div>
            <div><label className={labelCls}>Short Name (Rider view)</label><input className={inputCls} placeholder="e.g. Ali Block-C" value={form.short_name} onChange={(e) => setForm({ ...form, short_name: e.target.value })} /></div>
            <div>
              <label className={labelCls}>Customer Type</label>
              <select className={inputCls} value={form.customer_type} onChange={(e) => setForm({ ...form, customer_type: e.target.value })}>
                <option value="home">Home Delivery</option>
                <option value="office">Office Delivery</option>
                <option value="shop">Shop / Commercial</option>
                <option value="refill">Refill Customer</option>
                <option value="walk_in">Walk-in Customer</option>
              </select>
            </div>
            <div><label className={labelCls}>Phone Number *</label><input className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required /></div>
            <div><label className={labelCls}>WhatsApp</label><input className={inputCls} placeholder="0300-1234567" value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} /></div>
            <div><label className={labelCls}>Secondary Phone</label><input className={inputCls} value={form.secondary_phone} onChange={(e) => setForm({ ...form, secondary_phone: e.target.value })} /></div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
            <div><label className={labelCls}>Area / Sector</label><input className={inputCls} placeholder="DHA Phase 6" value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} /></div>
            <div><label className={labelCls}>House / Flat / Floor</label><input className={inputCls} placeholder="H-14, 2nd Floor" value={form.house_no} onChange={(e) => setForm({ ...form, house_no: e.target.value })} /></div>
            <div><label className={labelCls}>Nearby Landmark</label><input className={inputCls} placeholder="Near Central Mosque" value={form.landmark} onChange={(e) => setForm({ ...form, landmark: e.target.value })} /></div>
            <div className="sm:col-span-2"><label className={labelCls}>Full Delivery Address</label><input className={inputCls} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
            <div><label className={labelCls}>Google Maps URL</label><input className={inputCls} placeholder="https://maps.google.com/..." value={form.maps_url} onChange={(e) => setForm({ ...form, maps_url: e.target.value })} /></div>
            <div><label className={labelCls}>Latitude (optional)</label><input className={inputCls} placeholder="31.5204" value={form.lat} onChange={(e) => setForm({ ...form, lat: e.target.value })} /></div>
            <div><label className={labelCls}>Longitude (optional)</label><input className={inputCls} placeholder="74.3587" value={form.lng} onChange={(e) => setForm({ ...form, lng: e.target.value })} /></div>
            <div>
              <label className={labelCls}>Assigned Rider (Active)</label>
              <select className={inputCls} value={form.assigned_rider_id} onChange={(e) => setForm({ ...form, assigned_rider_id: e.target.value })}>
                <option value="">Unassigned</option>
                {riders.map((r) => <option key={r.linked_rider_id} value={r.linked_rider_id}>{r.name} ({r.designation})</option>)}
              </select>
            </div>
          </div>

          <div className="grid sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
            <div>
              <label className={labelCls}>Bottle Ownership</label>
              <select className={inputCls} value={form.bottle_ownership_type} onChange={(e) => setForm({ ...form, bottle_ownership_type: e.target.value })}>
                <option value="customer_owned">Customer Owned</option>
                <option value="plant_owned">Plant Owned</option>
                <option value="mixed">Mixed</option>
              </select>
            </div>
            <div><label className={labelCls}>Owned Bottles</label><input type="number" min={0} className={inputCls} value={form.owned_bottles} onChange={(e) => setForm({ ...form, owned_bottles: Number(e.target.value) })} /></div>
            <div><label className={labelCls}>Plant Bottles Held</label><input type="number" min={0} className={inputCls} value={form.plant_bottles_held} onChange={(e) => setForm({ ...form, plant_bottles_held: Number(e.target.value) })} /></div>
            <div><label className={labelCls}>Bottle Deposit (PKR)</label><input type="number" min={0} className={inputCls} value={form.bottle_deposit} onChange={(e) => setForm({ ...form, bottle_deposit: Number(e.target.value) })} /></div>
            <div><label className={labelCls}>Bottle Preference</label><input className={inputCls} placeholder="e.g. Dispenser cap" value={form.bottle_preference} onChange={(e) => setForm({ ...form, bottle_preference: e.target.value })} /></div>
            {!form.id && <div><label className={labelCls}>Opening Balance (PKR)</label><input type="number" min={0} className={inputCls} value={form.opening_balance} onChange={(e) => setForm({ ...form, opening_balance: Number(e.target.value) })} /></div>}
            <div>
              <label className={labelCls}>Status</label>
              <select className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div><label className={labelCls}>Special Delivery Instructions</label><input className={inputCls} placeholder="Call before arriving / leave at gate" value={form.special_instructions} onChange={(e) => setForm({ ...form, special_instructions: e.target.value })} /></div>
            <div><label className={labelCls}>Internal Notes</label><input className={inputCls} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
          </div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Save Customer</button></div>
        </form>
      </Modal>

      {/* Customer Profile Modal with Tabs */}
      <Modal
        open={!!profile}
        title={profile?.customer ? `${profile.customer.customer_code ? profile.customer.customer_code + ' · ' : ''}${profile.customer.name}` : 'Customer Profile'}
        subtitle={`${profile?.customer?.phone || ''} · ${profile?.locations?.length || 0} location(s) · Owns ${profile?.customer?.owned_bottles || 0} bottles`}
        onClose={() => setProfile(null)}
        maxWidth="max-w-4xl"
      >
        {profile && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="bg-slate-50 rounded-xl p-3"><div className="text-xs text-slate-500">Water Bought</div><div className="text-lg font-bold tabular-nums">{profile.customer.total_water_purchased}</div></div>
              <div className="bg-slate-50 rounded-xl p-3"><div className="text-xs text-slate-500">Owned / Plant Held</div><div className="text-lg font-bold tabular-nums">{profile.customer.owned_bottles} / {profile.customer.plant_bottles_held || 0}</div></div>
              <div className="bg-slate-50 rounded-xl p-3"><div className="text-xs text-slate-500">Total Paid</div><div className="text-base font-bold text-[#16A34A] tabular-nums">{formatPKR(profile.customer.total_payments)}</div></div>
              <div className="bg-slate-50 rounded-xl p-3"><div className="text-xs text-slate-500">Balance Due</div><div className="text-base font-bold text-rose-600 tabular-nums">{formatPKR(profile.customer.outstanding_balance)}</div></div>
            </div>

            <div className="flex flex-wrap gap-1.5 border-b border-slate-100 pb-2">
              {([
                { k: 'overview', l: 'Overview' },
                { k: 'locations', l: `Locations (${profile.locations?.length || 0})` },
                { k: 'schedules', l: `Schedules (${profile.schedules?.length || 0})` },
                { k: 'deliveries', l: `Deliveries (${profile.deliveries?.length || 0})` },
                { k: 'sales', l: `Sales (${profile.sales?.length || 0})` },
                { k: 'payments', l: `Payments (${profile.payments?.length || 0})` },
                { k: 'bottles', l: `Bottles (${profile.bottleTransactions?.length || 0})` },
              ] as const).map((t) => (
                <button key={t.k} type="button" onClick={() => setProfileTab(t.k)} className={filterBtnCls(profileTab === t.k)}>{t.l}</button>
              ))}
            </div>

            <div className="max-h-72 overflow-y-auto text-xs space-y-2">
              {profileTab === 'overview' && (
                <div className="grid sm:grid-cols-2 gap-3 bg-slate-50 p-4 rounded-xl">
                  <div><span className="text-slate-500">Short Name:</span> <strong>{profile.customer.short_name || profile.customer.name}</strong></div>
                  <div><span className="text-slate-500">WhatsApp:</span> <strong>{profile.customer.whatsapp || '—'}</strong></div>
                  <div><span className="text-slate-500">Area / Landmark:</span> <strong>{profile.customer.area || '—'} {profile.customer.landmark ? `· ${profile.customer.landmark}` : ''}</strong></div>
                  <div><span className="text-slate-500">Bottle Deposit:</span> <strong>{formatPKR(profile.customer.bottle_deposit || 0)}</strong></div>
                  <div className="sm:col-span-2"><span className="text-slate-500">Instructions:</span> <strong>{profile.customer.special_instructions || profile.customer.notes || '—'}</strong></div>
                </div>
              )}

              {profileTab === 'locations' && (
                <div className="space-y-2">
                  <div className="flex justify-end">
                    <button type="button" onClick={() => { setLocForm(EMPTY_LOC_FORM); setLocOpen(true); }} className={`${btnPrimaryCls} py-1.5 px-3 text-xs`}>
                      <Plus className="w-3.5 h-3.5" /> Add Location
                    </button>
                  </div>
                  {(profile.locations || []).length === 0 ? <p className="text-slate-400 py-4 text-center">No locations saved yet.</p> : profile.locations.map((loc: any) => (
                    <div key={loc.id} className="p-3 bg-slate-50 rounded-xl flex items-start justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-[#0066E6]">{loc.location_code}</span>
                          <strong className="text-[#172033]">{loc.label}</strong>
                          <span className="text-slate-500">({labelize(loc.location_type)})</span>
                          {loc.is_primary === 1 && <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">Primary</span>}
                        </div>
                        <div className="text-slate-600">{loc.address || '—'} {loc.area ? `· ${loc.area}` : ''} {loc.landmark ? `· ${loc.landmark}` : ''}</div>
                        <div className="text-slate-500">{loc.contact_person || '—'} · {loc.contact_phone || '—'}</div>
                      </div>
                      <button type="button" onClick={() => { setLocForm({ ...EMPTY_LOC_FORM, ...loc, is_primary: loc.is_primary === 1, lat: loc.lat ?? '', lng: loc.lng ?? '' }); setLocOpen(true); }} className="px-2 py-1 text-xs font-semibold text-[#2563EB] hover:bg-blue-50 rounded-lg cursor-pointer">Edit</button>
                    </div>
                  ))}
                </div>
              )}

              {profileTab === 'schedules' && (
                (profile.schedules || []).length === 0 ? <p className="text-slate-400 py-4 text-center">No recurring schedules for this customer.</p> : profile.schedules.map((sc: any) => (
                  <div key={sc.id} className="p-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
                    <div><strong>{labelize(sc.frequency)}</strong> · {sc.water_qty}W / {sc.bottle_qty}B · {sc.location_code || 'Primary'} · Rider: {sc.rider_name || 'Unassigned'}</div>
                    <StatusText value={sc.status} />
                  </div>
                ))
              )}

              {profileTab === 'deliveries' && (
                (profile.deliveries || []).length === 0 ? <p className="text-slate-400 py-4 text-center">No deliveries yet.</p> : profile.deliveries.map((d: any) => (
                  <div key={d.id} className="p-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
                    <div><span className="font-mono font-semibold text-[#0052BA]">{d.order_no}</span> · {formatDate(d.scheduled_date)} · {d.requested_water_qty}W / {d.requested_bottle_qty}B · {d.location_code || ''}</div>
                    <div className="flex items-center gap-2"><span className="font-semibold tabular-nums">{formatPKR(d.total_amount)}</span><StatusText value={d.status} /></div>
                  </div>
                ))
              )}

              {profileTab === 'sales' && (
                (profile.sales || []).length === 0 ? <p className="text-slate-400 py-4 text-center">No purchases yet.</p> : profile.sales.map((s: any) => (
                  <div key={s.id} className="p-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
                    <div><span className="font-mono">{s.invoice_no}</span> · {labelize(s.sale_source || s.channel)} · {s.water_qty} refills · {s.bottle_qty} new</div>
                    <div className="flex items-center gap-2"><span className="font-semibold tabular-nums">{formatPKR(s.total_amount)}</span><StatusText value={s.status === 'cancelled' ? 'cancelled' : s.payment_status} /></div>
                  </div>
                ))
              )}

              {profileTab === 'payments' && (
                (profile.payments || []).length === 0 ? <p className="text-slate-400 py-4 text-center">No payments recorded yet.</p> : profile.payments.map((p: any) => (
                  <div key={p.id} className="p-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
                    <div>{formatDate(p.payment_date)} · {labelize(p.method)} · {p.notes || p.reference_no || '—'}</div>
                    <span className="font-bold text-[#16A34A] tabular-nums">{formatPKR(p.amount)}</span>
                  </div>
                ))
              )}

              {profileTab === 'bottles' && (
                (profile.bottleTransactions || []).length === 0 ? <p className="text-slate-400 py-4 text-center">No bottle movements recorded yet.</p> : profile.bottleTransactions.map((bt: any) => (
                  <div key={bt.id} className="p-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
                    <div>{formatDate(bt.tx_date)} · <strong>{labelize(bt.tx_type)}</strong> · {bt.notes || '—'}</div>
                    <span className="font-bold tabular-nums">{bt.quantity} ({bt.direction})</span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Add / Edit Location Modal */}
      <Modal open={locOpen} title={locForm.id ? `Edit Location · ${locForm.location_code || ''}` : 'Add Customer Delivery Location'} onClose={() => setLocOpen(false)} maxWidth="max-w-xl">
        <form onSubmit={saveLocation} className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <div><label className={labelCls}>Location Label *</label><input className={inputCls} placeholder="Home / Main Office / Branch 2" value={locForm.label} onChange={(e) => setLocForm({ ...locForm, label: e.target.value })} required /></div>
            <div>
              <label className={labelCls}>Type</label>
              <select className={inputCls} value={locForm.location_type} onChange={(e) => setLocForm({ ...locForm, location_type: e.target.value })}>
                <option value="home">Home</option><option value="office">Office</option><option value="shop">Shop</option><option value="branch">Branch</option><option value="other">Other</option>
              </select>
            </div>
            <div><label className={labelCls}>Area</label><input className={inputCls} value={locForm.area} onChange={(e) => setLocForm({ ...locForm, area: e.target.value })} /></div>
            <div><label className={labelCls}>House / Floor</label><input className={inputCls} value={locForm.house_no} onChange={(e) => setLocForm({ ...locForm, house_no: e.target.value })} /></div>
            <div className="sm:col-span-2"><label className={labelCls}>Address</label><input className={inputCls} value={locForm.address} onChange={(e) => setLocForm({ ...locForm, address: e.target.value })} /></div>
            <div><label className={labelCls}>Landmark</label><input className={inputCls} value={locForm.landmark} onChange={(e) => setLocForm({ ...locForm, landmark: e.target.value })} /></div>
            <div><label className={labelCls}>Google Maps URL</label><input className={inputCls} placeholder="https://maps.google.com/..." value={locForm.maps_url} onChange={(e) => setLocForm({ ...locForm, maps_url: e.target.value })} /></div>
            <div><label className={labelCls}>Contact Person</label><input className={inputCls} value={locForm.contact_person} onChange={(e) => setLocForm({ ...locForm, contact_person: e.target.value })} /></div>
            <div><label className={labelCls}>Contact Phone</label><input className={inputCls} value={locForm.contact_phone} onChange={(e) => setLocForm({ ...locForm, contact_phone: e.target.value })} /></div>
          </div>
          <div><label className={labelCls}>Delivery Instructions</label><input className={inputCls} value={locForm.instructions} onChange={(e) => setLocForm({ ...locForm, instructions: e.target.value })} /></div>
          <label className="flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={Boolean(locForm.is_primary)} onChange={(e) => setLocForm({ ...locForm, is_primary: e.target.checked })} /> Set as primary location</label>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setLocOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Save Location</button></div>
        </form>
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

// ── 3. POS Counter & Centralized Sales Management ───────────────────────────
export function POSPage({ plant }: { plant: any }) {
  const { toast } = useToast();
  const [customers, setCustomers] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [recentSales, setRecentSales] = useState<any[]>([]);
  const [customerId, setCustomerId] = useState('');
  const [walkInName, setWalkInName] = useState('');
  const [walkInPhone, setWalkInPhone] = useState('');
  const [saleSource, setSaleSource] = useState<'counter' | 'home_delivery' | 'office_delivery' | 'refill' | 'new_bottle'>('counter');
  const [employeeId, setEmployeeId] = useState('');
  const [riderId, setRiderId] = useState('');
  const [bottleMode, setBottleMode] = useState<'customer_owned_refill' | 'new_bottle_only' | 'new_bottle_with_water'>('customer_owned_refill');
  const [waterQty, setWaterQty] = useState(1);
  const [bottleQty, setBottleQty] = useState(1);
  const [deliveryCharge, setDeliveryCharge] = useState(0);
  const [discount, setDiscount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'bank_transfer' | 'jazzcash' | 'easypaisa' | 'credit'>('cash');
  const [paidOverride, setPaidOverride] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [paySale, setPaySale] = useState<any>(null);
  const [paySaleForm, setPaySaleForm] = useState({ amount: 0, payment_method: 'cash', reference_no: '' });
  const [cancelSale, setCancelSale] = useState<any>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [refundSale, setRefundSale] = useState<any>(null);
  const [refundForm, setRefundForm] = useState({ amount: 0, payment_method: 'cash', reason: '' });

  const waterPrice = Number(plant?.water_price || 50);
  const bottlePrice = Number(plant?.bottle_price || 1000);
  const effectiveWaterQty = bottleMode === 'new_bottle_only' ? 0 : Math.max(0, Number(waterQty));
  const effectiveBottleQty = bottleMode === 'customer_owned_refill' ? 0 : Math.max(0, Number(bottleQty));
  const waterAmt = effectiveWaterQty * waterPrice;
  const bottleAmt = effectiveBottleQty * bottlePrice;
  const total = Math.max(0, waterAmt + bottleAmt + Number(deliveryCharge || 0) - Number(discount || 0));

  async function load() {
    const [c, e, s] = await Promise.all([
      apiFetch<any[]>('/api/plant/customers').catch(() => []),
      apiFetch<any[]>('/api/plant/employees/options').catch(() => []),
      apiFetch<any[]>('/api/plant/sales?range=last_30'),
    ]);
    setCustomers(c);
    setEmployees(e);
    setRecentSales(s);
  }
  useEffect(() => { load(); }, []);

  async function completeSale(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const paidAmt = paymentMethod === 'credit'
        ? (paidOverride ? Math.max(0, Number(paidOverride)) : 0)
        : (paidOverride !== '' ? Math.max(0, Number(paidOverride)) : total);
      const res = await apiFetch<{ sale: any; items: any[] }>('/api/plant/sales', {
        method: 'POST',
        body: JSON.stringify({
          customer_id: customerId || null,
          walk_in_name: !customerId ? (walkInName || 'Walk-in Customer') : undefined,
          walk_in_phone: !customerId && walkInPhone ? walkInPhone : undefined,
          sale_source: saleSource,
          employee_id: employeeId || null,
          rider_id: riderId || null,
          bottle_mode: bottleMode,
          water_qty: effectiveWaterQty,
          bottle_qty: effectiveBottleQty,
          delivery_charge: Number(deliveryCharge || 0),
          discount_amount: Number(discount || 0),
          payment_method: paymentMethod,
          paid_amount: paidAmt,
          notes,
        }),
      });
      toast(`Invoice ${res.sale.invoice_no} recorded.`, 'success');
      downloadSaleInvoicePDF(res.sale, res.items, plant);
      setWaterQty(1);
      setBottleQty(1);
      setDiscount(0);
      setDeliveryCharge(0);
      setPaidOverride('');
      setNotes('');
      load();
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function submitPaySale(e: React.FormEvent) {
    e.preventDefault();
    if (!paySale) return;
    try {
      await apiFetch(`/api/plant/sales/${paySale.id}/pay`, {
        method: 'POST',
        body: JSON.stringify({ amount: Number(paySaleForm.amount), payment_method: paySaleForm.payment_method, reference_no: paySaleForm.reference_no }),
      });
      toast('Payment applied to invoice.', 'success');
      setPaySale(null);
      load();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  }

  async function submitCancelSale(e: React.FormEvent) {
    e.preventDefault();
    if (!cancelSale) return;
    try {
      await apiFetch(`/api/plant/sales/${cancelSale.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: cancelReason }),
      });
      toast('Sale cancelled & balances/stock reversed.', 'success');
      setCancelSale(null);
      setCancelReason('');
      load();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  }

  async function submitRefundSale(e: React.FormEvent) {
    e.preventDefault();
    if (!refundSale) return;
    try {
      await apiFetch(`/api/plant/sales/${refundSale.id}/refund`, {
        method: 'POST',
        body: JSON.stringify({ amount: Number(refundForm.amount), payment_method: refundForm.payment_method, reason: refundForm.reason }),
      });
      toast('Refund processed & ledger updated.', 'success');
      setRefundSale(null);
      load();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  }

  async function printInvoice(id: string) {
    const res = await apiFetch<{ sale: any; items: any[]; plant: any }>(`/api/plant/sales/${id}`);
    downloadSaleInvoicePDF(res.sale, res.items, res.plant);
  }

  const riderOptions = employees.filter((e) => e.linked_rider_id);

  return (
    <div className="space-y-6">
      <PageHeader title="Point of Sale & Sales Management" subtitle="Single source of truth for counter, refill, new bottle, home & office delivery sales." />
      <div className="grid lg:grid-cols-12 gap-6">
        <form onSubmit={completeSale} className={`lg:col-span-7 ${cardCls} p-6 space-y-4`}>
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Sale Source</label>
              <select className={inputCls} value={saleSource} onChange={(e) => setSaleSource(e.target.value as any)}>
                <option value="counter">Counter Sale</option>
                <option value="home_delivery">Home Delivery</option>
                <option value="office_delivery">Office Delivery</option>
                <option value="refill">Refill Sale</option>
                <option value="new_bottle">New Bottle Sale</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Handled By (Employee)</label>
              <select className={inputCls} value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
                <option value="">Current User</option>
                {employees.map((em) => <option key={em.id} value={em.id}>{em.name} ({em.designation})</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls}>Attributed Rider</label>
              <select className={inputCls} value={riderId} onChange={(e) => setRiderId(e.target.value)}>
                <option value="">None</option>
                {riderOptions.map((r) => <option key={r.linked_rider_id} value={r.linked_rider_id}>{r.name}</option>)}
              </select>
            </div>
          </div>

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
                {customers.map((c) => <option key={c.id} value={c.id}>{c.customer_code ? `${c.customer_code} · ` : ''}{c.name} ({c.owned_bottles} owned)</option>)}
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

          <div className="grid sm:grid-cols-2 gap-3.5">
            <div>
              <label className={labelCls}>Payment Method</label>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { k: 'cash', l: 'Cash' },
                  { k: 'bank_transfer', l: 'Bank' },
                  { k: 'jazzcash', l: 'JazzCash' },
                  { k: 'easypaisa', l: 'Easypaisa' },
                  { k: 'credit', l: 'Credit' },
                ].map((pm) => (
                  <button
                    key={pm.k}
                    type="button"
                    onClick={() => setPaymentMethod(pm.k as any)}
                    className={`px-2.5 py-2 text-xs font-semibold rounded-xl border transition-all duration-150 active:scale-[0.97] cursor-pointer ${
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
            <div>
              <label className={labelCls}>Paid Now (blank = full / 0 for credit)</label>
              <input type="number" min={0} max={total} className={inputCls} placeholder={paymentMethod === 'credit' ? '0' : String(total)} value={paidOverride} onChange={(e) => setPaidOverride(e.target.value)} />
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
            <h3 className="text-sm font-bold text-[#172033] mb-3">Recent Sales (30 Days)</h3>
            <div className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto text-xs">
              {recentSales.length === 0 ? <p className="text-slate-400 py-4 text-center">No sales yet.</p> : recentSales.map((s) => {
                const isCancelled = s.status === 'cancelled';
                return (
                  <div key={s.id} className="py-2.5 px-2 -mx-2 rounded-lg space-y-1.5 transition-colors hover:bg-blue-50/45">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-[#172033] flex items-center gap-1.5">
                          <span>{s.customer_name}</span>
                          {isCancelled && <span className="text-[10px] font-bold text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded">Cancelled</span>}
                          {!isCancelled && Number(s.refund_amount || 0) > 0 && <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded">Refunded {formatPKR(s.refund_amount)}</span>}
                        </div>
                        <div className="text-slate-500 font-mono">
                          {s.invoice_no} · {labelize(s.sale_source || s.channel)} · {formatPKR(s.total_amount)}
                          {!isCancelled && Number(s.due_amount) > 0 && <span className="text-rose-600 font-sans font-semibold"> (Due {formatPKR(s.due_amount)})</span>}
                        </div>
                      </div>
                      <button type="button" onClick={() => printInvoice(s.id)} className="px-2 py-1 text-[#2563EB] hover:bg-blue-50 rounded-lg font-semibold cursor-pointer">PDF</button>
                    </div>
                    {!isCancelled && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {Number(s.due_amount) > 0 && (
                          <button type="button" onClick={() => { setPaySale(s); setPaySaleForm({ amount: Number(s.due_amount), payment_method: 'cash', reference_no: '' }); }} className="px-2 py-0.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded cursor-pointer">Collect</button>
                        )}
                        {Number(s.paid_amount) > Number(s.refund_amount || 0) && (
                          <button type="button" onClick={() => { setRefundSale(s); setRefundForm({ amount: Number(s.paid_amount) - Number(s.refund_amount || 0), payment_method: 'cash', reason: '' }); }} className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-amber-700 bg-amber-50 hover:bg-amber-100 rounded cursor-pointer"><RotateCcw className="w-3 h-3" /> Refund</button>
                        )}
                        <button type="button" onClick={() => { setCancelSale(s); setCancelReason(''); }} className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded cursor-pointer"><XCircle className="w-3 h-3" /> Cancel</button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <Modal open={!!paySale} title={`Collect Payment · ${paySale?.invoice_no || ''}`} onClose={() => setPaySale(null)} maxWidth="max-w-md">
        <form onSubmit={submitPaySale} className="space-y-3">
          <div><label className={labelCls}>Amount (PKR, max due {formatPKR(paySale?.due_amount || 0)})</label><input type="number" min={1} max={Number(paySale?.due_amount || 0)} className={inputCls} value={paySaleForm.amount} onChange={(e) => setPaySaleForm({ ...paySaleForm, amount: Number(e.target.value) })} required /></div>
          <div><label className={labelCls}>Method</label><select className={inputCls} value={paySaleForm.payment_method} onChange={(e) => setPaySaleForm({ ...paySaleForm, payment_method: e.target.value })}><option value="cash">Cash</option><option value="bank_transfer">Bank Transfer</option><option value="jazzcash">JazzCash</option><option value="easypaisa">Easypaisa</option></select></div>
          <div><label className={labelCls}>Reference #</label><input className={inputCls} value={paySaleForm.reference_no} onChange={(e) => setPaySaleForm({ ...paySaleForm, reference_no: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setPaySale(null)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Apply Payment</button></div>
        </form>
      </Modal>

      <Modal open={!!refundSale} title={`Refund Invoice · ${refundSale?.invoice_no || ''}`} onClose={() => setRefundSale(null)} maxWidth="max-w-md">
        <form onSubmit={submitRefundSale} className="space-y-3">
          <div><label className={labelCls}>Refund Amount (PKR)</label><input type="number" min={1} className={inputCls} value={refundForm.amount} onChange={(e) => setRefundForm({ ...refundForm, amount: Number(e.target.value) })} required /></div>
          <div><label className={labelCls}>Refund Method</label><select className={inputCls} value={refundForm.payment_method} onChange={(e) => setRefundForm({ ...refundForm, payment_method: e.target.value })}><option value="cash">Cash</option><option value="bank_transfer">Bank Transfer</option><option value="jazzcash">JazzCash</option><option value="easypaisa">Easypaisa</option></select></div>
          <div><label className={labelCls}>Reason *</label><input className={inputCls} placeholder="e.g. Damaged bottle returned" value={refundForm.reason} onChange={(e) => setRefundForm({ ...refundForm, reason: e.target.value })} required /></div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setRefundSale(null)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Process Refund</button></div>
        </form>
      </Modal>

      <Modal open={!!cancelSale} title={`Cancel Sale · ${cancelSale?.invoice_no || ''}`} onClose={() => setCancelSale(null)} maxWidth="max-w-md">
        <form onSubmit={submitCancelSale} className="space-y-3">
          <p className="text-xs text-slate-600">Cancelling reverses inventory movements, customer balance, and ledger entries without deleting the audit record.</p>
          <div><label className={labelCls}>Cancellation Reason *</label><input className={inputCls} placeholder="e.g. Duplicate entry / Customer cancelled" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} required minLength={2} /></div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setCancelSale(null)} className={btnSecondaryCls}>Back</button><button type="submit" className={`${btnPrimaryCls} from-rose-600 to-rose-700`}>Confirm Cancel</button></div>
        </form>
      </Modal>
    </div>
  );
}

// ── 4. Smart Deliveries & Recurring Schedules ───────────────────────────────
const WEEKDAY_LABELS = [
  { v: 0, l: 'Sun' }, { v: 1, l: 'Mon' }, { v: 2, l: 'Tue' }, { v: 3, l: 'Wed' },
  { v: 4, l: 'Thu' }, { v: 5, l: 'Fri' }, { v: 6, l: 'Sat' },
];

export function DeliveriesPage() {
  const { toast } = useToast();
  const [tab, setTab] = useState<'orders' | 'schedules'>('orders');
  const [rows, setRows] = useState<any[]>([]);
  const [schedules, setSchedules] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [custLocations, setCustLocations] = useState<any[]>([]);
  const [riders, setRiders] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [schOpen, setSchOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [riderFilter, setRiderFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [searchFilter, setSearchFilter] = useState('');
  const [genDate, setGenDate] = useState(new Date().toISOString().slice(0, 10));

  const [historyModal, setHistoryModal] = useState<{ order: any; items: any[] } | null>(null);
  const [reassignModal, setReassignModal] = useState<any>(null);
  const [reassignForm, setReassignForm] = useState({ rider_id: '', scheduled_date: '', status: 'assigned', failure_reason: '', notes: '' });

  const [form, setForm] = useState({
    customer_id: '', location_id: '', rider_id: '', schedule_type: 'one_time',
    priority: 'normal', scheduled_date: new Date().toISOString().slice(0, 10),
    scheduled_time: '', requested_water_qty: 2, requested_bottle_qty: 0,
    bottle_requirement: 'refill', special_instructions: '', notes: '',
  });

  const [sForm, setSForm] = useState({
    customer_id: '', location_id: '', rider_id: '', frequency: 'daily',
    weekdays: [1, 3, 5] as number[], specific_dates_text: '', interval_days: 2,
    start_date: new Date().toISOString().slice(0, 10), end_date: '',
    preferred_time: '', water_qty: 2, bottle_qty: 0, priority: 'normal', instructions: '',
  });

  async function loadLocationsFor(customerId: string) {
    if (!customerId) { setCustLocations([]); return; }
    const locs = await apiFetch<any[]>(`/api/plant/customers/${customerId}/locations`).catch(() => []);
    setCustLocations(locs);
    return locs;
  }

  async function load() {
    const q = new URLSearchParams();
    if (statusFilter) q.set('status', statusFilter);
    if (priorityFilter) q.set('priority', priorityFilter);
    if (riderFilter) q.set('rider_id', riderFilter);
    if (dateFilter) q.set('date', dateFilter);
    if (searchFilter) q.set('search', searchFilter);
    const [d, sch, c, r] = await Promise.all([
      apiFetch<any[]>(`/api/plant/deliveries?${q}`),
      apiFetch<any[]>('/api/plant/schedules').catch(() => []),
      apiFetch<any[]>('/api/plant/customers').catch(() => []),
      apiFetch<any[]>('/api/plant/employees/options?group=rider').catch(() => []),
    ]);
    setRows(d);
    setSchedules(sch);
    setCustomers(c);
    setRiders(r.filter((x) => x.linked_rider_id));
    if (!form.customer_id && c[0]) {
      setForm((f) => ({ ...f, customer_id: c[0].id }));
      setSForm((f) => ({ ...f, customer_id: c[0].id }));
      loadLocationsFor(c[0].id);
    }
  }
  useEffect(() => { load(); }, [statusFilter, priorityFilter, riderFilter, dateFilter]);

  async function createOrder(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/plant/deliveries', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          location_id: form.location_id || null,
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

  async function createSchedule(e: React.FormEvent) {
    e.preventDefault();
    try {
      const specificDates = sForm.specific_dates_text
        .split(',')
        .map((s) => s.trim())
        .filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s));
      await apiFetch('/api/plant/schedules', {
        method: 'POST',
        body: JSON.stringify({
          customer_id: sForm.customer_id,
          location_id: sForm.location_id || null,
          rider_id: sForm.rider_id || null,
          frequency: sForm.frequency,
          weekdays: sForm.frequency === 'selected_weekdays' ? sForm.weekdays : [],
          specific_dates: sForm.frequency === 'specific_dates' ? specificDates : [],
          interval_days: Number(sForm.interval_days || 2),
          start_date: sForm.start_date,
          end_date: sForm.end_date || null,
          preferred_time: sForm.preferred_time,
          water_qty: Number(sForm.water_qty),
          bottle_qty: Number(sForm.bottle_qty),
          priority: sForm.priority,
          instructions: sForm.instructions,
        }),
      });
      toast('Recurring schedule created.', 'success');
      setSchOpen(false);
      load();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  }

  async function generateForDate() {
    try {
      const res = await apiFetch<{ createdCount: number; skippedCount: number }>('/api/plant/schedules/generate', {
        method: 'POST',
        body: JSON.stringify({ date: genDate }),
      });
      toast(`Generated ${res.createdCount} tasks for ${genDate} (${res.skippedCount} duplicates skipped).`, 'success');
      load();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  }

  async function toggleSchedule(id: string, status: 'active' | 'paused' | 'cancelled') {
    await apiFetch(`/api/plant/schedules/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
    toast(`Schedule ${status}.`, 'success');
    load();
  }

  async function openHistory(order: any) {
    const items = await apiFetch<any[]>(`/api/plant/deliveries/${order.id}/history`);
    setHistoryModal({ order, items });
  }

  async function submitReassign(e: React.FormEvent) {
    e.preventDefault();
    if (!reassignModal) return;
    try {
      await apiFetch(`/api/plant/deliveries/${reassignModal.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: reassignForm.status,
          rider_id: reassignForm.rider_id || null,
          scheduled_date: reassignForm.scheduled_date || undefined,
          failure_reason: reassignForm.failure_reason || undefined,
          notes: reassignForm.notes || undefined,
        }),
      });
      toast('Delivery updated & audited.', 'success');
      setReassignModal(null);
      load();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  }

  async function quickDeliver(order: any) {
    try {
      await apiFetch(`/api/plant/deliveries/${order.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: 'delivered',
          collected_amount: order.total_amount,
          returned_empty_qty: order.requested_water_qty,
        }),
      });
      toast('Order marked delivered.', 'success');
      load();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Orders, Deliveries & Schedules"
        subtitle="Smart recurring schedules, multi-location dispatch, urgent priority, and full status history."
        actions={
          <>
            <button type="button" onClick={() => setSchOpen(true)} className={btnSecondaryCls}><CalendarClock className="w-4 h-4" /> New Schedule</button>
            <button type="button" onClick={() => setOpen(true)} className={btnPrimaryCls}><Plus className="w-4 h-4" /> New Order</button>
          </>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className={filterBarCls}>
          <button type="button" onClick={() => setTab('orders')} className={filterBtnCls(tab === 'orders')}>Deliveries ({rows.length})</button>
          <button type="button" onClick={() => setTab('schedules')} className={filterBtnCls(tab === 'schedules')}>Recurring Schedules ({schedules.length})</button>
        </div>
        <div className="flex items-center gap-2">
          <input type="date" className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-xl" value={genDate} onChange={(e) => setGenDate(e.target.value)} />
          <button type="button" onClick={generateForDate} className={btnSecondaryCls}>Generate Tasks</button>
        </div>
      </div>

      {tab === 'orders' && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              placeholder="Search order, customer, short name..."
              className="h-9 px-3 text-xs bg-white border border-slate-200 rounded-xl min-w-[200px]"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') load(); }}
            />
            <input type="date" className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-xl" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} />
            <select className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-xl" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">All Status</option>
              <option value="pending">Pending</option><option value="assigned">Assigned</option>
              <option value="out_for_delivery">Out for Delivery</option><option value="delivered">Delivered</option>
              <option value="partially_delivered">Partially Delivered</option><option value="failed">Failed</option><option value="cancelled">Cancelled</option>
            </select>
            <select className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-xl" value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
              <option value="">All Priority</option><option value="urgent">Urgent Only</option><option value="normal">Normal</option>
            </select>
            <select className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-xl" value={riderFilter} onChange={(e) => setRiderFilter(e.target.value)}>
              <option value="">All Riders</option>
              {riders.map((r) => <option key={r.linked_rider_id} value={r.linked_rider_id}>{r.name}</option>)}
            </select>
            <button type="button" onClick={load} className="h-9 px-3 text-xs font-semibold text-[#0066E6] bg-blue-50 rounded-xl hover:bg-blue-100 cursor-pointer">Apply</button>
          </div>

          {rows.length === 0 ? <EmptyState icon={Truck} title="No delivery orders" description="Create delivery orders or generate tasks from recurring schedules." actionLabel="Create First Order" onAction={() => setOpen(true)} /> : (
            <div className={tableWrapCls}>
              <table className="w-full text-sm">
                <thead>
                  <tr className={tableHeadRowCls}>
                    <th className="py-3 px-4">Order</th><th className="py-3 px-4">Customer &amp; Location</th><th className="py-3 px-4">Rider</th><th className="py-3 px-4">Date &amp; Type</th><th className="py-3 px-4">Qty</th><th className="py-3 px-4 text-right">Total</th><th className="py-3 px-4">Status</th><th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((d) => {
                    const maps = d.maps_url || buildGoogleMapsUrl(d.customer_address, d.lat, d.lng);
                    return (
                      <tr key={d.id} className={tableRowCls}>
                        <td className="py-3 px-4 font-mono text-xs">
                          <div>{d.order_no}</div>
                          {d.priority === 'urgent' && <span className="font-sans text-[10px] font-bold text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded">URGENT</span>}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#172033]">
                            {d.short_name || d.customer_name}
                            {d.location_code && <span className="ml-1.5 font-mono text-[10px] text-[#0066E6] bg-blue-50 px-1 py-0.5 rounded">{d.location_code}</span>}
                          </div>
                          <div className="text-xs text-slate-500">{d.customer_address || d.customer_phone}</div>
                          {d.failure_reason && <div className="text-[11px] text-rose-600 font-medium mt-0.5">Reason: {d.failure_reason}</div>}
                        </td>
                        <td className="py-3 px-4 text-xs">{d.rider_name || 'Unassigned'}</td>
                        <td className="py-3 px-4 text-xs tabular-nums">
                          <div>{formatDate(d.scheduled_date)}{d.scheduled_time ? ` · ${d.scheduled_time}` : ''}</div>
                          <div className="text-slate-500">{labelize(d.delivery_type || d.schedule_type)}</div>
                        </td>
                        <td className="py-3 px-4 text-xs tabular-nums">{d.requested_water_qty}W / {d.requested_bottle_qty}B</td>
                        <td className="py-3 px-4 text-right tabular-nums font-semibold">{formatPKR(d.total_amount)}</td>
                        <td className="py-3 px-4"><StatusText value={d.status} /></td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                          {maps && <a href={maps} target="_blank" rel="noreferrer" className="inline-flex p-1.5 text-slate-500 hover:text-[#2563EB] hover:bg-blue-50 rounded-lg transition-all" title="Open Maps"><Navigation className="w-3.5 h-3.5" /></a>}
                          <button type="button" onClick={() => openHistory(d)} className="inline-flex p-1.5 text-slate-500 hover:text-[#2563EB] hover:bg-blue-50 rounded-lg cursor-pointer" title="Status History"><History className="w-3.5 h-3.5" /></button>
                          {['pending', 'assigned', 'out_for_delivery', 'failed'].includes(d.status) && (
                            <>
                              <button type="button" onClick={() => { setReassignModal(d); setReassignForm({ rider_id: d.rider_id || '', scheduled_date: d.scheduled_date, status: d.rider_id ? 'assigned' : 'pending', failure_reason: '', notes: '' }); }} className="px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer">Manage</button>
                              <button type="button" onClick={() => quickDeliver(d)} className="px-2 py-1 text-xs font-semibold text-[#16A34A] hover:bg-emerald-50 rounded-lg cursor-pointer">Deliver</button>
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
        </>
      )}

      {tab === 'schedules' && (
        schedules.length === 0 ? <EmptyState icon={CalendarClock} title="No recurring schedules" description="Create daily, weekly, weekday, or custom recurring schedules to auto-generate delivery tasks without duplicates." actionLabel="Create Schedule" onAction={() => setSchOpen(true)} /> : (
          <div className={tableWrapCls}>
            <table className="w-full text-sm">
              <thead>
                <tr className={tableHeadRowCls}>
                  <th className="py-3 px-4">Customer &amp; Location</th><th className="py-3 px-4">Frequency</th><th className="py-3 px-4">Rider</th><th className="py-3 px-4">Qty / Time</th><th className="py-3 px-4">Status</th><th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {schedules.map((sc) => (
                  <tr key={sc.id} className={tableRowCls}>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#172033]">{sc.short_name || sc.customer_name}</div>
                      <div className="text-xs text-slate-500">{sc.location_code || 'Primary'} · {sc.location_label || 'Main'}</div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div className="font-semibold">{labelize(sc.frequency)}</div>
                      {sc.frequency === 'selected_weekdays' && sc.weekdays_json && <div className="text-slate-500">{(() => { try { return JSON.parse(sc.weekdays_json).map((d: number) => WEEKDAY_LABELS[d]?.l).join(', '); } catch { return ''; } })()}</div>}
                      {sc.frequency === 'custom' && <div className="text-slate-500">Every {sc.interval_days} days</div>}
                    </td>
                    <td className="py-3 px-4 text-xs">{sc.rider_name || 'Unassigned'}</td>
                    <td className="py-3 px-4 text-xs tabular-nums">{sc.water_qty}W / {sc.bottle_qty}B {sc.preferred_time ? `· ${sc.preferred_time}` : ''}</td>
                    <td className="py-3 px-4"><StatusText value={sc.status} /></td>
                    <td className="py-3 px-4 text-right space-x-1 whitespace-nowrap">
                      {sc.status === 'active' && <button type="button" onClick={() => toggleSchedule(sc.id, 'paused')} className="px-2 py-1 text-xs font-semibold text-amber-700 hover:bg-amber-50 rounded-lg cursor-pointer">Pause</button>}
                      {sc.status === 'paused' && <button type="button" onClick={() => toggleSchedule(sc.id, 'active')} className="px-2 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 rounded-lg cursor-pointer">Resume</button>}
                      {sc.status !== 'cancelled' && <button type="button" onClick={() => toggleSchedule(sc.id, 'cancelled')} className="px-2 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer">Cancel</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* New One-Time / Smart Order Modal */}
      <Modal open={open} title="Schedule Delivery Order" onClose={() => setOpen(false)} maxWidth="max-w-xl">
        <form onSubmit={createOrder} className="space-y-3.5">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Customer *</label>
              <select className={inputCls} value={form.customer_id} onChange={async (e) => {
                const cid = e.target.value;
                setForm({ ...form, customer_id: cid, location_id: '' });
                await loadLocationsFor(cid);
              }} required>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.customer_code ? `${c.customer_code} · ` : ''}{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls}>Delivery Location</label>
              <select className={inputCls} value={form.location_id} onChange={(e) => setForm({ ...form, location_id: e.target.value })}>
                <option value="">Primary Location</option>
                {custLocations.map((l) => <option key={l.id} value={l.id}>{l.location_code} · {l.label}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls}>Assign Active Rider</label>
              <select className={inputCls} value={form.rider_id} onChange={(e) => setForm({ ...form, rider_id: e.target.value })}>
                <option value="">Leave Unassigned</option>
                {riders.map((r) => <option key={r.linked_rider_id} value={r.linked_rider_id}>{r.name}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls}>Priority</label>
              <select className={inputCls} value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                <option value="normal">Normal</option><option value="urgent">Urgent</option>
              </select>
            </div>
            <div><label className={labelCls}>Date</label><input type="date" className={inputCls} value={form.scheduled_date} onChange={(e) => setForm({ ...form, scheduled_date: e.target.value })} /></div>
            <div><label className={labelCls}>Preferred Time</label><input className={inputCls} placeholder="e.g. 10:00 AM" value={form.scheduled_time} onChange={(e) => setForm({ ...form, scheduled_time: e.target.value })} /></div>
            <div><label className={labelCls}>Water Refills Qty</label><input type="number" min={0} className={inputCls} value={form.requested_water_qty} onChange={(e) => setForm({ ...form, requested_water_qty: Number(e.target.value) })} /></div>
            <div><label className={labelCls}>New Bottles Qty</label><input type="number" min={0} className={inputCls} value={form.requested_bottle_qty} onChange={(e) => setForm({ ...form, requested_bottle_qty: Number(e.target.value) })} /></div>
          </div>
          <div><label className={labelCls}>Special Instructions / Notes</label><input className={inputCls} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Create Order</button></div>
        </form>
      </Modal>

      {/* New Recurring Schedule Modal */}
      <Modal open={schOpen} title="Create Recurring Delivery Schedule" onClose={() => setSchOpen(false)} maxWidth="max-w-xl">
        <form onSubmit={createSchedule} className="space-y-3.5">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Customer *</label>
              <select className={inputCls} value={sForm.customer_id} onChange={async (e) => {
                const cid = e.target.value;
                setSForm({ ...sForm, customer_id: cid, location_id: '' });
                await loadLocationsFor(cid);
              }} required>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.customer_code ? `${c.customer_code} · ` : ''}{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls}>Location</label>
              <select className={inputCls} value={sForm.location_id} onChange={(e) => setSForm({ ...sForm, location_id: e.target.value })}>
                <option value="">Primary Location</option>
                {custLocations.map((l) => <option key={l.id} value={l.id}>{l.location_code} · {l.label}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls}>Frequency</label>
              <select className={inputCls} value={sForm.frequency} onChange={(e) => setSForm({ ...sForm, frequency: e.target.value })}>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="selected_weekdays">Selected Weekdays</option>
                <option value="specific_dates">Specific Dates</option>
                <option value="custom">Custom Interval (Days)</option>
                <option value="one_time">One-Time</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Assigned Rider</label>
              <select className={inputCls} value={sForm.rider_id} onChange={(e) => setSForm({ ...sForm, rider_id: e.target.value })}>
                <option value="">Use Customer Default</option>
                {riders.map((r) => <option key={r.linked_rider_id} value={r.linked_rider_id}>{r.name}</option>)}
              </select>
            </div>
            <div><label className={labelCls}>Start Date</label><input type="date" className={inputCls} value={sForm.start_date} onChange={(e) => setSForm({ ...sForm, start_date: e.target.value })} required /></div>
            <div><label className={labelCls}>End Date (optional)</label><input type="date" className={inputCls} value={sForm.end_date} onChange={(e) => setSForm({ ...sForm, end_date: e.target.value })} /></div>
            <div><label className={labelCls}>Water Refills Qty</label><input type="number" min={0} className={inputCls} value={sForm.water_qty} onChange={(e) => setSForm({ ...sForm, water_qty: Number(e.target.value) })} /></div>
            <div><label className={labelCls}>Preferred Time</label><input className={inputCls} placeholder="e.g. 9:00 AM" value={sForm.preferred_time} onChange={(e) => setSForm({ ...sForm, preferred_time: e.target.value })} /></div>
          </div>

          {sForm.frequency === 'selected_weekdays' && (
            <div>
              <label className={labelCls}>Select Weekdays</label>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAY_LABELS.map((w) => {
                  const active = sForm.weekdays.includes(w.v);
                  return (
                    <button key={w.v} type="button" onClick={() => setSForm({ ...sForm, weekdays: active ? sForm.weekdays.filter((x) => x !== w.v) : [...sForm.weekdays, w.v] })} className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${active ? 'bg-[#0066E6] text-white border-[#0066E6]' : 'bg-white text-slate-600 border-slate-200'}`}>{w.l}</button>
                  );
                })}
              </div>
            </div>
          )}
          {sForm.frequency === 'specific_dates' && (
            <div><label className={labelCls}>Specific Dates (comma separated YYYY-MM-DD)</label><input className={inputCls} placeholder="2026-12-30, 2027-01-05" value={sForm.specific_dates_text} onChange={(e) => setSForm({ ...sForm, specific_dates_text: e.target.value })} /></div>
          )}
          {sForm.frequency === 'custom' && (
            <div><label className={labelCls}>Repeat Every (Days)</label><input type="number" min={1} max={90} className={inputCls} value={sForm.interval_days} onChange={(e) => setSForm({ ...sForm, interval_days: Number(e.target.value) })} /></div>
          )}
          <div><label className={labelCls}>Instructions</label><input className={inputCls} value={sForm.instructions} onChange={(e) => setSForm({ ...sForm, instructions: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setSchOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Save Schedule</button></div>
        </form>
      </Modal>

      {/* Reassign / Reschedule / Cancel Modal */}
      <Modal open={!!reassignModal} title={`Manage Order · ${reassignModal?.order_no || ''}`} onClose={() => setReassignModal(null)} maxWidth="max-w-md">
        <form onSubmit={submitReassign} className="space-y-3">
          <div>
            <label className={labelCls}>Status</label>
            <select className={inputCls} value={reassignForm.status} onChange={(e) => setReassignForm({ ...reassignForm, status: e.target.value })}>
              <option value="assigned">Assigned</option><option value="out_for_delivery">Out for Delivery</option>
              <option value="pending">Pending / Reschedule</option><option value="failed">Failed</option><option value="cancelled">Cancelled</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Rider</label>
            <select className={inputCls} value={reassignForm.rider_id} onChange={(e) => setReassignForm({ ...reassignForm, rider_id: e.target.value })}>
              <option value="">Unassigned</option>
              {riders.map((r) => <option key={r.linked_rider_id} value={r.linked_rider_id}>{r.name}</option>)}
            </select>
          </div>
          <div><label className={labelCls}>Scheduled Date</label><input type="date" className={inputCls} value={reassignForm.scheduled_date} onChange={(e) => setReassignForm({ ...reassignForm, scheduled_date: e.target.value })} /></div>
          {(reassignForm.status === 'failed' || reassignForm.status === 'pending') && (
            <div><label className={labelCls}>Reason {reassignForm.status === 'failed' ? '*' : ''}</label><input className={inputCls} placeholder="e.g. Customer unavailable / Gate closed" value={reassignForm.failure_reason} onChange={(e) => setReassignForm({ ...reassignForm, failure_reason: e.target.value })} required={reassignForm.status === 'failed'} /></div>
          )}
          <div><label className={labelCls}>Notes</label><input className={inputCls} value={reassignForm.notes} onChange={(e) => setReassignForm({ ...reassignForm, notes: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setReassignModal(null)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Update Order</button></div>
        </form>
      </Modal>

      {/* Status History Modal */}
      <Modal open={!!historyModal} title={`Status Audit History · ${historyModal?.order?.order_no || ''}`} onClose={() => setHistoryModal(null)} maxWidth="max-w-lg">
        <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto text-xs">
          {(historyModal?.items || []).length === 0 ? <p className="text-slate-400 py-6 text-center">No status history recorded.</p> : historyModal?.items.map((h) => (
            <div key={h.id} className="py-2.5 space-y-0.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#172033]">{h.previous_status ? `${labelize(h.previous_status)} → ` : ''}{labelize(h.new_status)}</span>
                <span className="text-slate-500">{formatDate(String(h.created_at).slice(0, 10))}</span>
              </div>
              {h.reason && <div className="text-rose-600 font-medium">Reason: {h.reason}</div>}
              <div className="text-slate-500">By {h.changed_by_name || 'System'} {h.notes ? `· ${h.notes}` : ''}</div>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}

// ── 5. Rider Operations & Reconciliation (Managed in Employees Module) ──────
export function RidersPage() {
  const { toast } = useToast();
  const [riders, setRiders] = useState<any[]>([]);
  const [dailySummary, setDailySummary] = useState<any[]>([]);
  const [recons, setRecons] = useState<any[]>([]);
  const [summaryDate, setSummaryDate] = useState(new Date().toISOString().slice(0, 10));
  const [reconOpen, setReconOpen] = useState(false);
  const [rForm, setRForm] = useState({ rider_id: '', issued_filled: 50, delivered_qty: 45, returned_empty: 40, cash_expected: 0, cash_collected: 0, notes: '' });

  async function load() {
    try {
      const [r, ds, rc] = await Promise.all([
        apiFetch<any[]>('/api/plant/riders'),
        apiFetch<any[] | { riders?: any[] }>(`/api/plant/riders/daily-summary?date=${summaryDate}`).catch(() => ({ riders: [] })),
        apiFetch<any[]>('/api/plant/reconciliations'),
      ]);
      const safeRiders = Array.isArray(r) ? r : [];
      const safeSummary = Array.isArray(ds) ? ds : Array.isArray(ds?.riders) ? ds.riders : [];
      const safeRecons = Array.isArray(rc) ? rc : [];
      setRiders(safeRiders);
      setDailySummary(safeSummary);
      setRecons(safeRecons);
      if (!rForm.rider_id && safeRiders[0]) setRForm((f) => ({ ...f, rider_id: safeRiders[0].id }));
    } catch (err: any) {
      toast(err.message || 'Failed to load rider operations.', 'error');
    }
  }
  useEffect(() => { load(); }, [summaryDate]);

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
        title="Rider Operations & Reconciliation"
        subtitle="Track daily rider deliveries, bottle balances, and cash collections."
        actions={
          <button type="button" onClick={() => setReconOpen(true)} className={btnPrimaryCls} disabled={riders.length === 0}>Reconcile Stock</button>
        }
      />

      <div className="flex items-start gap-3 p-4 rounded-2xl bg-blue-50/80 border border-blue-200 text-xs text-[#0D214A]">
        <MapPin className="w-4 h-4 text-[#0066E6] shrink-0 mt-0.5" />
        <div>
          <strong>Single Employee System:</strong> To add or edit riders (or change someone&apos;s designation to <em>Rider</em> or <em>Delivery Staff</em>), go to <strong>Employees &amp; Payroll → Add Employee</strong>. Active riders appear here and in all delivery dropdowns automatically without duplicate records.
        </div>
      </div>

      <div className={tableWrapCls}>
        <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-bold text-[#172033]">Daily Rider Summary</div>
          <input type="date" className="h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg" value={summaryDate} onChange={(e) => setSummaryDate(e.target.value)} />
        </div>
        {dailySummary.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">No active riders found. Add an employee with designation <strong>Rider</strong> in Employees &amp; Payroll.</div>
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr className={tableHeadRowCls}>
                <th className="py-2.5 px-4">Rider</th><th className="py-2.5 px-3 text-right">Assigned</th><th className="py-2.5 px-3 text-right">Completed</th><th className="py-2.5 px-3 text-right">Pending</th><th className="py-2.5 px-3 text-right">Failed</th><th className="py-2.5 px-3 text-right">Bottles Deliv.</th><th className="py-2.5 px-3 text-right">Empties Back</th><th className="py-2.5 px-4 text-right">Cash Collected</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {dailySummary.map((ds) => (
                <tr key={ds.rider_id} className={tableRowCls}>
                  <td className="py-2.5 px-4"><div className="font-semibold text-[#172033]">{ds.name}</div><div className="text-slate-500">{ds.area || ds.phone}</div></td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{ds.assigned || 0}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-emerald-700 font-semibold">{ds.completed || 0}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-amber-700">{ds.pending || 0}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-rose-600">{ds.failed || 0}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{ds.bottles_delivered || 0}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{ds.empties_collected || 0}</td>
                  <td className="py-2.5 px-4 text-right tabular-nums font-bold text-[#16A34A]">{formatPKR(ds.cash_collected || 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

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
