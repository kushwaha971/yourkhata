import { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Share, StyleSheet, View } from 'react-native';

import { UbBadge, UbButton, UbEmptyState, UbIcon, UbListRow, UbScreen, UbSkeleton, UbText } from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND, useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { formatInr, rupees } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { toApiError } from '../../../api/client';
import { useBusinessNav } from '../../business/navigation';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import { shareLink } from '../api/salesService';
import { fetchBill, selectSales } from '../redux/salesSlice';
import { billBadge, billWho, qtyText } from '../view-model/billDisplay';

const WHATSAPP = { bg: '#e7f7ee', ink: '#128c4a' } as const;

/**
 * One bill, as the v2 design draws it (screen 23): who it is for with what
 * is left to collect, the lines as the server priced them, the server's
 * totals, and at the foot Share on WhatsApp (a round icon — the lesser
 * action, owner 5 Dec) beside Got money while anything is due.
 */
export function BillScreen({ id }: Readonly<{ id: string }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useBusinessNav();
  const { bill, billStatus, stale } = useAppSelector(selectSales);
  const shown = bill?.id === id ? bill : null;
  const [sharing, setSharing] = useState(false);
  const today = todayIst();

  const load = useCallback(() => dispatch(fetchBill({ id })), [dispatch, id]);
  useEffect(() => {
    const request = load();
    return () => request.abort();
  }, [load]);
  useEffect(() => {
    if (stale) void load();
  }, [stale, load]);
  useEffect(() => {
    if (shown) markReady('bill');
  }, [shown]);

  const share = async (): Promise<void> => {
    if (!shown || sharing) return;
    setSharing(true);
    try {
      const url = await shareLink(shown.id);
      await Share.share({ message: t('app.sales.shareText', { number: shown.number, amount: rupees(shown.grandTotal), url }) });
    } catch (thrown) {
      dispatch(snackbarShown({ message: t(toApiError(thrown).status === 0 ? 'common.network.offline' : 'app.common.errorBody') }));
    } finally {
      setSharing(false);
    }
  };

  const due = shown ? Number(shown.amountDue) > 0 : false;
  const canCollect = !!shown && due && !!shown.partyId && shown.status !== 'void';

  const line = (label: string, value: string, testID?: string, strong?: boolean) => (
    <View style={styles.line}>
      {/* The label takes the row's width: Devanagari sized to itself drew "कुल" as "कु" (emulator, 5 Dec). */}
      <UbText variant={strong ? 'sectionHead' : 'body'} tone={strong ? 'ink' : 'ink2'} style={styles.flex}>
        {label}
      </UbText>
      <UbText testID={testID} variant={strong ? 'sectionHead' : 'rowTitle'} tabular>
        {value}
      </UbText>
    </View>
  );

  const body = (() => {
    if (!shown && billStatus === 'failed')
      return (
        <UbEmptyState
          testID="bill-error"
          icon="wifi"
          tone="give"
          alert
          title={t('app.common.error')}
          description={t('app.common.errorBody')}
          action={
            <UbButton testID="bill-retry" fullWidth onPress={() => void load()}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!shown) return <UbSkeleton count={4} label={t('app.common.loading')} />;
    const badge = billBadge(shown);
    const badgeLabel = badge.key === 'app.sales.status.due' && shown.dueOn ? t('app.sales.dueOn', { date: shortDate(shown.dueOn, today) }) : t(badge.key);
    return (
      <>
        <View style={[styles.card, { backgroundColor: colours.surface }]}>
          <View style={styles.cardTop}>
            <UbText testID="bill-who" variant="sectionHead" numberOfLines={1} style={styles.flex}>
              {billWho(shown, t)}
            </UbText>
            <UbBadge testID="bill-badge" label={badgeLabel} tone={badge.tone} />
          </View>
          <UbText variant="caption" tone="muted">
            {`${shortDate(shown.documentDate, '')} · ${t(shown.hasGstin ? 'app.sales.taxInvoice' : 'app.sales.billOfSupply')}`}
          </UbText>
        </View>
        <View>
          {shown.lines.map((l, i) => (
            <UbListRow
              key={l.id}
              testID="bill-line"
              title={l.description}
              sub={`${qtyText(l.qty)} × ${formatInr(l.unitPrice)}`}
              amount={rupees(l.lineTotal)}
              first={i === 0}
              last={i === shown.lines.length - 1}
            />
          ))}
        </View>
        <View style={[styles.card, { backgroundColor: colours.surface }]}>
          {line(t('app.sales.subtotal'), rupees(shown.subtotal))}
          {Number(shown.discount) > 0 ? line(t('app.sales.discount'), `− ${rupees(shown.discount)}`) : null}
          {line(t('app.sales.gst'), Number(shown.tax) > 0 ? rupees(shown.tax) : t('app.sales.noGst'))}
          {Number(shown.roundOff) !== 0 ? line(t('app.sales.roundOff'), formatInr(shown.roundOff)) : null}
          <View style={[styles.rule, { backgroundColor: colours.line }]} />
          {line(t('app.sales.total'), rupees(shown.grandTotal), 'bill-total', true)}
          {Number(shown.amountPaid) > 0 && due ? line(t('app.sales.paid'), rupees(shown.amountPaid)) : null}
          {due ? line(t('app.sales.left'), rupees(shown.amountDue), 'bill-due') : null}
        </View>
      </>
    );
  })();

  const footer = shown ? (
    <View style={[styles.foot, { backgroundColor: colours.surface, borderTopColor: colours.line }]}>
      {canCollect ? (
        <>
          <Pressable
            testID="bill-share"
            accessibilityRole="button"
            accessibilityLabel={t('app.sales.share')}
            accessibilityState={{ busy: sharing }}
            onPress={() => void share()}
            style={({ pressed }) => [styles.round, { backgroundColor: WHATSAPP.bg }, pressed && styles.pressed]}
          >
            <UbIcon name="share" size={24} color={WHATSAPP.ink} />
          </Pressable>
          <UbButton testID="bill-got" variant="get" style={styles.flex} onPress={() => nav.push({ name: 'billPay', id: shown.id })}>
            {t('app.party.gotMoney')}
          </UbButton>
        </>
      ) : (
        <UbButton testID="bill-share" variant="outline" fullWidth busy={sharing} onPress={() => void share()}>
          {t('app.sales.share')}
        </UbButton>
      )}
    </View>
  ) : undefined;

  return (
    <UbScreen
      testID="screen-bill"
      kind="pushed"
      title={shown?.number ?? t('app.sales.bill')}
      back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'bill-back' }}
      // The bill as printed, on the website: the one place the phone cannot draw it.
      endIcon={shown ? { icon: 'globe', label: t('app.sales.print'), onPress: () => nav.push({ name: 'web', path: `/sales/invoices/${shown.id}`, part: t('app.sales.print') }), testID: 'bill-print' } : undefined}
      footer={footer}
    >
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={!!shown && billStatus === 'loading'} onRefresh={() => void load()} tintColor={BRAND.teal} colors={[BRAND.teal]} />}
      >
        {body}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 8, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, padding: 16, gap: 8 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flex: { flex: 1, minWidth: 0 },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  rule: { height: StyleSheet.hairlineWidth * 2, marginVertical: 2 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1 },
  round: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.85 },
});
