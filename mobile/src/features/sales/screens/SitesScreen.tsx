import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import {
  UbActionSheet,
  UbBadge,
  UbButton,
  UbEmptyState,
  UbField,
  UbListRow,
  UbScreen,
  UbSearchInput,
  UbSelectField,
  UbSheetOption,
  UbSkeleton,
  UbText,
} from '../../../design-system';
import { usePermissions } from '../../../hooks/usePermissions';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND, useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { rupees } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import { searchParties } from '../../parties/api/partyService';
import type { PartyRow } from '../../parties/types';
import { newKey } from '../api/salesService';
import {
  createSite,
  getSite,
  listSites,
  type ContractorSite,
  type SiteDetail,
  type SiteList,
} from '../api/siteService';

/** Dev's siteStatus: settled, so many days late, or not due. */
const useStatus = () => {
  const { t } = useTranslation();
  return (s: ContractorSite) =>
    Number(s.due) <= 0 ? (
      <UbBadge label={t('sales.site.settled')} />
    ) : s.days_late > 0 ? (
      <UbBadge
        tone="warn"
        label={t('sales.site.daysLate', { count: s.days_late })}
      />
    ) : (
      <UbBadge tone="get" label={t('sales.site.notDue')} />
    );
};

/**
 * Sites, dev's `/sales/sites` for a business with the `sites` feature: one
 * contractor buys for many places, and each site keeps its own bills and
 * dues. The total to collect and open sites on top, a row per site with its
 * status; New site names a contractor's site.
 */
