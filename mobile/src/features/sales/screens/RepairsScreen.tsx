import { useCallback, useEffect, useRef, useState } from 'react';
import type { TextInputRef } from '../../../design-system/UbField';
import {
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { ContactPickButton } from '../../../components/ContactPickButton';

import {
  UbActionSheet,
  UbBadge,
  UbButton,
  UbChips,
  UbEmptyState,
  UbField,
  UbListRow,
  UbPillTabs,
  UbScreen,
  UbSearchInput,
  UbSelectField,
  UbSheetOption,
  UbSkeleton,
  UbText,
} from '../../../design-system';
import { usePermissions } from '../../../hooks/usePermissions';
import { toApiError } from '../../../api/client';
import { UbIcon } from '../../../design-system/UbIcon';
import { useScanButton } from '../../../hooks/useScanButton';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND, useColours, type Tone } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { rupees } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import { searchParties } from '../../parties/api/partyService';
import type { PartyRow } from '../../parties/types';
import {
  ADVANCE_MODES,
  CAME_WITH,
  createRepair,
  listRepairs,
  moveRepair,
  REPAIR_FIELD,
  type CameWith,
  type RepairJob,
  type RepairList,
  type RepairListStage,
  type RepairStage,
  type RepairValues,
} from '../api/repairService';
import { newKey } from '../api/salesService';

const STAGES: readonly RepairListStage[] = [
  'open',
  'waiting',
  'ready',
  'delivered',
];
const LIVE: readonly RepairStage[] = ['open', 'waiting', 'ready'];
const TONE: Record<RepairStage, Tone> = {
  open: 'info',
  waiting: 'warn',
  ready: 'get',
  delivered: 'muted',
  cancelled: 'muted',
};
const MONEY = /^\d{0,9}(\.\d{0,2})?$/;
const addDays = (iso: string, n: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000)
    .toISOString()
    .slice(0, 10);
const mobileOf = (j: RepairJob) =>
  (j.party?.mobile ?? j.walkInMobile)?.replace(/\D/g, '').slice(-10) || null;
type Sheet =
  | { kind: 'job'; job: RepairJob; slip?: boolean }
  | { kind: 'new' }
  | { kind: 'party' }
  | null;

/**
 * Repairs, dev's `/sales/repairs` for a business with the `serials` feature:
 * phones left for repair by stage — In repair, Waiting for part, Ready,
 * Delivered — with counts, the late ones marked. A job card takes the phone,
 * IMEI, fault, what came with it, estimate, ready-by date, an advance (from a
 * saved customer) and the lock note; Save and send slip opens WhatsApp with
 * the slip. A job moves by stage, tells the customer it is ready, makes its
 * bill (which takes the advance off) or is cancelled, keeping the advance.
 */
