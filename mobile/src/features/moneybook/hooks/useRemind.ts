import { useCallback, useState } from 'react';
import { Linking } from 'react-native';

import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { logReminder, reminderText } from '../api/moneybookService';
import type { Person } from '../types';

/**
 * Remind someone on WhatsApp, as the canvas promises ("Opens WhatsApp with
 * the message filled in. Nothing is sent without you pressing send."): the
 * server writes the message in the owner's language, WhatsApp opens on that
 * person with it, and the reminder is logged so the Reminders tab knows.
 * Nothing is sent by the app itself.
 */
export const useRemind = (onLogged?: () => void) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const locale = useAppSelector((state) => state.app.locale);
  const [busyId, setBusyId] = useState<string | null>(null);

  const remind = useCallback(
    async (person: Person) => {
      if (!person.mobile) {
        dispatch(snackbarShown({ message: t('moneybook.remind.noMobile', { name: person.name }) }));
        return;
      }
      setBusyId(person.id);
      try {
        const text = await reminderText(person.id, locale);
        const phone = `91${person.mobile.replace(/\D/g, '').slice(-10)}`;
        await Linking.openURL(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`);
        await logReminder({ personId: person.id, text });
        dispatch(snackbarShown({ message: t('moneybook.remind.opened') }));
        onLogged?.();
      } catch {
        dispatch(snackbarShown({ message: t('app.common.errorBody') }));
      } finally {
        setBusyId(null);
      }
    },
    [dispatch, locale, onLogged, t]
  );
  return { remind, busyId };
};
