import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  UbActionSheet,
  UbButton,
  UbChips,
  UbField,
  UbFormBody,
  UbFormTitle,
  UbPillTabs,
  UbScreen,
  UbSearchInput,
  UbSelectField,
  UbSheetOption,
  UbToggleRow,
} from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { todayIst } from '../../../utils/dates';
import { rupees } from '../../../utils/money';
import { useBusinessNav } from '../../business/navigation';
import { searchParties } from '../../parties/api/partyService';
import type { PartyRow } from '../../parties/types';
import { newKey } from '../../sales/api/salesService';
import { createCategory, listCategories } from '../api/expenseService';
import { saveExpense } from '../redux/expensesSlice';
import {
  PAYMENT_MODES,
  type ExpenseCategory,
  type ExpenseFormValues,
  type PaymentMode,
} from '../types';

const MONEY = /^\d{0,10}(\.\d{0,2})?$/;
type Errors = Partial<Record<keyof ExpenseFormValues, string>>;

/**
 * Add expense, the web's `ExpenseFormDrawer` on a phone: amount, category
 * (search, or a new one made inline), date, Paid now — and then Paid by and a
 * reference, or, when still owed, who it is owed to and when it is due — a
 * party it was paid to, and a note. "Save & add another" keeps the form open
 * with a fresh key, as the web's does.
 */