export function SitesScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useBusinessNav();
  const canBill = usePermissions().can('sales.invoice.write');
  const status = useStatus();
  const today = todayIst();
  const canWrite =
    useAppSelector(
      s =>
        s.auth.session?.tenants.find(
          x => x.id === s.auth.session?.activeTenantId,
        )?.role,
    ) !== 'accountant';
  const [q, setQ] = useState('');
  const [data, setData] = useState<SiteList | null>(null);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [sheet, setSheet] = useState<'new' | 'party' | null>(null);
  const [party, setParty] = useState<{ id: string; name: string } | null>(null);
  const [name, setName] = useState('');
  const [errors, setErrors] = useState<{ party?: string; name?: string }>({});
  const [find, setFind] = useState('');
  const [parties, setParties] = useState<PartyRow[]>([]);
  const [busy, setBusy] = useState(false);
  const key = useRef(newKey());
  const reload = useCallback(() => setNonce(n => n + 1), []);

  useEffect(() => {
    const c = new AbortController();
    const timer = setTimeout(
      () =>
        listSites({ q: q.trim() || undefined }, c.signal).then(
          d => {
            setData(d);
            setFailed(false);
          },
          () => !c.signal.aborted && setFailed(true),
        ),
      q ? 300 : 0,
    );
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [q, nonce]);
  useEffect(() => {
    if (data) markReady('sites');
  }, [data]);
  useEffect(() => {
    if (sheet !== 'party') return;
    const c = new AbortController();
    const timer = setTimeout(
      () =>
        searchParties('customer', find, c.signal).then(
          p => setParties([...p.rows]),
          () => undefined,
        ),
      250,
    );
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [find, sheet]);

  const save = async () => {
    const next = {
      party: party ? undefined : t('sales.site.needContractor'),
      name: name.trim() ? undefined : t('sales.site.needName'),
    };
    setErrors(next);
    if (next.party || next.name || !party) return;
    setBusy(true);
    try {
      const made = await createSite(
        { party_id: party.id, name: name.trim() },
        key.current,
      );
      key.current = newKey();
      setSheet(null);
      dispatch(
        snackbarShown({ message: t('sales.site.saved', { name: made.name }) }),
      );
      reload();
    } catch (thrown) {
      const e = toApiError(thrown);
      const f = (e.details ?? {}) as Record<string, string[]>;
      if (f.name?.[0] || f.party_id?.[0])
        setErrors({ name: f.name?.[0], party: f.party_id?.[0] });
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
    if (!data && failed)
      return (
        <UbEmptyState
          testID="sites-error"
          icon="wifi"
          tone="give"
          alert
          title={t('sales.site.error')}
          description=""
          action={
            <UbButton testID="sites-retry" fullWidth onPress={reload}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!data) return <UbSkeleton count={4} label={t('sales.site.loading')} />;
    if (!data.sites.length)
      return q.trim() ? (
        <UbEmptyState
          testID="sites-no-match"
          icon="search"
          title={t('sales.site.noMatch')}
          description=""
        />
      ) : (
        <UbEmptyState
          testID="sites-empty"
          icon="route"
          title={t('sales.site.empty.title')}
          description={t('sales.site.empty.body')}
        />
      );
    return (
      <View>
        {data.sites.map((s, i) => (
          <UbListRow
            key={s.id}
            testID="site-row"
            title={s.name}
            sub={[
              s.party.name,
              t(s.bills === 1 ? 'sales.site.oneBill' : 'sales.site.billCount', {
                count: s.bills,
              }),
              s.last_bill ? shortDate(s.last_bill, today) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
            amount={rupees(s.due)}
            trailing={status(s)}
            first={i === 0}
            last={i === data.sites.length - 1}
            chevron
            onPress={() => nav.push({ name: 'site', id: s.id })}
          />
        ))}
      </View>
    );
  })();

  return (
    <UbScreen
      testID="screen-sites"
      kind="pushed"
      title={t('sales.site.title')}
      back={{
        label: t('app.common.back'),
        onPress: nav.pop,
        testID: 'sites-back',
      }}
      footer={
        canWrite ? (
          <View
            style={[
              styles.foot,
              {
                backgroundColor: colours.surface,
                borderTopColor: colours.line,
              },
            ]}
          >
            {canBill ? (
              <UbButton
                testID="site-new"
                fullWidth
                onPress={() => {
                  setParty(null);
                  setName('');
                  setErrors({});
                  setSheet('new');
                }}
              >
                {t('sales.site.new')}
              </UbButton>
            ) : null}
          </View>
        ) : undefined
      }
    >
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={false}
            onRefresh={reload}
            tintColor={BRAND.teal}
            colors={[BRAND.teal]}
          />
        }
      >
        <UbText variant="body" tone="ink2">
          {t('sales.site.subtitle')}
        </UbText>
        {data ? (
          <View style={[styles.card, { backgroundColor: colours.surface }]}>
            <UbText variant="caption" tone="muted">
              {t('sales.site.toCollect')}
            </UbText>
            <UbText testID="sites-to-collect" variant="sectionHead">
              {rupees(data.to_collect)}
            </UbText>
            <UbText testID="sites-open" variant="caption" tone="muted">
              {t('sales.site.openLine', { n: data.open })}
            </UbText>
          </View>
        ) : null}
        <UbSearchInput
          testID="sites-search"
          value={q}
          onChange={setQ}
          placeholder={t('sales.site.search')}
          clearLabel={t('moneybook.common.close')}
        />
        {body}
      </ScrollView>
      <UbActionSheet
        open={!!sheet}
        onClose={() => setSheet(null)}
        title={
          sheet === 'party' ? t('sales.site.contractor') : t('sales.site.new')
        }
        closeLabel={t('moneybook.common.close')}
      >
        {sheet === 'party' ? (
          <>
            <UbSearchInput
              testID="site-party-search"
              value={find}
              onChange={setFind}
              placeholder={t('sales.site.contractor')}
              clearLabel={t('moneybook.common.close')}
            />
            {parties.map(p => (
              <UbSheetOption
                key={p.id}
                testID={`site-party-${p.id}`}
                label={p.name}
                selected={party?.id === p.id}
                onPress={() => {
                  setParty({ id: p.id, name: p.name });
                  setErrors(e => ({ ...e, party: undefined }));
                  setSheet('new');
                }}
              />
            ))}
          </>
        ) : sheet === 'new' ? (
          <View style={styles.pad}>
            <UbSelectField
              testID="site-party"
              label={t('sales.site.contractor')}
              value={party?.name}
              placeholder={t('sales.site.contractor')}
              error={errors.party}
              onPress={() => {
                setFind('');
                setSheet('party');
              }}
            />
            <UbField
              testID="site-name"
              label={t('sales.site.name')}
              placeholder={t('sales.site.namePlaceholder')}
              value={name}
              onChangeText={x => {
                setName(x);
                setErrors(e => ({ ...e, name: undefined }));
              }}
              maxLength={120}
              error={errors.name}
              returnKeyType="done"
              onSubmitEditing={() => void save()}
            />
            <UbButton
              testID="site-save"
              fullWidth
              busy={busy}
              onPress={() => void save()}
            >
              {t('sales.site.save')}
            </UbButton>
          </View>
        ) : null}
      </UbActionSheet>
    </UbScreen>
  );
}

/** One site: what is due from it, its bills, Remind on WhatsApp, and New bill for this site. */
export function SiteScreen({
  id,
}: Readonly<{ id: string }>): React.JSX.Element {
  const { t } = useTranslation();
  const colours = useColours();
  const nav = useBusinessNav();
  const canBill = usePermissions().can('sales.invoice.write');
  const status = useStatus();
  const today = todayIst();
  const tenant = useAppSelector(s =>
    s.auth.session?.tenants.find(x => x.id === s.auth.session?.activeTenantId),
  );
  const canWrite = tenant?.role !== 'accountant';
  const [site, setSite] = useState<SiteDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(
    (signal?: AbortSignal) => {
      setFailed(false);
      getSite(id, signal).then(
        setSite,
        () => !signal?.aborted && setFailed(true),
      );
    },
    [id],
  );
  useEffect(() => {
    const c = new AbortController();
    load(c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    if (site) markReady('site');
  }, [site]);

  const mobile = site?.party.mobile?.replace(/\D/g, '').slice(-10);
  const remind =
    site && Number(site.due) > 0 && mobile
      ? `https://wa.me/91${mobile}?text=${encodeURIComponent(
          t('sales.site.remindMessage', {
            name: site.party.name,
            site: site.name,
            amount: rupees(site.due),
            shop: tenant?.name ?? '',
          }),
        )}`
      : null;

  return (
    <UbScreen
      testID="screen-site"
      kind="pushed"
      title={site?.name ?? t('sales.site.title')}
      back={{
        label: t('app.common.back'),
        onPress: nav.pop,
        testID: 'site-back',
      }}
      footer={
        site && canWrite ? (
          <View
            style={[
              styles.foot,
              styles.row,
              {
                backgroundColor: colours.surface,
                borderTopColor: colours.line,
              },
            ]}
          >
            {remind ? (
              <UbButton
                testID="site-remind"
                variant="outline"
                style={styles.grow}
                onPress={() => void Linking.openURL(remind)}
              >
                {t('sales.site.remind')}
              </UbButton>
            ) : null}
            {canBill ? (
              <UbButton
                testID="site-new-bill"
                style={styles.grow}
                onPress={() =>
                  nav.push({
                    name: 'newBill',
                    partyId: site.party.id,
                    partyName: site.party.name,
                    siteId: site.id,
                  })
                }
              >
                {t('sales.site.newBill')}
              </UbButton>
            ) : null}
          </View>
        ) : undefined
      }
    >
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={false}
            onRefresh={() => load()}
            tintColor={BRAND.teal}
            colors={[BRAND.teal]}
          />
        }
      >
        {!site && failed ? (
          <UbEmptyState
            testID="site-error"
            icon="wifi"
            tone="give"
            alert
            title={t('sales.site.error')}
            description=""
            action={
              <UbButton testID="site-retry" fullWidth onPress={() => load()}>
                {t('app.common.tryAgain')}
              </UbButton>
            }
          />
        ) : null}
        {!site && !failed ? (
          <UbSkeleton count={4} label={t('sales.site.loading')} />
        ) : null}
        {site ? (
          <>
            <UbText variant="body" tone="ink2">
              {t('sales.site.ofContractor', { name: site.party.name })}
            </UbText>
            <View style={[styles.card, { backgroundColor: colours.surface }]}>
              <View style={styles.row}>
                <UbText variant="caption" tone="muted" style={styles.grow}>
                  {t('sales.site.toCollectHere')}
                </UbText>
                {status(site)}
              </View>
              <UbText testID="site-due" variant="sectionHead">
                {rupees(site.due)}
              </UbText>
              <UbText variant="caption" tone="muted">
                {[
                  site.days_late > 0
                    ? t('sales.site.daysLate', { count: site.days_late })
                    : null,
                  site.credit_limit
                    ? t('sales.site.limit', {
                        amount: rupees(site.credit_limit),
                      })
                    : null,
                  t(
                    site.bills === 1
                      ? 'sales.site.oneBill'
                      : 'sales.site.billCount',
                    { count: site.bills },
                  ),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </UbText>
            </View>
            <UbText variant="sectionHead">{t('sales.site.billsHere')}</UbText>
            {!site.bill_rows.length ? (
              <UbText variant="body" tone="ink2">
                {t('sales.site.noBills')}
              </UbText>
            ) : (
              <View>
                {site.bill_rows.map((b, i) => (
                  <UbListRow
                    key={b.id}
                    testID="site-bill"
                    title={b.number}
                    sub={[
                      shortDate(b.date, today),
                      Number(b.due) > 0
                        ? t('sales.site.notPaid')
                        : t('sales.site.paid'),
                    ].join(' · ')}
                    amount={rupees(b.total)}
                    first={i === 0}
                    last={i === site.bill_rows.length - 1}
                    chevron
                    onPress={() => nav.push({ name: 'bill', id: b.id })}
                  />
                ))}
              </View>
            )}
          </>
        ) : null}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, padding: 16, gap: 4 },
  pad: { padding: 16, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1, minWidth: 0 },
  foot: { paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1 },
});
