import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  HelpCircle,
  LayoutDashboard,
  Mail,
  MapPin,
  Navigation,
  Package,
  Phone,
  RefreshCw,
  Truck,
  User as UserIcon,
  Wallet,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { buildGoogleMapsUrl, formatDate, formatPKR, labelize } from '../lib/format';
import { AppShell, type NavItem } from '../components/AppShell';
import { CircularProgressRing, WATERPRO_ASSETS, WaterProHeroBanner } from '../components/WaterProBrand';
import {
  AnimatedNumber,
  btnNavyCls,
  btnPrimaryCls,
  btnSecondaryCls,
  cardCls,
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
  tableRowCls,
  tableWrapCls,
  useToast,
} from '../components/ui';
import { ProfilePage } from './ProfilePage';
import type { AuthSession } from './AuthPage';

const RIDER_NAV: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { key: 'deliveries', label: 'My Deliveries', shortLabel: 'Deliveries', icon: Truck },
  { key: 'earnings', label: 'Earnings', shortLabel: 'Earnings', icon: Wallet },
  { key: 'profile', label: 'Profile', shortLabel: 'Profile', icon: UserIcon },
  { key: 'support', label: 'Support', icon: HelpCircle },
];

const FAILURE_REASONS = [
  'Customer not available',
  'Phone not reachable',
  'Door locked / closed',
  'Wrong or incomplete address',
  'Customer refused delivery',
  'No empty bottles ready',
  'Payment issue',
  'Other',
];

function safeMapsHref(mapsUrl?: string | null, fallback?: string | null): string | null {
  const raw = String(mapsUrl || '').trim();
  if (raw) {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return raw;
    } catch {
      // fall through
    }
  }
  return fallback || null;
}

type SectionKey = 'urgent' | 'todayScheduled' | 'dailyRegular' | 'weeklyScheduled' | 'pending' | 'completed';

