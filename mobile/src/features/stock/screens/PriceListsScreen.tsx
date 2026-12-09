import { useCallback, useEffect, useRef, useState } from 'react';
import type { TextInputRef } from '../../../design-system/UbField';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import {
  UbActionSheet,
  UbButton,
  UbEmptyState,
  UbField,
  UbListRow,
  UbScreen,
  UbSkeleton,
  UbText,
} from '../../../design-system';
import { usePermissions } from '../../../hooks/usePermissions';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND } from '../../../theme';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import {
  createPriceList,
  listPriceLists,
  PERCENT,
  percentOk,
  ruleText,
  type PriceList,
} from '../api/priceListService';

/**
 * Price lists, dev's `/items/price-lists`: each list with its rule, its
 * pinned rates and how many customers are on it; New price list with a
 * name and the change on the usual price, checked as dev checks them.
 */
export function PriceListsScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const nav = useBusinessNav();
  const { can } = usePermissions();
  const [lists, setLists] = useState<PriceList[] | null>(null);
  const [failed, setFailed] = useState<'error' | 'noAccess' | null>(null);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState(false);
  const [name, setName] = useState('');
  const [pct, setPct] = useState('');
  const [errors, setErrors] = useState<{ name?: string; pct?: string }>({});
  const [busy, setBusy] = useState(false);
  const pctRef = useRef<TextInputRef>(null);

  const load = useCallback((signal?: AbortSignal) => {
    setLoading(true);
    listPriceLists(signal)
      .then(
        l => {
          setLists(l);
          setFailed(null);
        },
        thrown =>
          !signal?.aborted &&
          setFailed(toApiError(thrown).status === 403 ? 'noAccess' : 'error'),
      )
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    const c = new AbortController();
    load(c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    if (lists) markReady('price-lists');
  }, [lists]);

  const create = async () => {
    const next: typeof errors = {};
    if (!name.trim()) next.name = t('priceLists.form.name.required');
    if (!percentOk(pct)) next.pct = t('priceLists.form.percent.format');
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      const made = await createPriceList(name, pct);
      setForm(false);
      nav.push({ name: 'priceList', id: made.id });
      load();
    } catch (thrown) {
      const e = toApiError(thrown);
      const f = e.details as Record<string, string[]> | undefined;
      if (f?.name?.[0] || f?.adjust_percent?.[0])
        setErrors({ name: f?.name?.[0], pct: f?.adjust_percent?.[0] });
      else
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
    if (failed === 'noAccess')
      return (
        <UbEmptyState
          testID="price-lists-no-access"
          icon="shield"
          tone="muted"
          title={t('priceLists.noAccess.title')}
          description={t('priceLists.noAccess.body')}
        />
      );
    if (!lists && failed)
      return (
        <UbEmptyState
          testID="price-lists-error"
          icon="wifi"
          tone="give"
          alert
          title={t('priceLists.error')}
          action={
            <UbButton
              testID="price-lists-retry"
              fullWidth
              onPress={() => load()}
            >
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!lists) return <UbSkeleton count={4} label={t('priceLists.loading')} />;
    if (!lists.length)
      return (
        <UbEmptyState
          testID="price-lists-empty"
          icon="bill"
          tone="muted"
          title={t('priceLists.empty.title')}
          description={t('priceLists.empty.body')}
        />
      );
    return (
      <View>
        {lists.map((l, i) => (
          <UbListRow
            key={l.id}
            testID="price-list-row"
            title={l.name}
            sub={[
              ruleText(l.adjustPercent, t),
              t('priceLists.pinned', { count: l.rateCount }),
              t('priceLists.customers', { count: l.partyCount }),
            ].join(' · ')}
            accessibilityLabel={t('priceLists.open', { name: l.name })}
            first={i === 0}
            last={i === lists.length - 1}
            chevron
            onPress={() => nav.push({ name: 'priceList', id: l.id })}
          />
        ))}
      </View>
    );
  })();

  return (
    <UbScreen
      testID="screen-price-lists"
      kind="pushed"
      title={t('priceLists.title')}
      back={{
        label: t('app.common.back'),
        onPress: nav.pop,
        testID: 'price-lists-back',
      }}
    >
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={!!lists && loading}
            onRefresh={() => load()}
            tintColor={BRAND.teal}
            colors={[BRAND.teal]}
          />
        }
      >
        <UbText variant="body" tone="ink2">
          {t('priceLists.subtitle')}
        </UbText>
        {failed !== 'noAccess' && can('inventory.item.write') ? (
          <UbButton
            testID="price-lists-new"
            fullWidth
            onPress={() => {
              setName('');
              setPct('');
              setErrors({});
              setForm(true);
            }}
          >
            {t('priceLists.new')}
          </UbButton>
        ) : null}
        {body}
      </ScrollView>
      <UbActionSheet
        open={form}
        onClose={() => setForm(false)}
        title={t('priceLists.new')}
        closeLabel={t('moneybook.common.close')}
      >
        {form ? (
          <View style={styles.sheet}>
            <UbField
              testID="price-list-name"
              // Next goes to the change on the usual price, as a form is filled in order.
              returnKeyType="next"
              onSubmitEditing={() => pctRef.current?.focus()}
              label={t('priceLists.form.name')}
              placeholder={t('priceLists.form.name.placeholder')}
              value={name}
              onChangeText={setName}
              error={errors.name}
              maxLength={60}
            />
            <UbField
              testID="price-list-pct"
              ref={pctRef}
              label={t('priceLists.form.percent')}
              hint={t('priceLists.form.percent.hint')}
              value={pct}
              onChangeText={x => PERCENT.test(x) && setPct(x)}
              keyboardType="numbers-and-punctuation"
              // On a 720 px phone the keyboard covers Create (emulator, 6 Dec): its tick creates.
              returnKeyType="done"
              onSubmitEditing={() => void create()}
              error={errors.pct}
              trailing={
                <UbText variant="body" tone="ink2">
                  %
                </UbText>
              }
            />
            <UbButton
              testID="price-list-create"
              fullWidth
              busy={busy}
              onPress={() => void create()}
            >
              {busy ? t('priceLists.saving') : t('priceLists.create')}
            </UbButton>
          </View>
        ) : null}
      </UbActionSheet>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  sheet: { padding: 16, gap: 12 },
});
