import { api } from '../../../api/client';
import type { Expense, ExpenseCategory, ExpenseFormValues, ExpensePage, ExpenseTab, PaymentMode } from '../types';

/**
 * Expenses — the web's `expenseService.ts`: the same endpoints, query and
 * body. A save carries an idempotency key minted once and reused on a retry,
 * so a slow first attempt never becomes two expenses (EC-7).
 */
type Wire = Readonly<Record<string, unknown>>;
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

export const EXPENSE_PATHS = {
  LIST: '/expenses',
  ONE: (id: string) => `/expenses/${id}`,
  VOID: (id: string) => `/expenses/${id}/void`,
  CATEGORIES: '/expense-categories',
} as const;

const toCategory = (w: Wire): ExpenseCategory => ({ id: str(w.id), name: str(w.name), status: w.status === 'archived' ? 'archived' : 'active' });

export const toExpense = (w: Wire): Expense => {
  const party = (w.party ?? null) as Wire | null;
  const by = (w.created_by ?? null) as Wire | null;
  return {
    id: str(w.id),
    number: str(w.number),
    expenseDate: str(w.expense_date),
    amount: str(w.amount) || '0.00',
    category: toCategory((w.category ?? {}) as Wire),
    party: party ? { id: str(party.id), name: str(party.name) } : null,
    mode: (strOrNull(w.mode) as PaymentMode | null) ?? null,
    upiApp: strOrNull(w.upi_app),
    reference: str(w.reference),
    note: str(w.note),
    paid: w.paid !== false,
    dueOn: strOrNull(w.due_on),
    status: w.status === 'void' ? 'void' : 'recorded',
    voidReason: strOrNull(w.void_reason),
    createdBy: by ? str(by.name) : null,
  };
};

/** The list's query string — also what Export sends (IMP-02). */
export const expenseListParams = (q: { dateFrom: string; dateTo: string; tab: ExpenseTab; search: string; page: number }) => ({
  date_from: q.dateFrom,
  date_to: q.dateTo,
  status: q.tab === 'void' ? 'void' : undefined,
  paid: q.tab === 'unpaid' ? 'false' : undefined,
  q: q.search.trim() || undefined,
  page: q.page > 1 ? q.page : undefined,
});

export const listExpenses = async (q: { dateFrom: string; dateTo: string; tab: ExpenseTab; search: string; page: number }, signal?: AbortSignal): Promise<ExpensePage> => {
  const { data } = await api.get(EXPENSE_PATHS.LIST, {
    signal,
    params: expenseListParams(q),
  });
  const meta = (data.meta ?? {}) as Wire;
  const totals = (meta.totals ?? {}) as Wire;
  const by = (totals.by_category ?? []) as Wire[];
  return {
    rows: ((data.data ?? []) as Wire[]).map(toExpense),
    page: Number(meta.page) || q.page,
    total: Number(meta.total) || 0,
    pageSize: Number(meta.page_size) || 25,
    totals: { amount: str(totals.amount) || '0.00', count: Number(totals.count) || 0, top: by.slice(0, 3).map((r) => ({ name: str(r.name), amount: str(r.amount) })) },
  };
};

export const getExpense = async (id: string, signal?: AbortSignal): Promise<Expense> => {
  const { data } = await api.get(EXPENSE_PATHS.ONE(id), { signal });
  return toExpense(data.data as Wire);
};

/** Every category, archived ones too (server order is usage-first); the picker shows active ones. */
export const listCategories = async (): Promise<ExpenseCategory[]> => {
  const { data } = await api.get(EXPENSE_PATHS.CATEGORIES, { params: { status: 'all' } });
  return ((data.data ?? []) as Wire[]).map(toCategory);
};

/** Inline create; a duplicate name answers with the existing row (EC-1). */
export const createCategory = async (name: string): Promise<ExpenseCategory> => {
  const { data } = await api.post(EXPENSE_PATHS.CATEGORIES, { name });
  return toCategory(data.data as Wire);
};

/** The web's `toWireBody`: an unpaid expense has no "how"; a paid one no due date. */
export const toExpenseBody = (v: ExpenseFormValues): Record<string, unknown> => ({
  amount: v.amount,
  category_id: v.categoryId || null,
  expense_date: v.expenseDate,
  paid: v.paid,
  note: v.note.trim(),
  party_id: v.partyId || null,
  ...(v.paid
    ? { mode: v.mode || null, upi_app: null, reference: v.mode && v.mode !== 'cash' ? v.reference.trim() : '' }
    : { due_on: v.dueOn || null }),
});

export const createExpense = async (v: ExpenseFormValues, key: string): Promise<Expense> => {
  const { data } = await api.post(EXPENSE_PATHS.LIST, toExpenseBody(v), { headers: { 'Idempotency-Key': key } });
  return toExpense(data.data as Wire);
};

export const voidExpense = async (id: string, reason: string, key: string): Promise<Expense> => {
  const { data } = await api.post(EXPENSE_PATHS.VOID(id), { reason }, { headers: { 'Idempotency-Key': key } });
  return toExpense(data.data as Wire);
};
