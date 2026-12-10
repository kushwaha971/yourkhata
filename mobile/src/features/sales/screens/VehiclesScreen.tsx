import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { UbButton, UbEmptyState, UbListRow, UbScreen, UbSearchInput, UbSkeleton, UbText } from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppSelector } from '../../../store/hooks';
import { BRAND, useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { rupees } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import { getVehicle, listVehicles, type VehicleDetail, type VehicleRow } from '../api/vehicleService';

/**
 * Vehicles, dev's `/sales/vehicles` for an auto-parts shop (`part_numbers`):
 * every bill by vehicle number — make and model, owner, mechanic, bills and
 * what was spent. A vehicle is made by writing its number on a bill.
 */
export function VehiclesScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const nav = useBusinessNav();
  const today = todayIst();
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<readonly VehicleRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  useEffect(() => {
    const c = new AbortController();
    const timer = setTimeout(() => listVehicles(q.trim(), c.signal).then((r) => { setRows(r); setFailed(false); }, () => !c.signal.aborted && setFailed(true)), q ? 300 : 0);
    return () => { clearTimeout(timer); c.abort(); };
  }, [q, nonce]);
  useEffect(() => {
    if (rows) markReady('vehicles');
  }, [rows]);

  const body = (() => {
    if (!rows && failed) return <UbEmptyState testID="vehicles-error" icon="wifi" tone="give" alert title={t('sales.vehicle.error')} description="" action={<UbButton testID="vehicles-retry" fullWidth onPress={reload}>{t('app.common.tryAgain')}</UbButton>} />;
    if (!rows) return <UbSkeleton count={4} label={t('sales.vehicle.loading')} />;
    if (!rows.length) return q.trim() ? <UbEmptyState testID="vehicles-no-match" icon="search" title={t('sales.vehicle.noMatch')} description="" /> : <UbEmptyState testID="vehicles-empty" icon="truck" title={t('sales.vehicle.empty.title')} description={t('sales.vehicle.empty.body')} />;
    return (
      <View>
        {rows.map((v, i) => (
          <UbListRow key={v.number} testID="vehicle-row" title={v.number}
            sub={[v.model, v.owner ?? t('sales.vehicle.self'), v.mechanic, v.bills === 1 ? t('sales.vehicle.oneBill') : t('sales.vehicle.billCount', { count: v.bills }), shortDate(v.last_bill, today)].filter(Boolean).join(' · ')}
            amount={rupees(v.spent)} first={i === 0} last={i === rows.length - 1} chevron onPress={() => nav.push({ name: 'vehicle', number: v.number })} />
        ))}
      </View>
    );
  })();

  return (
    <UbScreen testID="screen-vehicles" kind="pushed" title={t('sales.vehicle.title')} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'vehicles-back' }}
      endIcon={{ icon: 'wrench', label: t('sales.vehicle.partsFit'), onPress: () => nav.push({ name: 'partsFit' }), testID: 'vehicles-parts' }}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={BRAND.teal} colors={[BRAND.teal]} />}>
        <UbText variant="body" tone="ink2">{t('sales.vehicle.subtitle')}</UbText>
        <UbSearchInput testID="vehicles-search" value={q} onChange={setQ} placeholder={t('sales.vehicle.search')} clearLabel={t('moneybook.common.close')} />
        {body}
      </ScrollView>
    </UbScreen>
  );
}

