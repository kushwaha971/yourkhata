import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { UbButton, UbEmptyState, UbListRow, UbScreen, UbSkeleton, UbText } from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { BRAND } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { rupees } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import { getOldGold, PURITY_SHORT, type OldGoldPage } from '../api/jewelService';

/**
 * Old gold, dev's `/sales/old-gold`: the old gold a jeweller took in against
 * bills, kept apart from tagged stock — what is held per purity on top, then
 * each piece with its bill (which opens), weight, purity, date, customer and
 * the deduction taken. Read only; it is written by the bill.
 */
export function OldGoldScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const nav = useBusinessNav();
  const today = todayIst();
  const [data, setData] = useState<OldGoldPage | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback((signal?: AbortSignal) => {
    setFailed(false);
    getOldGold(signal).then(setData, () => !signal?.aborted && setFailed(true));
  }, []);
  useEffect(() => {
    const c = new AbortController();
    load(c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    if (data) markReady('old-gold');
  }, [data]);

  const body = (() => {
    if (!data && failed)
      return <UbEmptyState testID="old-gold-error" icon="wifi" tone="give" alert title={t('sales.oldGoldPage.failed')} description={t('app.common.errorBody')}
        action={<UbButton testID="old-gold-retry" fullWidth onPress={() => load()}>{t('app.common.tryAgain')}</UbButton>} />;
    if (!data) return <UbSkeleton count={4} label={t('app.common.loading')} />;
    if (!data.rows.length) return <UbEmptyState testID="old-gold-empty" icon="box" title={t('sales.oldGoldPage.empty')} description={t('sales.oldGoldPage.emptyBody')} />;
    return (
      <>
        <UbText testID="old-gold-stock" variant="rowTitle">{data.stock.map((s) => `${PURITY_SHORT[s.purity] ?? s.purity}: ${s.weight_g} g`).join('  |  ')}</UbText>
        <View>
          {data.rows.map((r, i) => (
            <UbListRow key={r.id} testID="old-gold-row" title={`${r.weight_g} g · ${PURITY_SHORT[r.purity] ?? r.purity}`}
              sub={[r.bill_number, shortDate(r.taken_on, today), r.customer, t('sales.oldGoldPage.less', { pct: String(Number(r.less_pct)) })].filter(Boolean).join(' · ')}
              amount={rupees(r.value)} first={i === 0} last={i === data.rows.length - 1} chevron={!!r.bill_id}
              onPress={r.bill_id ? () => nav.push({ name: 'bill', id: r.bill_id }) : undefined} />
          ))}
        </View>
      </>
    );
  })();

  return (
    <UbScreen testID="screen-old-gold" kind="pushed" title={t('sales.oldGoldPage.title')} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'old-gold-back' }}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={false} onRefresh={() => load()} tintColor={BRAND.teal} colors={[BRAND.teal]} />}>
        <UbText variant="body" tone="ink2">{t('sales.oldGoldPage.subtitle')}</UbText>
        {body}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({ list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 } });
