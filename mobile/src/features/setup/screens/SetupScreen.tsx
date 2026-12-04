import { useEffect, useRef, useState } from 'react';
import { BackHandler, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import {
  UbActionSheet,
  UbButton,
  UbEmptyState,
  UbField,
  UbFormBody,
  UbFormTitle,
  UbListRow,
  UbScreen,
  UbSection,
  UbSelectField,
  UbSheetOption,
  UbStatusBanner,
  UbToggleRow,
} from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { markReady } from '../../../utils/perf';
import { selectAuth } from '../../auth/redux/authSlice';
import { toE164India } from '../../auth/redux/authThunks';
import { placeChanged } from '../../businesses/redux/businessesSlice';
import { getResumable } from '../api/setupService';
import { editBusiness, finishSetup, startBusiness } from '../redux/setupThunks';
import { GST_STATES } from '../view-model/gstStates';
import { isMobile, localDigits, SETUP_KINDS, stateName, stateOfGstin, STEP_COUNT, isGstin } from '../view-model/setupDisplay';

type Step = 1 | 2 | 3 | 4;
type Errors = Partial<Record<'name' | 'state' | 'phone' | 'gstin' | 'form', string>>;

const newKey = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/**
 * Setting up a business, as the canvas draws it (Sign in and setup, screens
 * 11–14): what you sell, your shop, GST, then "You are all set". The calls
 * are the web's wizard's: the business is MADE when step 2 is saved (so a
 * name exists before anything is written against it), each later step is a
 * PATCH, and the last one applies the kind's preset on the server.
 *
 * Step 2 also asks for the STATE, which the canvas does not draw: the server
 * needs it to make the business (it decides GST on every bill), and a shop
 * without GST has no GSTIN to read it from. With a GSTIN on step 3 the state
 * is taken from the number, as the canvas's hint says.
 *
 * The canvas's "Usual GST rate" is not here: the server has no such setting —
 * every bill picks its own rate, 0% too — and a field that saves nothing would
 * be a promise the app does not keep.
 */
export function SetupScreen(): React.JSX.Element {
  const { t, locale } = useTranslation();
  const dispatch = useAppDispatch();
  const { session } = useAppSelector(selectAuth);
  // The state sheet takes about half the screen: v2's 56 pt rows left a 420 pt list showing only six.
  const { height } = useWindowDimensions();
  const [step, setStep] = useState<Step>(1);
  const [kind, setKind] = useState('');
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [phone, setPhone] = useState(localDigits(session?.mobile));
  const [gst, setGst] = useState(false);
  const [gstin, setGstin] = useState('');
  const [made, setMade] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statesOpen, setStatesOpen] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  // One key per business attempt, reused on every retry of the same press (EC-7).
  const key = useRef(newKey());

  // An unfinished business is continued, never made twice (the server resumes it anyway).
  useEffect(() => {
    let live = true;
    getResumable()
      .then((row) => {
        if (!live || !row) return;
        setKind(SETUP_KINDS.some((k) => k.key === row.businessType) ? row.businessType : 'other');
        setName(row.name);
        setCity(row.city);
        setStateCode(row.stateCode);
        if (row.phone) setPhone(localDigits(row.phone));
        if (row.gstin) {
          setGst(true);
          setGstin(row.gstin);
        }
      })
      .catch(() => undefined);
    markReady('setup');
    return () => {
      live = false;
    };
  }, []);

  const leave = () => dispatch(placeChanged({ screen: 'hub' }));
  const back = () => {
    if (step === 1 || step === 4) leave();
    else setStep((step - 1) as Step);
  };
  const backRef = useRef(back);
  backRef.current = back;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      backRef.current();
      return true;
    });
    return () => sub.remove();
  }, []);

  const fieldErrors = (details: unknown): Errors => {
    const f = (details ?? {}) as Record<string, string[] | undefined>;
    return { name: f.name?.[0], state: f.state_code?.[0], phone: f.phone?.[0], gstin: f.gstin?.[0] };
  };

  const saveShop = async (): Promise<void> => {
    const clean = name.trim();
    const digits = phone.replace(/\D/g, '');
    const next: Errors = {};
    if (clean.length < 2) next.name = t('app.setup.nameRequired');
    if (!stateCode) next.state = t('app.setup.stateRequired');
    if (digits && !isMobile(digits)) next.phone = t('validation.mobile.format');
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    const input = { name: clean, businessType: kind, stateCode, city: city.trim(), phone: digits ? toE164India(digits) : '' };
    const result = made
      ? await dispatch(editBusiness(input))
      : await dispatch(startBusiness({ ...input, locale: locale.startsWith('hi') ? 'hi' : 'en', key: key.current }));
    setBusy(false);
    if (startBusiness.fulfilled.match(result) || editBusiness.fulfilled.match(result)) {
      setMade(true);
      setStep(3);
      return;
    }
    const payload = result.payload;
    const fields = fieldErrors(payload?.details);
    const any = fields.name || fields.state || fields.phone;
    setErrors(any ? fields : { form: payload?.status === 0 ? t('app.setup.offline') : payload?.message || t('app.common.errorBody') });
  };

  const finish = async (): Promise<void> => {
    const number = gstin.trim().toUpperCase();
    if (gst && !isGstin(number)) {
      setErrors({ gstin: t('app.setup.gstinFormat') });
      return;
    }
    setErrors({});
    setBusy(true);
    const result = await dispatch(
      finishSetup({ gst, gstin: number, stateCode: gst ? number.slice(0, 2) : stateCode, locale: locale.startsWith('hi') ? 'hi' : 'en' })
    );
    setBusy(false);
    if (finishSetup.fulfilled.match(result)) {
      setStep(4);
      return;
    }
    // GSTIN refusals are said in the app's own words, under the field, in the
    // person's language — the server's sentence is English and was drawn in
    // the banner on a Hindi screen, seen on the emulator.
    if (result.payload?.code === 'gstin_in_use') {
      setErrors({ gstin: t('app.setup.gstinInUse') });
      return;
    }
    const fields = fieldErrors(result.payload?.details);
    if (fields.gstin) {
      setErrors({ gstin: t('app.setup.gstinFormat') });
      return;
    }
    setErrors({ form: result.payload?.status === 0 ? t('app.setup.offline') : result.payload?.message || t('app.common.errorBody') });
  };

  const stepSub = (n: number) => t('app.setup.stepOf', { step: n, total: STEP_COUNT });
  const backProp = { label: t('app.common.back'), onPress: back, testID: 'setup-back' };

  if (step === 1) {
    return (
      <UbScreen testID="screen-setup-kind" kind="form" back={backProp}>
        <ScrollView overScrollMode="never" contentContainerStyle={styles.list}>
          <UbFormTitle first title={t('app.setup.kindTitle')} sub={stepSub(1)} />
          <UbSection testID="setup-kinds">
            {SETUP_KINDS.map((k, i) => (
              <UbListRow
                key={k.key}
                testID={`setup-kind-${k.key}`}
                title={t(`app.setup.kind.${k.key}`)}
                icon={k.icon}
                first={i === 0}
                last={i === SETUP_KINDS.length - 1}
                chevron
                onPress={() => {
                  setKind(k.key);
                  setStep(2);
                }}
              />
            ))}
          </UbSection>
        </ScrollView>
      </UbScreen>
    );
  }

  if (step === 2) {
    return (
      <UbScreen testID="screen-setup-shop" kind="form" back={backProp}>
        <UbFormBody
          footer={
            <UbButton testID="setup-next" fullWidth busy={busy} onPress={() => void saveShop()}>
              {t('app.setup.next')}
            </UbButton>
          }
        >
          <UbFormTitle first title={t('app.setup.shopTitle')} sub={stepSub(2)} />
          {errors.form ? <UbStatusBanner testID="setup-error" tone="give" description={errors.form} /> : null}
          <UbField
            testID="setup-name"
            label={t('app.setup.shopName')}
            placeholder={t('app.setup.shopNamePh')}
            value={name}
            onChangeText={setName}
            error={errors.name}
            autoCapitalize="words"
            maxLength={160}
          />
          <UbField
            testID="setup-city"
            label={t('app.setup.city')}
            value={city}
            onChangeText={setCity}
            autoCapitalize="words"
            maxLength={120}
          />
          <UbSelectField
            testID="setup-state"
            label={t('app.setup.state')}
            placeholder={t('app.setup.statePh')}
            value={stateName(stateCode, locale)}
            error={errors.state}
            onPress={() => setStatesOpen(true)}
          />
          <UbField
            testID="setup-phone"
            label={t('app.setup.phone')}
            prefix="+91"
            value={phone}
            onChangeText={setPhone}
            error={errors.phone}
            keyboardType="phone-pad"
            maxLength={12}
          />
        </UbFormBody>
        <UbActionSheet open={statesOpen} onClose={() => setStatesOpen(false)} title={t('app.setup.state')} closeLabel={t('moneybook.common.close')}>
          <ScrollView style={{ maxHeight: Math.round(height * 0.55) }}>
            {GST_STATES.map((s) => (
              <UbSheetOption
                key={s.code}
                testID={`setup-state-${s.code}`}
                label={locale.startsWith('hi') ? s.hi : s.en}
                selected={s.code === stateCode}
                onPress={() => {
                  setStateCode(s.code);
                  setStatesOpen(false);
                  setErrors((e) => ({ ...e, state: undefined }));
                }}
              />
            ))}
          </ScrollView>
        </UbActionSheet>
      </UbScreen>
    );
  }

  if (step === 3) {
    const found = stateOfGstin(gstin.trim().toUpperCase());
    return (
      <UbScreen testID="screen-setup-gst" kind="form" back={backProp}>
        <UbFormBody
          footer={
            <UbButton testID="setup-finish" fullWidth busy={busy} onPress={() => void finish()}>
              {t('app.setup.next')}
            </UbButton>
          }
        >
          <UbFormTitle first title={t('app.setup.gstTitle')} sub={`${stepSub(3)} · ${t('app.setup.changeLater')}`} />
          {errors.form ? <UbStatusBanner testID="setup-error" tone="give" description={errors.form} /> : null}
          <UbToggleRow testID="setup-gst" label={t('app.setup.haveGst')} value={gst} onChange={setGst} />
          {gst ? (
            <UbField
              testID="setup-gstin"
              label={t('app.setup.gstin')}
              value={gstin}
              onChangeText={(v) => {
                setGstin(v.toUpperCase());
                // A refusal is about the number that WAS there; typing a new one clears it.
                setErrors((e) => ({ ...e, gstin: undefined, form: undefined }));
              }}
              error={errors.gstin}
              hint={found ? t('app.setup.gstinState', { state: locale.startsWith('hi') ? found.hi : found.en }) : t('app.setup.gstinHint')}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={15}
            />
          ) : null}
        </UbFormBody>
      </UbScreen>
    );
  }

  return (
    <UbScreen testID="screen-setup-ready" kind="form">
      <View style={styles.pad}>
        <UbFormTitle first title={t('app.setup.readyTitle')} sub={stepSub(4)} />
        <UbEmptyState
          testID="setup-ready"
          icon="check"
          tone="get"
          title={t('app.setup.readyHead', { name: name.trim() })}
          description={t('app.setup.readyBody')}
          action={
            <UbButton testID="setup-open" fullWidth onPress={() => dispatch(placeChanged({ screen: 'business' }))}>
              {t('app.setup.firstBill')}
            </UbButton>
          }
        />
      </View>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 16, paddingBottom: 24, gap: 12 },
  pad: { flex: 1, paddingHorizontal: 16 },
});