/** `amount` prefills the form — the cash book's "Add the missing expense" opens it with the shortfall. */
export function ExpenseFormScreen({
  amount: prefill,
}: Readonly<{ amount?: string }> = {}): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const nav = useBusinessNav();
  const today = useMemo(() => todayIst(), []);
  const blank = (): ExpenseFormValues => ({
    amount: prefill ?? '',
    categoryId: '',
    expenseDate: today,
    paid: true,
    mode: 'cash',
    reference: '',
    note: '',
    partyId: '',
    dueOn: '',
  });
  const [v, setV] = useState<ExpenseFormValues>(blank);
  const [cats, setCats] = useState<ExpenseCategory[]>([]);
  const [party, setParty] = useState<{ id: string; name: string } | null>(null);
  const [sheet, setSheet] = useState<'category' | 'party' | null>(null);
  const [find, setFind] = useState('');
  const [parties, setParties] = useState<PartyRow[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const key = useRef(newKey());
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000)
    .toISOString()
    .slice(0, 10);

  useEffect(() => {
    listCategories()
      .then(setCats)
      .catch(() =>
        dispatch(snackbarShown({ message: t('expenses.category.error') })),
      );
  }, [dispatch, t]);
  useEffect(() => {
    if (sheet !== 'party') return;
    const c = new AbortController();
    const timer = setTimeout(() => {
      searchParties(null, find, c.signal)
        .then(p => setParties(p.rows))
        .catch(() => undefined);
    }, 250);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [sheet, find]);

  const set = <K extends keyof ExpenseFormValues>(
    k: K,
    value: ExpenseFormValues[K],
  ) => {
    setV(s => ({ ...s, [k]: value }));
    setErrors(e => ({ ...e, [k]: undefined }));
  };
  const active = cats.filter(
    c =>
      c.status === 'active' &&
      c.name.toLowerCase().includes(find.trim().toLowerCase()),
  );
  const category = cats.find(c => c.id === v.categoryId);

  const addCategory = async (): Promise<void> => {
    const name = find.trim();
    if (!name) return;
    try {
      const made = await createCategory(name);
      setCats(c => (c.some(x => x.id === made.id) ? c : [made, ...c]));
      set('categoryId', made.id);
      setSheet(null);
    } catch {
      dispatch(snackbarShown({ message: t('app.common.errorBody') }));
    }
  };

  const save = async (again: boolean): Promise<void> => {
    const next: Errors = {};
    if (!(Number(v.amount) > 0)) next.amount = t('validation.amount.required');
    if (!v.categoryId) next.categoryId = t('expenses.category.required');
    if (!v.paid && !v.partyId) next.partyId = t('expenses.paidTo.required');
    if (!v.paid && !v.dueOn) next.dueOn = t('expenses.dueOn.required');
    else if (!v.paid && v.expenseDate && v.dueOn < v.expenseDate)
      next.dueOn = t('expenses.dueOn.beforeDate');
    if (Object.keys(next).length) return setErrors(next);
    setSaving(true);
    const result = await dispatch(saveExpense({ values: v, key: key.current }));
    setSaving(false);
    if (saveExpense.fulfilled.match(result)) {
      dispatch(
        snackbarShown({
          message: t('expenses.saved', {
            amount: rupees(v.amount).replace('₹', ''),
            category: category?.name ?? '',
            number: result.payload.number,
          }),
        }),
      );
      if (!again) return nav.pop();
      key.current = newKey();
      setParty(null);
      return setV({
        ...blank(),
        amount: '',
        categoryId: v.categoryId,
        expenseDate: v.expenseDate,
      });
    }
    const f = result.payload?.details as Record<string, string[]> | undefined;
    setErrors({
      amount:
        f?.amount?.[0] ??
        (f
          ? undefined
          : result.payload?.status === 0
          ? t('common.network.offline')
          : result.payload?.message ?? t('expenses.save.error')),
      categoryId: f?.category_id?.[0],
      partyId: f?.party_id?.[0],
      dueOn: f?.due_on?.[0],
      reference: f?.reference?.[0],
    });
  };

  return (
    <UbScreen
      testID="screen-expense-form"
      kind="form"
      back={{
        label: t('moneybook.common.close'),
        onPress: nav.pop,
        close: true,
        testID: 'expense-form-close',
      }}
    >
      <UbFormBody
        footer={
          <View style={styles.foot}>
            <View style={styles.flex}>
              <UbButton
                testID="expense-form-again"
                variant="outline"
                fullWidth
                disabled={saving}
                onPress={() => void save(true)}
              >
                {t('expenses.saveAndAdd')}
              </UbButton>
            </View>
            <View style={styles.flex}>
              <UbButton
                testID="expense-form-save"
                fullWidth
                busy={saving}
                onPress={() => void save(false)}
              >
                {t(saving ? 'expenses.saving' : 'expenses.save')}
              </UbButton>
            </View>
          </View>
        }
      >
        <UbFormTitle title={t('expenses.add')} />
        <UbField
          testID="expense-form-amount"
          label={t('expenses.amount')}
          placeholder={t('expenses.amount.placeholder')}
          prefix="₹"
          value={v.amount}
          onChangeText={x => MONEY.test(x) && set('amount', x)}
          error={errors.amount}
          keyboardType="decimal-pad"
        />
        <UbSelectField
          testID="expense-form-category"
          label={t('expenses.category')}
          value={category?.name}
          placeholder={t('expenses.category.placeholder')}
          error={errors.categoryId}
          onPress={() => {
            setFind('');
            setSheet('category');
          }}
        />
        <UbPillTabs<string>
          testID="expense-form-date"
          tabs={[
            { value: today, label: t('expenses.period.today') },
            { value: yesterday, label: t('expenses.period.yesterday') },
          ]}
          value={v.expenseDate}
          onChange={x => set('expenseDate', x)}
        />
        <UbToggleRow
          testID="expense-form-paid"
          label={t('expenses.paidNow')}
          hint={t('expenses.paidNowHint')}
          value={v.paid}
          onChange={x => set('paid', x)}
        />
        {v.paid ? (
          <>
            <UbChips<PaymentMode>
              testID="expense-form-mode"
              chips={PAYMENT_MODES.map(m => ({
                value: m,
                label: t(`ledger.mode.${m}`),
              }))}
              selected={v.mode}
              onSelect={m => set('mode', m)}
            />
            {v.mode !== 'cash' ? (
              <UbField
                testID="expense-form-reference"
                label={t('expenses.reference')}
                placeholder={t('expenses.reference.placeholder')}
                value={v.reference}
                onChangeText={x => set('reference', x)}
                error={errors.reference}
                maxLength={64}
              />
            ) : null}
          </>
        ) : (
          <UbPillTabs<string>
            testID="expense-form-due"
            tabs={[7, 15, 30].map(d => ({
              value: new Date(
                Date.parse(`${v.expenseDate}T00:00:00Z`) + d * 86_400_000,
              )
                .toISOString()
                .slice(0, 10),
              label: `${t('expenses.dueOn')} +${d}`,
            }))}
            value={v.dueOn}
            onChange={x => set('dueOn', x)}
          />
        )}
        <UbSelectField
          testID="expense-form-party"
          label={t(v.paid ? 'expenses.paidTo' : 'expenses.owedTo')}
          value={party?.name}
          placeholder={t('expenses.paidTo.placeholder')}
          hint={
            v.paid
              ? t('expenses.paidToHint')
              : party
              ? t('expenses.owedToHintName', { name: party.name })
              : t('expenses.owedToHint')
          }
          error={errors.partyId ?? errors.dueOn}
          onPress={() => {
            setFind('');
            setSheet('party');
          }}
        />
        <UbField
          testID="expense-form-note"
          label={t('expenses.note')}
          placeholder={t('expenses.note.placeholder')}
          value={v.note}
          onChangeText={x => set('note', x)}
          maxLength={200}
        />
      </UbFormBody>
      <UbActionSheet
        open={sheet === 'category'}
        onClose={() => setSheet(null)}
        title={t('expenses.category')}
        closeLabel={t('moneybook.common.close')}
      >
        <UbSearchInput
          testID="expense-category-search"
          value={find}
          onChange={setFind}
          placeholder={t('expenses.category.search')}
          clearLabel={t('moneybook.common.close')}
        />
        {active.map(c => (
          <UbSheetOption
            key={c.id}
            testID={`expense-category-${c.name}`}
            label={c.name}
            selected={c.id === v.categoryId}
            onPress={() => {
              set('categoryId', c.id);
              setSheet(null);
            }}
          />
        ))}
        {find.trim() &&
        !active.some(
          c => c.name.toLowerCase() === find.trim().toLowerCase(),
        ) ? (
          <UbSheetOption
            testID="expense-category-new"
            label={`${t('expenses.category.new')}: ${find.trim()}`}
            selected={false}
            onPress={() => void addCategory()}
          />
        ) : null}
      </UbActionSheet>
      <UbActionSheet
        open={sheet === 'party'}
        onClose={() => setSheet(null)}
        title={t(v.paid ? 'expenses.paidTo' : 'expenses.owedTo')}
        closeLabel={t('moneybook.common.close')}
      >
        <UbSearchInput
          testID="expense-party-search"
          value={find}
          onChange={setFind}
          placeholder={t('expenses.paidTo.placeholder')}
          clearLabel={t('moneybook.common.close')}
        />
        {party ? (
          <UbSheetOption
            testID="expense-party-clear"
            label={t('expenses.paidTo.clear', { name: party.name })}
            selected={false}
            onPress={() => {
              setParty(null);
              set('partyId', '');
              setSheet(null);
            }}
          />
        ) : null}
        {parties.map(p => (
          <UbSheetOption
            key={p.id}
            testID="expense-party-option"
            label={p.name}
            selected={p.id === v.partyId}
            onPress={() => {
              setParty({ id: p.id, name: p.name });
              set('partyId', p.id);
              setSheet(null);
            }}
          />
        ))}
      </UbActionSheet>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  foot: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1, minWidth: 0 },
});
