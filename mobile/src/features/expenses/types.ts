/** Expenses — the web's `expense.types.ts`, cut to what the phone shows. */
export type ExpensePreset = 'today' | 'yesterday' | 'thisWeek' | 'thisMonth' | 'lastMonth' | 'thisFy';
export type ExpenseTab = 'all' | 'unpaid' | 'void';
export type PaymentMode = 'cash' | 'upi' | 'bank' | 'cheque' | 'card' | 'other';
export const PAYMENT_MODES: readonly PaymentMode[] = ['cash', 'upi', 'bank', 'cheque', 'card', 'other'];

export interface ExpenseCategory {
  readonly id: string;
  readonly name: string;
  readonly status: 'active' | 'archived';
}

export interface Expense {
  readonly id: string;
  readonly number: string;
  readonly expenseDate: string;
  readonly amount: string;
  readonly category: ExpenseCategory;
  readonly party: { readonly id: string; readonly name: string } | null;
  readonly mode: PaymentMode | null;
  readonly upiApp: string | null;
  readonly reference: string;
  readonly note: string;
  readonly paid: boolean;
  readonly dueOn: string | null;
  readonly status: 'recorded' | 'void';
  readonly voidReason: string | null;
  readonly createdBy: string | null;
}

export interface ExpensePage {
  readonly rows: Expense[];
  readonly page: number;
  readonly total: number;
  readonly pageSize: number;
  readonly totals: { readonly amount: string; readonly count: number; readonly top: { readonly name: string; readonly amount: string }[] };
}

export interface ExpenseFormValues {
  readonly amount: string;
  readonly categoryId: string;
  readonly expenseDate: string;
  readonly paid: boolean;
  readonly mode: PaymentMode;
  readonly reference: string;
  readonly note: string;
  readonly partyId: string;
  readonly dueOn: string;
}