export function RiderPortal({
  session,
  onSessionUpdate,
  onLogout,
}: {
  session: AuthSession;
  onSessionUpdate?: (data: any) => void;
  onLogout: () => void;
}) {
  const { toast } = useToast();
  const [active, setActive] = useState('dashboard');
  const [search, setSearch] = useState('');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<any>(null);
  const [sectionKey, setSectionKey] = useState<SectionKey>('todayScheduled');
  const [form, setForm] = useState({
    status: 'delivered',
    delivered_water_qty: 0,
    delivered_bottle_qty: 0,
    returned_empty_qty: 0,
    collected_amount: 0,
    payment_method: 'cash',
    failure_reason: '',
    failure_reason_custom: '',
    issue_notes: '',
    proof_note: '',
    proof_photo: '',
    notes: '',
  });

  async function load() {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch('/api/plant/rider/portal');
      setData(res);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  function openComplete(order: any) {
    setSelected(order);
    setForm({
      status: order.status === 'failed' ? 'delivered' : 'delivered',
      delivered_water_qty: Number(order.requested_water_qty || 0),
      delivered_bottle_qty: Number(order.requested_bottle_qty || 0),
      returned_empty_qty: Number(order.requested_water_qty || 0),
      collected_amount: Number(order.total_amount || 0),
      payment_method: order.payment_method || 'cash',
      failure_reason: '',
      failure_reason_custom: '',
      issue_notes: order.issue_notes || '',
      proof_note: order.proof_note || '',
      proof_photo: '',
      notes: order.notes || '',
    });
  }

  function handleProofPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 250 * 1024) {
      toast('Proof photo must be 250KB or smaller.', 'error');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setForm((prev) => ({ ...prev, proof_photo: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  }

  async function submitUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    const resolvedFailureReason =
      form.failure_reason === 'Other' ? form.failure_reason_custom.trim() : form.failure_reason.trim();
    if (form.status === 'failed' && !resolvedFailureReason) {
      toast('Please select or enter a failure reason.', 'error');
      return;
    }
    try {
      await apiFetch(`/api/plant/deliveries/${selected.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: form.status,
          delivered_water_qty: Number(form.delivered_water_qty),
          delivered_bottle_qty: Number(form.delivered_bottle_qty),
          returned_empty_qty: Number(form.returned_empty_qty),
          collected_amount: Number(form.collected_amount),
          payment_method: form.payment_method,
          failure_reason: resolvedFailureReason || undefined,
          issue_notes: form.issue_notes.trim() || undefined,
          proof_note: form.proof_note.trim() || undefined,
          proof_photo: form.proof_photo || undefined,
          notes: form.notes.trim(),
        }),
      });
      toast(`Order ${selected.order_no} updated.`, 'success');
      setSelected(null);
      void load();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  }

  async function markOutForDelivery(order: any) {
    try {
      await apiFetch(`/api/plant/deliveries/${order.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'out_for_delivery' }),
      });
      toast('Marked out for delivery.', 'info');
      void load();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  }

  const todayDeliveries: any[] = data?.deliveries || [];
  const upcomingDeliveries: any[] = data?.upcomingDeliveries || [];
  const recentCompleted: any[] = data?.recentCompleted || [];
  const sections: Record<SectionKey, any[]> = data?.sections || {
    urgent: todayDeliveries.filter((d) => d.priority === 'urgent' && !['delivered', 'partially_delivered', 'cancelled'].includes(d.status)),
    todayScheduled: todayDeliveries,
    dailyRegular: todayDeliveries.filter((d) => d.delivery_type === 'daily_regular'),
    weeklyScheduled: [...todayDeliveries, ...upcomingDeliveries].filter((d) => d.delivery_type === 'weekly_scheduled'),
    pending: todayDeliveries.filter((d) => ['pending', 'assigned', 'out_for_delivery', 'failed'].includes(d.status)),
    completed: todayDeliveries.filter((d) => ['delivered', 'partially_delivered'].includes(d.status)),
  };
  const summary = data?.summary || {};
  const monthSummary = data?.monthSummary || {};

  const firstName = (session.user.name || 'Rider').trim().split(' ')[0];

  const schedulePreview = useMemo(
    () => [...sections.urgent, ...todayDeliveries.filter((d) => d.priority !== 'urgent'), ...upcomingDeliveries].slice(0, 6),
    [sections.urgent, todayDeliveries, upcomingDeliveries],
  );

  const sectionTabs: Array<{ key: SectionKey; label: string; count: number; urgent?: boolean }> = [
    { key: 'urgent', label: 'Urgent', count: sections.urgent.length, urgent: true },
    { key: 'todayScheduled', label: 'Today', count: sections.todayScheduled.length },
    { key: 'dailyRegular', label: 'Daily Regular', count: sections.dailyRegular.length },
    { key: 'weeklyScheduled', label: 'Weekly', count: sections.weeklyScheduled.length },
    { key: 'pending', label: 'Pending', count: sections.pending.length },
    { key: 'completed', label: 'Completed', count: sections.completed.length },
  ];

  const filteredDeliveries = useMemo(() => {
    const source = sections[sectionKey] || [];
    const q = search.trim().toLowerCase();
    if (!q) return source;
    return source.filter(
      (d) =>
        (d.short_name || '').toLowerCase().includes(q) ||
        (d.customer_name || '').toLowerCase().includes(q) ||
        (d.customer_code || '').toLowerCase().includes(q) ||
        (d.location_code || '').toLowerCase().includes(q) ||
        (d.order_no || '').toLowerCase().includes(q) ||
        (d.area || '').toLowerCase().includes(q) ||
        (d.customer_address || '').toLowerCase().includes(q),
    );
  }, [sections, sectionKey, search]);

  const perfLabel =
    (monthSummary.totalAssigned || 0) === 0
      ? 'Ready for Dispatch'
      : (monthSummary.completionRatePct || 0) >= 85
        ? 'On Track!'
        : (monthSummary.completionRatePct || 0) >= 60
          ? 'Good Progress'
          : 'Needs Focus';

  const renderDeliveryCard = (d: any, idx: number) => {
    const fallbackMaps = buildGoogleMapsUrl(d.location_address || d.customer_address, d.location_lat ?? d.lat, d.location_lng ?? d.lng);
    const mapsUrl = safeMapsHref(d.location_maps_url || d.maps_url, fallbackMaps);
    const isDone = ['delivered', 'partially_delivered', 'cancelled'].includes(d.status);
    const displayName = d.short_name || d.customer_name;
    const addressLine = d.location_address || d.customer_address || '';
    return (
      <motion.div
        key={d.id}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, delay: Math.min(idx * 0.04, 0.24) }}
        className={`${cardCls} p-4 sm:p-5 space-y-3 hover:-translate-y-0.5 ${d.priority === 'urgent' && !isDone ? 'ring-2 ring-rose-300/70' : ''}`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-mono font-bold text-[#0066E6]">{d.order_no}</span>
              {d.customer_code && <span className="text-[10px] font-mono font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">{d.customer_code}</span>}
              {d.location_code && <span className="text-[10px] font-mono font-semibold text-sky-700 bg-sky-50 px-1.5 py-0.5 rounded">{d.location_code}</span>}
              {d.priority === 'urgent' && (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded">
                  <AlertTriangle className="w-2.5 h-2.5" /> Urgent
                </span>
              )}
            </div>
            <div className="text-base font-extrabold text-[#0A204C] truncate mt-0.5">{displayName}</div>
            {d.short_name && d.short_name !== d.customer_name && (
              <div className="text-[11px] text-[#5A759E] truncate">{d.customer_name}</div>
            )}
          </div>
          <StatusText value={d.status} />
        </div>

        <div className="space-y-1.5 text-xs text-[#3B5680]">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-[#0066E6] shrink-0" />
              <a href={`tel:${d.customer_phone}`} className="text-[#0066E6] hover:underline font-semibold">
                {d.customer_phone}
              </a>
            </div>
            <span className="text-[11px] font-medium text-[#5A759E]">{formatDate(d.scheduled_date)}{d.scheduled_time ? ` · ${d.scheduled_time}` : ''}</span>
          </div>
          <div className="flex items-start gap-2">
            <MapPin className="w-3.5 h-3.5 text-[#5A759E] mt-0.5 shrink-0" />
            <div>
              {d.location_label && <span className="font-semibold text-[#0A204C]">{d.location_label}: </span>}
              <span>{addressLine || 'No address saved'}</span>
              {(d.area || d.landmark) && (
                <div className="text-[11px] text-[#5A759E]">
                  {[d.area, d.landmark ? `Near ${d.landmark}` : ''].filter(Boolean).join(' · ')}
                </div>
              )}
            </div>
          </div>
          {d.special_instructions && (
            <div className="bg-amber-50/80 border border-amber-200/80 text-amber-900 rounded-lg px-2.5 py-1.5 text-[11px]">
              <strong>Note:</strong> {d.special_instructions}
            </div>
          )}
          {d.failure_reason && d.status === 'failed' && (
            <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-lg px-2.5 py-1.5 text-[11px]">
              <strong>Failure reason:</strong> {d.failure_reason}
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 text-center bg-[#F3F8FE] border border-[#E1ECF8] rounded-xl p-2.5 text-xs">
          <div>
            <div className="text-[#5A759E]">Refills</div>
            <div className="font-bold tabular-nums text-[#0A204C]">{d.requested_water_qty}</div>
          </div>
          <div>
            <div className="text-[#5A759E]">New</div>
            <div className="font-bold tabular-nums text-[#0A204C]">{d.requested_bottle_qty}</div>
          </div>
          <div>
            <div className="text-[#5A759E]">Amount</div>
            <div className="font-bold tabular-nums text-[#0066E6]">{formatPKR(d.total_amount)}</div>
          </div>
        </div>

        {!isDone && (
          <div className="space-y-2 pt-0.5">
            <div className="grid grid-cols-2 gap-2">
              {mapsUrl ? (
                <a href={mapsUrl} target="_blank" rel="noreferrer" className={`${btnSecondaryCls} text-xs py-2`}>
                  <Navigation className="w-3.5 h-3.5 text-[#0066E6]" /> Navigate
                </a>
              ) : (
                <button type="button" disabled className={`${btnSecondaryCls} text-xs py-2 opacity-50`}>
                  No Map Pin
                </button>
              )}
              {d.status === 'assigned' || d.status === 'pending' ? (
                <button
                  type="button"
                  onClick={() => void markOutForDelivery(d)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[42px] text-xs font-semibold bg-gradient-to-r from-[#06B6D4] to-[#0066E6] text-white rounded-xl shadow-[0_6px_16px_-6px_rgba(6,182,212,0.55)] hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer"
                >
                  <Truck className="w-3.5 h-3.5" /> Start Route
                </button>
              ) : (
                <button type="button" onClick={() => openComplete(d)} className={`${btnPrimaryCls} text-xs py-2`}>
                  <CheckCircle2 className="w-3.5 h-3.5" /> {d.status === 'failed' ? 'Retry / Update' : 'Complete'}
                </button>
              )}
            </div>
            {(d.status === 'assigned' || d.status === 'pending') && (
              <button
                type="button"
                onClick={() => openComplete(d)}
                className="w-full py-2 min-h-[38px] text-xs font-semibold text-[#059669] bg-emerald-50/70 border border-emerald-200 rounded-xl hover:bg-emerald-50 active:scale-[0.98] transition-all cursor-pointer"
              >
                Confirm Delivery & Payment
              </button>
            )}
          </div>
        )}

        {isDone && (
          <div className="text-xs text-[#4A648C] pt-2 border-t border-[#EEF4FB]">
            Delivered: <strong>{d.delivered_water_qty}</strong> refills · Empties returned:{' '}
            <strong>{d.returned_empty_qty}</strong> · Collected:{' '}
            <strong className="text-[#059669]">{formatPKR(d.collected_amount)}</strong> ({labelize(d.payment_method)})
          </div>
        )}
      </motion.div>
    );
  };

  return (
    <AppShell
      brandTitle="WaterPro"
      panelSubtitle="Rider Panel"
      sidebarTagline={'Deliver Pure\nLive Healthy'}
      workspaceLabel={session.plant?.name || 'Rider Portal'}
      user={session.user}
      navItems={RIDER_NAV}
      mobileNavKeys={['dashboard', 'deliveries', 'earnings', 'profile']}
      activeKey={active}
      onSelect={setActive}
      onLogout={onLogout}
      searchValue={search}
      onSearchChange={setSearch}
    >
      {error && (
        <div className="mb-4 bg-rose-50 border border-rose-200 text-rose-700 text-sm rounded-2xl p-4 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button type="button" onClick={() => void load()} className={btnSecondaryCls}>
            <RefreshCw className="w-4 h-4" /> Retry
          </button>
        </div>
      )}

      {/* ── Dashboard Tab ───────────────────────────────────────────────── */}
      {active === 'dashboard' && (
        <div className="space-y-5">
          <WaterProHeroBanner
            title={<>Welcome, {firstName}!</>}
            subtitle="Let's deliver clean water with care. Track your route, bottle drops, and earnings."
            imageSrc={WATERPRO_ASSETS.riderBanner}
            imageAlt="WaterPro delivery rider carrying 19L water bottle"
            imagePosition="right center"
            action={
              <button type="button" onClick={() => setActive('deliveries')} className={btnNavyCls}>
                View Deliveries <ArrowRight className="w-4 h-4" />
              </button>
            }
          />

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
                  label="Today's Deliveries"
                  value={summary.assigned || 0}
                  hint={`${summary.completed || 0} completed today`}
                  icon={Package}
                  tone="amber"
                />
                <StatCard
                  label="Total Earnings"
                  value={formatPKR(monthSummary.cashCollected || 0)}
                  hint={`Collected this month · Salary ${formatPKR(monthSummary.salaryPaid || 0)}`}
                  icon={Wallet}
                  tone="green"
                />
                <StatCard
                  label="Pending Deliveries"
                  value={summary.pending || 0}
                  hint={`${summary.remaining_bottles || 0} bottles remaining`}
                  icon={Clock}
                  tone="blue"
                />
              </div>

              {/* Bottom Split: Delivery Schedule + Your Performance Ring */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                <div className={`${cardCls} lg:col-span-8 flex flex-col overflow-hidden min-w-0`}>
                  <div className="px-5 py-4 border-b border-[#EBF2FA] flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-[16px] font-extrabold text-[#0A204C]">Delivery Schedule</h2>
                      <p className="text-xs text-[#5A759E]">Today and upcoming assigned stops</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActive('deliveries')}
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#0066E6] hover:text-[#0044A8] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      View All <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {schedulePreview.length === 0 ? (
                    <div className="p-10 text-center text-sm text-[#5A759E] flex-1 flex flex-col items-center justify-center">
                      <Truck className="w-8 h-8 text-[#6BB6FF] mb-2" />
                      <p className="font-semibold text-[#0A204C]">No deliveries assigned yet</p>
                      <p className="text-xs mt-1">Tap refresh once your plant manager assigns stops.</p>
                    </div>
                  ) : (
                    <div className="divide-y divide-[#EEF4FB] flex-1">
                      {schedulePreview.map((d) => {
                        const isDone = ['delivered', 'partially_delivered'].includes(d.status);
                        const isEnRoute = d.status === 'out_for_delivery';
                        const totalQty = (d.requested_water_qty || 0) + (d.requested_bottle_qty || 0);
                        return (
                          <div
                            key={d.id}
                            className="px-4 sm:px-5 py-3.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 hover:bg-[#F3F8FE] transition-colors"
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <div
                                className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                                  isDone
                                    ? 'bg-emerald-50 text-[#059669]'
                                    : isEnRoute
                                      ? 'bg-sky-50 text-[#0066E6]'
                                      : 'bg-amber-50 text-[#D97706]'
                                }`}
                              >
                                {isDone ? (
                                  <CheckCircle2 className="w-4 h-4" />
                                ) : isEnRoute ? (
                                  <Truck className="w-4 h-4" />
                                ) : (
                                  <Clock className="w-4 h-4" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-bold text-[#0A204C] truncate">
                                  {d.customer_name}
                                </div>
                                <div className="text-xs text-[#5A759E] truncate">
                                  {formatDate(d.scheduled_date)} · {d.order_no}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-3 shrink-0 ml-auto">
                              <span className="text-xs font-bold text-[#0D214A] tabular-nums whitespace-nowrap">
                                {totalQty} {totalQty === 1 ? 'Bottle' : 'Bottles'}
                              </span>
                              {!isDone && !['cancelled', 'failed'].includes(d.status) ? (
                                <button
                                  type="button"
                                  onClick={() => openComplete(d)}
                                  className="px-3 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg bg-[#EFF6FF] text-[#0066E6] hover:bg-[#DCEBFA] active:scale-95 transition-all cursor-pointer"
                                >
                                  Update
                                </button>
                              ) : (
                                <StatusText value={d.status} />
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Right: Your Performance Ring */}
                <div className={`${cardCls} lg:col-span-4 p-5 sm:p-6 flex flex-col justify-between`}>
                  <div>
                    <h2 className="text-[16px] font-extrabold text-[#0A204C]">Your Performance</h2>
                    <p className="text-xs text-[#5A759E] mt-0.5">Monthly delivery completion rate</p>
                  </div>

                  <div className="py-5 flex items-center justify-center">
                    <CircularProgressRing
                      percentage={monthSummary.completionRatePct || 0}
                      size={152}
                      strokeWidth={15}
                      color="#059669"
                      trackColor="#DCEBF8"
                      sublabel={perfLabel}
                    />
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#F3F8FE] border border-[#E1ECF8]">
                      <span className="text-[#4A648C] font-medium">Completed this month</span>
                      <span className="font-bold text-[#0A204C] tabular-nums">
                        {monthSummary.completed || 0} / {monthSummary.totalAssigned || 0}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#F3F8FE] border border-[#E1ECF8]">
                      <span className="text-[#4A648C] font-medium">Cash due today</span>
                      <span className="font-bold text-[#D97706] tabular-nums">
                        {formatPKR(summary.cash_outstanding || 0)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ── My Deliveries Tab (6 Mobile-Friendly Sections) ──────────────── */}
      {active === 'deliveries' && (
        <div className="space-y-4">
          <PageHeader
            title="My Deliveries"
            subtitle="Urgent stops, daily regulars, weekly schedules, pending drops, and completed runs."
            actions={
              <button type="button" onClick={() => void load()} className={btnSecondaryCls}>
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
              </button>
            }
          />

          {/* Daily Rider Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-center text-xs">
            {[
              { label: 'Assigned', value: summary.assigned || 0, tone: 'text-[#0A204C]' },
              { label: 'Completed', value: summary.completed || 0, tone: 'text-emerald-700' },
              { label: 'Pending', value: summary.pending || 0, tone: 'text-amber-600' },
              { label: 'Failed', value: summary.failed || 0, tone: 'text-rose-600' },
              { label: 'Partial', value: summary.partially_delivered || 0, tone: 'text-indigo-600' },
              { label: 'Delivered', value: `${summary.bottles_delivered || 0}/${summary.bottles_assigned || 0}`, tone: 'text-[#0066E6]' },
              { label: 'Empties', value: summary.empties_collected || 0, tone: 'text-[#0A204C]' },
              { label: 'Collected', value: formatPKR(summary.cash_collected || 0), tone: 'text-emerald-700' },
            ].map((item) => (
              <div key={item.label} className="bg-white border border-[#DCEBF8] rounded-xl px-2.5 py-2 shadow-xs">
                <div className="text-[10px] font-semibold text-[#5A759E] uppercase">{item.label}</div>
                <div className={`text-sm font-extrabold tabular-nums mt-0.5 ${item.tone}`}>{item.value}</div>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto pb-1">
            <div className={`${filterBarCls} inline-flex min-w-max`}>
              {sectionTabs.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setSectionKey(t.key)}
                  className={`${filterBtnCls(sectionKey === t.key)} whitespace-nowrap`}
                >
                  {t.urgent && t.count > 0 && <AlertTriangle className="w-3 h-3 inline mr-1 -mt-0.5" />}
                  {t.label} ({t.count})
                </button>
              ))}
            </div>
          </div>

          {filteredDeliveries.length === 0 ? (
            <EmptyState
              icon={Truck}
              title="No deliveries in this section"
              description={search ? 'Try clearing the search bar to see all assigned stops.' : 'New assignments from your plant manager will appear here.'}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredDeliveries.map((d, idx) => renderDeliveryCard(d, idx))}
            </div>
          )}
        </div>
      )}

      {/* ── Earnings Tab ────────────────────────────────────────────────── */}
      {active === 'earnings' && (
        <div className="space-y-5">
          <PageHeader
            title="Earnings & Collections"
            subtitle="Track monthly cash collections, salary payouts, and completed deliveries."
            actions={
              <button type="button" onClick={() => void load()} className={btnSecondaryCls}>
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
              </button>
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              label="Cash Collected (Month)"
              value={formatPKR(monthSummary.cashCollected || 0)}
              icon={Wallet}
              tone="green"
            />
            <StatCard
              label="Base Salary"
              value={formatPKR(monthSummary.baseSalary || 0)}
              icon={CheckCircle2}
              tone="blue"
            />
            <StatCard
              label="Salary Paid (Month)"
              value={formatPKR(monthSummary.salaryPaid || 0)}
              icon={Package}
              tone="purple"
            />
            <StatCard
              label="Cash Due Today"
              value={formatPKR(summary.cash_outstanding || 0)}
              hint={`${summary.cash_collected ? formatPKR(summary.cash_collected) : 'PKR 0'} collected today`}
              icon={Clock}
              tone="amber"
            />
          </div>

          <div className={tableWrapCls}>
            <div className="px-5 py-4 border-b border-[#EBF2FA] flex items-center justify-between">
              <h2 className="text-[16px] font-extrabold text-[#0A204C]">Recent Completed Deliveries</h2>
              <span className="text-xs font-semibold text-[#5A759E] tabular-nums">
                <AnimatedNumber value={recentCompleted.length} /> records
              </span>
            </div>

            {recentCompleted.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#5A759E]">No completed deliveries recorded yet.</div>
            ) : (
              <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className={tableHeadRowCls}>
                      <tr>
                        <th className="px-5 py-3">Order #</th>
                        <th className="px-4 py-3">Customer</th>
                        <th className="px-4 py-3 text-right">Refills</th>
                        <th className="px-4 py-3">Method</th>
                        <th className="px-4 py-3 text-right">Collected</th>
                        <th className="px-5 py-3 text-right">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF4FB]">
                      {recentCompleted.map((r) => (
                        <tr key={r.id} className={tableRowCls}>
                          <td className="px-5 py-3.5 font-mono text-xs font-semibold text-[#0066E6]">{r.order_no}</td>
                          <td className="px-4 py-3.5 font-semibold text-[#0D214A]">{r.customer_name}</td>
                          <td className="px-4 py-3.5 text-right tabular-nums text-[#3B5680]">{r.delivered_water_qty}</td>
                          <td className="px-4 py-3.5 text-xs text-[#4A648C]">{labelize(r.payment_method)}</td>
                          <td className="px-4 py-3.5 text-right font-bold tabular-nums text-[#059669]">
                            {formatPKR(r.collected_amount)}
                          </td>
                          <td className="px-5 py-3.5 text-right text-xs text-[#5A759E]">
                            {formatDate(r.scheduled_date)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="md:hidden divide-y divide-[#EEF4FB]">
                  {recentCompleted.map((r) => (
                    <div key={r.id} className="p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#0A204C] truncate">{r.customer_name}</div>
                        <div className="text-xs text-[#5A759E]">
                          {r.order_no} · {r.delivered_water_qty} refills · {formatDate(r.scheduled_date)}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-bold text-[#059669] tabular-nums">{formatPKR(r.collected_amount)}</div>
                        <div className="text-[11px] text-[#5A759E]">{labelize(r.payment_method)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ── Profile Tab ─────────────────────────────────────────────────── */}
      {active === 'profile' && (
        <ProfilePage
          user={session.user}
          onUpdated={(d) => onSessionUpdate?.({ ...session, ...d })}
        />
      )}

      {/* ── Support Tab ─────────────────────────────────────────────────── */}
      {active === 'support' && (
        <div className="space-y-5">
          <PageHeader
            title="Rider Support"
            subtitle="Contact your plant supervisor if you need route changes or payment help."
          />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className={`${cardCls} p-5 flex items-start gap-3.5`}>
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#0084FF] to-[#0052BA] text-white flex items-center justify-center shrink-0">
                <Phone className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#5A759E]">Plant Phone</div>
                {session.plant?.phone ? (
                  <a href={`tel:${session.plant.phone}`} className="text-sm font-bold text-[#0066E6] hover:underline break-all">
                    {session.plant.phone}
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
                {(session.plant?.admin_email || session.plant?.email) ? (
                  <a href={`mailto:${session.plant.admin_email || session.plant.email}`} className="text-sm font-bold text-[#0066E6] hover:underline break-all">
                    {session.plant.admin_email || session.plant.email}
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
                <div className="text-sm font-bold text-[#0A204C]">
                  {session.plant?.address || session.plant?.city || 'Main Water Plant'}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Complete / Update Delivery Modal ──────────────────────────────── */}
      <Modal
        open={!!selected}
        title={`Update ${selected?.order_no || ''}`}
        subtitle={selected?.short_name || selected?.customer_name}
        onClose={() => setSelected(null)}
      >
        <form onSubmit={submitUpdate} className="space-y-3.5 max-h-[75vh] overflow-y-auto pr-1">
          <div>
            <label className={labelCls}>Delivery Status</label>
            <select
              className={inputCls}
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
            >
              <option value="delivered">Delivered</option>
              <option value="partially_delivered">Partially Delivered</option>
              <option value="pending">Pending / Reschedule</option>
              <option value="failed">Failed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>

          {(form.status === 'failed' || form.status === 'pending') && (
            <div className="space-y-2.5 bg-rose-50/50 border border-rose-200/80 rounded-xl p-3">
              <div>
                <label className={labelCls}>
                  {form.status === 'failed' ? 'Failure Reason (Required)' : 'Reason for Keeping Pending'}
                </label>
                <select
                  className={inputCls}
                  value={form.failure_reason}
                  onChange={(e) => setForm({ ...form, failure_reason: e.target.value })}
                  required={form.status === 'failed'}
                >
                  <option value="">Select reason...</option>
                  {FAILURE_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
              {form.failure_reason === 'Other' && (
                <div>
                  <label className={labelCls}>Specify Reason</label>
                  <input
                    className={inputCls}
                    placeholder="Enter specific reason"
                    value={form.failure_reason_custom}
                    onChange={(e) => setForm({ ...form, failure_reason_custom: e.target.value })}
                    required={form.status === 'failed'}
                  />
                </div>
              )}
            </div>
          )}

          {['delivered', 'partially_delivered'].includes(form.status) && (
            <>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className={labelCls}>Water Qty</label>
                  <input
                    type="number"
                    min={0}
                    className={inputCls}
                    value={form.delivered_water_qty}
                    onChange={(e) => setForm({ ...form, delivered_water_qty: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label className={labelCls}>New Bottles</label>
                  <input
                    type="number"
                    min={0}
                    className={inputCls}
                    value={form.delivered_bottle_qty}
                    onChange={(e) => setForm({ ...form, delivered_bottle_qty: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label className={labelCls}>Empties Back</label>
                  <input
                    type="number"
                    min={0}
                    className={inputCls}
                    value={form.returned_empty_qty}
                    onChange={(e) => setForm({ ...form, returned_empty_qty: Number(e.target.value) })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Cash / Payment Collected</label>
                  <input
                    type="number"
                    min={0}
                    className={inputCls}
                    value={form.collected_amount}
                    onChange={(e) => setForm({ ...form, collected_amount: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label className={labelCls}>Method</label>
                  <select
                    className={inputCls}
                    value={form.payment_method}
                    onChange={(e) => setForm({ ...form, payment_method: e.target.value })}
                  >
                    <option value="cash">Cash</option>
                    <option value="jazzcash">JazzCash</option>
                    <option value="easypaisa">Easypaisa</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="credit">Credit / Due</option>
                  </select>
                </div>
              </div>
            </>
          )}

          <div>
            <label className={labelCls}>Proof Note (optional)</label>
            <input
              className={inputCls}
              placeholder="e.g., Left with guard / received by Mr. Ali"
              value={form.proof_note}
              onChange={(e) => setForm({ ...form, proof_note: e.target.value })}
            />
          </div>
          <div>
            <label className={labelCls}>Proof Photo (optional, image ≤ 250KB)</label>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={handleProofPhoto}
              className="w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-blue-50 file:text-[#0066E6] file:font-semibold"
            />
            {form.proof_photo && <div className="text-[11px] text-emerald-600 mt-1">Photo attached.</div>}
          </div>
          <div>
            <label className={labelCls}>Issue / Exception Notes (optional)</label>
            <input
              className={inputCls}
              value={form.issue_notes}
              onChange={(e) => setForm({ ...form, issue_notes: e.target.value })}
            />
          </div>
          <div>
            <label className={labelCls}>Delivery Notes</label>
            <input
              className={inputCls}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSelected(null)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" className={btnPrimaryCls}>
              Submit Update
            </button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