export function RepairsScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useBusinessNav();
  const canBill = usePermissions().can('sales.invoice.write');
  const today = todayIst();
  const tenant = useAppSelector(s =>
    s.auth.session?.tenants.find(x => x.id === s.auth.session?.activeTenantId),
  );
  const canWrite = tenant?.role !== 'accountant';
  const [stage, setStage] = useState<RepairListStage>('open');
  const [q, setQ] = useState('');
  const [list, setList] = useState<RepairList | null>(null);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [sheet, setSheet] = useState<Sheet>(null);
  const blank = (): RepairValues => ({
    partyId: '',
    walkInMobile: '',
    phoneModel: '',
    imei: '',
    fault: '',
    cameWith: ['phone'],
    estimate: '',
    readyBy: addDays(today, 2),
    advance: '',
    advanceMode: 'cash',
    lockNote: '',
  });
  const [v, setV] = useState<RepairValues>(blank);
  const [partyName, setPartyName] = useState('');
  const [errors, setErrors] = useState<
    Partial<Record<keyof RepairValues, string>>
  >({});
  const [find, setFind] = useState('');
  const [parties, setParties] = useState<PartyRow[]>([]);
  const [busy, setBusy] = useState(false);
  const key = useRef(newKey());
  // The keyboard's ✓ moves to the next field, so a busy counter never has to find it (Price lists does the same).
  const refs = {
    phone: useRef<TextInputRef>(null),
    imei: useRef<TextInputRef>(null),
    fault: useRef<TextInputRef>(null),
    estimate: useRef<TextInputRef>(null),
  };
  const next = (r: { current: TextInputRef | null }) => ({
    returnKeyType: 'next' as const,
    blurOnSubmit: false,
    onSubmitEditing: () => r.current?.focus(),
  });
  const reload = useCallback(() => setNonce(n => n + 1), []);

  useEffect(() => {
    const c = new AbortController();
    const timer = setTimeout(
      () =>
        listRepairs({ q: q.trim(), stage }, c.signal).then(
          d => {
            setList(d);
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
  }, [q, stage, nonce]);
  useEffect(() => {
    if (list) markReady('repairs');
  }, [list]);
  useEffect(() => {
    if (sheet?.kind !== 'party') return;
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

  const say = (message: string) => dispatch(snackbarShown({ message }));
  const fail = (thrown: unknown) => {
    const e = toApiError(thrown);
    say(
      e.status === 0
        ? t('common.network.offline')
        : e.message || t('app.common.errorBody'),
    );
  };
  const who = (j: RepairJob) =>
    j.party?.name ?? t('sales.repair.walkIn', { mobile: j.walkInMobile ?? '' });
  const slipLink = (j: RepairJob) => {
    const m = mobileOf(j);
    return m
      ? `https://wa.me/91${m}?text=${encodeURIComponent(
          t('sales.repair.slipMessage', {
            number: j.number,
            phone: j.phoneModel,
            fault: j.fault,
            date: shortDate(j.readyBy, today),
            estimate: rupees(j.estimate),
            advance: rupees(j.advance),
            shop: tenant?.name ?? '',
          }),
        )}`
      : null;
  };
  const readyLink = (j: RepairJob) => {
    const m = mobileOf(j);
    return m
      ? `https://wa.me/91${m}?text=${encodeURIComponent(
          t('sales.repair.readyMessage', {
            phone: j.phoneModel,
            number: j.number,
          }),
        )}`
      : null;
  };
  const move = async (j: RepairJob, status: RepairStage) => {
    setSheet(null);
    try {
      await moveRepair(j.id, status);
      say(t(`sales.repair.moved.${status}`, { number: j.number }));
    } catch (thrown) {
      fail(thrown);
    } finally {
      reload();
    }
  };
  const save = async (sendSlip: boolean) => {
    const next: Partial<Record<keyof RepairValues, string>> = {};
    if (!v.phoneModel.trim()) next.phoneModel = t('sales.repair.phone');
    if (!v.fault.trim()) next.fault = t('sales.repair.fault');
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      const job = await createRepair(v, key.current);
      key.current = newKey();
      reload();
      if (sendSlip) setSheet({ kind: 'job', job, slip: true });
      else {
        setSheet(null);
        say(t('sales.repair.saved', { number: job.number }));
      }
    } catch (thrown) {
      const e = toApiError(thrown);
      const f = (e.details ?? {}) as Record<string, string[]>;
      const mapped: Partial<Record<keyof RepairValues, string>> = {};
      for (const [server, local] of Object.entries(REPAIR_FIELD))
        if (f[server]?.[0]) mapped[local] = f[server][0];
      if (Object.keys(mapped).length) setErrors(mapped);
      else fail(thrown);
    } finally {
      setBusy(false);
    }
  };
  const scanImei = useScanButton(c => {
    const digits = c.replace(/\D/g, '').slice(0, 15);
    if (digits) set('imei', digits);
  }, 'repair-imei-scan');
  const set = <K extends keyof RepairValues>(k: K, x: RepairValues[K]) => {
    setV(o => ({ ...o, [k]: x }));
    setErrors(e => ({ ...e, [k]: undefined }));
  };
  const badge = (j: RepairJob) =>
    j.status === 'open' && j.daysLate > 0 ? (
      <UbBadge
        tone="give"
        label={t('sales.repair.late', { count: j.daysLate })}
      />
    ) : (
      <UbBadge
        tone={TONE[j.status]}
        label={t(`sales.repair.stage.${j.status}`)}
      />
    );
  const rows = list?.rows ?? [];

  const body = (() => {
    if (!list && failed)
      return (
        <UbEmptyState
          testID="repairs-error"
          icon="wifi"
          tone="give"
          alert
          title={t('sales.repair.error')}
          description=""
          action={
            <UbButton testID="repairs-retry" fullWidth onPress={reload}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!list)
      return <UbSkeleton count={4} label={t('sales.repair.loading')} />;
    if (!rows.length)
      return q.trim() ? (
        <UbEmptyState
          testID="repairs-no-match"
          icon="search"
          title={t('sales.repair.noMatch')}
          description=""
        />
      ) : (
        <UbEmptyState
          testID="repairs-empty"
          icon="wrench"
          title={t('sales.repair.empty.title')}
          description={t('sales.repair.empty.body')}
        />
      );
    return (
      <View>
        {rows.map((j, i) => (
          <UbListRow
            key={j.id}
            testID="repair-row"
            title={`${j.number} · ${j.phoneModel}`}
            sub={[
              who(j),
              j.fault,
              t('sales.repair.readyOn', { date: shortDate(j.readyBy, today) }),
              rupees(j.estimate),
            ].join(' · ')}
            trailing={badge(j)}
            first={i === 0}
            last={i === rows.length - 1}
            chevron
            onPress={() => setSheet({ kind: 'job', job: j })}
          />
        ))}
      </View>
    );
  })();

  const sheetBody = (() => {
    if (!sheet) return null;
    if (sheet.kind === 'job') {
      const j = sheet.job;
      const slip = slipLink(j);
      const ready = readyLink(j);
      return (
        <View style={styles.pad} testID="repair-actions">
          <UbText variant="body" tone="ink2">
            {t('sales.repair.summary', {
              who: who(j),
              fault: j.fault,
              estimate: rupees(j.estimate),
              advance: rupees(j.advance),
            })}
          </UbText>
          {slip ? (
            <UbButton
              testID="repair-send-slip"
              variant={sheet.slip ? 'primary' : 'outline'}
              fullWidth
              onPress={() => void Linking.openURL(slip)}
            >
              {t('sales.repair.sendSlip')}
            </UbButton>
          ) : null}
          {sheet.slip && !slip ? (
            <UbText testID="repair-no-mobile" variant="body" tone="ink2">
              {t('sales.repair.noMobileForSlip')}
            </UbText>
          ) : null}
          {canWrite && LIVE.includes(j.status) ? (
            <>
              <UbButton
                testID="repair-bill"
                fullWidth
                onPress={() => {
                  setSheet(null);
                  nav.push({
                    name: 'newBill',
                    partyId: j.party?.id,
                    partyName: j.party?.name,
                    order: {
                      kind: 'repair',
                      id: j.id,
                      number: j.number,
                      advance: j.advance,
                    },
                  });
                }}
              >
                {t('sales.repair.makeBill')}
              </UbButton>
              {j.status !== 'ready' ? (
                <UbButton
                  testID="repair-ready"
                  variant="outline"
                  fullWidth
                  onPress={() => void move(j, 'ready')}
                >
                  {t('sales.repair.markReady')}
                </UbButton>
              ) : null}
              {j.status === 'open' ? (
                <UbButton
                  testID="repair-waiting"
                  variant="outline"
                  fullWidth
                  onPress={() => void move(j, 'waiting')}
                >
                  {t('sales.repair.markWaiting')}
                </UbButton>
              ) : null}
              {j.status !== 'open' ? (
                <UbButton
                  testID="repair-open"
                  variant="outline"
                  fullWidth
                  onPress={() => void move(j, 'open')}
                >
                  {t('sales.repair.markOpen')}
                </UbButton>
              ) : null}
              {j.status === 'ready' && ready ? (
                <UbButton
                  testID="repair-tell"
                  variant="outline"
                  fullWidth
                  onPress={() => void Linking.openURL(ready)}
                >
                  {t('sales.repair.tell')}
                </UbButton>
              ) : null}
              <UbButton
                testID="repair-cancel"
                variant="text"
                fullWidth
                onPress={() => void move(j, 'cancelled')}
              >
                {t('sales.repair.cancel')}
              </UbButton>
            </>
          ) : null}
        </View>
      );
    }
    if (sheet.kind === 'party')
      return (
        <>
          <UbSearchInput
            testID="repair-party-search"
            value={find}
            onChange={setFind}
            placeholder={t('sales.repair.customer')}
            clearLabel={t('moneybook.common.close')}
          />
          {!parties.length ? (
            <UbText variant="caption" tone="muted" style={styles.pad}>
              {t('sales.repair.noMatch')}
            </UbText>
          ) : null}
          {parties.map(p => (
            <UbSheetOption
              key={p.id}
              testID={`repair-party-${p.id}`}
              label={p.name}
              selected={v.partyId === p.id}
              onPress={() => {
                set('partyId', p.id);
                setPartyName(p.name);
                setSheet({ kind: 'new' });
              }}
            />
          ))}
        </>
      );
    return (
      <View style={styles.pad}>
        <UbSelectField
          testID="repair-party"
          label={t('sales.repair.customer')}
          value={partyName || undefined}
          placeholder={t('sales.repair.customer')}
          hint={t('sales.repair.customerHint')}
          onPress={() => {
            setFind('');
            setSheet({ kind: 'party' });
          }}
        />
        {v.partyId ? (
          <UbButton
            testID="repair-party-clear"
            variant="text"
            onPress={() => {
              set('partyId', '');
              setPartyName('');
              set('advance', '');
            }}
          >
            {t('sales.repair.clear', { name: partyName })}
          </UbButton>
        ) : (
          <>
            <ContactPickButton
              testID="repair-contacts"
              onPick={c => set('walkInMobile', c.mobile)}
            />
            <UbField
              testID="repair-mobile"
              label={t('sales.repair.walkInMobile')}
              prefix="+91"
              value={v.walkInMobile}
              keyboardType="phone-pad"
              maxLength={10}
              onChangeText={x => /^\d{0,10}$/.test(x) && set('walkInMobile', x)}
              error={errors.walkInMobile}
              {...next(refs.phone)}
            />
          </>
        )}
        <UbField
          ref={refs.phone}
          {...next(refs.imei)}
          testID="repair-phone"
          label={t('sales.repair.phone')}
          placeholder={t('sales.repair.phonePlaceholder')}
          value={v.phoneModel}
          onChangeText={x => set('phoneModel', x)}
          maxLength={80}
          error={errors.phoneModel}
        />
        <UbField
          ref={refs.imei}
          {...next(refs.fault)}
          testID="repair-imei"
          label={t('sales.repair.imei')}
          value={v.imei}
          keyboardType="number-pad"
          maxLength={15}
          onChangeText={x => /^\d{0,15}$/.test(x) && set('imei', x)}
          error={errors.imei}
          trailing={
            scanImei ? (
              <Pressable
                testID={scanImei.testID}
                accessibilityRole="button"
                accessibilityLabel={scanImei.label}
                hitSlop={10}
                onPress={scanImei.onPress}
                style={styles.scan}
              >
                <UbIcon name="scan" size={24} color={colours.tealInk} />
              </Pressable>
            ) : undefined
          }
        />
        <UbField
          ref={refs.fault}
          {...next(refs.estimate)}
          testID="repair-fault"
          label={t('sales.repair.fault')}
          placeholder={t('sales.repair.faultPlaceholder')}
          value={v.fault}
          onChangeText={x => set('fault', x)}
          maxLength={200}
          error={errors.fault}
        />
        <UbText variant="fieldLabel" tone="ink2">
          {t('sales.repair.cameWith')}
        </UbText>
        <View style={styles.wrap}>
          {CAME_WITH.map(c => {
            const on = v.cameWith.includes(c);
            return (
              <UbButton
                key={c}
                testID={`repair-came-${c}`}
                variant={on ? 'primary' : 'outline'}
                onPress={() =>
                  set(
                    'cameWith',
                    on
                      ? v.cameWith.filter(x => x !== c)
                      : ([...v.cameWith, c] as CameWith[]),
                  )
                }
              >
                {t(`sales.repair.came.${c}`)}
              </UbButton>
            );
          })}
        </View>
        <UbField
          ref={refs.estimate}
          returnKeyType="done"
          testID="repair-estimate"
          label={t('sales.repair.estimate')}
          prefix="₹"
          value={v.estimate}
          keyboardType="decimal-pad"
          onChangeText={x => MONEY.test(x) && set('estimate', x)}
          error={errors.estimate}
        />
        <UbText variant="fieldLabel" tone="ink2">
          {t('sales.repair.readyBy')} · {shortDate(v.readyBy, today)}
        </UbText>
        <UbPillTabs<string>
          testID="repair-ready-by"
          tabs={[1, 2, 3, 7].map(n => ({
            value: addDays(today, n),
            label: new Date(
              `${addDays(today, n)}T00:00:00Z`,
            ).toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'short',
              timeZone: 'UTC',
            }),
          }))}
          value={v.readyBy}
          onChange={x => set('readyBy', x)}
        />
        {errors.readyBy ? (
          <UbText variant="caption" tone="give">
            {errors.readyBy}
          </UbText>
        ) : null}
        <UbField
          testID="repair-advance"
          label={t('sales.repair.advance')}
          prefix="₹"
          value={v.advance}
          keyboardType="decimal-pad"
          editable={!!v.partyId}
          hint={v.partyId ? undefined : t('sales.repair.advanceHint')}
          onChangeText={x => MONEY.test(x) && set('advance', x)}
          error={errors.advance}
        />
        {v.partyId && Number(v.advance) > 0 ? (
          <>
            <UbText variant="fieldLabel" tone="ink2">
              {t('sales.repair.advanceMode')}
            </UbText>
            <UbChips<string>
              testID="repair-mode"
              chips={ADVANCE_MODES.map(m => ({
                value: m,
                label: t(`sales.repair.mode.${m}`),
              }))}
              selected={v.advanceMode}
              onSelect={m => set('advanceMode', m)}
            />
          </>
        ) : null}
        <UbField
          testID="repair-lock"
          label={t('sales.repair.lock')}
          placeholder={t('sales.repair.lockPlaceholder')}
          value={v.lockNote}
          onChangeText={x => set('lockNote', x)}
          maxLength={80}
          error={errors.lockNote}
        />
        <UbButton
          testID="repair-save-send"
          fullWidth
          busy={busy}
          onPress={() => void save(true)}
        >
          {t('sales.repair.saveAndSend')}
        </UbButton>
        <UbButton
          testID="repair-save"
          variant="outline"
          fullWidth
          busy={busy}
          onPress={() => void save(false)}
        >
          {t('sales.repair.save')}
        </UbButton>
      </View>
    );
  })();
  const title = !sheet
    ? ''
    : sheet.kind === 'job'
    ? `${sheet.job.number} · ${sheet.job.phoneModel}`
    : sheet.kind === 'party'
    ? t('sales.repair.customer')
    : t('sales.repair.new');

  return (
    <UbScreen
      testID="screen-repairs"
      kind="pushed"
      title={t('sales.repair.title')}
      back={{
        label: t('app.common.back'),
        onPress: nav.pop,
        testID: 'repairs-back',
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
                testID="repair-new"
                fullWidth
                onPress={() => {
                  setV(blank());
                  setPartyName('');
                  setErrors({});
                  setSheet({ kind: 'new' });
                }}
              >
                {t('sales.repair.new')}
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
          {t('sales.repair.subtitle')}
        </UbText>
        <UbSearchInput
          testID="repairs-search"
          value={q}
          onChange={setQ}
          placeholder={t('sales.repair.search')}
          clearLabel={t('moneybook.common.close')}
        />
        <UbChips<RepairListStage>
          testID="repairs-stage"
          selected={stage}
          onSelect={setStage}
          chips={STAGES.map(s => ({
            value: s,
            label:
              list && s !== 'delivered'
                ? t('sales.repair.chip.withCount', {
                    label: t(`sales.repair.chip.${s}`),
                    count: list.counts[s],
                  })
                : t(`sales.repair.chip.${s}`),
          }))}
        />
        {body}
      </ScrollView>
      <UbActionSheet
        open={!!sheet}
        onClose={() => setSheet(null)}
        title={title}
        closeLabel={t('moneybook.common.close')}
      >
        {sheetBody}
      </UbActionSheet>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  scan: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  pad: { padding: 16, gap: 12 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  foot: { paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1 },
});
