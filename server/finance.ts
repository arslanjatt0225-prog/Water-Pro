import { db } from './db.ts';
import { todayISO } from './utils.ts';

export interface PlantFinancialSummary {
  range: { start: string; end: string };
  // Revenue breakdown (active/completed sales only — excludes cancelled/refunded)
  waterSales: number;
  bottleSales: number;
  deliveryRevenue: number;
  otherIncome: number;
  totalDiscounts: number;
  grossSalesBeforeDiscount: number;
  refundsTotal: number;
  totalSales: number;
  totalRevenue: number; // totalSales (excl. cancelled) + otherIncome - refunds
  // COGS & Gross Profit
  cogs: number;
  grossProfit: number;
  // Operating Expenses (non-double-counted: salaries linked to expenses are counted ONCE)
  manualExpenses: number;
  salariesPaid: number;
  operatingExpenses: number;
  totalExpenses: number;
  expensesPending: number;
  // Net Profit / Net Loss
  netProfit: number;
  isLoss: boolean;
  // Cash vs Accrual separation (never counts unpaid invoices as cash received!)
  amountReceivedFromSales: number;
  actualCashInflow: number;
  outstandingReceivables: number; // all-time customer receivable balance (accurate snapshot)
  periodUnpaidSales: number;      // unpaid portion of invoices created in period
  outstandingPayables: number;    // all-time supplier payables + pending expenses
  cashExpensesOutflow: number;
  cashInHand: number;
  bankBalance: number;
  totalCashAndBank: number;
  // Counts
  totalTransactions: number;
  cancelledCount: number;
  refundedCount: number;
  expensesByCategory: Array<{ category: string; amount: number; count: number; pendingAmount: number }>;
  expensesSnapshot: {
    today: number;
    thisMonth: number;
    thisYear: number;
    paidTotal: number;
    pendingTotal: number;
  };
}

/**
 * SINGLE CENTRALIZED FINANCIAL CALCULATION SERVICE
 * Used identically by Plant Dashboard, Accounting, Expenses, and Profit & Loss Reports.
 *
 * Anti-duplication guarantees:
 * 1. Cancelled sales are excluded from revenue & profit.
 * 2. Refunded amounts are subtracted from revenue.
 * 3. Salary payments linked via `salary_payments.expense_id` are counted ONCE (via expenses table),
 *    and legacy unlinked salary payments are added exactly once.
 * 4. Pending (unpaid) expenses are tracked in `expensesPending` / `outstandingPayables` and NOT double-counted as cash outflow.
 * 5. Unpaid invoice portions (`due_amount`) are NEVER counted as cash received.
 */
