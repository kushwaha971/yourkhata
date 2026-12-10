import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { UbButton, UbChips, UbField, UbListRow, UbScreen, UbSearchInput, UbSkeleton, UbText } from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { rupees } from '../../../utils/money';
import { useBusinessNav } from '../../business/navigation';
import { listFittingParts, type FitPart } from '../api/vehicleService';

const ALL = 'all';
/** Dev's formatQuantity: no trailing zeros ("10.000" → "10"), Indian grouping. */
const qty = (v: string | null) => Number(v ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 3 });

/** The settled value after `ms` of quiet, as dev's `useDebounce`. */
const useSettled = (value: string, ms: number): string => {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
};

/**
 * Parts for a vehicle, dev's `/sales/vehicles/parts` (G8, design pVehicle):
 * type the make and model (and a year, when a part's fits give years) and see
 * what fits, grouped by the categories of what was found, each with its part
 * number, rack, price and stock. From Vehicles, and from a vehicle with its
 * model already typed.
 */
export function PartsFitScreen({ fits: initial = '' }: Readonly<{ fits?: string }>): React.JSX.Element {
  const { t } = useTranslation();
  const nav = useBusinessNav();
  const [fitsText, setFitsText] = useState(initial);
  const [yearText, setYearText] = useState('');
  const [search, setSearch] = useState('');
  const fits = useSettled(fitsText.trim(), 300);
  const q = useSettled(search.trim(), 300);
  const year = useSettled(/^\d{4}$/.test(yearText) ? yearText : '', 300);
  const [parts, setParts] = useState<readonly FitPart[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [group, setGroup] = useState(ALL);

  useEffect(() => {
    if (!fits) return undefined;
    const c = new AbortController();
    listFittingParts({ fits, q, ...(year ? { fits_year: year } : {}) }, c.signal).then(
      (next) => {
        setParts(next);
        setFailed(false);
      },
      () => !c.signal.aborted && setFailed(true),
    );
    return () => c.abort();
  }, [fits, q, year, attempt]);

  // The groups are the categories of what fits, never a fixed list.
  const groups = useMemo(() => {
    const seen = new Map<string, string>();
    for (const p of parts ?? []) if (p.category) seen.set(p.category.id, p.category.name);
    return [...seen].map(([value, label]) => ({ value, label }));
  }, [parts]);
  const shown = (parts ?? []).filter((p) => group === ALL || p.category?.id === group);
  const stock = (p: FitPart) =>
    !p.track_stock ? '' : p.stock_status === 'out' ? t('sales.fits.out') : t(p.stock_status === 'low' ? 'sales.fits.left' : 'sales.fits.inStock', { count: qty(p.on_hand) });

  const body = (() => {
    if (!fits) return <UbText testID="fits-empty" variant="body" tone="ink2">{t('sales.fits.empty')}</UbText>;
    if (failed)
      return (
        <View style={styles.error}>
          <UbText variant="body">{t('sales.fits.error')}</UbText>
          <UbButton variant="outline" onPress={() => setAttempt((n) => n + 1)}>{t('app.common.tryAgain')}</UbButton>
        </View>
      );
    if (!parts) return <UbSkeleton count={4} label={t('app.common.loading')} />;
    if (!shown.length) return <UbText testID="fits-none" variant="body" tone="ink2">{t('sales.fits.none')}</UbText>;
    return (
      <View testID="fits-parts">
        {shown.map((p, i) => (
          <UbListRow
            key={p.id}
            testID="fits-part"
            title={p.name}
            sub={[p.part_numbers[0] ?? p.sku, p.rack ? t('sales.fits.rack', { rack: p.rack }) : null].filter(Boolean).join(' · ')}
            amount={rupees(p.selling_price)}
            amountWord={stock(p)}
            tone={p.stock_status === 'out' ? 'give' : 'ink'}
            first={i === 0}
            last={i === shown.length - 1}
          />
        ))}
      </View>
    );
  })();

  return (
    <UbScreen testID="screen-parts-fit" kind="pushed" title={t('sales.fits.title')} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'parts-fit-back' }}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        <View style={styles.pair}>
          <View style={styles.grow}>
            <UbField testID="fits-vehicle" label={t('sales.fits.vehicle')} placeholder={t('sales.fits.vehiclePlaceholder')} value={fitsText} onChangeText={setFitsText} maxLength={80} autoCorrect={false} />
          </View>
          <View style={styles.year}>
            <UbField testID="fits-year" label={t('sales.fits.year')} placeholder="2019" value={yearText} onChangeText={(x) => setYearText(x.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" maxLength={4} />
          </View>
        </View>
        {fits ? <UbSearchInput testID="fits-search" value={search} onChange={setSearch} placeholder={t('sales.fits.search')} clearLabel={t('moneybook.common.close')} /> : null}
        {groups.length > 1 ? <UbChips<string> testID="fits-groups" chips={[{ value: ALL, label: t('sales.fits.all') }, ...groups]} selected={group} onSelect={setGroup} /> : null}
        {body}
        <UbText variant="caption" tone="ink2">{t('sales.fits.hint')}</UbText>
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12 },
  pair: { flexDirection: 'row', gap: 12 },
  grow: { flex: 1, minWidth: 0 },
  year: { width: 96 },
  error: { gap: 10, alignItems: 'flex-start' },
});
