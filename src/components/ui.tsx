import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'framer-motion';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileDown,
  FileSpreadsheet,
  Info,
  X,
} from 'lucide-react';
import { exportRowsToExcel, exportRowsToPDF } from '../lib/format';

// ── Shared WaterPro Visual & Interactive Style Tokens ────────────────────────
export const inputCls =
  'w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[#F6FAFF] border border-[#D4E4F6] rounded-xl text-[#0D214A] placeholder:text-[#6B84A8] hover:border-[#A9CAE8] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#0066E6]/12 focus:border-[#0066E6] disabled:opacity-60 disabled:cursor-not-allowed transition-all duration-150';

export const labelCls = 'block text-xs font-semibold text-[#1D355E] mb-1.5';

export const btnPrimaryCls =
  'saas-btn-sheen inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] text-sm font-semibold text-white bg-gradient-to-r from-[#007BFF] via-[#0061DE] to-[#0044A8] shadow-[0_8px_20px_-6px_rgba(0,97,222,0.58)] hover:shadow-[0_12px_26px_-6px_rgba(0,97,222,0.68)] hover:-translate-y-[1px] active:translate-y-0 active:scale-[0.98] rounded-xl transition-all duration-150 disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap shrink-0 cursor-pointer';

export const btnNavyCls =
  'saas-btn-sheen inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] text-sm font-bold text-white bg-gradient-to-r from-[#06367F] to-[#0A53B8] shadow-[0_8px_20px_-6px_rgba(6,54,127,0.58)] hover:shadow-[0_12px_26px_-6px_rgba(6,54,127,0.7)] hover:-translate-y-[1px] active:translate-y-0 active:scale-[0.98] rounded-full transition-all duration-150 disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap shrink-0 cursor-pointer';

export const btnSecondaryCls =
  'inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] text-sm font-semibold text-[#1D355E] bg-white border border-[#D4E4F6] shadow-[0_1px_3px_rgba(10,35,80,0.03)] hover:bg-[#EFF6FF] hover:border-[#9EC4EE] hover:text-[#0066E6] hover:shadow-[0_6px_16px_-8px_rgba(0,102,230,0.25)] active:scale-[0.98] rounded-xl transition-all duration-150 disabled:opacity-45 disabled:pointer-events-none whitespace-nowrap shrink-0 cursor-pointer';

export const cardCls =
  'bg-white rounded-[20px] border border-[#DCE8F6] shadow-[0_2px_6px_rgba(10,35,80,0.025),0_12px_28px_-16px_rgba(0,75,165,0.16)] transition-all duration-200 hover:shadow-[0_16px_34px_-16px_rgba(0,102,230,0.22),0_4px_12px_-6px_rgba(10,35,80,0.04)] hover:border-[#BFD8F4]';

export const tableWrapCls =
  'bg-white rounded-[20px] border border-[#DCE8F6] shadow-[0_2px_6px_rgba(10,35,80,0.025),0_12px_28px_-16px_rgba(0,75,165,0.14)] overflow-x-auto';

export const tableHeadRowCls =
  'bg-[#F2F7FD] border-b border-[#E1ECF8] text-[11px] uppercase tracking-wider font-bold text-[#4A648C] text-left';

export const tableRowCls =
  'transition-colors duration-150 hover:bg-[#F3F8FE]';

export const filterBarCls =
  'flex flex-wrap items-center gap-1 p-1 bg-[#E5EFFA] border border-[#D4E4F6] rounded-xl w-fit max-w-full';

export const filterBtnCls = (active: boolean) =>
  `px-3 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg transition-all duration-150 active:scale-[0.97] whitespace-nowrap cursor-pointer ${
    active
      ? 'bg-white text-[#0066E6] shadow-[0_2px_8px_-2px_rgba(0,102,230,0.2)] ring-1 ring-[#CFE4FA]'
      : 'text-[#3B5680] hover:text-[#0A204C] hover:bg-white/60'
  }`;

