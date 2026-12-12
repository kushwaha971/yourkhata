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
import type { IconName } from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { markReady } from '../../../utils/perf';
import { selectAuth } from '../../auth/redux/authSlice';
import { toE164India } from '../../auth/redux/authThunks';
import { placeChanged } from '../../businesses/redux/businessesSlice';
import { getResumable } from '../api/setupService';
import { editBusiness, finishSetup, startBusiness } from '../redux/setupThunks';
import { GST_STATES } from '../view-model/gstStates';
import { isMobile, localDigits, OTHER_KINDS, SETUP_KINDS, SIGNUP_FEATURES, WHOLESALE_OF, stateName, stateOfGstin, STEP_COUNT, isGstin } from '../view-model/setupDisplay';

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
  // "Add library" / "Add ledger" from the Apps list: a place of that app, so
  // the shop's kind (step 1) is not asked and the words name the app.
  const addApp = useAppSelector((s) => (s.businesses.place?.screen === 'setup' ? s.businesses.place.app : undefined));
  const [step, setStep] = useState<Step>(addApp ? 2 : 1);
  const [kind, setKind] = useState('');
  // Step 1's follow-ups, as the website asks them: Wholesale → of what; Other → which kind, then its needs.
  const [ask, setAsk] = useState<null | 'wholesale' | 'other' | 'needs'>(null);
  const [wholesale, setWholesale] = useState(false);
  const [features, setFeatures] = useState<readonly string[]>([]);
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
        setKind(row.businessType || 'other');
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

  const leave = () => dispatch(placeChanged(addApp ? { screen: 'apps' } : { screen: 'hub' }));
  const back = () => {
    if (step === 1 && ask) return setAsk(ask === 'needs' ? 'other' : null);
    if (step === 1 || step === 4 || (addApp && step === 2)) leave();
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
    if (clean.length < 2) next.name = t(addApp ? `app.setup.${addApp}.nameRequired` : 'app.setup.nameRequired');
    if (!stateCode) next.state = t('app.setup.stateRequired');
    if (digits && !isMobile(digits)) next.phone = t('validation.mobile.format');
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    const featureMap = kind && OTHER_KINDS.some((k) => k.key === kind) ? Object.fromEntries(SIGNUP_FEATURES.map((f) => [f, features.includes(f)])) : undefined;
    const input = { name: clean, businessType: kind, sellsWholesale: wholesale, features: featureMap, stateCode, city: city.trim(), phone: digits ? toE164India(digits) : '' };
    const result = made
      ? await dispatch(editBusiness(input))
      : await dispatch(startBusiness({ ...input, app: addApp, locale: locale.startsWith('hi') ? 'hi' : 'en', key: key.current }));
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

  const kindRows = (rows: readonly { key: string; icon: IconName }[], label: (k: string) => string, hint: (k: string) => string | undefined, pick: (k: string) => void, id: string, rowId = id) => (
    <UbSection testID={id}>
      {rows.map((k, i) => (
        <UbListRow
          key={k.key}
          testID={`${rowId}-${k.key}`}
          title={label(k.key)}
          sub={hint(k.key)}
          icon={k.icon}
          first={i === 0}
          last={i === rows.length - 1}
          chevron
          onPress={() => pick(k.key)}
        />
      ))}
    </UbSection>
  );
  const tile = (k: string) => t(`onboarding.tile.${k}`);
  const tileHint = (k: string) => t(`onboarding.tile.${k}.hint`);

  if (step === 1 && ask === 'needs') {
    return (
      <UbScreen testID="screen-setup-needs" kind="form" back={backProp}>
        <UbFormBody
          footer={
            <UbButton testID="setup-needs-next" fullWidth onPress={() => setStep(2)}>
              {t('app.setup.next')}
            </UbButton>
          }
        >
          <UbFormTitle first title={t('onboarding.other.needsTitle')} sub={t('onboarding.other.needsBody')} />
          {SIGNUP_FEATURES.map((f) => (
            <UbToggleRow
              key={f}
              testID={`setup-need-${f}`}
              label={t(`onboarding.other.feature.${f}`)}
              hint={t(`onboarding.other.feature.${f}.hint`)}
              value={features.includes(f)}
              onChange={(on) => setFeatures((now) => (on ? [...now, f] : now.filter((x) => x !== f)))}
            />
          ))}
        </UbFormBody>
      </UbScreen>
    );
  }

  if (step === 1) {
    const title = ask === 'wholesale' ? t('onboarding.pick.wholesaleTitle') : ask === 'other' ? t('onboarding.other.kindTitle') : t('app.setup.kindTitle');
    const sub = ask === 'wholesale' ? t('onboarding.pick.wholesaleBody') : ask === 'other' ? t('onboarding.other.kindBody') : stepSub(1);
    return (
      <UbScreen testID={ask ? `screen-setup-${ask}` : 'screen-setup-kind'} kind="form" back={backProp}>
        <ScrollView overScrollMode="never" contentContainerStyle={styles.list}>
          <UbFormTitle first title={title} sub={sub} />
          {ask === 'wholesale'
            ? kindRows(WHOLESALE_OF, tile, tileHint, (k) => {
                setKind(k);
                setWholesale(true);
                setFeatures([]);
                setStep(2);
              }, 'setup-wholesale')
            : ask === 'other'
              ? kindRows(OTHER_KINDS, (k) => t(`onboarding.other.kind.${k}`), (k) => t(`onboarding.other.kind.${k}.hint`), (k) => {
                  setKind(k);
                  setWholesale(false);
                  setFeatures(OTHER_KINDS.find((o) => o.key === k)?.features ?? []);
                  setAsk('needs');
                }, 'setup-other')
              : kindRows(SETUP_KINDS, tile, tileHint, (k) => {
                  if (k === 'wholesale' || k === 'other') return setAsk(k);
                  setKind(k);
                  setWholesale(false);
                  setFeatures([]);
                  setStep(2);
                }, 'setup-kinds', 'setup-kind')}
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
          <UbFormTitle first title={t(addApp ? `app.setup.${addApp}.title` : 'app.setup.shopTitle')} sub={stepSub(2)} />
          {errors.form ? <UbStatusBanner testID="setup-error" tone="give" description={errors.form} /> : null}
          <UbField
            testID="setup-name"
            label={t(addApp ? `app.setup.${addApp}.name` : 'app.setup.shopName')}
            placeholder={t(addApp ? `app.setup.${addApp}.namePh` : 'app.setup.shopNamePh')}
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
          description={t(addApp ? `app.setup.${addApp}.readyBody` : 'app.setup.readyBody')}
          action={
            <UbButton testID="setup-open" fullWidth onPress={() => dispatch(placeChanged({ screen: addApp ?? 'business' }))}>
              {addApp ? t('tenant.apps.openNow') : t('app.setup.firstBill')}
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
