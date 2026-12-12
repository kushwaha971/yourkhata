import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { UbActionSheet, UbButton, UbChips, UbEmptyState, UbField, UbListRow, UbScreen, UbSection, UbSkeleton, UbStatusBanner, UbText } from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import { dayInputOf, parseDayInput } from '../../sales/view-model/billDisplay';
import {
  addClosedDays,
  listBusinessDays,
  removeClosedDay,
  saveWeekdays,
  toggleWeekday,
  WEEKDAYS,
  type BusinessDays,
  type ClosedDay,
  type Weekday,
} from '../api/calendarService';

const MAX_DAYS = 31;
const plusDays = (iso: string, n: number): string => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * Settings › Business days, dev's `/settings/business-days` (owner, 12 Dec
 * 2026): the open weekdays and the holidays that due dates and reminders
 * skip. Owner and admin change them; others read them, with the web's note.
 * Dates are typed dd/mm/yyyy, as everywhere on the phone (no date-picker
 * package, ADR-021).
 */
export function BusinessDaysScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const nav = useBusinessNav();
  const role = useAppSelector((s) => s.auth.session?.tenants.find((x) => x.id === s.auth.session?.activeTenantId)?.role);
  const canEdit = role === 'owner' || role === 'admin';
  const today = todayIst();
  const [data, setData] = useState<BusinessDays | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sheet, setSheet] = useState<'add' | ClosedDay | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [reason, setReason] = useState('');
  const [module, setModule] = useState('');
  const [errors, setErrors] = useState<{ from?: string; to?: string; reason?: string }>({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      listBusinessDays({ from: today, to: plusDays(today, 365) }, signal)
        .then((d) => {
          setData(d);
          setFailed(false);
        })
        .catch(() => !signal?.aborted && setFailed(true))
        .finally(() => setLoading(false));
    },
    [today]
  );
  useEffect(() => {
    const c = new AbortController();
    load(c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    if (data) markReady('businessDays');
  }, [data]);

  const say = (message: string) => dispatch(snackbarShown({ message }));
  const failMessage = (thrown: unknown) => {
    const e = toApiError(thrown);
    return e.status === 0 ? t('common.network.offline') : e.message || t('app.common.errorBody');
  };

  const toggle = async (day: Weekday) => {
    if (!data || !canEdit || saving) return;
    const next = toggleWeekday(data.closedWeekdays, day);
    if (next === data.closedWeekdays) return say(t('calendar.weekly.lastOpen'));
    const before = data;
    setData({ ...data, closedWeekdays: next });
    setSaving(true);
    try {
      await saveWeekdays(next, data.moduleWeekdays);
      say(t('calendar.saved'));
    } catch (thrown) {
      setData(before);
      say(failMessage(thrown));
    } finally {
      setSaving(false);
    }
  };

  const openAdd = () => {
    setFrom('');
    setTo('');
    setReason('');
    setModule('');
    setErrors({});
    setSheet('add');
  };

  const add = async () => {
    const f = parseDayInput(from);
    const l = to.trim() ? parseDayInput(to) : null;
    const next: typeof errors = {};
    if (!f) next.from = t('app.setup.dateFormat');
    if (to.trim() && !l) next.to = t('app.setup.dateFormat');
    else if (f && l && l < f) next.to = t('calendar.validation.toBeforeFrom');
    else if (f && l && (Date.parse(l) - Date.parse(f)) / 86_400_000 + 1 > MAX_DAYS) next.to = t('calendar.validation.tooLong');
    if (!reason.trim()) next.reason = t('calendar.validation.reason');
    setErrors(next);
    if (Object.keys(next).length || !f) return;
    setBusy(true);
    try {
      const { added, skipped } = await addClosedDays({ from: f, to: l ?? undefined, reason: reason.trim(), module: module || undefined });
      setSheet(null);
      say(skipped ? `${t('calendar.added', { count: added })} ${t('calendar.added.skipped', { skipped })}` : t('calendar.added', { count: added }));
      load();
    } catch (thrown) {
      say(failMessage(thrown));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (row: ClosedDay) => {
    setBusy(true);
    try {
      await removeClosedDay(row.id);
      setSheet(null);
      say(t('calendar.closures.removed'));
      load();
    } catch (thrown) {
      say(failMessage(thrown));
    } finally {
      setBusy(false);
    }
  };

  const appName = (code: string): string => {
    const key = `nav.module.${code}`;
    const text = t(key);
    return text === key ? t('calendar.closures.moduleOnlyGeneric') : t('calendar.closures.moduleOnly', { module: text });
  };
  const dayLabel = (iso: string) => {
    const d = new Date(`${iso}T00:00:00Z`);
    return `${t(`app.weekday.${(d.getUTCDay() + 6) % 7}`)}, ${dayInputOf(iso)}`;
  };
  const upcoming = data?.rows.filter((r) => r.date >= today) ?? [];

  return (
    <UbScreen testID="screen-business-days" kind="pushed" title={t('calendar.page.title')} back={{ label: t('app.common.back'), onPress: () => nav.pop(), testID: 'days-back' }}>
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={!!data && loading} onRefresh={() => load()} tintColor={BRAND.teal} colors={[BRAND.teal]} />}
      >
        <UbText variant="body" tone="ink2">
          {t('calendar.page.subtitle')}
        </UbText>
        {!canEdit ? <UbStatusBanner testID="days-view-only" tone="info" description={t('calendar.viewOnly')} /> : null}
        {!data && failed ? (
          <UbEmptyState
            testID="days-error"
            icon="wifi"
            tone="give"
            alert
            title={t('calendar.error.title')}
            action={
              <UbButton testID="days-retry" fullWidth onPress={() => load()}>
                {t('app.common.tryAgain')}
              </UbButton>
            }
          />
        ) : !data ? (
          <UbSkeleton count={3} label={t('app.common.loading')} />
        ) : (
          <>
            <UbSection testID="days-weekly" head={t('calendar.weekly.title')} note={t('calendar.weekly.body')}>
              <UbChips
                testID="days-open"
                chips={WEEKDAYS.map((d) => ({ value: String(d), label: t(`app.weekday.${d}`) }))}
                selected={WEEKDAYS.filter((d) => !data.closedWeekdays.includes(d)).map(String)}
                onSelect={(v) => void toggle(Number(v) as Weekday)}
              />
            </UbSection>
            <UbSection testID="days-closures" head={t('calendar.closures.title')} note={t('calendar.closures.body')}>
              {upcoming.length ? (
                <View>
                  {upcoming.map((row, i) => (
                    <UbListRow
                      key={row.id}
                      testID="days-closure"
                      icon="today"
                      title={dayLabel(row.date)}
                      sub={[row.reason, row.module ? appName(row.module) : null].filter(Boolean).join(' · ')}
                      first={i === 0}
                      last={i === upcoming.length - 1}
                      chevron={canEdit}
                      onPress={canEdit ? () => setSheet(row) : undefined}
                    />
                  ))}
                </View>
              ) : (
                <UbEmptyState testID="days-none" icon="today" title={t('calendar.closures.empty.title')} description={t('calendar.closures.empty.body')} />
              )}
              {canEdit ? (
                <UbButton testID="days-add" variant="outline" fullWidth onPress={openAdd}>
                  {`+ ${t('calendar.closures.add')}`}
                </UbButton>
              ) : null}
            </UbSection>
          </>
        )}
      </ScrollView>

      <UbActionSheet
        open={!!sheet}
        onClose={() => setSheet(null)}
        title={sheet === 'add' ? t('calendar.dialog.title') : sheet ? dayLabel(sheet.date) : ''}
        closeLabel={t('moneybook.common.close')}
      >
        {sheet === 'add' ? (
          <View style={styles.form}>
            <UbText variant="caption" tone="muted">
              {t('calendar.dialog.body')}
            </UbText>
            <UbField testID="days-from" label={t('calendar.dialog.from')} placeholder="dd/mm/yyyy" value={from} onChangeText={setFrom} error={errors.from} keyboardType="numbers-and-punctuation" maxLength={10} />
            <UbField testID="days-to" label={t('calendar.dialog.to')} placeholder="dd/mm/yyyy" hint={t('calendar.dialog.toHint')} value={to} onChangeText={setTo} error={errors.to} keyboardType="numbers-and-punctuation" maxLength={10} />
            <UbField testID="days-reason" label={t('calendar.dialog.reason')} placeholder={t('calendar.dialog.reasonPlaceholder')} value={reason} onChangeText={setReason} error={errors.reason} maxLength={60} />
            {data && data.readers.length > 1 ? (
              <>
                <UbText variant="rowTitle">{t('calendar.dialog.appliesTo')}</UbText>
                <UbChips
                  testID="days-applies"
                  chips={[{ value: '', label: t('calendar.dialog.appliesTo.all') }, ...data.readers.map((m) => ({ value: m, label: appName(m) }))]}
                  selected={module}
                  onSelect={setModule}
                />
              </>
            ) : null}
            <UbButton testID="days-save" fullWidth busy={busy} onPress={() => void add()}>
              {t('calendar.dialog.submit')}
            </UbButton>
          </View>
        ) : sheet ? (
          <View style={styles.form}>
            <UbText variant="body">{[sheet.reason, sheet.module ? appName(sheet.module) : null].filter(Boolean).join(' · ')}</UbText>
            <UbButton testID="days-remove" variant="outlineGive" fullWidth busy={busy} onPress={() => void remove(sheet)}>
              {t('calendar.closures.remove')}
            </UbButton>
          </View>
        ) : null}
      </UbActionSheet>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 16, paddingBottom: 24, gap: 16 },
  form: { gap: 12, paddingBottom: 12 },
});