/** One vehicle: its owner and mechanic, bills, spend, last oil change, the mechanic's dues, and New bill for it. */
export function VehicleScreen({ number }: Readonly<{ number: string }>): React.JSX.Element {
  const { t } = useTranslation();
  const colours = useColours();
  const nav = useBusinessNav();
  const today = todayIst();
  const canWrite = useAppSelector((s) => s.auth.session?.tenants.find((x) => x.id === s.auth.session?.activeTenantId)?.role) !== 'accountant';
  const [v, setV] = useState<VehicleDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback((signal?: AbortSignal) => {
    setFailed(false);
    getVehicle(number, signal).then(setV, () => !signal?.aborted && setFailed(true));
  }, [number]);
  useEffect(() => {
    const c = new AbortController();
    load(c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    if (v) markReady('vehicle');
  }, [v]);
  const card = { backgroundColor: colours.surface };

  return (
    <UbScreen testID="screen-vehicle" kind="pushed" title={number} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'vehicle-back' }}
      // Dev's detail: Parts that fit, with this vehicle's model already typed.
      endIcon={{ icon: 'wrench', label: t('sales.vehicle.partsFit'), onPress: () => nav.push({ name: 'partsFit', fits: v?.model ?? undefined }), testID: 'vehicle-parts' }}
      footer={v && canWrite ? (
        <View style={[styles.foot, { backgroundColor: colours.surface, borderTopColor: colours.line }]}>
          <UbButton testID="vehicle-new-bill" fullWidth
            onPress={() => nav.push({ name: 'newBill', partyId: v.owner_id ?? undefined, partyName: v.owner ?? undefined, vehicle: { number: v.number, model: v.model ?? '', mechanic: v.mechanic ?? '' } })}>
            {t('sales.vehicle.newBill')}
          </UbButton>
        </View>
      ) : undefined}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={false} onRefresh={() => load()} tintColor={BRAND.teal} colors={[BRAND.teal]} />}>
        {!v && failed ? <UbEmptyState testID="vehicle-error" icon="wifi" tone="give" alert title={t('sales.vehicle.error')} description="" action={<UbButton testID="vehicle-retry" fullWidth onPress={() => load()}>{t('app.common.tryAgain')}</UbButton>} /> : null}
        {!v && !failed ? <UbSkeleton count={4} label={t('sales.vehicle.loading')} /> : null}
        {v ? (
          <>
            <UbText variant="body" tone="ink2">
              {[v.model, v.owner ? t('sales.vehicle.owner', { name: v.owner }) : null, v.mechanic ? t('sales.vehicle.comesWith', { name: v.mechanic }) : null].filter(Boolean).join(' · ')}
            </UbText>
            <View style={[styles.card, card]}>
              <View style={styles.pair}>
                <View style={styles.grow}>
                  <UbText variant="caption" tone="muted">{t('sales.vehicle.bills')}</UbText>
                  <UbText testID="vehicle-bills" variant="sectionHead">{String(v.bills)}</UbText>
                  <UbText variant="caption" tone="muted">{t('sales.vehicle.since', { date: shortDate(v.since, today) })}</UbText>
                </View>
                <View style={styles.grow}>
                  <UbText variant="caption" tone="muted">{t('sales.vehicle.spent')}</UbText>
                  <UbText testID="vehicle-spent" variant="sectionHead">{rupees(v.spent)}</UbText>
                  <UbText variant="caption" tone="muted">{t('sales.vehicle.spentNote')}</UbText>
                </View>
              </View>
              <UbText variant="caption" tone="muted">{t('sales.vehicle.lastOil')}</UbText>
              <UbText variant="body">{v.last_oil ? `${shortDate(v.last_oil.date, today)} · ${v.last_oil.item}` : t('sales.vehicle.noOil')}</UbText>
              {v.garage ? (
                <>
                  <UbText variant="caption" tone="muted">{t('sales.vehicle.mechanicDues')}</UbText>
                  <UbText variant="body">{`${v.garage.name} · ${rupees(v.garage.due)}`}</UbText>
                </>
              ) : null}
            </View>
            <View>
              {v.bill_rows.map((b, i) => (
                <UbListRow key={b.id} testID="vehicle-bill" title={b.number} sub={[shortDate(b.date, today), b.parts, b.mechanic].filter(Boolean).join(' · ')}
                  amount={rupees(b.total)} first={i === 0} last={i === v.bill_rows.length - 1} chevron onPress={() => nav.push({ name: 'bill', id: b.id })} />
              ))}
            </View>
          </>
        ) : null}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, padding: 16, gap: 4 },
  pair: { flexDirection: 'row', gap: 12 },
  grow: { flex: 1, minWidth: 0 },
  foot: { paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1 },
});
