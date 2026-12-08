import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import {
  UbActionSheet,
  UbBadge,
  UbButton,
  UbEmptyState,
  UbField,
  UbListRow,
  UbScreen,
  UbSkeleton,
  UbText,
} from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND, useColours } from '../../../theme';
import { formatInr, rupees } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import { qtyText } from '../../sales/view-model/billDisplay';
import {
  convertFlow,
  FLOW_NS,
  getFlow,
  moveFlow,
  type FlowKind,
  type FlowMove,
} from '../api/flowService';

type Doc = Awaited<ReturnType<typeof getFlow>>;
type Ask = { move: FlowMove; ns: string } | { convert: true } | null;

/**
 * One estimate, credit note, sales order or challan — the web's detail and
 * `DocumentActions`: the lines and the server's totals, and the moves its
 * status allows. An estimate is marked accepted or rejected and converted; an
 * order is confirmed, cancelled with the customer's reason, or converted; a
 * challan is issued, cancelled with a reason, or converted. Converting opens
 * the new draft bill.
 */
export function FlowScreen({
  kind,
  id,
}: Readonly<{ kind: FlowKind; id: string }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useBusinessNav();
  const ns = FLOW_NS[kind];
  const [doc, setDoc] = useState<Doc | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [ask, setAsk] = useState<Ask>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      getFlow(kind, id, signal)
        .then(d => {
          setDoc(d);
          setFailed(false);
        })
        .catch(() => !signal?.aborted && setFailed(true))
        .finally(() => setLoading(false));
    },
    [kind, id],
  );
  useEffect(() => {
    const c = new AbortController();
    load(c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    if (doc) markReady(`flow-doc-${kind}`);
  }, [doc, kind]);

  const fail = (thrown: unknown, key: string) => {
    const e = toApiError(thrown);
    dispatch(
      snackbarShown({
        message:
          e.status === 0 ? t('common.network.offline') : e.message || t(key),
      }),
    );
  };
  const move = async (m: FlowMove, note?: string) => {
    if (!doc) return;
    setBusy(true);
    try {
      await moveFlow(kind, doc.id, m, note, doc.version);
      setAsk(null);
      setReason('');
      load();
    } catch (thrown) {
      fail(thrown, 'sales.estimate.error.move');
    } finally {
      setBusy(false);
    }
  };
  const convert = async () => {
    if (!doc) return;
    setBusy(true);
    try {
      const bill = await convertFlow(kind, doc.id);
      setAsk(null);
      nav.push({ name: 'bill', id: bill.id });
    } catch (thrown) {
      fail(thrown, 'sales.estimate.error.convert');
    } finally {
      setBusy(false);
    }
  };

  const s = doc?.status ?? '';
  const done = ['converted', 'rejected', 'void', 'cancelled'].includes(s);
  const actions: {
    key: string;
    label: string;
    onPress: () => void;
    variant?: 'outline' | 'text';
  }[] = [];
  if (doc && !done && kind !== 'credit_note') {
    if (kind === 'estimate' && s === 'draft')
      // The server numbers an estimate when it is sent; only then can it be accepted, rejected or converted.
      actions.push({
        key: 'send',
        label: t('sales.estimate.markSent'),
        onPress: () => void move('sent'),
        variant: 'outline',
      });
    if (kind === 'estimate' && s !== 'draft') {
      if (s === 'sent')
        actions.push({
          key: 'accept',
          label: t('sales.estimate.markAccepted'),
          onPress: () => void move('accepted'),
          variant: 'outline',
        });
      if (s === 'sent')
        actions.push({
          key: 'reject',
          label: t('sales.estimate.markRejected'),
          onPress: () => setAsk({ move: 'rejected', ns: 'sales.estimate' }),
          variant: 'text',
        });
    }
    if (kind === 'sales_order') {
      if (s === 'draft')
        actions.push({
          key: 'confirm',
          label: t('sales.order.confirm'),
          onPress: () => void move('confirm'),
          variant: 'outline',
        });
      actions.push({
        key: 'cancel',
        label: t('sales.order.cancel.action'),
        onPress: () => setAsk({ move: 'cancel', ns: 'sales.order.cancel' }),
        variant: 'text',
      });
    }
    if (kind === 'delivery_challan') {
      if (s === 'draft')
        actions.push({
          key: 'issue',
          label: t('sales.challan.issue'),
          onPress: () => void move('issue'),
          variant: 'outline',
        });
      actions.push({
        key: 'void',
        label: t('sales.challan.void.action'),
        onPress: () => setAsk({ move: 'void', ns: 'sales.challan.void' }),
        variant: 'text',
      });
    }
    // A draft is changed on the phone too (dev's "Edit draft"), with its version.
    if (s === 'draft') {
      const draftKind = kind;
      actions.push({
        key: 'edit',
        label: t('sales.detail.edit'),
        onPress: () =>
          nav.push({ name: 'newBill', docKind: draftKind, editId: doc.id }),
        variant: 'outline',
      });
    }
    // The server's own rule for each kind (estimate_convert, sales_orders, challans): never offered on a draft.
    const convertible =
      kind === 'estimate'
        ? ['sent', 'accepted', 'expired'].includes(s)
        : kind === 'sales_order'
        ? s === 'open'
        : s === 'issued';
    if (convertible)
      actions.unshift({
        key: 'convert',
        label: t('sales.estimate.convert.action'),
        onPress: () => setAsk({ convert: true }),
      });
  }

  const body = (() => {
    if (!doc && failed)
      return (
        <UbEmptyState
          testID="flow-doc-error"
          icon="wifi"
          tone="give"
          alert
          title={t('app.common.error')}
          description={t('app.common.errorBody')}
          action={
            <UbButton testID="flow-doc-retry" fullWidth onPress={() => load()}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!doc) return <UbSkeleton count={4} label={t('app.common.loading')} />;
    return (
      <>
        <View style={[styles.card, { backgroundColor: colours.surface }]}>
          <View style={styles.row}>
            <UbText
              testID="flow-doc-who"
              variant="sectionHead"
              numberOfLines={1}
              style={styles.flex}
            >
              {doc.partyName || doc.walkInName || doc.number}
            </UbText>
            <UbBadge
              testID="flow-doc-status"
              label={t(`sales.status.${s}`)}
              tone={done ? 'muted' : 'teal'}
            />
          </View>
          <UbText variant="caption" tone="muted">
            {`${doc.number} · ${shortDate(doc.documentDate, '')}`}
          </UbText>
          {kind === 'estimate' ? (
            <UbText variant="caption" tone="muted">
              {t('sales.estimate.notTaxInvoice')}
            </UbText>
          ) : null}
          {doc.convertedTo ? (
            <UbButton
              testID="flow-doc-open-bill"
              variant="text"
              onPress={() =>
                nav.push({ name: 'bill', id: doc.convertedTo!.id })
              }
            >
              {t('sales.estimate.convertedTo', {
                number: doc.convertedTo.number,
              })}
            </UbButton>
          ) : null}
        </View>
        <View>
          {doc.lines.map((l, i) => (
            <UbListRow
              key={l.id}
              testID="flow-doc-line"
              title={l.description}
              sub={`${qtyText(l.qty)} × ${formatInr(l.unitPrice)}`}
              amount={rupees(l.lineTotal)}
              first={i === 0}
              last={i === doc.lines.length - 1}
            />
          ))}
        </View>
        <View style={[styles.card, { backgroundColor: colours.surface }]}>
          <View style={styles.row}>
            <UbText variant="sectionHead" style={styles.flex}>
              {t(
                kind === 'estimate'
                  ? 'sales.estimate.total'
                  : 'app.sales.total',
              )}
            </UbText>
            <UbText testID="flow-doc-total" variant="sectionHead" tabular>
              {rupees(doc.grandTotal)}
            </UbText>
          </View>
        </View>
        {actions.map(a => (
          <UbButton
            key={a.key}
            testID={`flow-doc-${a.key}`}
            variant={a.variant}
            fullWidth
            busy={busy && !ask}
            onPress={a.onPress}
          >
            {a.label}
          </UbButton>
        ))}
      </>
    );
  })();

  const askNs = ask && 'ns' in ask ? ask.ns : null;
  const needsReason =
    ask && 'move' in ask && (ask.move === 'cancel' || ask.move === 'void');
  return (
    <UbScreen
      testID="screen-flow-doc"
      kind="pushed"
      title={doc?.number ?? t(`${ns}.title`)}
      back={{
        label: t('app.common.back'),
        onPress: nav.pop,
        testID: 'flow-doc-back',
      }}
    >
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={!!doc && loading}
            onRefresh={() => load()}
            tintColor={BRAND.teal}
            colors={[BRAND.teal]}
          />
        }
      >
        {body}
      </ScrollView>
      <UbActionSheet
        open={!!ask}
        onClose={() => setAsk(null)}
        // No sheet, no title: building it from a null kind asked for "null.title" (Hindi emulator run, 5 Dec).
        title={
          !ask
            ? ''
            : 'convert' in ask
            ? t(
                kind === 'sales_order'
                  ? 'sales.order.convert.title'
                  : 'sales.estimate.convert.title',
              )
            : askNs === 'sales.estimate'
            ? t('sales.estimate.rejectTitle', { number: doc?.number ?? '' })
            : t(`${askNs}.title`, { number: doc?.number ?? '' })
        }
        closeLabel={t('moneybook.common.close')}
      >
        {ask ? (
          <>
            <View style={styles.sheet}>
              <UbText variant="body" tone="ink2">
                {ask && 'convert' in ask
                  ? t(
                      kind === 'sales_order'
                        ? 'sales.order.convert.confirm'
                        : kind === 'delivery_challan'
                        ? 'sales.challan.convert.confirm'
                        : 'sales.estimate.convert.confirm',
                      { number: doc?.number ?? '' },
                    )
                  : askNs === 'sales.estimate'
                  ? t('sales.estimate.rejectBody')
                  : t(`${askNs}.body`, { number: doc?.number ?? '' })}
              </UbText>
              {needsReason ? (
                <UbField
                  testID="flow-doc-reason"
                  label={t(`${askNs}.reason`)}
                  placeholder={t(`${askNs}.reasonPlaceholder`)}
                  value={reason}
                  onChangeText={setReason}
                  maxLength={160}
                />
              ) : null}
              <UbButton
                testID="flow-doc-confirm"
                fullWidth
                variant={ask && 'convert' in ask ? undefined : 'give'}
                busy={busy}
                disabled={!!needsReason && reason.trim().length < 3}
                onPress={() =>
                  ask && 'convert' in ask
                    ? void convert()
                    : ask && 'move' in ask
                    ? void move(ask.move, reason.trim() || undefined)
                    : undefined
                }
              >
                {ask && 'convert' in ask
                  ? t('sales.estimate.convert.action')
                  : askNs === 'sales.estimate'
                  ? t('sales.estimate.markRejected')
                  : t(`${askNs}.action`)}
              </UbButton>
            </View>
          </>
        ) : null}
      </UbActionSheet>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 8, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, padding: 16, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flex: { flex: 1, minWidth: 0 },
  sheet: { padding: 16, gap: 12 },
});
