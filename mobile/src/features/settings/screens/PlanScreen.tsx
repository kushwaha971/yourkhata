import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { UbBadge, UbButton, UbEmptyState, UbScreen, UbSkeleton, UbText } from '../../../design-system';
import { api } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { useColours } from '../../../theme';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';

const KEYS = ['max_users', 'max_parties', 'max_invoices_per_month', 'storage_mb'] as const;
type Limit = { key: (typeof KEYS)[number]; limit: number | null; used: number };
/** Dev's FR-7: the owner hears about the member limit at 80 %, before a member is refused. */
const NEAR = 80;

/**
 * Your plan, dev's `/settings/plan`: the plan's name and, for each limit the
 * server sends, how much is used — Unlimited when it has none, and the
 * member limit marked Nearly full or Limit reached. Read from the session's
 * `plan_limits`, as dev reads it. Money book entries are never limited.
 */
export function PlanScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const colours = useColours();
  const nav = useBusinessNav();
  const [plan, setPlan] = useState<{ code: string | null; limits: Limit[] } | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback((signal?: AbortSignal) => {
    api.get('/auth/me', { signal }).then(
      ({ data }) => {
        const p = (data.data?.plan_limits ?? null) as { plan_code?: string; limits?: Record<string, { limit: number | null; used: number }> } | null;
        setPlan({ code: p?.plan_code ?? null, limits: KEYS.filter((k) => p?.limits?.[k]).map((k) => ({ key: k, limit: p!.limits![k].limit, used: p!.limits![k].used })) });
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
    if (plan) markReady('plan');
  }, [plan]);

  return (
    <UbScreen testID="screen-plan" kind="pushed" title={t('plan.card.title')} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'plan-back' }}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list}>
        <UbText variant="body" tone="ink2">
          {t('plan.page.subtitle')}
        </UbText>
        {!plan && failed ? (
          <UbEmptyState
            testID="plan-error"
            icon="wifi"
            tone="give"
            alert
            title={t('plan.card.error')}
            description={t('app.common.errorBody')}
            action={
              <UbButton testID="plan-retry" fullWidth onPress={() => load()}>
                {t('app.common.tryAgain')}
              </UbButton>
            }
          />
        ) : !plan ? (
          <UbSkeleton count={4} label={t('plan.card.loading')} />
        ) : (
          <View style={[styles.card, { backgroundColor: colours.surface }]}>
            {plan.code ? <UbText testID="plan-name" variant="sectionHead">{t(`plan.name.${plan.code}`)}</UbText> : null}
            {plan.limits.length === 0 ? (
              <UbText variant="body">{t('plan.card.noLimits')}</UbText>
            ) : (
              <>
                <UbText variant="rowTitle">{t('plan.used.title')}</UbText>
                {plan.limits.map((l) => {
                  const pct = l.limit ? Math.round((l.used / l.limit) * 100) : 0;
                  const at = l.limit !== null && l.used >= l.limit;
                  const near = l.key === 'max_users' && l.limit !== null && !at && pct >= NEAR;
                  return (
                    <View key={l.key} testID={`plan-${l.key}`} style={styles.row}>
                      <View style={styles.flex}>
                        <UbText variant="body">{t(`plan.row.${l.key}`)}</UbText>
                        <UbText variant="caption" tone="muted">
                          {l.limit === null ? t('plan.card.unlimited') : t('plan.near.body', { used: l.used, limit: l.limit, noun: t(`plan.noun.${l.key}`) })}
                        </UbText>
                      </View>
                      {l.key === 'max_users' && (at || near) ? <UbBadge label={t(at ? 'plan.card.atLimit' : 'plan.card.nearLimit')} tone={at ? 'give' : 'warn'} /> : null}
                    </View>
                  );
                })}
              </>
            )}
            <UbText variant="caption" tone="muted">
              {t('plan.ledgerNote')}
            </UbText>
          </View>
        )}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, padding: 16, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flex: { flex: 1, minWidth: 0, gap: 2 },
});
