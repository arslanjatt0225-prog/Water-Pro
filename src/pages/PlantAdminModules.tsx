import React, { useEffect, useState } from 'react';
import {
  Banknote,
  BarChart3,
  Bell,
  Building,
  CheckCircle2,
  Copy,
  KeyRound,
  Pencil,
  Plus,
  Receipt,
  Trash2,
  UserPlus,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch } from '../lib/api';
import { formatDate, formatDateTime, formatPKR, labelize } from '../lib/format';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  cardCls,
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
  tableRowCls,
  TableSkeleton,
  tableWrapCls,
  useToast,
} from '../components/ui';

const DEFAULT_EXPENSE_CATEGORIES = [
  'Electricity Bill',
  'Employee Salaries',
  'Rider Salaries',
  'Fuel',
  'Plant Rent',
  'Filter Replacement',
  'Plant Maintenance',
  'Bottle Purchases',
  'Bottle Caps',
  'Packaging',
  'Internet',
  'Transportation',
  'Miscellaneous',
];

const EMPLOYEE_DESIGNATIONS = [
  'Rider',
  'Manager',
  'Accountant',
  'Cashier',
  'Plant Operator',
  'Delivery Staff',
  'Sales Staff',
  'Other',
];

const safeImageSrc = (url?: string) => {
  const s = String(url || '').trim();
  if (!s) return '';
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(s)) return s;
  try {
    const parsed = new URL(s);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return s;
  } catch {
    return '';
  }
  return '';
};

const PERM_OPTIONS = [
  { key: 'view_dashboard', label: 'View Dashboard' },
  { key: 'manage_customers', label: 'Manage Customers' },
  { key: 'create_sales', label: 'Create Sales / POS' },
  { key: 'manage_deliveries', label: 'Manage Deliveries' },
  { key: 'manage_riders', label: 'Manage Riders' },
  { key: 'manage_inventory', label: 'Manage Inventory' },
  { key: 'manage_expenses', label: 'Manage Expenses' },
  { key: 'manage_employees', label: 'Manage Employees' },
  { key: 'manage_suppliers', label: 'Manage Suppliers' },
  { key: 'manage_accounting', label: 'Accounting' },
  { key: 'view_reports', label: 'View Reports' },
  { key: 'manage_settings', label: 'Manage Settings' },
];

// ── 7. Expenses ──────────────────────────────────────────────────────────────
const emptyExpenseForm = () => ({
  id: '',
  title: '',
  category: DEFAULT_EXPENSE_CATEGORIES[0],
  amount: 0,
  expense_date: new Date().toISOString().slice(0, 10),
  payment_method: 'cash',
  paid_to: '',
  status: 'paid' as 'paid' | 'pending',
  reference_no: '',
  receipt_name: '',
  receipt_url: '',
  notes: '',
});

