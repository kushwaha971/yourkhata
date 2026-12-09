import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import {
  UbAvatar,
  UbBadge,
  UbButton,
  UbEmptyState,
  UbListRow,
  UbScreen,
  UbSection,
  UbSkeleton,
  UbText,
} from '../../../design-system';
import { usePermissions } from '../../../hooks/usePermissions';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { BRAND, useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { rupees } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { formatMobile } from '../../auth/view-model/authDisplay';
import { useBusinessNav } from '../../business/navigation';
import { dayLabel } from '../../moneybook/view-model/moneybookDisplay';
import {
  fetchMoreLines,
  fetchParty,
  selectParties,
} from '../redux/partiesSlice';
import type { LedgerLine } from '../types';
import {
  PARTY_SIDE_TONE,
  PARTY_SIDE_WORD,
  sideOfParty,
} from '../view-model/partyDisplay';
import { SettleSheet } from './SettleSheet';

const KNOWN_MODES = new Set(['cash', 'upi', 'bank', 'cheque', 'card', 'other']);

/**
 * One party's khata, as the v2 design draws it (screen 19): the compact
 * identity line (owner, 5 Dec — no big portrait), the balance with the
 * credit limit when one is set, New bill and Got money, then the entries,
 * newest first, each with the RUNNING balance the server computed after it.
 */
export function PartyScreen({
  id,
}: Readonly<{ id: string }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useBusinessNav();
  const { party, lines, nextCursor, partyStatus, lists } =
    useAppSelector(selectParties);
  const stale = lists.customer.stale || lists.supplier.stale;
  const today = useMemo(() => todayIst(), []);
  const shown = party?.id === id ? party : null;
  const { can, hasModule } = usePermissions();
  const [settling, setSettling] = useState(false);
  // The website's person-page gate (`PartyDetailPageContent` onSettle): in both lists, may take money, has bills both ways.
  const canSettleHere =
    !!shown &&
    shown.isCustomer &&
    shown.isSupplier &&
    can('payments.payment.write') &&
    hasModule('sales') &&
    hasModule('purchases');

  const load = useCallback(() => dispatch(fetchParty({ id })), [dispatch, id]);
  useEffect(() => {
    const request = load();
    return () => request.abort();
  }, [load]);
  // A line saved from here makes the party stale: read it again on return.
  useEffect(() => {
    if (stale) void load();
  }, [stale, load]);
  useEffect(() => {
    if (shown) markReady('party');
  }, [shown]);

  const type = shown?.isSupplier && !shown.isCustomer ? 'supplier' : 'customer';
  const side = shown ? sideOfParty(shown.balance, type) : 'settled';

  // The Shop's lines in the shop's words: the server's note is English ("Invoice INV/…").
  const lineTitle = (l: LedgerLine): string => {
    if (l.sourceType === 'sales_document' && l.sourceNumber)
      return t('app.party.lineBill', { number: l.sourceNumber });
    if (l.sourceType === 'payment')
      return l.paymentMode && KNOWN_MODES.has(l.paymentMode)
        ? t('app.party.linePaidBy', {
            mode: t(`app.party.mode.${l.paymentMode}`),
          })
        : t('app.party.manual_got');
    if (l.entryType === 'opening_balance') return t('app.party.opening');
    return (
      l.note ||
      t(
        l.direction === 'credit'
          ? 'app.party.manual_got'
          : 'app.party.manual_gave',
      )
    );
  };
  // Bills and receipts to a supplier are Purchases' — not on the phone yet; Got money and a sale are a customer's.
  const sells = !!shown && (shown.isCustomer || !shown.isSupplier);

  const body = (() => {
    if (!shown && partyStatus === 'failed')
      return (
        <UbEmptyState
          testID="party-error"
          icon="wifi"
          tone="give"
          alert
          title={t('app.common.error')}
          description={t('app.common.errorBody')}
          action={
            <UbButton
              testID="party-retry"
              fullWidth
              onPress={() => void load()}
            >
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!shown) return <UbSkeleton count={4} label={t('app.common.loading')} />;
    return (
      <>
        <View style={styles.id}>
          <UbAvatar name={shown.name} />
          <View style={styles.idText}>
            <UbText testID="party-name" variant="sheetTitle" numberOfLines={1}>
              {shown.name}
            </UbText>
            {shown.mobile || shown.gstin ? (
              <UbText variant="caption" tone="muted" numberOfLines={1}>
                {[shown.mobile ? formatMobile(shown.mobile) : '', shown.gstin]
                  .filter(Boolean)
                  .join(' · ')}
              </UbText>
            ) : null}
          </View>
        </View>
        <View style={[styles.card, { backgroundColor: colours.surface }]}>
          <View style={styles.cardTop}>
            <View style={styles.cardText}>
              <UbText variant="caption" tone="muted">
                {side === 'settled'
                  ? t(PARTY_SIDE_WORD.settled)
                  : t(PARTY_SIDE_WORD[side])}
              </UbText>
              <UbText
                testID="party-balance"
                variant="heroFigure"
                tabular
                tone={PARTY_SIDE_TONE[side]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {rupees(shown.balance)}
              </UbText>
            </View>
            {shown.creditLimit ? (
              <UbBadge
                label={t('app.party.limit', {
                  amount: rupees(shown.creditLimit),
                })}
                tone="warn"
              />
            ) : null}
          </View>
          {sells ? (
            <View style={styles.actions}>
              <UbButton
                testID="party-bill"
                variant="primary"
                style={styles.half}
                onPress={() =>
                  nav.push({
                    name: 'newBill',
                    partyId: shown.id,
                    partyName: shown.name,
                  })
                }
              >
                {t('app.party.newBill')}
              </UbButton>
              <UbButton
                testID="party-got"
                variant="get"
                style={styles.half}
                onPress={() => nav.push({ name: 'partyEntry', id: shown.id })}
              >
                {t('app.party.gotMoney')}
              </UbButton>
            </View>
          ) : null}
          {canSettleHere ? (
            <UbButton
              testID="party-settle-both"
              variant="outline"
              fullWidth
              onPress={() => setSettling(true)}
            >
              {t('parties.list.shop.settle')}
            </UbButton>
          ) : null}
        </View>
        <UbSection testID="party-entries" head={t('app.party.entries')}>
          {lines.length ? (
            lines.map((l, i) => {
              const giving = l.direction === 'debit';
              return (
                <UbListRow
                  key={l.id}
                  testID="party-line"
                  title={lineTitle(l)}
                  sub={dayLabel(l.entryDate, today, t)}
                  amount={rupees(l.amount)}
                  tone={giving ? 'give' : 'get'}
                  amountWord={t('app.party.balanceAfter', {
                    amount: rupees(l.runningBalance),
                  })}
                  amountWordMuted
                  first={i === 0}
                  last={i === lines.length - 1}
                  onPress={
                    l.sourceType === 'sales_document' && l.sourceId
                      ? () =>
                          nav.push({ name: 'bill', id: l.sourceId as string })
                      : undefined
                  }
                />
              );
            })
          ) : (
            <UbListRow
              title={t('app.party.noLines')}
              sub={t('app.party.noLinesBody')}
              icon="book"
              first
              last
            />
          )}
        </UbSection>
        {nextCursor ? (
          <UbButton
            testID="party-more"
            variant="outline"
            fullWidth
            onPress={() =>
              void dispatch(fetchMoreLines({ id, cursor: nextCursor }))
            }
          >
            {t('app.party.loadMore')}
          </UbButton>
        ) : null}
      </>
    );
  })();

  return (
    <UbScreen
      testID="screen-party"
      kind="pushed"
      title={t('app.party.khata')}
      back={{
        label: t('app.common.back'),
        onPress: nav.pop,
        testID: 'party-back',
      }}
      // Top-bar actions are round icons (owner, 5 Dec); Call only when there is a number.
      endIcons={
        shown
          ? [
              {
                icon: 'book',
                label: t('ledger.statement.title'),
                onPress: () => nav.push({ name: 'statement', id: shown.id }),
                testID: 'party-statement',
              },
              {
                icon: 'edit',
                label: t('parties.form.title.edit'),
                onPress: () => nav.push({ name: 'partyForm', id: shown.id }),
                testID: 'party-edit',
              },
            ]
          : undefined
      }
      endIcon={
        shown?.mobile
          ? {
              icon: 'phone',
              label: t('app.party.call', { name: shown.name }),
              onPress: () => void Linking.openURL(`tel:${shown.mobile}`),
              testID: 'party-call',
            }
          : undefined
      }
    >
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={!!shown && partyStatus === 'loading'}
            onRefresh={() => void load()}
            tintColor={BRAND.teal}
            colors={[BRAND.teal]}
          />
        }
      >
        {body}
      </ScrollView>
      {settling && shown ? (
        <SettleSheet partyId={shown.id} onClose={() => setSettling(false)} />
      ) : null}
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 8, gap: 12, flexGrow: 1 },
  id: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  idText: { flex: 1, minWidth: 0 },
  card: { borderRadius: 24, padding: 16, gap: 12 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  cardText: { flex: 1, minWidth: 0 },
  actions: { flexDirection: 'row', gap: 8 },
  half: { flex: 1 },
});
