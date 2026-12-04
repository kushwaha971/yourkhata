import { useCallback, useEffect, useMemo } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import {
  UbBadge,
  UbButton,
  UbEmptyState,
  UbFab,
  UbListRow,
  UbScreen,
  UbSection,
  UbSkeleton,
  UbTiles,
  type UbTile,
} from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { BRAND } from '../../../theme';
import { longDay, timeOfDay, todayIst } from '../../../utils/dates';
import { rupees } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { selectAuth } from '../../auth/redux/authSlice';
import { placeChanged } from '../../businesses/redux/businessesSlice';
import { BusinessTabs } from '../components/BusinessTabs';
import { useBusinessNav } from '../navigation';
import { fetchHome, selectBusiness } from '../redux/businessSlice';
import { doneCount, needsRows, setupRows, type HomeRow } from '../view-model/homeDisplay';

/**
 * Business · Home, as the canvas draws it (Home, More, states: screens 1, 2,
 * 5, 6): the shop's name and today's date with Switch, then the two tiles
 * that answer "how much came in today" and "who owes me", then "Needs you
 * today", then the last bills. A first day shows the setup checklist instead.
 *
 * The figures are the server's `/reports/dashboard`, the web's one read for
 * its own Home. A tile the server left out (this person's role may not read
 * it) is left out here too, never drawn as ₹0.
 */
export function HomeScreen(): React.JSX.Element {
  const { t, locale } = useTranslation();
  const dispatch = useAppDispatch();
  const nav = useBusinessNav();
  const { session } = useAppSelector(selectAuth);
  const { home, homeStatus, homeError } = useAppSelector(selectBusiness);
  const today = useMemo(() => todayIst(), []);
  const name = session?.tenants.find((x) => x.id === session.activeTenantId)?.name ?? t('app.name.shop');

  const load = useCallback((refresh = false) => dispatch(fetchHome({ refresh })), [dispatch]);
  useEffect(() => {
    const request = load();
    return () => request.abort();
  }, [load]);
  useEffect(() => {
    if (home) markReady('business-home');
  }, [home]);

  const open = (row: HomeRow) => nav.push({ name: 'web', path: row.path, part: row.title });

  const tiles = useMemo<UbTile[]>(() => {
    if (!home) return [];
    const out: UbTile[] = [];
    const { todaySales, toCollect } = home.tiles;
    if (todaySales) out.push({ label: t('app.home.salesToday'), value: rupees(todaySales.amount), tone: 'teal', sub: t('app.home.bills', { count: todaySales.count }) });
    if (toCollect) out.push({ label: t('app.home.toCollect'), value: rupees(toCollect.amount), tone: 'get' });
    return out;
  }, [home, t]);

  const body = (() => {
    if (!home && homeStatus === 'failed') {
      const forbidden = homeError?.status === 403;
      return (
        <UbEmptyState
          testID={forbidden ? 'home-forbidden' : 'home-error'}
          icon={forbidden ? 'shield' : 'wifi'}
          tone={forbidden ? 'muted' : 'give'}
          alert={!forbidden}
          title={t(forbidden ? 'app.home.forbidden' : 'app.common.error')}
          description={t(forbidden ? 'app.home.forbiddenBody' : 'app.common.errorBody')}
          action={
            forbidden ? undefined : (
              <UbButton testID="home-retry" fullWidth onPress={() => void load()}>
                {t('app.common.tryAgain')}
              </UbButton>
            )
          }
        />
      );
    }
    if (!home) return <UbSkeleton count={5} label={t('app.common.loading')} />;
    const setup = setupRows(home, t);
    const needs = needsRows(home, t);
    const row = (r: HomeRow, i: number, list: readonly HomeRow[]) => (
      <UbListRow
        key={r.key}
        testID={`home-row-${r.key}`}
        title={r.title}
        sub={r.sub}
        icon={r.icon}
        first={i === 0}
        last={i === list.length - 1}
        trailing={r.badge ? <UbBadge label={r.badge} tone={r.badgeTone} /> : undefined}
        chevron={!r.badge && !r.done}
        onPress={r.done ? undefined : () => open(r)}
      />
    );
    return (
      <>
        {setup ? (
          <UbSection testID="home-setup" head={t('app.home.setup.head', { done: doneCount(setup), total: setup.length })}>
            {setup.map(row)}
          </UbSection>
        ) : needs.length ? (
          <UbSection testID="home-needs" head={t('app.home.needs')}>
            {needs.map(row)}
          </UbSection>
        ) : (
          <UbSection testID="home-calm" head={t('app.home.needs')}>
            <UbListRow title={t('app.home.calm')} sub={t('app.home.calmBody')} icon="check" first last />
          </UbSection>
        )}
        {home.bills.length ? (
          <UbSection testID="home-bills" head={t('app.home.lastBills')}>
            {home.bills.map((b, i) => (
              <UbListRow
                key={b.id}
                title={[b.number, b.party ?? t('app.home.walkIn')].filter(Boolean).join(' · ')}
                sub={timeOfDay(b.at)}
                amount={b.amount ? rupees(b.amount) : undefined}
                first={i === 0}
                last={i === home.bills.length - 1}
              />
            ))}
          </UbSection>
        ) : null}
        <View style={styles.fabRoom} />
      </>
    );
  })();

  return (
    <UbScreen
      testID="screen-business-home"
      title={name}
      sub={longDay(today, locale.startsWith('hi') ? 'hi' : 'en')}
      action={{ label: t('app.home.switch'), onPress: () => dispatch(placeChanged({ screen: 'hub' })), testID: 'home-switch' }}
      // The canvas draws the two tiles in the white header, under the title.
      header={tiles.length ? <UbTiles testID="home-tiles" tiles={tiles} /> : undefined}
      footer={<BusinessTabs />}
      overlay={
        home ? (
          <UbFab
            testID="home-new-bill"
            label={t('app.home.newBill')}
            aboveTabs
            onPress={() => nav.push({ name: 'web', path: '/sales/invoices/new', part: t('app.home.newBill') })}
          />
        ) : null
      }
    >
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={!!home && homeStatus === 'loading'} onRefresh={() => void load(true)} tintColor={BRAND.teal} colors={[BRAND.teal]} />}
      >
        {body}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  // The canvas's main: 12 down, 16 in, 12 between sections.
  list: { padding: 16, paddingTop: 12, gap: 12, flexGrow: 1 },
  fabRoom: { height: 72 },
});