export function ExpensesPage() {
  const { toast } = useToast();
  const [rows, setRows] = useState<any[]>([]);
  const [categories, setCategories] = useState<string[]>(DEFAULT_EXPENSE_CATEGORIES);
  const [summary, setSummary] = useState<{
    today: number;
    thisMonth: number;
    thisYear: number;
    paidTotal: number;
    pendingTotal: number;
    byCategory: Array<{ category: string; amount: number; pendingAmount: number; count: number }>;
  }>({ today: 0, thisMonth: 0, thisYear: 0, paidTotal: 0, pendingTotal: 0, byCategory: [] });
  const [filter, setFilter] = useState({ range: 'this_month', from: '', to: '' });
  const [catFilter, setCatFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [open, setOpen] = useState(false);
  const [archiveItem, setArchiveItem] = useState<any>(null);
  const [previewReceipt, setPreviewReceipt] = useState<{ name: string; url: string } | null>(null);
  const [form, setForm] = useState(emptyExpenseForm());

  async function load() {
    const q = new URLSearchParams({ range: filter.range });
    if (filter.range === 'custom') { q.set('from', filter.from); q.set('to', filter.to); }
    if (catFilter) q.set('category', catFilter);
    if (statusFilter) q.set('status', statusFilter);
    const res = await apiFetch<{
      rows: any[];
      categories?: string[];
      summary?: {
        today: number;
        thisMonth: number;
        thisYear: number;
        paidTotal: number;
        pendingTotal: number;
        byCategory: Array<{ category: string; amount: number; pendingAmount: number; count: number }>;
      };
    }>(`/api/plant/expenses?${q}`);
    setRows(Array.isArray(res) ? res : (res.rows || []));
    if (res.categories?.length) setCategories(res.categories);
    if (res.summary) setSummary(res.summary);
  }
  useEffect(() => { load(); }, [filter, catFilter, statusFilter]);

  function handleReceiptFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 250 * 1024) {
      toast('Receipt image must be 250KB or smaller.', 'error');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setForm((prev) => ({ ...prev, receipt_url: reader.result as string, receipt_name: prev.receipt_name || file.name }));
      }
    };
    reader.readAsDataURL(file);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      const payload = {
        title: form.title.trim() || form.category,
        category: form.category,
        amount: Number(form.amount),
        expense_date: form.expense_date,
        payment_method: form.payment_method,
        paid_to: form.paid_to.trim(),
        status: form.status,
        reference_no: form.reference_no.trim(),
        receipt_name: form.receipt_name.trim(),
        receipt_url: form.receipt_url.trim(),
        notes: form.notes.trim(),
      };
      if (form.id) await apiFetch(`/api/plant/expenses/${form.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      else await apiFetch('/api/plant/expenses', { method: 'POST', body: JSON.stringify(payload) });
      toast(form.id ? 'Expense updated.' : 'Expense recorded.', 'success');
      setOpen(false);
      load();
    } catch (err: any) { toast(err.message, 'error'); }
  }

  async function markPaid(row: any) {
    try {
      await apiFetch(`/api/plant/expenses/${row.id}/mark-paid`, {
        method: 'PATCH',
        body: JSON.stringify({ payment_method: row.payment_method || 'cash' }),
      });
      toast(`Marked "${row.title || row.category}" as paid.`, 'success');
      load();
    } catch (err: any) { toast(err.message, 'error'); }
  }

  const chartData = summary.byCategory
    .map((c) => ({
      name: c.category.length > 16 ? `${c.category.slice(0, 15)}…` : c.category,
      fullCategory: c.category,
      paid: Number(c.amount || 0),
      pending: Number(c.pendingAmount || 0),
    }))
    .slice(0, 8);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Expenses"
        subtitle="Track plant utilities, maintenance, fuel, caps, packaging, and linked salaries."
        actions={
          <button
            type="button"
            onClick={() => { setForm(emptyExpenseForm()); setOpen(true); }}
            className={btnPrimaryCls}
          >
            <Plus className="w-4 h-4" /> Add Expense
          </button>
        }
      />

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <StatCard label="Today" value={formatPKR(summary.today)} icon={Receipt} tone="blue" />
        <StatCard label="This Month" value={formatPKR(summary.thisMonth)} icon={BarChart3} tone="purple" />
        <StatCard label="This Year" value={formatPKR(summary.thisYear)} icon={Banknote} tone="blue" />
        <StatCard label="Paid (Period)" value={formatPKR(summary.paidTotal)} icon={CheckCircle2} tone="green" />
        <StatCard label="Pending Bills" value={formatPKR(summary.pendingTotal)} icon={Wallet} tone="amber" />
        <StatCard label="Categories" value={summary.byCategory.length} hint={`of ${categories.length} tracked`} icon={Receipt} tone="purple" />
      </div>

      {chartData.length > 0 && (
        <div className={`${cardCls} p-5`}>
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-extrabold text-[#0A204C]">Expense Breakdown by Category</h3>
              <p className="text-xs text-[#5A759E]">Paid vs pending amounts (salary payouts linked once from Payroll)</p>
            </div>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 24 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5EFF9" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#4A648C' }} interval={0} angle={-18} textAnchor="end" />
                <YAxis tick={{ fontSize: 11, fill: '#4A648C' }} width={58} />
                <Tooltip
                  formatter={(value: any, name: any) => [formatPKR(Number(value || 0)), name === 'paid' ? 'Paid' : 'Pending']}
                  labelFormatter={(_, payload) => String(payload?.[0]?.payload?.fullCategory || '')}
                  contentStyle={{ borderRadius: 12, borderColor: '#DCEBF8', fontSize: 12 }}
                />
                <Bar dataKey="paid" stackId="a" fill="#2563EB" radius={[0, 0, 0, 0]} />
                <Bar dataKey="pending" stackId="a" fill="#F59E0B" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <DateRangeFilter range={filter.range} from={filter.from} to={filter.to} onChange={setFilter} />
        <div className="flex flex-wrap items-center gap-2">
          <select className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Status</option>
            <option value="paid">Paid</option>
            <option value="pending">Pending</option>
          </select>
          <select className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg" value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
            <option value="">All Categories</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="No expenses recorded"
          description="Track electricity bills, filter replacements, fuel, rent, caps, packaging, and maintenance costs."
          actionLabel="Add First Expense"
          onAction={() => { setForm(emptyExpenseForm()); setOpen(true); }}
        />
      ) : (
        <div className={tableWrapCls}>
          <table className="w-full text-sm">
            <thead>
              <tr className={tableHeadRowCls}>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Title / Category</th>
                <th className="py-3 px-4">Paid To</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Method</th>
                <th className="py-3 px-4 text-right">Amount</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => {
                const receiptSrc = safeImageSrc(r.receipt_url);
                return (
                  <tr key={r.id} className={tableRowCls}>
                    <td className="py-3 px-4 text-xs tabular-nums whitespace-nowrap">{formatDate(r.expense_date)}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#172033]">{r.title || r.category}</div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1.5 flex-wrap">
                        <span>{r.category}</span>
                        {r.source === 'salary' && (
                          <span className="text-[10px] font-semibold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded">Payroll Linked</span>
                        )}
                        {receiptSrc && (
                          <button
                            type="button"
                            onClick={() => setPreviewReceipt({ name: r.receipt_name || r.title || 'Receipt', url: receiptSrc })}
                            className="text-[11px] font-semibold text-[#0066E6] hover:underline cursor-pointer"
                          >
                            View Receipt
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">{r.paid_to || r.reference_no || '—'}</td>
                    <td className="py-3 px-4 text-xs"><StatusText value={r.status || 'paid'} /></td>
                    <td className="py-3 px-4 text-xs">{labelize(r.payment_method)}</td>
                    <td className="py-3 px-4 text-right font-semibold tabular-nums">{formatPKR(r.amount)}</td>
                    <td className="py-3 px-4 text-right space-x-1 whitespace-nowrap">
                      {r.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => void markPaid(r)}
                          className="px-2 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg cursor-pointer"
                        >
                          Mark Paid
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setForm({
                            id: r.id,
                            title: r.title || r.category || '',
                            category: r.category || categories[0],
                            amount: Number(r.amount || 0),
                            expense_date: r.expense_date || new Date().toISOString().slice(0, 10),
                            payment_method: r.payment_method || 'cash',
                            paid_to: r.paid_to || '',
                            status: r.status === 'pending' ? 'pending' : 'paid',
                            reference_no: r.reference_no || '',
                            receipt_name: r.receipt_name || '',
                            receipt_url: r.receipt_url || '',
                            notes: r.notes || '',
                          });
                          setOpen(true);
                        }}
                        className="px-2 py-1 text-xs text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                      >
                        Edit
                      </button>
                      {r.source !== 'salary' && (
                        <button
                          type="button"
                          onClick={() => setArchiveItem(r)}
                          className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg inline-flex cursor-pointer"
                          aria-label="Archive expense"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={open} title={form.id ? 'Edit Expense' : 'Record Expense'} onClose={() => setOpen(false)} maxWidth="max-w-xl">
        <form onSubmit={save} className="space-y-3.5">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Title / Description</label>
              <input className={inputCls} placeholder="e.g., March Electricity Bill" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
            </div>
            <div>
              <label className={labelCls}>Category</label>
              <select className={inputCls} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls}>Amount (PKR)</label>
              <input type="number" min={1} className={inputCls} value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} required />
            </div>
            <div>
              <label className={labelCls}>Date</label>
              <input type="date" className={inputCls} value={form.expense_date} onChange={(e) => setForm({ ...form, expense_date: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Payment Status</label>
              <select className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as 'paid' | 'pending' })}>
                <option value="paid">Paid</option>
                <option value="pending">Pending (Payable)</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Payment Method</label>
              <select className={inputCls} value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value })}>
                <option value="cash">Cash</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="jazzcash">JazzCash</option>
                <option value="easypaisa">Easypaisa</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Paid To / Vendor</label>
              <input className={inputCls} placeholder="e.g., WAPDA / Vendor Name" value={form.paid_to} onChange={(e) => setForm({ ...form, paid_to: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Reference / Bill #</label>
              <input className={inputCls} value={form.reference_no} onChange={(e) => setForm({ ...form, reference_no: e.target.value })} />
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Receipt Label</label>
              <input className={inputCls} placeholder="Optional file label" value={form.receipt_name} onChange={(e) => setForm({ ...form, receipt_name: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Upload Receipt (Image ≤ 250KB)</label>
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={handleReceiptFile} className="w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-blue-50 file:text-[#0066E6] file:font-semibold hover:file:bg-blue-100" />
            </div>
          </div>
          <div>
            <label className={labelCls}>Or Receipt Image URL (HTTPS)</label>
            <input className={inputCls} placeholder="https://..." value={form.receipt_url.startsWith('data:') ? '' : form.receipt_url} onChange={(e) => setForm({ ...form, receipt_url: e.target.value })} />
            {form.receipt_url.startsWith('data:') && <div className="text-[11px] text-emerald-600 mt-1">Image attached ({form.receipt_name || 'receipt'}).</div>}
          </div>
          <div>
            <label className={labelCls}>Notes</label>
            <input className={inputCls} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Save Expense</button>
          </div>
        </form>
      </Modal>

      <Modal open={!!previewReceipt} title={previewReceipt?.name || 'Receipt'} onClose={() => setPreviewReceipt(null)} maxWidth="max-w-lg">
        {previewReceipt && (
          <div className="space-y-3">
            <img src={previewReceipt.url} alt={previewReceipt.name} className="w-full max-h-[60vh] object-contain rounded-xl border border-slate-200 bg-slate-50" />
            <div className="flex justify-end">
              <button type="button" onClick={() => setPreviewReceipt(null)} className={btnSecondaryCls}>Close</button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!archiveItem}
        title="Archive Expense?"
        message={`Archive "${archiveItem?.title || archiveItem?.category}" (${formatPKR(archiveItem?.amount)})? The record remains preserved in the audit log.`}
        confirmLabel="Archive"
        danger
        onConfirm={async () => {
          await apiFetch(`/api/plant/expenses/${archiveItem.id}`, { method: 'DELETE' });
          toast('Expense archived with audit entry.', 'success');
          setArchiveItem(null);
          load();
        }}
        onClose={() => setArchiveItem(null)}
      />
    </div>
  );
}

// ── 8. Employees, Attendance & Payroll (Single Centralized Module) ──────────
const emptyEmployeeForm = () => ({
  id: '',
  user_id: '' as string | null,
  name: '',
  phone: '',
  email: '',
  address: '',
  profile_picture: '',
  area: '',
  cnic: '',
  designation: 'Rider',
  salary: 0,
  joining_date: new Date().toISOString().slice(0, 10),
  status: 'active' as 'active' | 'inactive',
  notes: '',
  create_login: false,
  login_email: '',
  login_password: '',
  permissions: ['view_dashboard', 'manage_customers', 'create_sales'] as string[],
});

export function EmployeesPage() {
  const { toast } = useToast();
  const [tab, setTab] = useState<'list' | 'attendance' | 'payroll'>('list');
  const [employees, setEmployees] = useState<any[]>([]);
  const [attendance, setAttendance] = useState<any[]>([]);
  const [salaries, setSalaries] = useState<any[]>([]);
  const [attDate, setAttDate] = useState(new Date().toISOString().slice(0, 10));
  const [designationFilter, setDesignationFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [open, setOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [tempCreds, setTempCreds] = useState<{ title: string; email?: string; password: string } | null>(null);
  const [form, setForm] = useState(emptyEmployeeForm());
  const [pForm, setPForm] = useState({ employee_id: '', recipient_name: '', payment_type: 'salary', amount: 0, month_key: new Date().toISOString().slice(0, 7), payment_method: 'cash', notes: '' });

  async function load() {
    const q = new URLSearchParams();
    if (designationFilter) q.set('designation', designationFilter);
    if (statusFilter) q.set('status', statusFilter);
    const [e, a, s] = await Promise.all([
      apiFetch<any[]>(`/api/plant/employees${q.toString() ? `?${q}` : ''}`),
      apiFetch<any[]>(`/api/plant/attendance?date=${attDate}`),
      apiFetch<any[]>('/api/plant/salaries'),
    ]);
    setEmployees(e);
    setAttendance(a);
    setSalaries(s);
    if (!pForm.employee_id && e[0]) setPForm((f) => ({ ...f, employee_id: e[0].id, recipient_name: e[0].name, amount: e[0].salary }));
  }
  useEffect(() => { load(); }, [attDate, designationFilter, statusFilter]);

  function handleAvatarFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 250 * 1024) {
      toast('Profile image must be 250KB or smaller.', 'error');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setForm((prev) => ({ ...prev, profile_picture: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  }

  function openEdit(emp: any) {
    setForm({
      id: emp.id,
      user_id: emp.user_id || null,
      name: emp.name || '',
      phone: emp.phone || '',
      email: emp.email || '',
      address: emp.address || '',
      profile_picture: emp.profile_picture || '',
      area: emp.area || '',
      cnic: emp.cnic || '',
      designation: emp.designation || 'Other',
      salary: Number(emp.salary || 0),
      joining_date: emp.joining_date || new Date().toISOString().slice(0, 10),
      status: emp.status === 'inactive' ? 'inactive' : 'active',
      notes: emp.notes || '',
      create_login: Boolean(emp.user_id),
      login_email: emp.login_email || emp.email || '',
      login_password: '',
      permissions: Array.isArray(emp.permissions) ? emp.permissions : [],
    });
    setOpen(true);
  }

  async function saveEmployee(e: React.FormEvent) {
    e.preventDefault();
    try {
      const payload = {
        name: form.name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        address: form.address.trim(),
        profile_picture: form.profile_picture.trim(),
        area: form.area.trim(),
        cnic: form.cnic.trim(),
        designation: form.designation,
        salary: Number(form.salary),
        joining_date: form.joining_date,
        status: form.status,
        notes: form.notes.trim(),
        create_login: form.create_login,
        login_email: form.create_login ? form.login_email.trim() : '',
        login_password: form.create_login && form.login_password.trim() ? form.login_password.trim() : '',
        permissions: form.permissions,
      };
      if (form.id) {
        const res = await apiFetch<{ tempPassword?: string | null }>(`/api/plant/employees/${form.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        toast('Employee updated.', 'success');
        if (res.tempPassword) {
          setTempCreds({ title: `Login Created for ${form.name}`, email: payload.login_email, password: res.tempPassword });
        }
      } else {
        const res = await apiFetch<{ tempPassword?: string | null; loginEmail?: string | null }>('/api/plant/employees', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        toast('Employee added.', 'success');
        if (res.tempPassword) {
          setTempCreds({ title: `One-Time Login for ${form.name}`, email: res.loginEmail || payload.login_email, password: res.tempPassword });
        }
      }
      setOpen(false);
      load();
    } catch (err: any) { toast(err.message, 'error'); }
  }

  async function resetEmployeePassword(emp: any) {
    try {
      const res = await apiFetch<{ name: string; tempPassword: string }>(`/api/plant/employees/${emp.id}/reset-password`, { method: 'POST' });
      setTempCreds({ title: `Temporary Password Reset — ${res.name}`, email: emp.login_email, password: res.tempPassword });
      toast('Temporary password generated.', 'success');
    } catch (err: any) { toast(err.message, 'error'); }
  }

  async function markAtt(empId: string, status: string) {
    await apiFetch('/api/plant/attendance', { method: 'POST', body: JSON.stringify({ employee_id: empId, attendance_date: attDate, status }) });
    toast('Attendance saved.', 'success');
    load();
  }

  async function paySalary(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/plant/salaries', { method: 'POST', body: JSON.stringify({ ...pForm, amount: Number(pForm.amount) }) });
      toast('Salary payment recorded & linked to Expenses once.', 'success');
      setPayOpen(false);
      load();
    } catch (err: any) { toast(err.message, 'error'); }
  }

  const isRiderDesignation = form.designation === 'Rider' || form.designation === 'Delivery Staff';

  return (
    <div className="space-y-5">
      <PageHeader
        title="Employees & Payroll"
        subtitle="Single staff directory for Riders, Managers, Accountants, Cashiers, and Plant Operators."
        actions={
          <>
            <button type="button" onClick={() => setPayOpen(true)} className={btnSecondaryCls}>Pay Salary / Advance</button>
            <button type="button" onClick={() => { setForm(emptyEmployeeForm()); setOpen(true); }} className={btnPrimaryCls}><UserPlus className="w-4 h-4" /> Add Employee</button>
          </>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className={filterBarCls}>
          {[{ k: 'list', l: 'Staff Directory' }, { k: 'attendance', l: 'Attendance' }, { k: 'payroll', l: 'Payroll History' }].map((t) => (
            <button key={t.k} type="button" onClick={() => setTab(t.k as any)} className={filterBtnCls(tab === t.k)}>{t.l}</button>
          ))}
        </div>
        {tab === 'list' && (
          <div className="flex flex-wrap items-center gap-2">
            <select className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg" value={designationFilter} onChange={(e) => setDesignationFilter(e.target.value)}>
              <option value="">All Designations</option>
              {EMPLOYEE_DESIGNATIONS.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
            <select className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">All Status</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
        )}
      </div>

      {tab === 'list' && (
        employees.length === 0 ? (
          <EmptyState
            icon={UserPlus}
            title="No employees added"
            description="Add Riders, Managers, Accountants, Cashiers, or Operators from this single centralized directory."
            actionLabel="Add First Employee"
            onAction={() => { setForm(emptyEmployeeForm()); setOpen(true); }}
          />
        ) : (
          <div className={tableWrapCls}>
            <table className="w-full text-sm">
              <thead>
                <tr className={tableHeadRowCls}>
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Designation</th>
                  <th className="py-3 px-4">Area / CNIC</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Salary</th>
                  <th className="py-3 px-4">Portal Login</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {employees.map((e) => {
                  const avatar = safeImageSrc(e.profile_picture);
                  return (
                    <tr key={e.id} className={tableRowCls}>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          {avatar ? (
                            <img src={avatar} alt={e.name} className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0" />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-blue-50 text-[#0066E6] font-bold text-xs flex items-center justify-center shrink-0">
                              {(e.name || '?').slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <div className="font-semibold text-[#172033]">{e.name}</div>
                            <div className="text-xs text-slate-500">{e.phone || '—'}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <div className="font-semibold text-[#0A204C]">{e.designation || labelize(e.role)}</div>
                        {(e.designation === 'Rider' || e.designation === 'Delivery Staff') && (
                          <div className="text-[10px] text-[#0066E6]">Synced with Rider Ops</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <div>{e.area || '—'}</div>
                        <div className="text-[11px] text-slate-400">{e.cnic || ''}</div>
                      </td>
                      <td className="py-3 px-4 text-xs"><StatusText value={e.status || 'active'} /></td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        <div className="font-semibold">{formatPKR(e.salary)}</div>
                        {Number(e.advance_balance) > 0 && (
                          <div className="text-[11px] text-amber-700">Adv: {formatPKR(e.advance_balance)}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500">{e.login_email || 'None'}</td>
                      <td className="py-3 px-4 text-right space-x-1 whitespace-nowrap">
                        <button type="button" onClick={() => openEdit(e)} className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-[#0066E6] hover:bg-blue-50 rounded-lg cursor-pointer">
                          <Pencil className="w-3 h-3" /> Edit
                        </button>
                        {e.user_id && (
                          <button type="button" onClick={() => void resetEmployeePassword(e)} className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-amber-700 hover:bg-amber-50 rounded-lg cursor-pointer">
                            <KeyRound className="w-3 h-3" /> Reset Pw
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      )}

      {tab === 'attendance' && (
        <div className={`${cardCls} p-5 space-y-4`}>
          <div className="flex items-center gap-3">
            <label className="text-xs font-semibold text-slate-600">Date:</label>
            <input type="date" value={attDate} onChange={(e) => setAttDate(e.target.value)} className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-4 focus:ring-[#2563EB]/12 focus:border-[#2563EB] transition-all" />
          </div>
          <div className="divide-y divide-slate-100">
            {employees.map((emp) => {
              const rec = attendance.find((a) => a.employee_id === emp.id);
              return (
                <div key={emp.id} className="py-3 px-2 -mx-2 rounded-xl flex flex-wrap items-center justify-between gap-3 transition-colors hover:bg-blue-50/35">
                  <div><div className="text-sm font-semibold text-[#172033]">{emp.name}</div><div className="text-xs text-slate-500">{emp.designation || labelize(emp.role)}</div></div>
                  <div className="flex gap-1.5">
                    {['present', 'absent', 'leave', 'half_day'].map((st) => (
                      <button key={st} type="button" onClick={() => markAtt(emp.id, st)} className={`px-2.5 py-1 text-xs font-semibold rounded-lg border active:scale-95 transition-all cursor-pointer ${rec?.status === st ? 'bg-gradient-to-r from-[#2563EB] to-[#06B6D4] text-white border-transparent shadow-xs' : 'bg-white text-slate-600 border-slate-200 hover:border-blue-200 hover:text-[#2563EB]'}`}>
                        {labelize(st)}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'payroll' && (
        <div className={tableWrapCls}>
          <table className="w-full text-sm">
            <thead><tr className={tableHeadRowCls}><th className="py-3 px-4">Date</th><th className="py-3 px-4">Recipient</th><th className="py-3 px-4">Designation</th><th className="py-3 px-4">Type</th><th className="py-3 px-4">Month</th><th className="py-3 px-4 text-right">Amount</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {salaries.length === 0 ? <tr><td colSpan={6} className="py-8 text-center text-xs text-slate-500">No salary payments recorded yet.</td></tr> : salaries.map((s) => (
                <tr key={s.id} className={tableRowCls}>
                  <td className="py-2.5 px-4 text-xs tabular-nums">{formatDate(s.payment_date)}</td>
                  <td className="py-2.5 px-4 font-medium">{s.recipient_name}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-500">{s.designation_snapshot || '—'}</td>
                  <td className="py-2.5 px-4 text-xs">{labelize(s.payment_type)}</td>
                  <td className="py-2.5 px-4 text-xs tabular-nums">{s.month_key}</td>
                  <td className="py-2.5 px-4 text-right font-semibold tabular-nums">{formatPKR(s.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={open} title={form.id ? 'Edit Employee' : 'Add Employee'} onClose={() => setOpen(false)} maxWidth="max-w-2xl">
        <form onSubmit={saveEmployee} className="space-y-3.5 max-h-[75vh] overflow-y-auto pr-1">
          <div className="grid sm:grid-cols-2 gap-3">
            <div><label className={labelCls}>Full Name</label><input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></div>
            <div><label className={labelCls}>Phone</label><input className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required /></div>
            <div>
              <label className={labelCls}>Designation</label>
              <select className={inputCls} value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })}>
                {EMPLOYEE_DESIGNATIONS.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
              {isRiderDesignation && (
                <div className="text-[11px] text-[#0066E6] mt-1">Automatically synced with Rider Operations & dispatch dropdowns.</div>
              )}
            </div>
            <div>
              <label className={labelCls}>Employment Status</label>
              <select className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as 'active' | 'inactive' })}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            <div><label className={labelCls}>Email (optional)</label><input type="email" className={inputCls} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div><label className={labelCls}>Area / Zone</label><input className={inputCls} value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} /></div>
            <div><label className={labelCls}>CNIC</label><input className={inputCls} value={form.cnic} onChange={(e) => setForm({ ...form, cnic: e.target.value })} /></div>
            <div><label className={labelCls}>Monthly Salary (PKR)</label><input type="number" min={0} className={inputCls} value={form.salary} onChange={(e) => setForm({ ...form, salary: Number(e.target.value) })} /></div>
            <div><label className={labelCls}>Joining Date</label><input type="date" className={inputCls} value={form.joining_date} onChange={(e) => setForm({ ...form, joining_date: e.target.value })} /></div>
            <div>
              <label className={labelCls}>Profile Picture (≤ 250KB)</label>
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={handleAvatarFile} className="w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-blue-50 file:text-[#0066E6] file:font-semibold" />
            </div>
          </div>
          <div><label className={labelCls}>Address</label><input className={inputCls} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
          <div><label className={labelCls}>Notes</label><input className={inputCls} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>

          <div className="border-t border-slate-100 pt-3 space-y-3">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={form.create_login}
                onChange={(e) => setForm({ ...form, create_login: e.target.checked, login_email: form.login_email || form.email })}
              />
              Enable portal login access for this employee
            </label>
            {form.create_login && (
              <>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div><label className={labelCls}>Login Email</label><input type="email" className={inputCls} value={form.login_email} onChange={(e) => setForm({ ...form, login_email: e.target.value })} required /></div>
                  <div>
                    <label className={labelCls}>{form.user_id ? 'New Password (optional)' : 'Password (leave blank to auto-generate)'}</label>
                    <input type="password" minLength={8} className={inputCls} placeholder={form.user_id ? 'Keep existing' : 'Auto-generate temp password'} value={form.login_password} onChange={(e) => setForm({ ...form, login_password: e.target.value })} />
                  </div>
                </div>
                <div>
                  <label className={labelCls}>Permissions</label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-xs">
                    {PERM_OPTIONS.map((p) => {
                      const checked = form.permissions.includes(p.key);
                      return (
                        <label key={p.key} className="flex items-center gap-1.5 text-slate-600">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => setForm({ ...form, permissions: checked ? form.permissions.filter((x) => x !== p.key) : [...form.permissions, p.key] })}
                          />
                          {p.label}
                        </label>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>{form.id ? 'Update Employee' : 'Save Employee'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={!!tempCreds} title={tempCreds?.title || 'Temporary Password'} onClose={() => setTempCreds(null)}>
        {tempCreds && (
          <div className="space-y-4">
            <p className="text-xs text-slate-600">
              Share these credentials privately with the employee. They will be required to change this password on first sign-in. This password is only shown once.
            </p>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
              {tempCreds.email && (
                <div><span className="text-slate-500">Email:</span> <strong className="text-[#0A204C]">{tempCreds.email}</strong></div>
              )}
              <div className="flex items-center justify-between gap-2">
                <div><span className="text-slate-500">Temporary Password:</span> <code className="font-mono font-bold text-[#0066E6] text-sm">{tempCreds.password}</code></div>
                <button
                  type="button"
                  onClick={() => { navigator.clipboard?.writeText(tempCreds.password); toast('Password copied.', 'success'); }}
                  className={`${btnSecondaryCls} py-1.5 px-2.5 text-xs`}
                >
                  <Copy className="w-3.5 h-3.5" /> Copy
                </button>
              </div>
            </div>
            <div className="flex justify-end">
              <button type="button" onClick={() => setTempCreds(null)} className={btnPrimaryCls}>Done</button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={payOpen} title="Pay Salary or Advance" onClose={() => setPayOpen(false)}>
        <form onSubmit={paySalary} className="space-y-3.5">
          <div>
            <label className={labelCls}>Employee</label>
            <select className={inputCls} value={pForm.employee_id} onChange={(e) => {
              const found = employees.find((x) => x.id === e.target.value);
              setPForm({ ...pForm, employee_id: e.target.value, recipient_name: found?.name || '', amount: found?.salary || 0 });
            }}>
              <option value="">Custom Recipient</option>
              {employees.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.designation || labelize(x.role)})</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls}>Recipient Name</label><input className={inputCls} value={pForm.recipient_name} onChange={(e) => setPForm({ ...pForm, recipient_name: e.target.value })} required /></div>
            <div><label className={labelCls}>Type</label><select className={inputCls} value={pForm.payment_type} onChange={(e) => setPForm({ ...pForm, payment_type: e.target.value })}><option value="salary">Monthly Salary</option><option value="advance">Advance Salary</option></select></div>
            <div><label className={labelCls}>Amount (PKR)</label><input type="number" min={1} className={inputCls} value={pForm.amount} onChange={(e) => setPForm({ ...pForm, amount: Number(e.target.value) })} required /></div>
            <div><label className={labelCls}>Month</label><input type="month" className={inputCls} value={pForm.month_key} onChange={(e) => setPForm({ ...pForm, month_key: e.target.value })} required /></div>
          </div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setPayOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Record Payout</button></div>
        </form>
      </Modal>
    </div>
  );
}

// ── 9. Suppliers & Purchases ─────────────────────────────────────────────────
export function SuppliersPage() {
  const { toast } = useToast();
  const [data, setData] = useState<{ suppliers: any[]; purchases: any[] }>({ suppliers: [], purchases: [] });
  const [supOpen, setSupOpen] = useState(false);
  const [purOpen, setPurOpen] = useState(false);
  const [sForm, setSForm] = useState({ name: '', phone: '', email: '', address: '', notes: '' });
  const [pForm, setPForm] = useState({ supplier_id: '', invoice_no: '', category: 'New 19L Bottles', quantity: 50, unit_cost: 650, paid_amount: 0, payment_method: 'cash', add_to_new_bottles: true, notes: '' });

  async function load() {
    const res = await apiFetch<{ suppliers: any[]; purchases: any[] }>('/api/plant/suppliers');
    setData(res);
    if (!pForm.supplier_id && res.suppliers[0]) setPForm((f) => ({ ...f, supplier_id: res.suppliers[0].id }));
  }
  useEffect(() => { load(); }, []);

  async function addSup(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/api/plant/suppliers', { method: 'POST', body: JSON.stringify(sForm) });
    toast('Supplier added.', 'success');
    setSupOpen(false);
    setSForm({ name: '', phone: '', email: '', address: '', notes: '' });
    load();
  }

  async function addPur(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/api/plant/purchases', {
      method: 'POST',
      body: JSON.stringify({ ...pForm, quantity: Number(pForm.quantity), unit_cost: Number(pForm.unit_cost), paid_amount: Number(pForm.paid_amount) }),
    });
    toast('Purchase recorded.', 'success');
    setPurOpen(false);
    load();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Suppliers & Purchases"
        subtitle="Manage vendors, purchase invoices, payable balances, and bottle restocking."
        actions={
          <>
            <button type="button" onClick={() => setPurOpen(true)} className={btnSecondaryCls} disabled={data.suppliers.length === 0}>New Purchase</button>
            <button type="button" onClick={() => setSupOpen(true)} className={btnPrimaryCls}><Plus className="w-4 h-4" /> Add Supplier</button>
          </>
        }
      />
      {data.suppliers.length === 0 ? <EmptyState icon={Building} title="No suppliers yet" description="Add bottle, cap, or filter suppliers to track purchases and payables." actionLabel="Add First Supplier" onAction={() => setSupOpen(true)} /> : (
        <div className={tableWrapCls}>
          <table className="w-full text-sm">
            <thead><tr className={tableHeadRowCls}><th className="py-3 px-4">Supplier</th><th className="py-3 px-4">Phone</th><th className="py-3 px-4 text-right">Payable Balance</th><th className="py-3 px-4 text-right">Action</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {data.suppliers.map((s) => (
                <tr key={s.id} className={tableRowCls}>
                  <td className="py-3 px-4 font-semibold text-[#172033]">{s.name}</td>
                  <td className="py-3 px-4 text-xs text-slate-500">{s.phone || '—'}</td>
                  <td className="py-3 px-4 text-right font-semibold tabular-nums text-rose-600">{formatPKR(s.balance)}</td>
                  <td className="py-3 px-4 text-right">
                    {Number(s.balance) > 0 && (
                      <button type="button" onClick={async () => {
                        await apiFetch(`/api/plant/suppliers/${s.id}/pay`, { method: 'POST', body: JSON.stringify({ amount: Number(s.balance), method: 'cash' }) });
                        toast('Supplier balance settled.', 'success');
                        load();
                      }} className="text-xs font-semibold text-[#16A34A] hover:underline cursor-pointer">Settle Cash</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data.purchases.length > 0 && (
        <div className={tableWrapCls}>
          <div className="px-4 py-3 border-b border-slate-100 text-sm font-bold text-[#172033]">Purchase Invoices</div>
          <table className="w-full text-xs">
            <thead><tr className={tableHeadRowCls}><th className="py-2.5 px-4">Date</th><th className="py-2.5 px-4">Invoice</th><th className="py-2.5 px-4">Supplier</th><th className="py-2.5 px-4">Item</th><th className="py-2.5 px-4 text-right">Total</th><th className="py-2.5 px-4 text-right">Due</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {data.purchases.map((p) => (
                <tr key={p.id} className={tableRowCls}><td className="py-2.5 px-4 tabular-nums">{formatDate(p.purchase_date)}</td><td className="py-2.5 px-4 font-mono">{p.invoice_no}</td><td className="py-2.5 px-4">{p.supplier_name}</td><td className="py-2.5 px-4">{p.category} × {p.quantity}</td><td className="py-2.5 px-4 text-right tabular-nums font-semibold">{formatPKR(p.total_amount)}</td><td className="py-2.5 px-4 text-right tabular-nums text-rose-600">{formatPKR(p.due_amount)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={supOpen} title="Add Supplier" onClose={() => setSupOpen(false)}>
        <form onSubmit={addSup} className="space-y-3">
          <div><label className={labelCls}>Supplier Name</label><input className={inputCls} value={sForm.name} onChange={(e) => setSForm({ ...sForm, name: e.target.value })} required /></div>
          <div className="grid grid-cols-2 gap-3"><div><label className={labelCls}>Phone</label><input className={inputCls} value={sForm.phone} onChange={(e) => setSForm({ ...sForm, phone: e.target.value })} /></div><div><label className={labelCls}>Email</label><input className={inputCls} value={sForm.email} onChange={(e) => setSForm({ ...sForm, email: e.target.value })} /></div></div>
          <div><label className={labelCls}>Address</label><input className={inputCls} value={sForm.address} onChange={(e) => setSForm({ ...sForm, address: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setSupOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Save Supplier</button></div>
        </form>
      </Modal>

      <Modal open={purOpen} title="Record Supplier Purchase" onClose={() => setPurOpen(false)}>
        <form onSubmit={addPur} className="space-y-3">
          <div><label className={labelCls}>Supplier</label><select className={inputCls} value={pForm.supplier_id} onChange={(e) => setPForm({ ...pForm, supplier_id: e.target.value })}>{data.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls}>Invoice #</label><input className={inputCls} value={pForm.invoice_no} onChange={(e) => setPForm({ ...pForm, invoice_no: e.target.value })} required /></div>
            <div><label className={labelCls}>Category / Item</label><input className={inputCls} value={pForm.category} onChange={(e) => setPForm({ ...pForm, category: e.target.value })} required /></div>
            <div><label className={labelCls}>Quantity</label><input type="number" min={1} className={inputCls} value={pForm.quantity} onChange={(e) => setPForm({ ...pForm, quantity: Number(e.target.value) })} /></div>
            <div><label className={labelCls}>Unit Cost (PKR)</label><input type="number" min={0} className={inputCls} value={pForm.unit_cost} onChange={(e) => setPForm({ ...pForm, unit_cost: Number(e.target.value) })} /></div>
            <div><label className={labelCls}>Paid Amount (PKR)</label><input type="number" min={0} className={inputCls} value={pForm.paid_amount} onChange={(e) => setPForm({ ...pForm, paid_amount: Number(e.target.value) })} /></div>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={pForm.add_to_new_bottles} onChange={(e) => setPForm({ ...pForm, add_to_new_bottles: e.target.checked })} /> Add purchased quantity to New Bottle stock</label>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setPurOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Save Purchase</button></div>
        </form>
      </Modal>
    </div>
  );
}

// ── 10. Accounting ───────────────────────────────────────────────────────────
export function AccountingPage() {
  const { toast } = useToast();
  const [filter, setFilter] = useState({ range: 'this_month', from: '', to: '' });
  const [data, setData] = useState<any>(null);
  const [closeOpen, setCloseOpen] = useState(false);
  const [incOpen, setIncOpen] = useState(false);
  const [cForm, setCForm] = useState({ closing_date: new Date().toISOString().slice(0, 10), opening_cash: 0, actual_cash: 0, notes: '' });
  const [iForm, setIForm] = useState({ title: '', category: 'Bottle Deposit', amount: 0, income_date: new Date().toISOString().slice(0, 10), payment_method: 'cash', received_from: '', notes: '' });

  async function load() {
    const q = new URLSearchParams({ range: filter.range });
    if (filter.range === 'custom') { q.set('from', filter.from); q.set('to', filter.to); }
    setData(await apiFetch(`/api/plant/accounting?${q}`));
  }
  useEffect(() => { load(); }, [filter]);

  async function submitClosing(e: React.FormEvent) {
    e.preventDefault();
    const res = await apiFetch<{ expected: number; variance: number }>('/api/plant/accounting/daily-closing', {
      method: 'POST',
      body: JSON.stringify({ ...cForm, opening_cash: Number(cForm.opening_cash), actual_cash: Number(cForm.actual_cash) }),
    });
    toast(`Daily closing saved. Expected: ${formatPKR(res.expected)}, Variance: ${formatPKR(res.variance)}.`, 'success');
    setCloseOpen(false);
    load();
  }

  async function submitOtherIncome(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/plant/other-income', {
        method: 'POST',
        body: JSON.stringify({ ...iForm, amount: Number(iForm.amount) }),
      });
      toast('Other income recorded.', 'success');
      setIncOpen(false);
      setIForm({ title: '', category: 'Bottle Deposit', amount: 0, income_date: new Date().toISOString().slice(0, 10), payment_method: 'cash', received_from: '', notes: '' });
      load();
    } catch (err: any) { toast(err.message, 'error'); }
  }

  const pnl = data?.pnl;
  const fin = data?.finance;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Accounting & Ledger"
        subtitle="Centralized Profit & Loss, cash vs accrual separation, other income, and daily closing."
        actions={
          <>
            <button type="button" onClick={() => setIncOpen(true)} className={btnSecondaryCls}><Plus className="w-4 h-4" /> Record Other Income</button>
            <button type="button" onClick={() => setCloseOpen(true)} className={btnPrimaryCls}>Daily Cash Closing</button>
          </>
        }
      />
      <DateRangeFilter range={filter.range} from={filter.from} to={filter.to} onChange={setFilter} />
      {!data ? <TableSkeleton /> : (
        <>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Cash in Hand" value={formatPKR(data.balances.cashInHand)} icon={Banknote} tone="green" />
            <StatCard label="Bank / Digital Balances" value={formatPKR(data.balances.bankBalance)} icon={Wallet} tone="blue" />
            <StatCard label="Outstanding Receivables" value={formatPKR(data.balances.customerReceivables)} icon={BarChart3} tone="purple" />
            <StatCard label="Payables & Pending Bills" value={formatPKR(data.balances.supplierPayables)} icon={Receipt} tone="rose" />
          </div>

          {fin && (
            <div className="grid sm:grid-cols-3 gap-4">
              <div className={`${cardCls} p-4`}>
                <div className="text-xs font-semibold text-slate-500">Total Sales (Excl. Cancelled)</div>
                <div className="text-lg font-bold text-[#0A204C] tabular-nums mt-1">{formatPKR(fin.totalSales)}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">{fin.totalTransactions} active invoices</div>
              </div>
              <div className={`${cardCls} p-4`}>
                <div className="text-xs font-semibold text-slate-500">Actual Cash Inflow</div>
                <div className="text-lg font-bold text-[#059669] tabular-nums mt-1">{formatPKR(fin.actualCashInflow)}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">Payments received + other income</div>
              </div>
              <div className={`${cardCls} p-4`}>
                <div className="text-xs font-semibold text-slate-500">Unpaid Invoices (Period)</div>
                <div className="text-lg font-bold text-amber-600 tabular-nums mt-1">{formatPKR(fin.periodUnpaidSales)}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">Not counted as cash inflow</div>
              </div>
            </div>
          )}

          {pnl && (
            <div className={`${cardCls} p-5 space-y-4`}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-extrabold text-[#0A204C]">Profit & Loss Waterfall</h3>
                  <p className="text-xs text-[#5A759E]">{data.range.start} to {data.range.end} · Centralized single source of truth</p>
                </div>
                <div className={`px-3 py-1 rounded-xl text-xs font-bold tabular-nums ${pnl.isLoss ? 'bg-rose-50 text-rose-700 border border-rose-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}`}>
                  {pnl.isLoss ? `Net Loss: ${formatPKR(Math.abs(pnl.netProfit))}` : `Net Profit: ${formatPKR(pnl.netProfit)}`}
                </div>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="bg-[#F3F8FE] border border-[#E1ECF8] rounded-xl p-3 space-y-1">
                  <div className="font-semibold text-[#5A759E]">Revenue Breakdown</div>
                  <div className="flex justify-between"><span>Water Sales</span><strong className="tabular-nums">{formatPKR(pnl.waterRevenue)}</strong></div>
                  <div className="flex justify-between"><span>Bottle Sales</span><strong className="tabular-nums">{formatPKR(pnl.bottleRevenue)}</strong></div>
                  <div className="flex justify-between"><span>Delivery Fees</span><strong className="tabular-nums">{formatPKR(pnl.deliveryRevenue)}</strong></div>
                  <div className="flex justify-between"><span>Other Income</span><strong className="tabular-nums text-emerald-700">{formatPKR(pnl.otherIncome)}</strong></div>
                </div>
                <div className="bg-[#F3F8FE] border border-[#E1ECF8] rounded-xl p-3 space-y-1">
                  <div className="font-semibold text-[#5A759E]">Deductions</div>
                  <div className="flex justify-between"><span>Discounts Given</span><strong className="tabular-nums text-amber-700">{formatPKR(pnl.totalDiscounts)}</strong></div>
                  <div className="flex justify-between"><span>Refunds</span><strong className="tabular-nums text-rose-600">{formatPKR(pnl.refundsTotal)}</strong></div>
                  <div className="flex justify-between pt-1 border-t border-slate-200 font-bold"><span>Net Revenue</span><span className="tabular-nums">{formatPKR(pnl.totalIncome)}</span></div>
                </div>
                <div className="bg-[#F3F8FE] border border-[#E1ECF8] rounded-xl p-3 space-y-1">
                  <div className="font-semibold text-[#5A759E]">Costs & Expenses</div>
                  <div className="flex justify-between"><span>COGS (Purchases)</span><strong className="tabular-nums">{formatPKR(pnl.cogs)}</strong></div>
                  <div className="flex justify-between"><span>Gross Profit</span><strong className="tabular-nums">{formatPKR(pnl.grossProfit)}</strong></div>
                  <div className="flex justify-between"><span>Operating Expenses</span><strong className="tabular-nums text-rose-600">{formatPKR(pnl.operatingExpenses)}</strong></div>
                  <div className="flex justify-between"><span>Salaries (Once)</span><strong className="tabular-nums text-rose-600">{formatPKR(pnl.salaries)}</strong></div>
                </div>
                <div className={`rounded-xl p-3 flex flex-col justify-between border ${pnl.isLoss ? 'bg-rose-50 border-rose-200' : 'bg-emerald-50 border-emerald-200'}`}>
                  <div className={`font-semibold ${pnl.isLoss ? 'text-rose-700' : 'text-emerald-700'}`}>
                    {pnl.isLoss ? 'Net Loss' : 'Net Profit'}
                  </div>
                  <div className={`text-2xl font-extrabold tabular-nums ${pnl.isLoss ? 'text-rose-700' : 'text-emerald-700'}`}>
                    {pnl.isLoss ? `-${formatPKR(Math.abs(pnl.netProfit))}` : formatPKR(pnl.netProfit)}
                  </div>
                  <div className="text-[11px] text-slate-600">Total Costs: {formatPKR(pnl.totalCosts)}</div>
                </div>
              </div>
            </div>
          )}

          {data.otherIncomeRows?.length > 0 && (
            <div className={tableWrapCls}>
              <div className="px-4 py-3 border-b border-slate-100 text-sm font-bold text-[#172033]">Other Income</div>
              <table className="w-full text-xs">
                <thead><tr className={tableHeadRowCls}><th className="py-2.5 px-4">Date</th><th className="py-2.5 px-4">Title</th><th className="py-2.5 px-4">Category</th><th className="py-2.5 px-4">Received From</th><th className="py-2.5 px-4">Method</th><th className="py-2.5 px-4 text-right">Amount</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {data.otherIncomeRows.map((o: any) => (
                    <tr key={o.id} className={tableRowCls}>
                      <td className="py-2.5 px-4 tabular-nums">{formatDate(o.income_date)}</td>
                      <td className="py-2.5 px-4 font-semibold text-[#172033]">{o.title}</td>
                      <td className="py-2.5 px-4">{o.category}</td>
                      <td className="py-2.5 px-4 text-slate-600">{o.received_from || '—'}</td>
                      <td className="py-2.5 px-4">{labelize(o.payment_method)}</td>
                      <td className="py-2.5 px-4 text-right font-semibold tabular-nums text-emerald-700">{formatPKR(o.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className={tableWrapCls}>
            <div className="px-4 py-3 border-b border-slate-100 text-sm font-bold text-[#172033]">Ledger Entries</div>
            <table className="w-full text-xs">
              <thead><tr className={tableHeadRowCls}><th className="py-2.5 px-4">Date</th><th className="py-2.5 px-4">Account</th><th className="py-2.5 px-4">Description</th><th className="py-2.5 px-4 text-right">Debit</th><th className="py-2.5 px-4 text-right">Credit</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {data.ledger.length === 0 ? <tr><td colSpan={5} className="py-8 text-center text-slate-500">No ledger transactions in this range.</td></tr> : data.ledger.map((l: any) => (
                  <tr key={l.id} className={tableRowCls}><td className="py-2.5 px-4 tabular-nums">{formatDate(l.entry_date)}</td><td className="py-2.5 px-4 font-semibold text-[#172033]">{labelize(l.account)}</td><td className="py-2.5 px-4 text-slate-600">{l.description}</td><td className="py-2.5 px-4 text-right tabular-nums">{Number(l.debit) > 0 ? formatPKR(l.debit) : '—'}</td><td className="py-2.5 px-4 text-right tabular-nums">{Number(l.credit) > 0 ? formatPKR(l.credit) : '—'}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <Modal open={incOpen} title="Record Other Income" onClose={() => setIncOpen(false)}>
        <form onSubmit={submitOtherIncome} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls}>Title</label><input className={inputCls} placeholder="e.g., Security Deposit Forfeited" value={iForm.title} onChange={(e) => setIForm({ ...iForm, title: e.target.value })} required /></div>
            <div><label className={labelCls}>Category</label><input className={inputCls} value={iForm.category} onChange={(e) => setIForm({ ...iForm, category: e.target.value })} required /></div>
            <div><label className={labelCls}>Amount (PKR)</label><input type="number" min={1} className={inputCls} value={iForm.amount} onChange={(e) => setIForm({ ...iForm, amount: Number(e.target.value) })} required /></div>
            <div><label className={labelCls}>Date</label><input type="date" className={inputCls} value={iForm.income_date} onChange={(e) => setIForm({ ...iForm, income_date: e.target.value })} required /></div>
            <div><label className={labelCls}>Received From</label><input className={inputCls} value={iForm.received_from} onChange={(e) => setIForm({ ...iForm, received_from: e.target.value })} /></div>
            <div><label className={labelCls}>Method</label><select className={inputCls} value={iForm.payment_method} onChange={(e) => setIForm({ ...iForm, payment_method: e.target.value })}><option value="cash">Cash</option><option value="bank_transfer">Bank Transfer</option><option value="jazzcash">JazzCash</option><option value="easypaisa">Easypaisa</option></select></div>
          </div>
          <div><label className={labelCls}>Notes</label><input className={inputCls} value={iForm.notes} onChange={(e) => setIForm({ ...iForm, notes: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setIncOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Save Income</button></div>
        </form>
      </Modal>

      <Modal open={closeOpen} title="Daily Cash Closing" onClose={() => setCloseOpen(false)}>
        <form onSubmit={submitClosing} className="space-y-3.5">
          <div><label className={labelCls}>Closing Date</label><input type="date" className={inputCls} value={cForm.closing_date} onChange={(e) => setCForm({ ...cForm, closing_date: e.target.value })} required /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls}>Opening Cash (PKR)</label><input type="number" min={0} className={inputCls} value={cForm.opening_cash} onChange={(e) => setCForm({ ...cForm, opening_cash: Number(e.target.value) })} /></div>
            <div><label className={labelCls}>Actual Counted Cash (PKR)</label><input type="number" min={0} className={inputCls} value={cForm.actual_cash} onChange={(e) => setCForm({ ...cForm, actual_cash: Number(e.target.value) })} /></div>
          </div>
          <div><label className={labelCls}>Notes</label><input className={inputCls} value={cForm.notes} onChange={(e) => setCForm({ ...cForm, notes: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setCloseOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Close Day</button></div>
        </form>
      </Modal>
    </div>
  );
}

// ── 11. Reports (All 12 Types) ───────────────────────────────────────────────
const REPORT_LIST = [
  { key: 'daily_sales', label: 'Daily Sales' },
  { key: 'monthly_sales', label: 'Monthly Sales' },
  { key: 'water_sales', label: 'Water Sales' },
  { key: 'bottle_sales', label: 'Bottle Sales' },
  { key: 'expenses', label: 'Expenses' },
  { key: 'pnl', label: 'Profit & Loss' },
  { key: 'customers', label: 'Customers' },
  { key: 'rider_performance', label: 'Rider Performance' },
  { key: 'deliveries', label: 'Deliveries' },
  { key: 'inventory', label: 'Inventory' },
  { key: 'payments', label: 'Payments' },
  { key: 'outstanding', label: 'Outstanding Balances' },
];

export function ReportsPage() {
  const [reportType, setReportType] = useState('daily_sales');
  const [filter, setFilter] = useState({ range: 'this_month', from: '', to: '' });
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    const q = new URLSearchParams({ range: filter.range });
    if (filter.range === 'custom') { q.set('from', filter.from); q.set('to', filter.to); }
    apiFetch(`/api/plant/reports/${reportType}?${q}`).then(setData);
  }, [reportType, filter]);

  const rows: Array<Record<string, unknown>> = data?.rows || [];
  const cols = rows.length > 0 ? Object.keys(rows[0]) : [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports & Exports"
        subtitle="Generate database-backed PDF and Excel reports across every plant module."
        actions={data && <ExportButtons title={data.title} subtitle={`${data.range.start} to ${data.range.end}`} rows={rows} filename={`aquaflow-${reportType}-${filter.range}`} />}
      />
      <div className="flex flex-wrap gap-1.5">
        {REPORT_LIST.map((r) => (
          <button key={r.key} type="button" onClick={() => setReportType(r.key)} className={`px-3 py-1.5 text-xs font-semibold rounded-xl border transition-all duration-150 active:scale-[0.97] cursor-pointer ${reportType === r.key ? 'bg-gradient-to-r from-[#2563EB] to-[#06B6D4] text-white border-transparent shadow-[0_6px_14px_-6px_rgba(37,99,235,0.5)]' : 'bg-white text-slate-600 border-slate-200 hover:border-blue-200 hover:text-[#2563EB]'}`}>
            {r.label}
          </button>
        ))}
      </div>
      <DateRangeFilter range={filter.range} from={filter.from} to={filter.to} onChange={setFilter} />

      <div className={tableWrapCls}>
        {rows.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">No records found for {data?.title || 'this report'} in the selected date range.</div>
        ) : (
          <table className="w-full text-xs">
            <thead><tr className={tableHeadRowCls}>{cols.map((c) => <th key={c} className="py-3 px-4 whitespace-nowrap">{labelize(c)}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row, idx) => (
                <tr key={idx} className={tableRowCls}>{cols.map((c) => <td key={c} className="py-2.5 px-4 tabular-nums whitespace-nowrap">{String(row[c] ?? '—')}</td>)}</tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// ── 12. Notifications & WhatsApp Log ─────────────────────────────────────────
export function PlantNotificationsPage({ onReadChange }: { onReadChange: (n: number) => void }) {
  const { toast } = useToast();
  const [rows, setRows] = useState<any[]>([]);
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');

  async function load() {
    const r = await apiFetch<any[]>('/api/plant/notifications');
    setRows(r);
    onReadChange(r.filter((x) => !x.is_read).length);
  }
  useEffect(() => { load(); }, []);

  async function sendWA(e: React.FormEvent) {
    e.preventDefault();
    const res = await apiFetch<{ message: string; configured: boolean }>('/api/plant/notifications/whatsapp', {
      method: 'POST',
      body: JSON.stringify({ phone, message }),
    });
    toast(res.message, res.configured ? 'info' : 'error');
    setPhone('');
    setMessage('');
    load();
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader title="Notifications" subtitle="In-app alerts and WhatsApp notification dispatch log." actions={<button type="button" onClick={async () => { await apiFetch('/api/plant/notifications/read-all', { method: 'POST' }); load(); }} className={btnSecondaryCls}>Mark all read</button>} />
      <form onSubmit={sendWA} className={`${cardCls} p-5 space-y-3`}>
        <div className="text-sm font-bold text-[#172033]">Send WhatsApp Message</div>
        <div className="grid sm:grid-cols-3 gap-3">
          <input className={inputCls} placeholder="0300-1234567" value={phone} onChange={(e) => setPhone(e.target.value)} required />
          <input className={`${inputCls} sm:col-span-2`} placeholder="Your 19L water order is out for delivery." value={message} onChange={(e) => setMessage(e.target.value)} required />
        </div>
        <button type="submit" className={btnSecondaryCls}>Queue WhatsApp Notification</button>
      </form>
      {rows.length === 0 ? <EmptyState icon={Bell} title="No notifications yet" description="Low stock, new orders, payments, and subscription alerts appear here." /> : (
        <div className={`${cardCls} divide-y divide-slate-100 overflow-hidden`}>
          {rows.map((n) => (
            <div key={n.id} className={`p-4 flex items-start justify-between gap-4 transition-colors duration-150 hover:bg-blue-50/40 ${n.is_read ? '' : 'bg-blue-50/45'}`}>
              <div>
                <div className="text-sm font-semibold">{n.title}</div>
                <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                <div className="text-[11px] text-slate-400 mt-1 tabular-nums">{formatDateTime(n.created_at)} · <StatusText value={n.delivery_status} /></div>
              </div>
              {!n.is_read && <button type="button" onClick={async () => { await apiFetch(`/api/plant/notifications/${n.id}/read`, { method: 'POST' }); load(); }} className="text-xs text-[#2563EB] hover:underline whitespace-nowrap">Mark read</button>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── 13. Plant Settings ───────────────────────────────────────────────────────
export function PlantSettingsPage({ onPlantUpdated }: { onPlantUpdated: (plant: any) => void }) {
  const { toast } = useToast();
  const [plant, setPlant] = useState<any>(null);
  const [sub, setSub] = useState<any>(null);
  const [integrations, setIntegrations] = useState<any>(null);

  useEffect(() => {
    apiFetch('/api/plant/settings').then((d) => {
      setPlant(d.plant);
      setSub(d.subscription);
      setIntegrations(d.integrations);
    });
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<{ plant: any }>('/api/plant/settings', {
        method: 'PUT',
        body: JSON.stringify({
          name: plant.name, phone: plant.phone, address: plant.address || '', city: plant.city || '', logo_url: plant.logo_url || '',
          water_price: Number(plant.water_price), bottle_price: Number(plant.bottle_price), delivery_charge: Number(plant.delivery_charge),
          invoice_prefix: plant.invoice_prefix, invoice_footer: plant.invoice_footer || '', low_stock_threshold: Number(plant.low_stock_threshold),
          filter_reminder_days: Number(plant.filter_reminder_days), whatsapp_enabled: Boolean(plant.whatsapp_enabled),
        }),
      });
      setPlant(res.plant);
      onPlantUpdated(res.plant);
      toast('Plant settings saved.', 'success');
    } catch (err: any) { toast(err.message, 'error'); }
  }

  if (!plant) return <TableSkeleton rows={4} />;

  return (
    <div className="space-y-6 max-w-3xl">
      <PageHeader title="Plant Settings" subtitle="Configure default 19L water/bottle prices, invoice branding, and reminders." />
      {sub && (
        <div className={`${cardCls} p-5 flex flex-wrap items-center justify-between gap-3 text-sm`}>
          <div><div className="text-xs font-semibold text-slate-500">Current Subscription</div><div className="font-bold text-[#172033]">{sub.plan_name} · {labelize(sub.billing_cycle)}</div></div>
          <div className="text-right"><StatusText value={sub.status} /><div className="text-xs text-slate-500 tabular-nums mt-0.5">Expires {formatDate(sub.end_date)}</div></div>
        </div>
      )}
      <form onSubmit={save} className={`${cardCls} p-6 space-y-4`}>
        <div className="grid sm:grid-cols-2 gap-4">
          <div><label className={labelCls}>Plant Business Name</label><input className={inputCls} value={plant.name} onChange={(e) => setPlant({ ...plant, name: e.target.value })} required /></div>
          <div><label className={labelCls}>Phone</label><input className={inputCls} value={plant.phone} onChange={(e) => setPlant({ ...plant, phone: e.target.value })} required /></div>
          <div><label className={labelCls}>City</label><input className={inputCls} value={plant.city} onChange={(e) => setPlant({ ...plant, city: e.target.value })} /></div>
          <div><label className={labelCls}>Address</label><input className={inputCls} value={plant.address} onChange={(e) => setPlant({ ...plant, address: e.target.value })} /></div>
          <div><label className={labelCls}>19L Water Refill Price (PKR)</label><input type="number" min={0} className={inputCls} value={plant.water_price} onChange={(e) => setPlant({ ...plant, water_price: e.target.value })} /></div>
          <div><label className={labelCls}>New 19L Bottle Price (PKR)</label><input type="number" min={0} className={inputCls} value={plant.bottle_price} onChange={(e) => setPlant({ ...plant, bottle_price: e.target.value })} /></div>
          <div><label className={labelCls}>Default Delivery Charge (PKR)</label><input type="number" min={0} className={inputCls} value={plant.delivery_charge} onChange={(e) => setPlant({ ...plant, delivery_charge: e.target.value })} /></div>
          <div><label className={labelCls}>Low Stock Alert Threshold</label><input type="number" min={1} className={inputCls} value={plant.low_stock_threshold} onChange={(e) => setPlant({ ...plant, low_stock_threshold: e.target.value })} /></div>
          <div><label className={labelCls}>Invoice Prefix</label><input className={`${inputCls} font-mono uppercase`} value={plant.invoice_prefix} onChange={(e) => setPlant({ ...plant, invoice_prefix: e.target.value })} /></div>
          <div><label className={labelCls}>Filter Replacement Interval (Days)</label><input type="number" min={1} className={inputCls} value={plant.filter_reminder_days} onChange={(e) => setPlant({ ...plant, filter_reminder_days: e.target.value })} /></div>
        </div>
        <div><label className={labelCls}>Invoice Footer Note</label><input className={inputCls} value={plant.invoice_footer} onChange={(e) => setPlant({ ...plant, invoice_footer: e.target.value })} /></div>
        <button type="submit" className={btnPrimaryCls}>Save Plant Settings</button>
      </form>
      <div className={`${cardCls} p-5 text-xs divide-y divide-slate-100`}>
        <div className="py-2 flex justify-between"><span>Google Maps Embed API</span><StatusText value={integrations?.googleMaps?.configured ? 'active' : 'not_configured'} /></div>
        <div className="py-2 flex justify-between"><span>WhatsApp Cloud API</span><StatusText value={integrations?.whatsapp?.configured ? 'active' : 'not_configured'} /></div>
      </div>
    </div>
  );
}
