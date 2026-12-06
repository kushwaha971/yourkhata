import { useCallback, useEffect, useState } from 'react';
import { ScrollView, Share, StyleSheet, View } from 'react-native';

import { UbButton, UbEmptyState, UbField, UbScreen, UbSkeleton, UbText } from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { useColours } from '../../../theme';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import { fillMessage } from '../../settings/screens/MessagesScreen';
import { getTodayRates, PURITIES, saveTodayRates, type Purity, type RateFigures, type TodayRates } from '../api/metalRateService';

type Draft = Record<Purity, string>;
const EMPTY: Draft = { gold_24k: '', gold_22k: '', gold_18k: '', silver: '' };
const RATE = /^\d{0,7}(\.\d{0,2})?$/;
/** Dev's rupees(): whole rupees unless there are paise. */
export const rateRupees = (value: string | null | undefined): string => {
  if (!value) return '—';
  const n = Number(value);
  const paise = Math.round(n * 100) % 100 !== 0;
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: paise ? 2 : 0, maximumFractionDigits: 2 })}`;
};
const toDraft = (r: RateFigures | undefined): Draft =>
  r ? (Object.fromEntries(PURITIES.map((p) => [p, r[p] ? String(Number(r[p])) : ''])) as Draft) : EMPTY;
const intlLocale = (locale: string) => (locale.startsWith('hi') ? 'hi-IN' : 'en-IN');
const dayLabel = (iso: string, locale: string, long: boolean) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString(intlLocale(locale), { weekday: long ? 'long' : 'short', day: 'numeric', month: 'short' }).replace(',', '');
const timeLabel = (iso: string, locale: string) => new Date(iso).toLocaleTimeString(intlLocale(locale), { hour: 'numeric', minute: '2-digit' }).toLowerCase();

/**
 * Today's rate, dev's `/stock/rates` as a phone sees it: one row per metal
 * with yesterday's figure under it, typed each morning; Same as yesterday
 * copies yesterday's; Save rates puts them on every bill issued today; Share
 * on WhatsApp sends the board as text in the shop's own words when it has
 * them. Only for a business with the `rates` feature; the accountant reads.
 */
export function RatesScreen(): React.JSX.Element {
  const { t, locale } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useBusinessNav();
  const tenant = useAppSelector((s) => s.auth.session?.tenants.find((x) => x.id === s.auth.session?.activeTenantId));
  const ownWords = useAppSelector((s) => s.auth.session?.business?.messages?.todays_rate?.[locale.startsWith('hi') ? 'hi' : 'en']);
  const canSet = tenant?.role !== 'accountant';
  const shop = tenant?.name ?? '';
  const [data, setData] = useState<TodayRates | null>(null);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<Purity, string>>>({});
  const [saving, setSaving] = useState(false);

  const load = useCallback((signal?: AbortSignal) => {
    setFailed(false);
    getTodayRates(signal).then(
      (next) => {
        setData(next);
        setDraft(toDraft(next.today?.rates));
      },
      () => !signal?.aborted && setFailed(true),
    );
  }, []);
  useEffect(() => {
    const c = new AbortController();
    load(c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    if (data) markReady('rates');
  }, [data]);

  const names: Record<Purity, string> = { gold_24k: t('stock.rates.gold24'), gold_22k: t('stock.rates.gold22'), gold_18k: t('stock.rates.gold18'), silver: t('stock.rates.silver') };
  const check = (): Partial<Record<Purity, string>> => {
    const found: Partial<Record<Purity, string>> = {};
    for (const p of PURITIES) {
      const raw = draft[p].trim();
      if (!raw) continue;
      const n = Number(raw);
      if (!Number.isFinite(n) || n <= 0) found[p] = t('stock.rates.errorPositive');
      else if (/\.\d{3,}$/.test(raw)) found[p] = t('stock.rates.errorDecimals');
    }
    if (!Object.keys(found).length && PURITIES.every((p) => !draft[p].trim())) found.gold_22k = t('stock.rates.errorNone');
    return found;
  };
  const save = async () => {
    const found = check();
    setErrors(found);
    if (Object.keys(found).length || saving) return;
    setSaving(true);
    try {
      const next = await saveTodayRates(Object.fromEntries(PURITIES.map((p) => [p, draft[p].trim() || null])) as RateFigures);
      setData(next);
      setDraft(toDraft(next.today?.rates));
      dispatch(snackbarShown({ message: t('stock.rates.saved') }));
    } catch (thrown) {
      const e = toApiError(thrown);
      dispatch(snackbarShown({ message: e.status === 0 ? t('common.network.offline') : e.message || t('app.common.errorBody') }));
    } finally {
      setSaving(false);
    }
  };
  const share = () => {
    const lines = PURITIES.filter((p) => draft[p].trim()).map((p) => `${names[p]} ${rateRupees(draft[p])} / g`);
    const vars = { shop, rates: lines.join(' · ') };
    void Share.share({ message: ownWords ? fillMessage(ownWords, vars) : t('stock.rates.shareText', vars) });
  };

  const body = (() => {
    if (failed)
      return (
        <UbEmptyState testID="rate-error" icon="wifi" tone="give" alert title={t('stock.rates.title')} description={t('stock.rates.loadFailed')}
          action={<UbButton testID="rate-retry" fullWidth onPress={() => load()}>{t('stock.rates.retry')}</UbButton>} />
      );
    if (!data) return <UbSkeleton count={4} label={t('stock.rates.loading')} />;
    return (
      <>
        <UbText variant="caption" tone="muted" testID="rate-set-line">
          {data.today ? t('stock.rates.setAt', { time: timeLabel(data.today.setAt, locale), name: data.today.setBy.trim() || '—' }) : t('stock.rates.notSet')}
        </UbText>
        <View style={[styles.card, { backgroundColor: colours.surface }]}>
          {PURITIES.map((p, i) => {
            const before = data.yesterday?.rates[p];
            return (
              <View key={p} testID={`rate-row-${p}`} style={[styles.row, i < PURITIES.length - 1 && { borderBottomColor: colours.line, borderBottomWidth: StyleSheet.hairlineWidth }]}>
                <View style={styles.grow}>
                  <UbText variant="rowTitle">{names[p]}</UbText>
                  {before ? <UbText testID={`rate-yesterday-${p}`} variant="caption" tone="muted">{t('stock.rates.yesterday', { amount: rateRupees(before) })}</UbText> : null}
                  {errors[p] ? <UbText variant="caption" tone="give" accessibilityRole="alert">{errors[p]}</UbText> : null}
                </View>
                <View style={styles.input}>
                  <UbField testID={`rate-input-${p}`} label={names[p]} labelHidden placeholder={t('stock.rates.placeholder')} prefix="₹"
                    value={draft[p]} keyboardType="decimal-pad" editable={canSet}
                    onChangeText={(x) => RATE.test(x) && setDraft((d) => ({ ...d, [p]: x }))} />
                </View>
              </View>
            );
          })}
        </View>
        <UbText variant="caption" tone="muted">{t('stock.rates.note')}</UbText>
        <UbText variant="caption" tone="muted">{t('stock.rates.keeps')}</UbText>
        <UbButton testID="rate-share" variant="outline" fullWidth onPress={share}>{t('stock.rates.share')}</UbButton>
      </>
    );
  })();

  return (
    <UbScreen testID="screen-rates" kind="pushed" title={t('stock.rates.title')}
      back={{ label: t('stock.rates.back'), onPress: nav.pop, testID: 'rate-back' }}
      footer={data && canSet ? (
        <View style={[styles.foot, { backgroundColor: colours.surface, borderTopColor: colours.line }]}>
          <UbButton testID="rate-same" variant="outline" style={styles.grow} disabled={!data.yesterday}
            onPress={() => { setDraft(toDraft(data.yesterday?.rates)); setErrors({}); }}>
            {t('stock.rates.sameAsYesterday')}
          </UbButton>
          <UbButton testID="rate-save" style={styles.grow} busy={saving} onPress={() => void save()}>
            {saving ? t('stock.rates.saving') : t('stock.rates.save')}
          </UbButton>
        </View>
      ) : undefined}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        {data ? <UbText variant="body" tone="ink2">{t('stock.rates.subtitle', { day: dayLabel(data.day, locale, false) })}</UbText> : null}
        {body}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, paddingHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 10 },
  grow: { flex: 1, minWidth: 0 },
  input: { width: 140 },
  foot: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1 },
});
