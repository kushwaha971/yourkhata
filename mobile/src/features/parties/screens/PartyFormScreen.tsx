import { useEffect, useRef, useState } from 'react';
import { ContactPickButton } from '../../../components/ContactPickButton';

import {
  UbButton,
  UbField,
  UbFormBody,
  UbFormTitle,
  UbPillTabs,
  UbScreen,
  UbSkeleton,
  UbText,
  UbToggleRow,
} from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { useBusinessNav } from '../../business/navigation';
import { todayIst } from '../../../utils/dates';
import { newKey } from '../../sales/api/salesService';
import { getPartyForm, type PartyFormValues } from '../api/partyService';
import { savePartyForm } from '../redux/partiesSlice';

const MONEY = /^\d{0,10}(\.\d{0,2})?$/;
const EMPTY: PartyFormValues = {
  name: '',
  mobile: '',
  isCustomer: true,
  isSupplier: false,
  openingAmount: '',
  openingDirection: 'debit',
  openingAsOf: '',
  creditLimit: '',
  creditDays: '',
  gstin: '',
  line1: '',
  city: '',
  pincode: '',
  email: '',
  notes: '',
};
/** 1 April of the Indian financial year that holds `day`. */
const yearStart = (day: string): string => {
  const y = Number(day.slice(0, 4));
  return `${Number(day.slice(5, 7)) >= 4 ? y : y - 1}-04-01`;
};
type Errors = Partial<Record<keyof PartyFormValues | 'type', string>>;

/**
 * Add party / Edit party, the web's `PartyFormDrawer` on a phone: the same
 * fields in the same sections (name, mobile, I sell to them / I buy from
 * them; Opening balance on create; Credit; GST and address; More details),
 * the same messages, the same body — POST with an idempotency key, PATCH
 * without one, and the opening balance never on an edit.
 */
