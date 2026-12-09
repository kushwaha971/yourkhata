import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import {
  UbActionSheet,
  UbBadge,
  UbButton,
  UbField,
  UbScreen,
  UbSkeleton,
  UbText,
} from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { rupees } from '../../../utils/money';
import { useBusinessNav } from '../../business/navigation';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import { newKey } from '../../sales/api/salesService';
import { fetchExpense, selectExpenses, voidOne } from '../redux/expensesSlice';
import { modeKey } from '../view-model/expenseDisplay';

/**
 * One expense, the web's `ExpenseDetailDrawer`: what, when, how, to whom,
 * who recorded it — and Void, with the web's consequence line and a reason
 * of 3–160 characters. A voided expense stays, marked Void, with its reason.
 */
export function ExpenseScreen({
  id,
}: Readonly<{ id: string }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useBusinessNav();
  const { expense } = useAppSelector(selectExpenses);
  const shown = expense?.id === id ? expense : null;
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [working, setWorking] = useState(false);
  const key = useRef(newKey());
  const today = todayIst();

  useEffect(() => {
    const r = dispatch(fetchExpense({ id }));
    return () => r.abort();
  }, [dispatch, id]);

  const confirm = async (): Promise<void> => {
    if (!shown) return;
    const clean = reason.trim();
    if (clean.length < 3 || clean.length > 160)
      return setError(t('expenses.void.reason.required'));
    setWorking(true);
    const result = await dispatch(
      voidOne({ id: shown.id, reason: clean, key: key.current }),
    );
    setWorking(false);
    if (voidOne.fulfilled.match(result)) {
      setAsking(false);
      dispatch(
        snackbarShown({
          message: t('expenses.void.done', { number: shown.number }),
        }),
      );
      return;
    }
    setError(
      result.payload?.status === 0
        ? t('common.network.offline')
        : result.payload?.message ?? t('expenses.void.error'),
    );
  };

  const line = (
    label: string,
    value: string | null | undefined,
    testID?: string,
  ) =>
    value ? (
      <View style={styles.line}>
        <UbText variant="body" tone="ink2" style={styles.label}>
          {label}
        </UbText>
        <UbText testID={testID} variant="rowTitle" style={styles.value}>
          {value}
        </UbText>
      </View>
    ) : null;

  const how = shown?.paid ? modeKey(shown.mode, shown.upiApp) : null;
  return (
    <UbScreen
      testID="screen-expense"
      kind="pushed"
      title={shown?.number ?? t('expenses.title')}
      back={{
        label: t('app.common.back'),
        onPress: nav.pop,
        testID: 'expense-back',
      }}
      footer={
        shown && shown.status === 'recorded' ? (
          <View
            style={[
              styles.foot,
              {
                backgroundColor: colours.surface,
                borderTopColor: colours.line,
              },
            ]}
          >
            <UbButton
              testID="expense-void"
              variant="outlineGive"
              fullWidth
              onPress={() => setAsking(true)}
            >
              {t('expenses.void.action')}
            </UbButton>
          </View>
        ) : undefined
      }
    >
      <ScrollView contentContainerStyle={styles.list}>
        {!shown ? (
          <UbSkeleton count={4} label={t('app.common.loading')} />
        ) : (
          <View style={[styles.card, { backgroundColor: colours.surface }]}>
            <View style={styles.top}>
              <UbText
                testID="expense-amount"
                variant="sectionHead"
                tabular
                style={styles.label}
              >
                {rupees(shown.amount)}
              </UbText>
              <UbBadge
                testID="expense-status"
                label={t(
                  shown.status === 'void'
                    ? 'expenses.void.badge'
                    : shown.paid
                    ? 'expenses.status.paid'
                    : 'expenses.status.unpaid',
                )}
                tone={
                  shown.status === 'void'
                    ? 'muted'
                    : shown.paid
                    ? 'get'
                    : 'warn'
                }
              />
            </View>
            {line(t('expenses.category'), shown.category.name)}
            {line(t('expenses.date'), shortDate(shown.expenseDate, today))}
            {line(t('expenses.mode'), how ? t(how) : null)}
            {line(t('expenses.reference'), shown.reference)}
            {line(
              t(shown.paid ? 'expenses.paidTo' : 'expenses.owedTo'),
              shown.party?.name,
            )}
            {line(
              t('expenses.dueOn'),
              shown.dueOn ? shortDate(shown.dueOn, today) : null,
            )}
            {line(t('expenses.note'), shown.note)}
            {line(t('expenses.recordedBy'), shown.createdBy)}
            {line(
              t('expenses.void.reason'),
              shown.voidReason,
              'expense-void-reason',
            )}
            {!shown.paid && shown.party && shown.status === 'recorded' ? (
              <UbText variant="caption" tone="muted">
                {t('expenses.unpaid.shopNote', { name: shown.party.name })}
              </UbText>
            ) : null}
          </View>
        )}
      </ScrollView>
      <UbActionSheet
        open={asking}
        onClose={() => setAsking(false)}
        title={shown ? t('expenses.void.title', { number: shown.number }) : ''}
        closeLabel={t('moneybook.common.close')}
      >
        {shown ? (
          <View style={styles.sheet}>
            <UbText variant="body" tone="ink2">
              {shown.paid
                ? t('expenses.void.consequence.paid', {
                    amount: rupees(shown.amount).replace('₹', ''),
                    date: shortDate(shown.expenseDate, today),
                  })
                : t('expenses.void.consequence.unpaid', {
                    amount: rupees(shown.amount).replace('₹', ''),
                    name: shown.party?.name ?? '',
                  })}
            </UbText>
            <UbField
              testID="expense-void-input"
              label={t('expenses.void.reason')}
              placeholder={t('expenses.void.reason.placeholder')}
              value={reason}
              onChangeText={x => {
                setReason(x);
                setError(undefined);
              }}
              error={error}
              maxLength={160}
              // The keyboard's own tick voids it: on a 720 px phone the keyboard covered the button (emulator, 5 Dec).
              returnKeyType="done"
              onSubmitEditing={() => void confirm()}
            />
            <UbButton
              testID="expense-void-confirm"
              variant="give"
              fullWidth
              busy={working}
              onPress={() => void confirm()}
            >
              {t(working ? 'expenses.void.working' : 'expenses.void.confirm')}
            </UbButton>
          </View>
        ) : null}
      </UbActionSheet>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 8, gap: 12 },
  card: { borderRadius: 24, padding: 16, gap: 10 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  line: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  label: { flex: 1, minWidth: 0 },
  value: { flex: 1.4, minWidth: 0, textAlign: 'right' },
  foot: { paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1 },
  sheet: { gap: 12, paddingHorizontal: 8, paddingBottom: 8 },
});
