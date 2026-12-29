import React, { useEffect, useState } from 'react';
import {
  Banknote,
  BarChart3,
  Bell,
  Building,
  Plus,
  Receipt,
  Trash2,
  UserPlus,
  Wallet,
} from 'lucide-react';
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

const EXPENSE_CATEGORIES = [
  'Electricity', 'Water Plant Maintenance', 'Filter Replacement', 'Employee Salaries', 'Rider Salaries',
  'Fuel', 'Rent', 'Internet', 'Bottle Purchases', 'Bottle Caps', 'Packaging', 'Transportation', 'Miscellaneous',
];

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
export function ExpensesPage() {
  const { toast } = useToast();
  const [rows, setRows] = useState<any[]>([]);
  const [filter, setFilter] = useState({ range: 'this_month', from: '', to: '' });
  const [catFilter, setCatFilter] = useState('');
  const [open, setOpen] = useState(false);
  const [archiveItem, setArchiveItem] = useState<any>(null);
  const [form, setForm] = useState({ id: '', category: 'Electricity', amount: 0, expense_date: new Date().toISOString().slice(0, 10), payment_method: 'cash', reference_no: '', receipt_name: '', notes: '' });

  async function load() {
    const q = new URLSearchParams({ range: filter.range });
    if (filter.range === 'custom') { q.set('from', filter.from); q.set('to', filter.to); }
    if (catFilter) q.set('category', catFilter);
    setRows(await apiFetch(`/api/plant/expenses?${q}`));
  }
  useEffect(() => { load(); }, [filter, catFilter]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      const payload = { ...form, amount: Number(form.amount) };
      if (form.id) await apiFetch(`/api/plant/expenses/${form.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      else await apiFetch('/api/plant/expenses', { method: 'POST', body: JSON.stringify(payload) });
      toast('Expense recorded.', 'success');
      setOpen(false);
      load();
    } catch (err: any) { toast(err.message, 'error'); }
  }

  const total = rows.reduce((acc, r) => acc + Number(r.amount || 0), 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Expenses"
        subtitle={`Period total: ${formatPKR(total)}`}
        actions={<button type="button" onClick={() => { setForm({ id: '', category: 'Electricity', amount: 0, expense_date: new Date().toISOString().slice(0, 10), payment_method: 'cash', reference_no: '', receipt_name: '', notes: '' }); setOpen(true); }} className={btnPrimaryCls}><Plus className="w-4 h-4" /> Add Expense</button>}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <DateRangeFilter range={filter.range} from={filter.from} to={filter.to} onChange={setFilter} />
        <select className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg" value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
          <option value="">All Categories</option>
          {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      {rows.length === 0 ? <EmptyState icon={Receipt} title="No expenses recorded" description="Track electricity, filter replacements, fuel, rent, and maintenance costs." actionLabel="Add First Expense" onAction={() => setOpen(true)} /> : (
        <div className={tableWrapCls}>
          <table className="w-full text-sm">
            <thead>
              <tr className={tableHeadRowCls}>
                <th className="py-3 px-4">Date</th><th className="py-3 px-4">Category</th><th className="py-3 px-4">Method</th><th className="py-3 px-4">Notes</th><th className="py-3 px-4 text-right">Amount</th><th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id} className={tableRowCls}>
                  <td className="py-3 px-4 text-xs tabular-nums">{formatDate(r.expense_date)}</td>
                  <td className="py-3 px-4 font-medium">{r.category}</td>
                  <td className="py-3 px-4 text-xs">{labelize(r.payment_method)}</td>
                  <td className="py-3 px-4 text-xs text-slate-500">{r.notes || r.reference_no || '—'}</td>
                  <td className="py-3 px-4 text-right font-semibold tabular-nums">{formatPKR(r.amount)}</td>
                  <td className="py-3 px-4 text-right space-x-1 whitespace-nowrap">
                    <button type="button" onClick={() => { setForm({ ...r }); setOpen(true); }} className="px-2 py-1 text-xs text-slate-600 hover:bg-slate-100 rounded-lg">Edit</button>
                    <button type="button" onClick={() => setArchiveItem(r)} className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg inline-flex" aria-label="Archive expense"><Trash2 className="w-3.5 h-3.5" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={open} title={form.id ? 'Edit Expense' : 'Record Expense'} onClose={() => setOpen(false)}>
        <form onSubmit={save} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls}>Category</label><select className={inputCls} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</select></div>
            <div><label className={labelCls}>Amount (PKR)</label><input type="number" min={1} className={inputCls} value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} required /></div>
            <div><label className={labelCls}>Date</label><input type="date" className={inputCls} value={form.expense_date} onChange={(e) => setForm({ ...form, expense_date: e.target.value })} /></div>
            <div><label className={labelCls}>Method</label><select className={inputCls} value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value })}><option value="cash">Cash</option><option value="bank_transfer">Bank Transfer</option><option value="jazzcash">JazzCash</option><option value="easypaisa">Easypaisa</option></select></div>
          </div>
          <div><label className={labelCls}>Reference / Receipt Label</label><input className={inputCls} value={form.reference_no} onChange={(e) => setForm({ ...form, reference_no: e.target.value })} /></div>
          <div><label className={labelCls}>Notes</label><input className={inputCls} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Save Expense</button></div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!archiveItem}
        title="Archive Expense?"
        message={`Archive "${archiveItem?.category}" (${formatPKR(archiveItem?.amount)})? The record remains preserved in the audit log.`}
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

// ── 8. Employees, Attendance & Payroll ───────────────────────────────────────
export function EmployeesPage() {
  const { toast } = useToast();
  const [tab, setTab] = useState<'list' | 'attendance' | 'payroll'>('list');
  const [employees, setEmployees] = useState<any[]>([]);
  const [attendance, setAttendance] = useState<any[]>([]);
  const [salaries, setSalaries] = useState<any[]>([]);
  const [attDate, setAttDate] = useState(new Date().toISOString().slice(0, 10));
  const [open, setOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [form, setForm] = useState({ name: '', role: 'staff', phone: '', salary: 0, create_login: false, login_email: '', login_password: '', permissions: ['view_dashboard', 'manage_customers', 'create_sales'] });
  const [pForm, setPForm] = useState({ employee_id: '', recipient_name: '', payment_type: 'salary', amount: 0, month_key: new Date().toISOString().slice(0, 7), payment_method: 'cash', notes: '' });

  async function load() {
    const [e, a, s] = await Promise.all([
      apiFetch<any[]>('/api/plant/employees'),
      apiFetch<any[]>(`/api/plant/attendance?date=${attDate}`),
      apiFetch<any[]>('/api/plant/salaries'),
    ]);
    setEmployees(e);
    setAttendance(a);
    setSalaries(s);
    if (!pForm.employee_id && e[0]) setPForm((f) => ({ ...f, employee_id: e[0].id, recipient_name: e[0].name, amount: e[0].salary }));
  }
  useEffect(() => { load(); }, [attDate]);

  async function addEmployee(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/plant/employees', { method: 'POST', body: JSON.stringify({ ...form, salary: Number(form.salary) }) });
      toast('Employee added.', 'success');
      setOpen(false);
      load();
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
      toast('Salary payment recorded.', 'success');
      setPayOpen(false);
      load();
    } catch (err: any) { toast(err.message, 'error'); }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Employees & Staff"
        subtitle="Manage team roles, granular permissions, daily attendance, and salary payouts."
        actions={
          <>
            <button type="button" onClick={() => setPayOpen(true)} className={btnSecondaryCls}>Pay Salary / Advance</button>
            <button type="button" onClick={() => setOpen(true)} className={btnPrimaryCls}><UserPlus className="w-4 h-4" /> Add Employee</button>
          </>
        }
      />

      <div className={filterBarCls}>
        {[{ k: 'list', l: 'Staff Directory' }, { k: 'attendance', l: 'Attendance' }, { k: 'payroll', l: 'Payroll History' }].map((t) => (
          <button key={t.k} type="button" onClick={() => setTab(t.k as any)} className={filterBtnCls(tab === t.k)}>{t.l}</button>
        ))}
      </div>

      {tab === 'list' && (
        employees.length === 0 ? <EmptyState icon={UserPlus} title="No employees added" description="Add managers, accountants, or counter staff with custom permissions." actionLabel="Add First Employee" onAction={() => setOpen(true)} /> : (
          <div className={tableWrapCls}>
            <table className="w-full text-sm">
              <thead><tr className={tableHeadRowCls}><th className="py-3 px-4">Employee</th><th className="py-3 px-4">Role</th><th className="py-3 px-4 text-right">Salary</th><th className="py-3 px-4 text-right">Advance</th><th className="py-3 px-4">Portal Login</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {employees.map((e) => (
                  <tr key={e.id} className={tableRowCls}>
                    <td className="py-3 px-4"><div className="font-semibold text-[#172033]">{e.name}</div><div className="text-xs text-slate-500">{e.phone || '—'}</div></td>
                    <td className="py-3 px-4 text-xs">{labelize(e.role)}</td>
                    <td className="py-3 px-4 text-right tabular-nums">{formatPKR(e.salary)}</td>
                    <td className="py-3 px-4 text-right tabular-nums text-amber-700 font-medium">{Number(e.advance_balance) > 0 ? formatPKR(e.advance_balance) : '—'}</td>
                    <td className="py-3 px-4 text-xs text-slate-500">{e.login_email || 'None'}</td>
                  </tr>
                ))}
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
                  <div><div className="text-sm font-semibold text-[#172033]">{emp.name}</div><div className="text-xs text-slate-500">{labelize(emp.role)}</div></div>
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
            <thead><tr className={tableHeadRowCls}><th className="py-3 px-4">Date</th><th className="py-3 px-4">Recipient</th><th className="py-3 px-4">Type</th><th className="py-3 px-4">Month</th><th className="py-3 px-4 text-right">Amount</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {salaries.length === 0 ? <tr><td colSpan={5} className="py-8 text-center text-xs text-slate-500">No salary payments recorded yet.</td></tr> : salaries.map((s) => (
                <tr key={s.id} className={tableRowCls}>
                  <td className="py-2.5 px-4 text-xs tabular-nums">{formatDate(s.payment_date)}</td>
                  <td className="py-2.5 px-4 font-medium">{s.recipient_name}</td>
                  <td className="py-2.5 px-4 text-xs">{labelize(s.payment_type)}</td>
                  <td className="py-2.5 px-4 text-xs tabular-nums">{s.month_key}</td>
                  <td className="py-2.5 px-4 text-right font-semibold tabular-nums">{formatPKR(s.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={open} title="Add Employee" onClose={() => setOpen(false)} maxWidth="max-w-xl">
        <form onSubmit={addEmployee} className="space-y-3.5">
          <div className="grid sm:grid-cols-2 gap-3">
            <div><label className={labelCls}>Full Name</label><input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></div>
            <div><label className={labelCls}>Role</label><select className={inputCls} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}><option value="manager">Manager</option><option value="accountant">Accountant</option><option value="staff">Counter Staff</option><option value="rider">Rider</option></select></div>
            <div><label className={labelCls}>Phone</label><input className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
            <div><label className={labelCls}>Monthly Salary (PKR)</label><input type="number" min={0} className={inputCls} value={form.salary} onChange={(e) => setForm({ ...form, salary: Number(e.target.value) })} /></div>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 pt-1">
            <input type="checkbox" checked={form.create_login} onChange={(e) => setForm({ ...form, create_login: e.target.checked })} />
            Create login credentials for this employee
          </label>
          {form.create_login && (
            <>
              <div className="grid sm:grid-cols-2 gap-3">
                <div><label className={labelCls}>Email</label><input type="email" className={inputCls} value={form.login_email} onChange={(e) => setForm({ ...form, login_email: e.target.value })} required /></div>
                <div><label className={labelCls}>Password (min 8 chars)</label><input type="password" minLength={8} className={inputCls} value={form.login_password} onChange={(e) => setForm({ ...form, login_password: e.target.value })} required /></div>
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
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Save Employee</button></div>
        </form>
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
              {employees.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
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
  const [cForm, setCForm] = useState({ closing_date: new Date().toISOString().slice(0, 10), opening_cash: 0, actual_cash: 0, notes: '' });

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

  return (
    <div className="space-y-6">
      <PageHeader title="Accounting & Ledger" subtitle="Transaction-based Profit & Loss, cash/bank balances, receivables, payables, and daily closing." actions={<button type="button" onClick={() => setCloseOpen(true)} className={btnPrimaryCls}>Daily Cash Closing</button>} />
      <DateRangeFilter range={filter.range} from={filter.from} to={filter.to} onChange={setFilter} />
      {!data ? <TableSkeleton /> : (
        <>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Cash in Hand" value={formatPKR(data.balances.cashInHand)} icon={Banknote} tone="green" />
            <StatCard label="Bank / Digital Balances" value={formatPKR(data.balances.bankBalance)} icon={Wallet} tone="blue" />
            <StatCard label="Customer Receivables" value={formatPKR(data.balances.customerReceivables)} icon={BarChart3} tone="purple" />
            <StatCard label="Supplier Payables" value={formatPKR(data.balances.supplierPayables)} icon={Receipt} tone="rose" />
          </div>

          <div className={`${cardCls} p-5 grid sm:grid-cols-3 gap-4 text-sm`}>
            <div><div className="text-xs font-semibold text-slate-500">Period Revenue</div><div className="text-xl font-bold text-[#172033] tabular-nums mt-1">{formatPKR(data.pnl.totalIncome)}</div><div className="text-xs text-slate-500 mt-1">Water {formatPKR(data.pnl.waterRevenue)} · Bottles {formatPKR(data.pnl.bottleRevenue)}</div></div>
            <div><div className="text-xs font-semibold text-slate-500">Period Costs (Expenses + Salaries)</div><div className="text-xl font-bold text-rose-600 tabular-nums mt-1">{formatPKR(data.pnl.totalCosts)}</div><div className="text-xs text-slate-500 mt-1">Expenses {formatPKR(data.pnl.operatingExpenses)} · Salaries {formatPKR(data.pnl.salaries)}</div></div>
            <div><div className="text-xs font-semibold text-slate-500">Period Net Profit / Loss</div><div className={`text-xl font-bold tabular-nums mt-1 ${data.pnl.netProfit >= 0 ? 'text-[#16A34A]' : 'text-rose-600'}`}>{formatPKR(data.pnl.netProfit)}</div><div className="text-xs text-slate-500 mt-1">{data.range.start} to {data.range.end}</div></div>
          </div>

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
