import { useState } from 'react';
import {
  UbButton,
  UbField,
  UbFormBody,
  UbFormTitle,
  UbScreen,
} from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { canPickContact, pickContact } from '../../../native/media';
import { useAppDispatch } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { useMoneyBookNav } from '../navigation';
import { createPerson, editPerson } from '../redux/moneybookThunks';
import type { Person } from '../types';

/**
 * Add person, as the canvas draws it (Money Book screen 5): a form screen
 * with a close arrow, Name, an optional mobile for reminders, and Save at the
 * bottom above the keyboard. Saving opens the new person's page, because the
 * next thing a merchant does is write the first entry.
 *
 * "Pick from phone contacts" fills Name and Mobile from Android's own picker
 * (no contacts permission). An opening balance is on the canvas and not here:
 * the server's people endpoint has no field for it.
 */
export function AddPersonScreen({
  initialName = '',
  edit,
}: Readonly<{ initialName?: string; /** Edit person (the website's ⋯ → Edit person): same form, prefilled, PATCH. */ edit?: Person }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const nav = useMoneyBookNav();
  const [name, setName] = useState(edit?.name ?? initialName);
  const [mobile, setMobile] = useState(edit?.mobile ? edit.mobile.replace(/\D/g, '').slice(-10) : '');
  const [errors, setErrors] = useState<{ name?: string; mobile?: string }>({});
  const [saving, setSaving] = useState(false);

  const save = async (): Promise<void> => {
    const clean = name.trim();
    const digits = mobile.replace(/\D/g, '');
    if (!clean) return setErrors({ name: t('app.add.nameRequired') });
    if (digits && !/^[6-9]\d{9}$/.test(digits))
      return setErrors({ mobile: t('validation.mobile.format') });
    setErrors({});
    setSaving(true);
    if (edit) {
      const done = await dispatch(editPerson({ id: edit.id, name: clean, mobile: digits }));
      setSaving(false);
      if (editPerson.fulfilled.match(done)) {
        nav.pop();
        return;
      }
      const f = done.payload?.details as Record<string, string[]> | undefined;
      setErrors({ name: f?.name?.[0] ?? (f?.mobile ? undefined : done.payload?.message ?? t('moneybook.person.saveError')), mobile: f?.mobile?.[0] });
      return;
    }
    const result = await dispatch(
      createPerson({ name: clean, mobile: digits }),
    );
    setSaving(false);
    if (createPerson.fulfilled.match(result)) {
      dispatch(
        snackbarShown({
          message: t('app.add.saved', { name: result.payload.name }),
        }),
      );
      nav.pop();
      nav.push({ name: 'person', id: result.payload.id });
      return;
    }
    const fields = result.payload?.details as
      | Record<string, string[]>
      | undefined;
    setErrors({
      name:
        fields?.name?.[0] ??
        (fields
          ? undefined
          : result.payload?.message ?? t('app.common.errorBody')),
      mobile: fields?.mobile?.[0],
    });
  };

  return (
    <UbScreen
      testID="screen-add-person"
      kind="form"
      back={{
        label: t('moneybook.common.close'),
        onPress: nav.pop,
        close: true,
        testID: 'add-close',
      }}
    >
      <UbFormBody
        footer={
          <UbButton
            testID="add-save"
            fullWidth
            busy={saving}
            onPress={() => void save()}
          >
            {t(edit ? 'moneybook.person.save' : 'app.add.save')}
          </UbButton>
        }
      >
        <UbFormTitle title={t(edit ? 'moneybook.person.editTitle' : 'app.add.title')} />
        {!edit && canPickContact() ? (
          <UbButton
            testID="add-from-contacts"
            variant="outline"
            fullWidth
            onPress={() => void pickContact().then((c) => {
              if (!c) return;
              if (c.name) setName(c.name);
              setMobile(c.mobile);
              setErrors({});
            })}
          >
            {t('app.add.fromContacts')}
          </UbButton>
        ) : null}
        <UbField
          testID="add-name"
          label={t('app.add.name')}
          value={name}
          onChangeText={setName}
          error={errors.name}
          // With contacts on offer the form opens without the keyboard: on a small phone the keyboard
          // scrolled the form to Name and put Pick from phone contacts out of sight above it.
          autoFocus={!!edit || !canPickContact()}
          autoCapitalize="words"
          maxLength={80}
          returnKeyType="next"
        />
        <UbField
          testID="add-mobile"
          label={t('app.add.mobile')}
          placeholder={t('app.add.mobilePh')}
          prefix="+91"
          value={mobile}
          onChangeText={setMobile}
          error={errors.mobile}
          keyboardType="phone-pad"
          maxLength={12}
          returnKeyType="done"
          onSubmitEditing={() => void save()}
        />
      </UbFormBody>
    </UbScreen>
  );
}
