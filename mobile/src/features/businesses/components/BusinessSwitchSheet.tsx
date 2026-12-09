import { useRef, useState } from 'react';

import { UbActionSheet, UbIcon, UbListRow } from '../../../design-system';
import { BRAND } from '../../../theme';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { switchBusiness } from '../../auth/redux/authThunks';
import { placeChanged, selectBusinesses } from '../redux/businessesSlice';

/**
 * The header's ▾ (owner, 8 Dec): a ▾ promises a quick pick in place, so the
 * businesses open in a sheet over the screen — the open one ticked, one tap
 * to switch — with "Your businesses" last for the full page (apps, adding
 * a business). Jumping to a whole page from a ▾ broke that promise.
 */
export function BusinessSwitchSheet({ open, onClose }: Readonly<{ open: boolean; onClose: () => void }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const session = useAppSelector((s) => s.auth.session);
  const [busy, setBusy] = useState<string | null>(null);
  const switching = useRef(false);
  const tenants = session?.tenants ?? [];
  // The server's active business is only OPEN when its app is on screen: from the
  // Money Book (a person's own, not a business's) it is one more tap to open, not
  // a tick that closes the sheet and leaves the person where they were (emulator, 9 Dec).
  const { place } = useAppSelector(selectBusinesses);
  const openId = place?.screen === 'moneybook' || place?.screen === 'hub' ? null : session?.activeTenantId;

  const pick = async (id: string, name: string) => {
    if (id === openId) return onClose();
    if (switching.current) return;
    switching.current = true;
    setBusy(id);
    const result = await dispatch(switchBusiness({ tenantId: id })).finally(() => {
      switching.current = false;
      setBusy(null);
    });
    if (switchBusiness.rejected.match(result)) {
      dispatch(snackbarShown({ message: result.payload?.status === 0 ? t('app.hub.offline') : t('app.hub.switchFailed', { name }) }));
      return;
    }
    onClose();
  };
  const roleOf = (role: string): string => {
    const text = t(`app.role.${role}`);
    return text === `app.role.${role}` ? t('app.role.other') : text;
  };

  return (
    <UbActionSheet open={open} onClose={onClose} title={t('app.home.switchBusiness')} closeLabel={t('moneybook.common.close')}>
      {tenants.map((tenant, i) => {
        const current = tenant.id === openId;
        return (
          <UbListRow
            key={tenant.id}
            testID={current ? 'switch-current' : 'switch-business'}
            avatar={tenant.name}
            title={tenant.name}
            sub={busy === tenant.id ? t('app.common.loading') : roleOf(tenant.role)}
            trailing={current ? <UbIcon name="check" size={22} strokeWidth={2.6} color={BRAND.teal} /> : undefined}
            first={i === 0}
            last={i === tenants.length - 1}
            onPress={busy ? undefined : () => void pick(tenant.id, tenant.name)}
            accessibilityLabel={`${tenant.name}${current ? `, ${t('app.home.openNow')}` : ''}`}
          />
        );
      })}
      <UbListRow
        testID="switch-all"
        icon="apps"
        title={t('app.hub.title')}
        chevron
        first
        last
        onPress={() => {
          onClose();
          dispatch(placeChanged({ screen: 'hub' }));
        }}
      />
    </UbActionSheet>
  );
}
