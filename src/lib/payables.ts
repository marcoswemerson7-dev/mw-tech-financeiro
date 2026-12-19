export type PayableExpense = { data_vencimento?: string; vencimento?: string; valor?: number | string; status?: string };

const dueDate = (expense: PayableExpense) => String(expense.data_vencimento || expense.vencimento || "").slice(0, 10);
const amount = (expense: PayableExpense) => {
  const value = Number(expense.valor || 0);
  return Number.isFinite(value) && value > 0 ? value : 0;
};

// Cash movements are deliberately excluded: an outgoing transaction is not an unpaid bill.
export function summarizePayables(expenses: PayableExpense[], today: string) {
  const pending = expenses.filter((expense) => String(expense.status || "").trim().toLowerCase() === "pendente" && /^\d{4}-\d{2}-\d{2}$/.test(dueDate(expense)));
  const dueToday = pending.filter((expense) => dueDate(expense) === today);
  const overdue = pending.filter((expense) => dueDate(expense) < today);
  const next = pending.filter((expense) => dueDate(expense) > today).sort((a, b) => dueDate(a).localeCompare(dueDate(b)))[0];
  const sum = (items: PayableExpense[]) => items.reduce((total, expense) => total + amount(expense), 0);
  return { todayTotal: sum(dueToday), todayCount: dueToday.length, overdueTotal: sum(overdue), overdueCount: overdue.length, next: next ? { date: dueDate(next), amount: amount(next) } : undefined };
}
