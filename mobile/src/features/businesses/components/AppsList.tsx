import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { UbIcon, UbListRow, UbSection, UbText, type IconName } from '../../../design-system';
import { BRAND } from '../../../theme';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { switchBusiness } from '../../auth/redux/authThunks';
import { fetchBusinessApps, placeChanged, selectBusinesses } from '../redux/businessesSlice';
import { BUSINESS_APPS, canAddApps, PHONE_PLACE, placesByApp, type AppPlace, type BusinessApp } from '../view-model/businessDisplay';

const ICON: Record<BusinessApp | 'khata', IconName> = { shop: 'home', library: 'book', lending: 'loan', khata: 'cash' };

/**
 * The Apps list (owner, 12 Dec 2026), the website's Apps page on the phone:
 * Business, Library and Ledger, each with the places that run it, then the
 * person's own Money book. One tap opens that app in that place — switching
 * business first only when it is not the open one — so a business that runs
 * the Shop AND a Library can reach both, which the phone could not before.
 * An owner sees "Add library" / "Add ledger" under an app they have no place
 * in; staff see the web's note that the owner adds apps.
 *
 * Shown in the header ▾ sheet and on the Apps page from More.
 */
export function AppsList({ onDone }: Readonly<{ onDone?: () => void }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const session = useAppSelector((s) => s.auth.session);
  const { place, apps, appsStatus } = useAppSelector(selectBusinesses);
  const [busy, setBusy] = useState<string | null>(null);
  const opening = useRef(false);
  const tenants = session?.tenants ?? [];
  const byApp = placesByApp(tenants, apps);
  const owner = canAddApps(tenants);

  useEffect(() => {
    if (appsStatus === 'idle') void dispatch(fetchBusinessApps());
  }, [appsStatus, dispatch]);

  const isOpen = (p: AppPlace): boolean => p.tenant.id === session?.activeTenantId && place?.screen === PHONE_PLACE[p.app];

  const open = async (p: AppPlace): Promise<void> => {
    if (isOpen(p)) return onDone?.();
    if (opening.current) return;
    // The open business already runs it: no switch, just the other app.
    if (p.tenant.id === session?.activeTenantId) {
      dispatch(placeChanged({ screen: PHONE_PLACE[p.app] }));
      return onDone?.();
    }
    opening.current = true;
    setBusy(`${p.tenant.id}:${p.app}`);
    const result = await dispatch(switchBusiness({ tenantId: p.tenant.id, app: p.app })).finally(() => {
      opening.current = false;
      setBusy(null);
    });
    if (switchBusiness.rejected.match(result)) {
      dispatch(snackbarShown({ message: result.payload?.status === 0 ? t('app.hub.offline') : t('tenant.apps.openError') }));
      return;
    }
    onDone?.();
  };

  const add = (app: BusinessApp): void => {
    dispatch(placeChanged(app === 'shop' ? { screen: 'setup' } : { screen: 'setup', app }));
    onDone?.();
  };

  const roleOf = (role: string): string => {
    const text = t(`app.role.${role}`);
    return text === `app.role.${role}` ? t('app.role.other') : text;
  };

  return (
    <View testID="apps-list" style={styles.list}>
      {BUSINESS_APPS.map((app) => {
        const places = byApp[app];
        if (!places.length && (!owner || app === 'shop')) return null;
        return (
          <UbSection key={app} testID={`apps-${app}`} head={`${t(`app.name.${app}`)} · ${t(`tenant.apps.about.${app}`)}`}>
            <View>
              {places.map((p, i) => {
                const current = isOpen(p);
                const star = session?.tenants.find((x) => x.id === p.tenant.id)?.primaryApp === p.app;
                return (
                  <UbListRow
                    key={p.tenant.id}
                    testID={current ? `apps-current-${app}` : `apps-place-${app}`}
                    icon={ICON[app]}
                    tone="teal"
                    title={p.tenant.name}
                    sub={busy === `${p.tenant.id}:${app}` ? t('app.common.loading') : `${roleOf(p.tenant.role)}${star ? ' · ★' : ''}`}
                    trailing={current ? <UbIcon name="check" size={22} strokeWidth={2.6} color={BRAND.teal} /> : undefined}
                    chevron={!current}
                    first={i === 0}
                    last={i === places.length - 1}
                    onPress={busy ? undefined : () => void open(p)}
                    accessibilityLabel={`${t(`app.name.${app}`)}, ${p.tenant.name}${current ? `, ${t('tenant.apps.openNow')}` : ''}`}
                  />
                );
              })}
              {!places.length ? (
                <UbListRow
                  testID={`apps-add-${app}`}
                  icon="plus"
                  title={t(`tenant.apps.add.${app}`)}
                  sub={t('tenant.apps.notAdded')}
                  chevron
                  first
                  last
                  onPress={() => add(app)}
                />
              ) : null}
            </View>
          </UbSection>
        );
      })}
      <UbSection testID="apps-khata" head={t('tenant.apps.personal.title')}>
        <View>
          <UbListRow
            testID="apps-moneybook"
            icon={ICON.khata}
            tone="teal"
            title={t('app.name.khata')}
            sub={t('tenant.apps.about.khata')}
            trailing={place?.screen === 'moneybook' ? <UbIcon name="check" size={22} strokeWidth={2.6} color={BRAND.teal} /> : undefined}
            chevron={place?.screen !== 'moneybook'}
            first
            last
            onPress={() => {
              dispatch(placeChanged({ screen: 'moneybook' }));
              onDone?.();
            }}
          />
        </View>
      </UbSection>
      {!owner ? (
        <UbText testID="apps-not-owner" variant="caption" tone="muted">
          {t('tenant.apps.notOwner')}
        </UbText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ list: { gap: 16 } });
