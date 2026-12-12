import { UbActionSheet, UbListRow } from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch } from '../../../store/hooks';
import { placeChanged } from '../redux/businessesSlice';
import { AppsList } from './AppsList';

/**
 * The header's ▾ (owner, 8 Dec): a ▾ promises a quick pick in place, so it
 * opens a sheet over the screen. Since 12 Dec it is the Apps list — each app
 * with its places — because a list of businesses opened only one app per
 * business, and a shop that also runs a Library could never reach it.
 * "Your businesses" stays last for the full page (invitations, suspended).
 */
export function BusinessSwitchSheet({ open, onClose }: Readonly<{ open: boolean; onClose: () => void }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  return (
    <UbActionSheet open={open} onClose={onClose} title={t('nav.apps')} closeLabel={t('moneybook.common.close')}>
      {open ? <AppsList onDone={onClose} /> : null}
      <UbListRow
        testID="switch-all"
        icon="users"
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