export function computePlantFinancials(plantId: string, start: string, end: string): PlantFinancialSummary {
  const today = todayISO();
  const monthStart = `${today.slice(0, 7)}-01`;
  const yearStart = `${today.slice(0, 4)}-01-01`;

  // Active sales (completed or partially refunded; strictly excludes cancelled)
  const salesAgg = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN status != 'cancelled' THEN water_amount ELSE 0 END), 0) as waterSales,
      COALESCE(SUM(CASE WHEN status != 'cancelled' THEN bottle_amount ELSE 0 END), 0) as bottleSales,
      COALESCE(SUM(CASE WHEN status != 'cancelled' THEN delivery_charge ELSE 0 END), 0) as deliveryRevenue,
      COALESCE(SUM(CASE WHEN status != 'cancelled' THEN discount_amount ELSE 0 END), 0) as totalDiscounts,
      COALESCE(SUM(CASE WHEN status != 'cancelled' THEN total_amount ELSE 0 END), 0) as totalSales,
      COALESCE(SUM(CASE WHEN status != 'cancelled' THEN refund_amount ELSE 0 END), 0) as refundsTotal,
      COALESCE(SUM(CASE WHEN status != 'cancelled' THEN paid_amount ELSE 0 END), 0) as paidFromPeriodSales,
      COALESCE(SUM(CASE WHEN status != 'cancelled' THEN due_amount ELSE 0 END), 0) as unpaidPeriodSales,
      SUM(CASE WHEN status != 'cancelled' THEN 1 ELSE 0 END) as activeCount,
      SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) as cancelledCount,
      SUM(CASE WHEN status = 'refunded' THEN 1 ELSE 0 END) as refundedCount
    FROM sales
    WHERE plant_id = ? AND sale_date BETWEEN ? AND ?
  `).get(plantId, start, end) as Record<string, number>;

  const otherIncomeAgg = db.prepare(`
    SELECT COALESCE(SUM(amount), 0) as total
    FROM other_income
    WHERE plant_id = ? AND income_date BETWEEN ? AND ?
  `).get(plantId, start, end) as { total: number };

  // Actual cash/bank inflows recorded in payments table within period
  const paymentsInAgg = db.prepare(`
    SELECT COALESCE(SUM(amount), 0) as total
    FROM payments
    WHERE plant_id = ? AND direction = 'in' AND payment_date BETWEEN ? AND ?
  `).get(plantId, start, end) as { total: number };

  // Purchases (COGS = bottle purchases, caps, packaging, direct filter/water production stock purchases)
  const purchasesAgg = db.prepare(`
    SELECT COALESCE(SUM(total_amount), 0) as total
    FROM purchases
    WHERE plant_id = ? AND purchase_date BETWEEN ? AND ?
  `).get(plantId, start, end) as { total: number };

  // Expenses in range (split paid vs pending, and salary-source vs manual)
  const expAgg = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN status = 'paid' AND source != 'salary' THEN amount ELSE 0 END), 0) as manualPaid,
      COALESCE(SUM(CASE WHEN status = 'paid' AND source = 'salary' THEN amount ELSE 0 END), 0) as linkedSalaryPaid,
      COALESCE(SUM(CASE WHEN status = 'pending' THEN amount ELSE 0 END), 0) as pendingTotal
    FROM expenses
    WHERE plant_id = ? AND is_deleted = 0 AND expense_date BETWEEN ? AND ?
  `).get(plantId, start, end) as { manualPaid: number; linkedSalaryPaid: number; pendingTotal: number };

  // Legacy salary payments NOT yet linked to an expense row (zero double-counting!)
  const unlinkedSalaries = db.prepare(`
    SELECT COALESCE(SUM(amount), 0) as total
    FROM salary_payments
    WHERE plant_id = ? AND (expense_id IS NULL OR expense_id = '') AND payment_date BETWEEN ? AND ?
  `).get(plantId, start, end) as { total: number };

  // Expense category breakdown (active non-deleted expenses in range)
  const byCatRows = db.prepare(`
    SELECT
      category,
      COALESCE(SUM(CASE WHEN status = 'paid' THEN amount ELSE 0 END), 0) as amount,
      COALESCE(SUM(CASE WHEN status = 'pending' THEN amount ELSE 0 END), 0) as pendingAmount,
      COUNT(*) as count
    FROM expenses
    WHERE plant_id = ? AND is_deleted = 0 AND expense_date BETWEEN ? AND ?
    GROUP BY category
    ORDER BY (amount + pendingAmount) DESC
  `).all(plantId, start, end) as Array<{ category: string; amount: number; pendingAmount: number; count: number }>;

  // Add unlinked legacy salaries to category view once if present
  const expensesByCategory = [...byCatRows];
  if (Number(unlinkedSalaries.total || 0) > 0) {
    expensesByCategory.push({
      category: 'Legacy Salaries',
      amount: Number(unlinkedSalaries.total || 0),
      pendingAmount: 0,
      count: 1,
    });
  }

  // Expenses quick snapshot (Today / This Month / This Year / Paid / Pending)
  const expToday = db.prepare(`SELECT COALESCE(SUM(amount), 0) as t FROM expenses WHERE plant_id = ? AND is_deleted = 0 AND status = 'paid' AND expense_date = ?`).get(plantId, today) as { t: number };
  const expMonth = db.prepare(`SELECT COALESCE(SUM(amount), 0) as t FROM expenses WHERE plant_id = ? AND is_deleted = 0 AND status = 'paid' AND expense_date BETWEEN ? AND ?`).get(plantId, monthStart, today) as { t: number };
  const expYear = db.prepare(`SELECT COALESCE(SUM(amount), 0) as t FROM expenses WHERE plant_id = ? AND is_deleted = 0 AND status = 'paid' AND expense_date BETWEEN ? AND ?`).get(plantId, yearStart, today) as { t: number };
  const expPaidAll = db.prepare(`SELECT COALESCE(SUM(amount), 0) as t FROM expenses WHERE plant_id = ? AND is_deleted = 0 AND status = 'paid' AND expense_date BETWEEN ? AND ?`).get(plantId, start, end) as { t: number };
  const expPendingAll = db.prepare(`SELECT COALESCE(SUM(amount), 0) as t FROM expenses WHERE plant_id = ? AND is_deleted = 0 AND status = 'pending'`).get(plantId) as { t: number };

  // All-time receivables & payables snapshots
  const receivables = db.prepare(`SELECT COALESCE(SUM(outstanding_balance), 0) as total FROM customers WHERE plant_id = ? AND outstanding_balance > 0`).get(plantId) as { total: number };
  const supplierPayables = db.prepare(`SELECT COALESCE(SUM(balance), 0) as total FROM suppliers WHERE plant_id = ? AND balance > 0`).get(plantId) as { total: number };

  // Cash & Bank ledger balances (all-time, double-entry)
  const ledgerAccounts = db.prepare(`
    SELECT LOWER(account) as account, COALESCE(SUM(debit - credit), 0) as balance
    FROM ledger_entries
    WHERE plant_id = ? AND LOWER(account) IN ('cash', 'bank')
    GROUP BY LOWER(account)
  `).all(plantId) as Array<{ account: string; balance: number }>;

  const cashInHand = Number(ledgerAccounts.find((a) => a.account === 'cash')?.balance || 0);
  const bankBalance = Number(ledgerAccounts.find((a) => a.account === 'bank')?.balance || 0);

  const waterSales = Number(salesAgg.waterSales || 0);
  const bottleSales = Number(salesAgg.bottleSales || 0);
  const deliveryRevenue = Number(salesAgg.deliveryRevenue || 0);
  const totalDiscounts = Number(salesAgg.totalDiscounts || 0);
  const totalSales = Number(salesAgg.totalSales || 0);
  const refundsTotal = Number(salesAgg.refundsTotal || 0);
  const otherIncome = Number(otherIncomeAgg.total || 0);
  const grossSalesBeforeDiscount = waterSales + bottleSales + deliveryRevenue;
  const totalRevenue = Math.max(0, totalSales - refundsTotal) + otherIncome;

  const cogs = Number(purchasesAgg.total || 0);
  const grossProfit = totalRevenue - cogs;

  const manualExpenses = Number(expAgg.manualPaid || 0);
  const salariesPaid = Number(expAgg.linkedSalaryPaid || 0) + Number(unlinkedSalaries.total || 0);
  const operatingExpenses = manualExpenses + salariesPaid;
  const totalExpenses = cogs + operatingExpenses;
  const netProfit = grossProfit - operatingExpenses;

  const amountReceivedFromSales = Math.max(0, Number(salesAgg.paidFromPeriodSales || 0) - refundsTotal);
  const actualCashInflow = Math.max(0, Number(paymentsInAgg.total || 0) + otherIncome);
  const cashExpensesOutflow = manualExpenses + salariesPaid;

  return {
    range: { start, end },
    waterSales,
    bottleSales,
    deliveryRevenue,
    otherIncome,
    totalDiscounts,
    grossSalesBeforeDiscount,
    refundsTotal,
    totalSales,
    totalRevenue,
    cogs,
    grossProfit,
    manualExpenses,
    salariesPaid,
    operatingExpenses,
    totalExpenses,
    expensesPending: Number(expAgg.pendingTotal || 0),
    netProfit,
    isLoss: netProfit < 0,
    amountReceivedFromSales,
    actualCashInflow,
    outstandingReceivables: Number(receivables.total || 0),
    periodUnpaidSales: Number(salesAgg.unpaidPeriodSales || 0),
    outstandingPayables: Number(supplierPayables.total || 0) + Number(expPendingAll.t || 0),
    cashExpensesOutflow,
    cashInHand,
    bankBalance,
    totalCashAndBank: cashInHand + bankBalance,
    totalTransactions: Number(salesAgg.activeCount || 0),
    cancelledCount: Number(salesAgg.cancelledCount || 0),
    refundedCount: Number(salesAgg.refundedCount || 0),
    expensesByCategory,
    expensesSnapshot: {
      today: Number(expToday.t || 0),
      thisMonth: Number(expMonth.t || 0),
      thisYear: Number(expYear.t || 0),
      paidTotal: Number(expPaidAll.t || 0) + Number(unlinkedSalaries.total || 0),
      pendingTotal: Number(expPendingAll.t || 0),
    },
  };
}
