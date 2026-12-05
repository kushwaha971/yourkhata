import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { UbBadge, UbButton, UbEmptyState, UbScreen, UbSkeleton, UbText, UbToggleRow } from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { useColours } from '../../../theme';
import { markReady } from '../../../utils/perf';
import { refreshSession } from '../../auth/redux/authThunks';
import { useBusinessNav } from '../../business/navigation';
import { getSettings, isOn, saveSection, type TenantSettings } from '../api/settingsService';

const FEATURES = [{ key: 'orders', labelId: 'settings.shop.feature.orders', hintId: 'settings.shop.feature.orders.hint' }] as const;

/**
 * Business features, dev's `/settings/shop-features`: the business's kind
 * (the server's own word for it), "I also sell wholesale" — which turns
 * sales orders and challans on with it — and each feature's switch. A save
 * re-reads the session, so More shows or hides the rows at once.
 */
export function ShopFeaturesScreen(): React.JSX.Element {
  const { t, locale } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useBusinessNav();
  const [settings, setSettings] = useState<TenantSettings | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback((signal?: AbortSignal) => {
    getSettings(signal).then(
      (s) => {
        setSettings(s);
        setFailed(false);
      },
      () => !signal?.aborted && setFailed(true)
    );
  }, []);
  useEffect(() => {
    const c = new AbortController();
    load(c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    if (settings) markReady('shop-features');
  }, [settings]);

  const save = async (patch: Record<string, unknown>) => {
    if (!settings || saving) return;
    setSaving(true);
    try {
      setSettings(await saveSection(settings, patch));
      dispatch(snackbarShown({ message: t('settings.saved') }));
      void dispatch(refreshSession());
    } catch (thrown) {
      const e = toApiError(thrown);
      // 412: somebody else saved first — read theirs rather than overwrite it.
      if (e.status === 412) load();
      dispatch(snackbarShown({ message: e.status === 0 ? t('common.network.offline') : e.message || t('settings.error.body') }));
    } finally {
      setSaving(false);
    }
  };

  // The kind is the server's own word (dev's useAppWords `business.kind`); there is no default to fall back to.
  const kind = useAppSelector((st) => st.auth.session?.business?.words?.[locale.startsWith('hi') ? 'hi' : 'en']?.['business.kind']);
  const values = settings?.values ?? {};
  return (
    <UbScreen testID="screen-shop-features" kind="pushed" title={t('settings.shop.title')} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'shop-features-back' }}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list}>
        <UbText variant="body" tone="ink2">
          {t('settings.shop.subtitle')}
        </UbText>
        {!settings && failed ? (
          <UbEmptyState
            testID="shop-features-error"
            icon="wifi"
            tone="give"
            alert
            title={t('settings.error.title')}
            description={t('settings.error.body')}
            action={
              <UbButton testID="shop-features-retry" fullWidth onPress={() => load()}>
                {t('app.common.tryAgain')}
              </UbButton>
            }
          />
        ) : !settings ? (
          <UbSkeleton count={3} label={t('app.common.loading')} />
        ) : (
          <>
            <View style={[styles.card, { backgroundColor: colours.surface }]}>
              <UbText variant="sectionHead">{t('settings.shop.whatYouSell')}</UbText>
              {kind ? <UbBadge testID="shop-features-kind" label={kind} tone="teal" /> : null}
              <UbToggleRow
                testID="shop-features-wholesale"
                label={t('settings.shop.wholesale')}
                hint={t('settings.shop.wholesale.hint')}
                value={isOn(values['shop.wholesale'])}
                onChange={(on) => void save({ 'shop.wholesale': { value: on }, ...(on ? { 'shop.features.orders': { value: true } } : {}) })}
              />
              <UbText variant="caption" tone="muted">
                {t('settings.shop.whatYouSell.note')}
              </UbText>
            </View>
            <UbText variant="sectionHead">{t('settings.shop.features')}</UbText>
            <UbText variant="caption" tone="muted">
              {t('settings.shop.features.note')}
            </UbText>
            <View style={[styles.card, { backgroundColor: colours.surface }]}>
              {FEATURES.map((f) => (
                <UbToggleRow
                  key={f.key}
                  testID={`shop-features-${f.key}`}
                  label={t(f.labelId)}
                  hint={t(f.hintId)}
                  value={isOn(values[`shop.features.${f.key}`])}
                  onChange={(on) => void save({ [`shop.features.${f.key}`]: { value: on } })}
                />
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, padding: 16, gap: 10 },
});
