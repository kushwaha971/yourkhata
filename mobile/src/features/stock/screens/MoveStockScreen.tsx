import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import {
  UbActionSheet,
  UbButton,
  UbChips,
  UbEmptyState,
  UbField,
  UbListRow,
  UbScreen,
  UbSearchInput,
  UbSheetOption,
  UbSkeleton,
  UbText,
} from '../../../design-system';
import { toApiError } from '../../../api/client';
import { usePermissions } from '../../../hooks/usePermissions';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { useColours } from '../../../theme';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import { newKey, searchItems } from '../../sales/api/salesService';
import type { SellItem } from '../../sales/types';
import { qtyText } from '../../sales/view-model/billDisplay';
import {
  addPlace,
  listPlaces,
  placeStock,
  postTransfer,
  type Place,
  type PlaceStock,
} from '../api/transferService';

const QTY = /^\d{0,9}(\.\d{0,3})?$/;
const WHOLE = /^\d{0,9}$/;

/**
 * Move stock, dev's `/stock/transfer`: with one place only, name the
 * second (a godown) first; then From and To (with Swap), items added by
 * search showing what each place holds, how many to move — never more than
 * From holds — and Move stock, which leaves total stock unchanged.
 */
export function MoveStockScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useBusinessNav();
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [newName, setNewName] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [ids, setIds] = useState<string[]>([]);
  const [stock, setStock] = useState<PlaceStock[]>([]);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [picker, setPicker] = useState(false);
  const [find, setFind] = useState('');
  const [found, setFound] = useState<SellItem[]>([]);
  const [busy, setBusy] = useState(false);
  const key = useRef(newKey());
  // Dev's transfer page: without `inventory.stock.adjust` it says so and asks the server nothing.
  const canMove = usePermissions().can('inventory.stock.adjust');

  const load = useCallback((signal?: AbortSignal) => {
    listPlaces(signal).then(
      p => {
        setPlaces(p);
        setFailed(false);
        const main = p.find(x => x.isDefault) ?? p[0];
        const other = p.find(x => x.id !== main?.id);
        setFrom(f => f || main?.id || '');
        setTo(v => v || other?.id || '');
      },
      () => !signal?.aborted && setFailed(true),
    );
  }, []);
  useEffect(() => {
    if (!canMove) return;
    const c = new AbortController();
    load(c.signal);
    return () => c.abort();
  }, [load, canMove]);
  useEffect(() => {
    if (places) markReady('move-stock');
  }, [places]);
  useEffect(() => {
    if (!from || !to) return;
    const c = new AbortController();
    placeStock(from, to, ids, c.signal).then(setStock, () => undefined);
    return () => c.abort();
  }, [from, to, ids]);
  useEffect(() => {
    if (!picker) return;
    const c = new AbortController();
    const timer = setTimeout(
      () =>
        searchItems(find, c.signal).then(
          r => setFound(r.filter(x => x.onHand !== null)),
          () => undefined,
        ),
      find ? 250 : 0,
    );
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [find, picker]);

  const name = (id: string) => places?.find(p => p.id === id)?.name ?? '';
  const save = async () => {
    const lines = stock.filter(l => Number(qty[l.itemId] || 0) > 0);
    const next: Record<string, string> = {};
    for (const l of lines)
      if (Number(qty[l.itemId]) > Number(l.atFrom))
        next[l.itemId] = t('stock.transfer.only', {
          qty: `${qtyText(l.atFrom)} ${l.unitCode}`,
          place: name(from),
        });
    setErrors(next);
    if (!lines.length || Object.keys(next).length) return;
    setBusy(true);
    try {
      const r = await postTransfer(
        {
          from_location_id: from,
          to_location_id: to,
          lines: lines.map(l => ({ item_id: l.itemId, qty: qty[l.itemId] })),
        },
        key.current,
      );
      key.current = newKey();
      dispatch(
        snackbarShown({
          message: t('stock.transfer.saved', {
            count: lines.length,
            number: r.number,
          }),
        }),
      );
      nav.pop();
    } catch (thrown) {
      const e = toApiError(thrown);
      dispatch(
        snackbarShown({
          message:
            e.status === 0
              ? t('common.network.offline')
              : e.message || t('app.common.errorBody'),
        }),
      );
    } finally {
      setBusy(false);
    }
  };

  const body = (() => {
    if (!canMove)
      return (
        <UbEmptyState
          testID="move-no-access"
          icon="shield"
          tone="muted"
          title={t('items.noAccess.title')}
          description={t('stock.transfer.noAccess')}
        />
      );
    if (!places && failed)
      return (
        <UbEmptyState
          testID="move-error"
          icon="wifi"
          tone="give"
          alert
          title={t('app.common.error')}
          description={t('app.common.errorBody')}
          action={
            <UbButton testID="move-retry" fullWidth onPress={() => load()}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!places)
      return <UbSkeleton count={4} label={t('stock.transfer.loading')} />;
    if (places.length < 2)
      return (
        <View style={[styles.card, { backgroundColor: colours.surface }]}>
          <UbText variant="sectionHead">
            {t('stock.transfer.firstPlace.title')}
          </UbText>
          <UbText variant="body" tone="ink2">
            {t('stock.transfer.firstPlace.body')}
          </UbText>
          <UbField
            testID="move-place-name"
            label={t('stock.transfer.firstPlace.name')}
            placeholder={t('stock.transfer.firstPlace.placeholder')}
            value={newName}
            onChangeText={setNewName}
            maxLength={60}
          />
          <UbButton
            testID="move-place-add"
            fullWidth
            busy={busy}
            onPress={async () => {
              if (!newName.trim()) return;
              setBusy(true);
              try {
                await addPlace(newName.trim());
                load();
              } catch (thrown) {
                dispatch(
                  snackbarShown({
                    message:
                      toApiError(thrown).message || t('app.common.errorBody'),
                  }),
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            {t('stock.transfer.firstPlace.add')}
          </UbButton>
        </View>
      );
    const chips = places.map(p => ({ value: p.id, label: p.name }));
    return (
      <>
        <UbText variant="rowTitle">{t('stock.transfer.from')}</UbText>
        <UbChips<string>
          testID="move-from"
          chips={chips}
          selected={from}
          onSelect={v => {
            if (v === to) setTo(from);
            setFrom(v);
          }}
        />
        <UbText variant="rowTitle">{t('stock.transfer.to')}</UbText>
        <UbChips<string>
          testID="move-to"
          chips={chips}
          selected={to}
          onSelect={v => {
            if (v === from) setFrom(to);
            setTo(v);
          }}
        />
        <UbButton
          testID="move-swap"
          variant="text"
          onPress={() => {
            setFrom(to);
            setTo(from);
          }}
        >
          {t('stock.transfer.swap')}
        </UbButton>
        <View>
          {stock.map((l, i) => (
            <View key={l.itemId} style={styles.line}>
              <UbListRow
                testID="move-line"
                title={l.name}
                sub={t('stock.transfer.holds', {
                  from: name(from),
                  a: `${qtyText(l.atFrom)} ${l.unitCode}`,
                  to: name(to),
                  b: `${qtyText(l.atTo)} ${l.unitCode}`,
                })}
                first={i === 0}
                last
                onPress={() => setIds(x => x.filter(y => y !== l.itemId))}
                accessibilityLabel={t('stock.transfer.remove', {
                  name: l.name,
                })}
              />
              <UbField
                testID={`move-qty-${l.itemId}`}
                label={t('stock.transfer.moveOf', { name: l.name })}
                value={qty[l.itemId] ?? ''}
                onChangeText={x =>
                  (l.allowDecimal ? QTY : WHOLE).test(x) &&
                  setQty(q => ({ ...q, [l.itemId]: x }))
                }
                keyboardType={l.allowDecimal ? 'decimal-pad' : 'number-pad'}
                error={errors[l.itemId]}
              />
            </View>
          ))}
        </View>
        <UbButton
          testID="move-add-item"
          variant="outline"
          fullWidth
          onPress={() => {
            setFind('');
            setPicker(true);
          }}
        >
          {t('stock.transfer.search')}
        </UbButton>
      </>
    );
  })();

  return (
    <UbScreen
      testID="screen-move-stock"
      kind="pushed"
      title={t('stock.transfer.title')}
      back={{
        label: t('app.common.back'),
        onPress: nav.pop,
        testID: 'move-back',
      }}
      footer={
        stock.length ? (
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
              testID="move-save"
              fullWidth
              busy={busy}
              onPress={() => void save()}
            >
              {t('stock.transfer.save')}
            </UbButton>
          </View>
        ) : undefined
      }
    >
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
      >
        <UbText variant="body" tone="ink2">
          {t('stock.transfer.subtitle')}
        </UbText>
        {body}
      </ScrollView>
      <UbActionSheet
        open={picker}
        onClose={() => setPicker(false)}
        title={t('stock.transfer.search')}
        closeLabel={t('moneybook.common.close')}
      >
        <UbSearchInput
          testID="move-search"
          value={find}
          onChange={setFind}
          placeholder={t('stock.transfer.search')}
          clearLabel={t('moneybook.common.close')}
        />
        {found.map(it => (
          <UbSheetOption
            key={it.id}
            testID={`move-pick-${it.id}`}
            label={it.name}
            selected={ids.includes(it.id)}
            onPress={() => {
              setIds(x => (x.includes(it.id) ? x : [...x, it.id]));
              setPicker(false);
            }}
          />
        ))}
      </UbActionSheet>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, padding: 16, gap: 12 },
  line: { gap: 6, marginBottom: 8 },
  foot: { paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1 },
});