export function PartyFormScreen({
  id,
  isSupplier,
}: Readonly<{ id?: string; isSupplier?: boolean }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const nav = useBusinessNav();
  const [v, setV] = useState<PartyFormValues | null>(
    id
      ? null
      : {
          ...EMPTY,
          openingAsOf: todayIst(),
          isCustomer: !isSupplier,
          isSupplier: !!isSupplier,
        },
  );
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const key = useRef(newKey());

  useEffect(() => {
    if (!id) return;
    getPartyForm(id)
      .then(setV)
      .catch(() =>
        dispatch(snackbarShown({ message: t('app.common.errorBody') })),
      );
  }, [id, dispatch, t]);

  const set = <K extends keyof PartyFormValues>(
    k: K,
    value: PartyFormValues[K],
  ) => {
    setV(s => (s ? { ...s, [k]: value } : s));
    setErrors(e => ({ ...e, [k]: undefined, type: undefined }));
  };

  const save = async (): Promise<void> => {
    if (!v) return;
    const next: Errors = {};
    const digits = v.mobile.replace(/\D/g, '');
    if (!v.name.trim()) next.name = t('parties.form.name.required');
    if (!v.isCustomer && !v.isSupplier)
      next.type = t('parties.form.type.required');
    if (digits && !/^[6-9]\d{9}$/.test(digits))
      next.mobile = t('validation.mobile.format');
    if (
      v.creditDays &&
      (Number(v.creditDays) < 0 || Number(v.creditDays) > 365)
    )
      next.creditDays = t('parties.form.creditDays.range');
    if (v.notes.length > 500) next.notes = t('parties.form.notes.max');
    if (Object.keys(next).length) return setErrors(next);
    setSaving(true);
    const result = await dispatch(
      savePartyForm({ id: id ?? null, values: v, key: key.current }),
    );
    setSaving(false);
    if (savePartyForm.fulfilled.match(result)) {
      dispatch(
        snackbarShown({
          message: t('parties.form.saved', { name: result.payload.name }),
        }),
      );
      if (id) nav.pop();
      else nav.replace({ name: 'party', id: result.payload.id });
      return;
    }
    if (result.payload?.code === 'duplicate_mobile')
      return setErrors({ mobile: t('parties.form.duplicate.body') });
    const f = result.payload?.details as Record<string, string[]> | undefined;
    setErrors({
      name:
        f?.name?.[0] ??
        (f
          ? undefined
          : result.payload?.status === 0
          ? t('common.network.offline')
          : result.payload?.message ?? t('parties.form.error.title')),
      mobile: f?.mobile?.[0],
      gstin: f?.gstin?.[0],
      email: f?.email?.[0],
      creditLimit: f?.credit_limit?.[0],
      creditDays: f?.credit_days?.[0],
      openingAmount: f?.opening_balance_amount?.[0],
      pincode: (f?.['billing_address.pincode'] ?? f?.billing_address)?.[0],
    });
  };

  const head = (title: string, hint?: string) => (
    <>
      <UbText variant="sectionHead">{title}</UbText>
      {hint ? (
        <UbText variant="caption" tone="muted">
          {hint}
        </UbText>
      ) : null}
    </>
  );

  return (
    <UbScreen
      testID="screen-party-form"
      kind="form"
      back={{
        label: t('moneybook.common.close'),
        onPress: nav.pop,
        close: true,
        testID: 'party-form-close',
      }}
    >
      {!v ? (
        <UbSkeleton count={5} label={t('app.common.loading')} />
      ) : (
        <UbFormBody
          footer={
            <UbButton
              testID="party-form-save"
              fullWidth
              busy={saving}
              onPress={() => void save()}
            >
              {t(
                saving
                  ? 'parties.form.submitting'
                  : id
                  ? 'parties.form.submit.edit'
                  : 'parties.form.submit.create',
              )}
            </UbButton>
          }
        >
          <UbFormTitle
            title={t(
              id ? 'parties.form.title.edit' : 'parties.form.title.create',
            )}
            sub={id ? undefined : t('parties.form.subtitle')}
          />
          {!id ? (
            <ContactPickButton
              testID="party-form-contacts"
              onPick={c => {
                if (c.name) set('name', c.name);
                set('mobile', c.mobile);
              }}
            />
          ) : null}
          <UbField
            testID="party-form-name"
            label={t('parties.form.name.label')}
            placeholder={t('parties.form.name.placeholder')}
            value={v.name}
            onChangeText={x => set('name', x)}
            error={errors.name}
            autoCapitalize="words"
            maxLength={120}
          />
          <UbField
            testID="party-form-mobile"
            label={t('parties.form.mobile.label')}
            hint={t('parties.form.mobile.hint')}
            placeholder={t('parties.form.mobile.placeholder')}
            prefix="+91"
            value={v.mobile}
            onChangeText={x => set('mobile', x)}
            error={errors.mobile}
            keyboardType="phone-pad"
            maxLength={12}
          />
          <UbToggleRow
            testID="party-form-customer"
            label={t('parties.form.isCustomer')}
            value={v.isCustomer}
            onChange={x => set('isCustomer', x)}
          />
          <UbToggleRow
            testID="party-form-supplier"
            label={t('parties.form.isSupplier')}
            value={v.isSupplier}
            onChange={x => set('isSupplier', x)}
          />
          {errors.type ? (
            <UbText
              testID="party-form-type-error"
              variant="caption"
              tone="give"
            >
              {errors.type}
            </UbText>
          ) : null}
          {!id ? (
            <>
              {head(
                t('parties.form.section.opening'),
                t('parties.form.section.opening.hint'),
              )}
              <UbPillTabs<'debit' | 'credit'>
                testID="party-form-direction"
                tabs={[
                  { value: 'debit', label: t('parties.form.opening.debit') },
                  { value: 'credit', label: t('parties.form.opening.credit') },
                ]}
                value={v.openingDirection}
                onChange={x => set('openingDirection', x)}
              />
              <UbField
                testID="party-form-opening"
                label={t('parties.form.opening.amount')}
                hint={
                  v.openingAmount
                    ? t('parties.form.opening.postedOnSave')
                    : undefined
                }
                placeholder={t('parties.form.opening.amount.placeholder')}
                prefix="₹"
                value={v.openingAmount}
                onChangeText={x => MONEY.test(x) && set('openingAmount', x)}
                error={errors.openingAmount}
                keyboardType="decimal-pad"
              />
              {v.openingAmount ? (
                <UbPillTabs<string>
                  testID="party-form-asof"
                  tabs={[
                    {
                      value: todayIst(),
                      label: t('parties.form.opening.today'),
                    },
                    {
                      value: yearStart(todayIst()),
                      label: t('parties.form.opening.fyStart'),
                    },
                  ]}
                  value={v.openingAsOf}
                  onChange={x => set('openingAsOf', x)}
                />
              ) : null}
            </>
          ) : null}
          {head(t('parties.form.section.credit'))}
          <UbField
            testID="party-form-limit"
            label={t('parties.form.creditLimit.label')}
            placeholder={t('parties.form.creditLimit.placeholder')}
            prefix="₹"
            value={v.creditLimit}
            onChangeText={x => MONEY.test(x) && set('creditLimit', x)}
            error={errors.creditLimit}
            keyboardType="decimal-pad"
          />
          <UbField
            testID="party-form-days"
            label={t('parties.form.creditDays.label')}
            hint={t('parties.form.creditDays.hint')}
            placeholder={t('parties.form.creditDays.placeholder')}
            value={v.creditDays}
            onChangeText={x => /^\d{0,3}$/.test(x) && set('creditDays', x)}
            error={errors.creditDays}
            keyboardType="number-pad"
          />
          {head(t('parties.form.section.gst'))}
          <UbField
            testID="party-form-gstin"
            label={t('parties.form.gstin.label')}
            placeholder={t('parties.form.gstin.placeholder')}
            value={v.gstin}
            onChangeText={x => set('gstin', x)}
            error={errors.gstin}
            autoCapitalize="characters"
            maxLength={15}
          />
          <UbField
            testID="party-form-line1"
            label={t('parties.form.address.line1')}
            placeholder={t('parties.form.address.line1.placeholder')}
            value={v.line1}
            onChangeText={x => set('line1', x)}
          />
          <UbField
            testID="party-form-city"
            label={t('parties.form.address.city')}
            placeholder={t('parties.form.address.city.placeholder')}
            value={v.city}
            onChangeText={x => set('city', x)}
          />
          <UbField
            testID="party-form-pincode"
            label={t('parties.form.address.pincode')}
            placeholder={t('parties.form.address.pincode.placeholder')}
            value={v.pincode}
            onChangeText={x => /^\d{0,6}$/.test(x) && set('pincode', x)}
            error={errors.pincode}
            keyboardType="number-pad"
          />
          {head(t('parties.form.section.other'))}
          <UbField
            testID="party-form-email"
            label={t('parties.form.email.label')}
            placeholder={t('parties.form.email.placeholder')}
            value={v.email}
            onChangeText={x => set('email', x)}
            error={errors.email}
            keyboardType="email-address"
            autoCapitalize="none"
          />
          <UbField
            testID="party-form-notes"
            label={t('parties.form.notes.label')}
            placeholder={t('parties.form.notes.placeholder')}
            value={v.notes}
            onChangeText={x => set('notes', x)}
            error={errors.notes}
            multiline
            maxLength={500}
          />
        </UbFormBody>
      )}
    </UbScreen>
  );
}