export const chartTooltipProps = {
  contentStyle: {
    backgroundColor: 'rgba(255, 255, 255, 0.98)',
    border: '1px solid #D4E4F6',
    borderRadius: '14px',
    boxShadow: '0 14px 32px -12px rgba(0, 45, 110, 0.22)',
    fontSize: '12px',
    color: '#0D214A',
    padding: '8px 12px',
  },
  cursor: { fill: 'rgba(0, 115, 240, 0.06)', stroke: '#7CC0FF', strokeWidth: 1 },
};

// ── Animated Counter ─────────────────────────────────────────────────────────
export function AnimatedNumber({ value }: { value: string | number }) {
  const prefersReduced = useReducedMotion();
  const str = String(value ?? '');
  const match = str.match(/^([^0-9-]*)(-?[\d,]+(?:\.\d+)?)(.*)$/);
  const [display, setDisplay] = useState(str);
  const lastTargetRef = useRef<number | null>(null);

  useEffect(() => {
    if (prefersReduced || !match) {
      setDisplay(str);
      return;
    }

    const prefix = match[1];
    const numRaw = match[2];
    const suffix = match[3];
    const target = Number(numRaw.replace(/,/g, ''));

    if (!Number.isFinite(target)) {
      setDisplay(str);
      return;
    }

    const decimals = numRaw.includes('.') ? numRaw.split('.')[1].length : 0;
    const hasComma = numRaw.includes(',');
    const startVal = lastTargetRef.current !== null ? lastTargetRef.current : 0;
    lastTargetRef.current = target;

    if (startVal === target) {
      setDisplay(str);
      return;
    }

    const duration = 640;
    const startTime = performance.now();
    let rafId = 0;

    const format = (n: number) => {
      const fixed = n.toFixed(decimals);
      if (!hasComma) return `${prefix}${fixed}${suffix}`;
      const [intPart, decPart] = fixed.split('.');
      const withCommas = Number(intPart).toLocaleString('en-US');
      return `${prefix}${decPart !== undefined ? `${withCommas}.${decPart}` : withCommas}${suffix}`;
    };

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = startVal + (target - startVal) * eased;
      setDisplay(progress < 1 ? format(current) : str);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [str, prefersReduced]);

  return <>{display}</>;
}

// ── Toast System ─────────────────────────────────────────────────────────────
type ToastType = 'success' | 'error' | 'info';
interface ToastItem { id: number; type: ToastType; message: string; }

const ToastContext = createContext<{
  toast: (message: string, type?: ToastType) => void;
}>({ toast: () => {} });

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const toast = useCallback((message: string, type: ToastType = 'success') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setItems((prev) => [...prev.slice(-3), { id, type, message }]);
    window.setTimeout(() => {
      setItems((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const toastStyle: Record<ToastType, string> = {
    success: 'bg-emerald-50 text-[#059669] ring-emerald-500/20',
    error: 'bg-rose-50 text-rose-600 ring-rose-500/20',
    info: 'bg-blue-50 text-[#0066E6] ring-blue-500/20',
  };

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div className="fixed bottom-20 lg:bottom-5 right-4 z-[90] flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2rem)] sm:w-full pointer-events-none">
        <AnimatePresence initial={false}>
          {items.map((item) => (
            <motion.div
              key={item.id}
              layout
              role="status"
              initial={{ opacity: 0, y: 18, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 40, scale: 0.95 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-auto flex items-center gap-3 bg-white/97 backdrop-blur-md border border-[#D4E4F6] shadow-[0_14px_34px_-10px_rgba(0,45,110,0.22)] rounded-2xl px-4 py-3 text-sm text-[#0D214A]"
            >
              <div className={`w-8 h-8 rounded-xl ring-1 ring-inset flex items-center justify-center shrink-0 ${toastStyle[item.type]}`}>
                {item.type === 'success' && <CheckCircle2 className="w-4 h-4" />}
                {item.type === 'error' && <AlertCircle className="w-4 h-4" />}
                {item.type === 'info' && <Info className="w-4 h-4" />}
              </div>
              <span className="flex-1 leading-snug text-[13px] font-medium">{item.message}</span>
              <button
                type="button"
                onClick={() => setItems((prev) => prev.filter((t) => t.id !== item.id))}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

// ── Responsive Modal (Bottom Sheet on Mobile, Centered Card on Desktop) ─────
export function Modal({
  open,
  title,
  subtitle,
  onClose,
  children,
  maxWidth = 'max-w-xl',
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="wp-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#00183D]/52 backdrop-blur-[3px]"
        >
          <motion.div
            key="wp-modal-dialog"
            initial={{ opacity: 0, scale: 0.96, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 18 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className={`bg-white rounded-t-3xl sm:rounded-2xl border border-[#DCE8F6] shadow-[0_24px_60px_-15px_rgba(0,30,80,0.34)] w-full ${maxWidth} max-h-[92vh] sm:max-h-[90vh] flex flex-col overflow-hidden pb-safe`}
          >
            <div className="h-[3px] w-full bg-gradient-to-r from-[#0052BA] via-[#009BFF] to-[#00C8E8] shrink-0" />
            <div className="flex items-start justify-between gap-4 px-5 sm:px-6 py-4 border-b border-[#EBF2FA]">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-[#0A204C] truncate">{title}</h3>
                {subtitle && <p className="text-xs text-[#5A759E] mt-0.5">{subtitle}</p>}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:text-[#0A204C] hover:bg-[#EFF6FF] active:scale-95 transition-all cursor-pointer shrink-0"
                aria-label="Close dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto px-5 sm:px-6 py-5 flex-1">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ── Confirm Dialog ───────────────────────────────────────────────────────────
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  danger = false,
  loading = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal open={open} title={title} onClose={onClose} maxWidth="max-w-md">
      <p className="text-sm text-[#3B5680] leading-relaxed mb-6">{message}</p>
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2.5 min-h-[40px] text-sm font-semibold text-[#1D355E] bg-[#EDF4FC] hover:bg-[#DCEBFA] active:scale-[0.98] rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={onConfirm}
          className={`px-4 py-2.5 min-h-[40px] text-sm font-semibold text-white rounded-xl transition-all active:scale-[0.98] whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer ${
            danger
              ? 'bg-gradient-to-r from-rose-600 to-rose-500 shadow-[0_6px_16px_-6px_rgba(225,29,72,0.55)] hover:brightness-105'
              : 'bg-gradient-to-r from-[#007BFF] to-[#0052BA] shadow-[0_6px_16px_-6px_rgba(0,95,210,0.55)] hover:brightness-105'
          }`}
        >
          {loading ? 'Processing...' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

// ── WaterPro Reference KPI Stat Card (Icon Left + Metric Right + Soft Tint) ─
export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'blue',
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  tone?: 'blue' | 'purple' | 'aqua' | 'green' | 'amber' | 'rose';
}) {
  const toneConfig: Record<string, {
    iconWrap: string;
    cardBg: string;
    borderHover: string;
    hintColor: string;
  }> = {
    blue: {
      iconWrap: 'bg-gradient-to-br from-[#0084FF] to-[#0052BA] text-white shadow-[0_10px_20px_-8px_rgba(0,102,230,0.65)]',
      cardBg: 'from-[#EFF6FF]/90 via-white to-white border-[#D3E5FA]',
      borderHover: 'hover:border-[#94C5F8] hover:shadow-[0_16px_30px_-14px_rgba(0,102,230,0.28)]',
      hintColor: 'text-[#059669]',
    },
    green: {
      iconWrap: 'bg-gradient-to-br from-[#10B981] to-[#059669] text-white shadow-[0_10px_20px_-8px_rgba(16,185,129,0.65)]',
      cardBg: 'from-[#ECFDF5]/90 via-white to-white border-[#CBEFE0]',
      borderHover: 'hover:border-[#86DFBA] hover:shadow-[0_16px_30px_-14px_rgba(16,185,129,0.26)]',
      hintColor: 'text-[#059669]',
    },
    purple: {
      iconWrap: 'bg-gradient-to-br from-[#8B5CF6] to-[#6D28D9] text-white shadow-[0_10px_20px_-8px_rgba(124,58,237,0.6)]',
      cardBg: 'from-[#F5F3FF]/90 via-white to-white border-[#DFD6FA]',
      borderHover: 'hover:border-[#B9A5F5] hover:shadow-[0_16px_30px_-14px_rgba(124,58,237,0.25)]',
      hintColor: 'text-[#059669]',
    },
    aqua: {
      iconWrap: 'bg-gradient-to-br from-[#06B6D4] to-[#0284C7] text-white shadow-[0_10px_20px_-8px_rgba(6,182,212,0.65)]',
      cardBg: 'from-[#ECFEFF]/90 via-white to-white border-[#C8EFF6]',
      borderHover: 'hover:border-[#82DCF0] hover:shadow-[0_16px_30px_-14px_rgba(6,182,212,0.26)]',
      hintColor: 'text-[#0284C7]',
    },
    amber: {
      iconWrap: 'bg-gradient-to-br from-[#F59E0B] to-[#EA580C] text-white shadow-[0_10px_20px_-8px_rgba(234,88,12,0.6)]',
      cardBg: 'from-[#FFFBEB]/90 via-white to-white border-[#FBE5BE]',
      borderHover: 'hover:border-[#F5C77E] hover:shadow-[0_16px_30px_-14px_rgba(245,158,11,0.26)]',
      hintColor: 'text-[#D97706]',
    },
    rose: {
      iconWrap: 'bg-gradient-to-br from-[#F43F5E] to-[#E11D48] text-white shadow-[0_10px_20px_-8px_rgba(225,29,72,0.6)]',
      cardBg: 'from-[#FFF1F2]/90 via-white to-white border-[#FAD6DC]',
      borderHover: 'hover:border-[#F4A2B0] hover:shadow-[0_16px_30px_-14px_rgba(225,29,72,0.24)]',
      hintColor: 'text-[#E11D48]',
    },
  };

  const t = toneConfig[tone];

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
      className={`group relative overflow-hidden bg-gradient-to-br ${t.cardBg} rounded-[20px] border p-4 sm:p-5 flex items-center gap-3.5 sm:gap-4 shadow-[0_2px_6px_rgba(10,35,80,0.025),0_10px_24px_-16px_rgba(0,75,165,0.16)] transition-all duration-200 hover:-translate-y-1 ${t.borderHover} min-w-0`}
    >
      <div className={`w-12 h-12 sm:w-[52px] sm:h-[52px] rounded-2xl flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 group-hover:-rotate-3 ${t.iconWrap}`}>
        <Icon className="w-5 h-5 sm:w-[22px] sm:h-[22px]" />
      </div>
      <div className="min-w-0 flex-1">
        <span className="block text-[12px] font-semibold text-[#4A648C] truncate">{label}</span>
        <div className="text-[20px] sm:text-[24px] font-extrabold tracking-tight text-[#0A204C] tabular-nums leading-tight mt-0.5 truncate">
          <AnimatedNumber value={value} />
        </div>
        {hint && (
          <p className={`text-[11px] font-semibold mt-1 tabular-nums truncate ${t.hintColor}`}>
            {hint}
          </p>
        )}
      </div>
    </motion.div>
  );
}

// ── Modern Status Label ──────────────────────────────────────────────────────
export function StatusText({ value }: { value: string }) {
  const v = (value || '').toLowerCase();
  let cls = 'bg-slate-100 text-slate-700 ring-slate-300/50';
  if (['active', 'paid', 'delivered', 'completed', 'present'].includes(v)) {
    cls = 'bg-emerald-50 text-[#059669] ring-emerald-500/20';
  } else if (['trial', 'assigned', 'out_for_delivery', 'in_progress'].includes(v)) {
    cls = 'bg-sky-50 text-[#0284C7] ring-sky-500/25';
  } else if (['pending', 'partial', 'partially_delivered', 'paused', 'half_day', 'not_configured'].includes(v)) {
    cls = 'bg-amber-50 text-[#D97706] ring-amber-500/25';
  } else if (['suspended', 'expired', 'failed', 'cancelled', 'absent', 'refunded', 'inactive'].includes(v)) {
    cls = 'bg-rose-50 text-[#E11D48] ring-rose-500/20';
  }

  const label = (value || '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold ring-1 ring-inset whitespace-nowrap ${cls}`}>
      {label}
    </span>
  );
}

// ── Empty State ──────────────────────────────────────────────────────────────
export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
      className="flex flex-col items-center justify-center text-center py-14 px-6 bg-white rounded-[20px] border border-[#DCE8F6] shadow-[0_2px_8px_rgba(10,35,80,0.03)]"
    >
      <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#EFF6FF] to-[#E0F7FF] text-[#0066E6] ring-1 ring-inset ring-[#CFE4FA] flex items-center justify-center mb-4">
        <Icon className="w-6 h-6" />
      </div>
      <h4 className="text-sm font-bold text-[#0A204C]">{title}</h4>
      <p className="text-xs text-[#5A759E] max-w-sm mt-1.5 leading-relaxed">{description}</p>
      {actionLabel && onAction && (
        <button type="button" onClick={onAction} className={`mt-5 ${btnPrimaryCls} text-xs py-2`}>
          {actionLabel}
        </button>
      )}
    </motion.div>
  );
}

// ── Shimmer Loading Skeleton ─────────────────────────────────────────────────
export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="bg-white rounded-[20px] border border-[#DCE8F6] overflow-hidden shadow-[0_2px_8px_rgba(10,35,80,0.03)]">
      <div className="px-5 py-3.5 bg-[#F2F7FD] border-b border-[#E1ECF8] flex items-center gap-4">
        <div className="h-3 skeleton-shimmer rounded-md w-28" />
        <div className="h-3 skeleton-shimmer rounded-md w-24" />
        <div className="h-3 skeleton-shimmer rounded-md w-20 ml-auto" />
      </div>
      <div className="divide-y divide-[#EEF4FB]">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="px-5 py-4 flex items-center gap-4">
            <div className="h-3.5 skeleton-shimmer rounded-md w-1/4" />
            <div className="h-3.5 skeleton-shimmer rounded-md w-1/5" />
            <div className="h-3.5 skeleton-shimmer rounded-md w-1/6" />
            <div className="h-5 skeleton-shimmer rounded-md w-16 ml-auto" />
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Page Header ──────────────────────────────────────────────────────────────
export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3.5 mb-5">
      <div className="min-w-0">
        <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0A204C]">{title}</h1>
        {subtitle && <p className="text-[13px] sm:text-sm text-[#4A648C] mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

// ── Date Range Filter ────────────────────────────────────────────────────────
export const DATE_RANGES = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'last_7', label: 'Last 7 Days' },
  { key: 'last_30', label: 'Last 30 Days' },
  { key: 'this_month', label: 'This Month' },
  { key: 'prev_month', label: 'Prev Month' },
  { key: 'custom', label: 'Custom' },
];

export function DateRangeFilter({
  range,
  from,
  to,
  onChange,
}: {
  range: string;
  from: string;
  to: string;
  onChange: (next: { range: string; from: string; to: string }) => void;
}) {
  return (
    <LayoutGroup>
      <div className="flex flex-wrap items-center gap-2.5 max-w-full">
        <div className="flex items-center gap-1 p-1 bg-[#E5EFFA] border border-[#D4E4F6] rounded-xl overflow-x-auto max-w-full">
          {DATE_RANGES.map((r) => {
            const active = range === r.key;
            return (
              <button
                key={r.key}
                type="button"
                onClick={() => onChange({ range: r.key, from, to })}
                className={`relative px-2.5 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? 'text-[#0066E6]' : 'text-[#3B5680] hover:text-[#0A204C]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="wp-date-range-active-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    className="absolute inset-0 bg-white rounded-lg shadow-[0_2px_8px_-2px_rgba(0,102,230,0.2)] ring-1 ring-[#CFE4FA]"
                  />
                )}
                <span className="relative z-10">{r.label}</span>
              </button>
            );
          })}
        </div>
        {range === 'custom' && (
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              type="date"
              value={from}
              onChange={(e) => onChange({ range: 'custom', from: e.target.value, to })}
              className="px-2.5 py-1.5 text-xs bg-white border border-[#D4E4F6] rounded-xl focus:outline-none focus:ring-4 focus:ring-[#0066E6]/12 focus:border-[#0066E6] transition-all"
            />
            <span className="text-xs text-[#5A759E]">to</span>
            <input
              type="date"
              value={to}
              onChange={(e) => onChange({ range: 'custom', from, to: e.target.value })}
              className="px-2.5 py-1.5 text-xs bg-white border border-[#D4E4F6] rounded-xl focus:outline-none focus:ring-4 focus:ring-[#0066E6]/12 focus:border-[#0066E6] transition-all"
            />
          </div>
        )}
      </div>
    </LayoutGroup>
  );
}

// ── Export Buttons ───────────────────────────────────────────────────────────
export function ExportButtons({
  title,
  subtitle,
  rows,
  filename,
}: {
  title: string;
  subtitle: string;
  rows: Array<Record<string, unknown>>;
  filename: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        disabled={rows.length === 0}
        onClick={() => exportRowsToPDF(title, subtitle, rows, filename)}
        className="group inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold bg-white border border-[#D4E4F6] text-[#1D355E] hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 active:scale-[0.97] rounded-xl shadow-[0_1px_2px_rgba(10,35,80,0.03)] transition-all duration-150 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
      >
        <FileDown className="w-3.5 h-3.5" />
        PDF
      </button>
      <button
        type="button"
        disabled={rows.length === 0}
        onClick={() => exportRowsToExcel(filename, title, rows)}
        className="group inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold bg-white border border-[#D4E4F6] text-[#1D355E] hover:bg-emerald-50 hover:border-emerald-200 hover:text-[#059669] active:scale-[0.97] rounded-xl shadow-[0_1px_2px_rgba(10,35,80,0.03)] transition-all duration-150 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
      >
        <FileSpreadsheet className="w-3.5 h-3.5" />
        Excel
      </button>
    </div>
  );
}

// ── Reusable Table Pagination ────────────────────────────────────────────────
export function TablePagination({
  total,
  page,
  pageSize = 10,
  onPageChange,
}: {
  total: number;
  page: number;
  pageSize?: number;
  onPageChange: (next: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return null;
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(total, page * pageSize);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-[#E6EFF9] bg-[#F5F9FE] text-xs">
      <span className="text-[#4A648C] tabular-nums">
        Showing <strong className="text-[#0A204C]">{start}–{end}</strong> of <strong className="text-[#0A204C]">{total}</strong>
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] rounded-lg bg-white border border-[#D4E4F6] text-[#1D355E] font-semibold hover:border-[#0066E6] hover:text-[#0066E6] disabled:opacity-40 disabled:pointer-events-none active:scale-95 transition-all cursor-pointer"
        >
          <ChevronLeft className="w-3.5 h-3.5" /> Prev
        </button>
        <span className="px-2.5 py-1.5 min-h-[34px] inline-flex items-center rounded-lg bg-gradient-to-r from-[#007BFF] to-[#0052BA] text-white font-bold tabular-nums shadow-xs">
          {page} / {totalPages}
        </span>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] rounded-lg bg-white border border-[#D4E4F6] text-[#1D355E] font-semibold hover:border-[#0066E6] hover:text-[#0066E6] disabled:opacity-40 disabled:pointer-events-none active:scale-95 transition-all cursor-pointer"
        >
          Next <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
