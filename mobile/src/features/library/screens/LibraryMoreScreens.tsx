import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { UbActionSheet, UbBadge, UbButton, UbChips, UbEmptyState, UbField, UbFab, UbListRow, UbPillTabs, UbScreen, UbSearchInput, UbSheetOption, UbSkeleton, UbText } from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useScanButton } from '../../../hooks/useScanButton';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND, useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { markReady } from '../../../utils/perf';
import { uuid4 } from '../../../utils/uuid';
import {
  addExpense, getMoney, getSettings, giveBook, listAttendance, listBooks, listExpenses, listMessages, listShifts, listStudents, removeExpense, saveBook, saveSettings, saveShift, takeBack,
} from '../api/libraryService';
import { useLibraryNav } from '../navigation';
import type { AttendanceRow, Book, Expense, ExpenseHead, LibrarySettings, MessageRow, MoneyReport, Shift, Student } from '../types/library.types';
import { rupees, shortDate } from '../view-model/libraryDisplay';

const MONEY = /^\d{0,9}(\.\d{0,2})?$/;
const HEADS: readonly ExpenseHead[] = ['rent', 'electricity', 'internet', 'salary', 'cleaning', 'other'];
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }).toLowerCase() : '');
const monthStart = (iso: string) => `${iso.slice(0, 7)}-01`;
const useAccess = () => {
  const role = useAppSelector((s) => s.auth.session?.tenants.find((x) => x.id === s.auth.session?.activeTenantId)?.role);
  return { canWrite: role !== 'accountant', canManage: role === 'owner' || role === 'admin' };
};
const Back = ({ title, testID, children, footer }: Readonly<{ title: string; testID: string; children: React.ReactNode; footer?: React.ReactNode }>) => {
  const { t } = useTranslation();
  const nav = useLibraryNav();
  return <UbScreen testID={testID} kind="pushed" title={title} back={{ label: t('app.common.back'), onPress: nav.pop, testID: `${testID}-back` }} footer={footer}>{children}</UbScreen>;
};

/** Dev's /library/attendance: who came in on a day, in and out. */
export function AttendanceScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const today = todayIst();
  const [day, setDay] = useState(today);
  const [rows, setRows] = useState<AttendanceRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    setRows(null);
    listAttendance(day, c.signal).then((r) => { setRows(r); setFailed(false); markReady('library-attendance'); }, () => !c.signal.aborted && setFailed(true));
    return () => c.abort();
  }, [day]);
  return (
    <Back title={t('library.attendance.title')} testID="screen-library-attendance">
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list}>
        <UbPillTabs<string> testID="attendance-day" tabs={[0, -1, -2, -3].map((n) => ({ value: addDays(today, n), label: n ? shortDate(addDays(today, n), today) : t('library.attendance.today') }))} value={day} onChange={setDay} />
        {!rows && failed ? <UbEmptyState testID="attendance-error" icon="wifi" tone="give" alert title={t('library.attendance.error')} description="" /> : null}
        {!rows && !failed ? <UbSkeleton count={4} label={t('library.common.loading')} /> : null}
        {rows && !rows.length ? <UbEmptyState testID="attendance-none" icon="today" title={t('library.attendance.none')} description={t('library.attendance.noneBody')} /> : null}
        {rows?.length ? (
          <View>
            {rows.map((r, i) => (
              <UbListRow key={r.id} testID="attendance-row" title={r.student} sub={t('library.attendance.inOut', { in: time(r.inAt), out: r.outAt ? time(r.outAt) : t('library.attendance.notOut') })}
                trailing={!r.outAt ? <UbBadge tone="get" label={t('library.attendance.stillIn')} /> : undefined} first={i === 0} last={i === rows.length - 1} />
            ))}
          </View>
        ) : null}
      </ScrollView>
    </Back>
  );
}

/** Dev's /library/messages: every WhatsApp opened for a student; nothing is sent by the app. */
export function LibraryMessagesScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const today = todayIst();
  const [rows, setRows] = useState<MessageRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    listMessages(c.signal).then((r) => { setRows(r); setFailed(false); markReady('library-messages'); }, () => !c.signal.aborted && setFailed(true));
    return () => c.abort();
  }, []);
  return (
    <Back title={t('library.messages.title')} testID="screen-library-messages">
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list}>
        <UbText variant="body" tone="ink2">{t('library.messages.subtitle')}</UbText>
        {!rows && failed ? <UbEmptyState testID="library-messages-error" icon="wifi" tone="give" alert title={t('library.messages.error')} description="" /> : null}
        {!rows && !failed ? <UbSkeleton count={4} label={t('library.common.loading')} /> : null}
        {rows && !rows.length ? <UbEmptyState testID="library-messages-none" icon="bell" title={t('library.messages.none')} description={t('library.messages.noneBody')} /> : null}
        {rows?.length ? (
          <View>
            {rows.map((m, i) => (
              <UbListRow key={m.id} testID="library-message-row" title={m.student} sub={`${t(`library.messages.kind.${m.kind}`)} · ${t('library.messages.opened', { date: shortDate(m.openedAt.slice(0, 10), today) })}`} first={i === 0} last={i === rows.length - 1} />
            ))}
          </View>
        ) : null}
      </ScrollView>
    </Back>
  );
}

/** Dev's /library/money: fees in, expenses by head and what is left, for this month, last month or this year. */
export function MoneyScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const colours = useColours();
  const today = todayIst();
  const [period, setPeriod] = useState<'month' | 'last' | 'year'>('month');
  const [m, setM] = useState<MoneyReport | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    const lastEnd = addDays(monthStart(today), -1);
    const [from, to] = period === 'month' ? [monthStart(today), today] : period === 'last' ? [monthStart(lastEnd), lastEnd] : [`${today.slice(0, 4)}-01-01`, today];
    setM(null);
    getMoney(from, to, c.signal).then((r) => { setM(r); setFailed(false); markReady('library-money'); }, () => !c.signal.aborted && setFailed(true));
    return () => c.abort();
  }, [period, today]);
  const heads = m ? (Object.entries(m.heads) as [ExpenseHead, string][]).filter(([, v]) => Number(v) > 0) : [];
  return (
    <Back title={t('library.money.title')} testID="screen-library-money">
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list}>
        <UbChips<'month' | 'last' | 'year'> testID="money-period" selected={period} onSelect={setPeriod} chips={[{ value: 'month', label: t('library.money.month') }, { value: 'last', label: t('library.money.last') }, { value: 'year', label: t('library.money.year') }]} />
        {!m && failed ? <UbEmptyState testID="money-error" icon="wifi" tone="give" alert title={t('library.money.error')} description="" /> : null}
        {!m && !failed ? <UbSkeleton count={3} label={t('library.common.loading')} /> : null}
        {m ? (
          <>
            <View style={[styles.card, { backgroundColor: colours.surface }]}>
              <View style={styles.grow}><UbText variant="caption" tone="muted">{t('library.money.fees')}</UbText><UbText testID="money-fees" variant="rowTitle" tone="get">{rupees(m.fees)}</UbText></View>
              <View style={styles.grow}><UbText variant="caption" tone="muted">{t('library.money.spent')}</UbText><UbText testID="money-expenses" variant="rowTitle" tone="give">{rupees(m.expenses)}</UbText></View>
              <View style={styles.grow}><UbText variant="caption" tone="muted">{t('library.money.left')}</UbText><UbText testID="money-net" variant="rowTitle">{rupees(m.net)}</UbText></View>
            </View>
            <UbText variant="sectionHead">{t('library.money.expenses')}</UbText>
            {!heads.length ? <UbText variant="body" tone="ink2">{t('library.money.noExpenses')}</UbText> : (
              <View>{heads.map(([h, v], i) => <UbListRow key={h} title={t(`library.expense.head.${h}`)} amount={rupees(v)} first={i === 0} last={i === heads.length - 1} />)}</View>
            )}
          </>
        ) : null}
      </ScrollView>
    </Back>
  );
}

/** Dev's /library/expenses: this month's rent, light bill and the rest; add one, or remove one with a reason. */
export function LibraryExpensesScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const today = todayIst();
  const { canWrite } = useAccess();
  const [rows, setRows] = useState<Expense[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [sheet, setSheet] = useState<'add' | Expense | null>(null);
  const [head, setHead] = useState<ExpenseHead>('rent');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [why, setWhy] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const key = useRef(uuid4());
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  useEffect(() => {
    const c = new AbortController();
    listExpenses(monthStart(today), today, c.signal).then((r) => { setRows(r); setFailed(false); markReady('library-expenses'); }, () => !c.signal.aborted && setFailed(true));
    return () => c.abort();
  }, [today, nonce]);
  const run = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      key.current = uuid4();
      setSheet(null);
      dispatch(snackbarShown({ message: done }));
      reload();
    } catch (thrown) {
      const e = toApiError(thrown);
      setError(Object.values((e.details ?? {}) as Record<string, string[]>)[0]?.[0] ?? (e.message || t('library.expense.error')));
    } finally {
      setBusy(false);
    }
  };
  const live = (rows ?? []).filter((e) => e.status === 'live');
  const total = live.reduce((s, e) => s + Number(e.amount), 0);
  return (
    <Back title={t('library.expense.title')} testID="screen-library-expenses"
      footer={canWrite ? (
        <View style={[styles.foot, { backgroundColor: colours.surface, borderTopColor: colours.line }]}>
          <UbButton testID="expense-add" fullWidth onPress={() => { setHead('rent'); setAmount(''); setNote(''); setError(null); setSheet('add'); }}>{t('library.expense.add')}</UbButton>
        </View>
      ) : undefined}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={BRAND.teal} colors={[BRAND.teal]} />}>
        <UbText variant="body" tone="ink2">{t('library.expense.subtitle')}</UbText>
        {rows ? <UbText testID="expense-total" variant="rowTitle">{t('library.expense.thisMonth')} · {rupees(total.toFixed(2))}</UbText> : null}
        {!rows && failed ? <UbEmptyState testID="expense-error" icon="wifi" tone="give" alert title={t('library.expense.loadError')} description="" /> : null}
        {!rows && !failed ? <UbSkeleton count={4} label={t('library.common.loading')} /> : null}
        {rows && !rows.length ? <UbEmptyState testID="expense-none" icon="cash" title={t('library.expense.none')} description={t('library.expense.noneBody')} /> : null}
        {rows?.length ? (
          <View>
            {rows.map((e, i) => (
              <UbListRow key={e.id} testID="expense-row" title={t(`library.expense.head.${e.head}`)} sub={[shortDate(e.spentOn, today), e.note, e.status === 'removed' ? e.reason : null].filter(Boolean).join(' · ')}
                amount={rupees(e.amount)} trailing={e.status === 'removed' ? <UbBadge label={t('library.payment.remove')} /> : undefined} first={i === 0} last={i === rows.length - 1}
                onPress={canWrite && e.status === 'live' ? () => { setWhy(''); setError(null); setSheet(e); } : undefined} />
            ))}
          </View>
        ) : null}
      </ScrollView>
      <UbActionSheet open={!!sheet} onClose={() => setSheet(null)} title={sheet === 'add' ? t('library.expense.add') : sheet ? t('library.expense.removeTitle', { amount: rupees(sheet.amount) }) : ''} closeLabel={t('library.common.close')}>
        {sheet === 'add' ? (
          <View style={styles.pad}>
            <UbText variant="fieldLabel" tone="ink2">{t('library.expense.for')}</UbText>
            <UbChips<ExpenseHead> testID="expense-head" selected={head} onSelect={setHead} chips={HEADS.map((h) => ({ value: h, label: t(`library.expense.head.${h}`) }))} />
            <UbField testID="expense-amount" label={t('library.collect.amount')} prefix="₹" value={amount} keyboardType="decimal-pad" onChangeText={(x) => MONEY.test(x) && setAmount(x)} error={error ?? undefined} />
            <UbField testID="expense-note" label={`${t('library.expense.note')} (${t('library.common.optional')})`} value={note} maxLength={120} onChangeText={setNote} />
            <UbButton testID="expense-save" fullWidth busy={busy} disabled={!(Number(amount) > 0)} onPress={() => void run(() => addExpense({ head, amount, spentOn: today, note: note.trim() }, key.current), t('library.expense.saved', { amount: rupees(amount) }))}>{t('library.common.save')}</UbButton>
          </View>
        ) : sheet ? (
          <View style={styles.pad}>
            <UbText variant="body" tone="ink2">{t('library.expense.removeBody')}</UbText>
            <UbField testID="expense-remove-reason" label={t('library.payment.reason')} value={why} maxLength={200} onChangeText={setWhy} error={error ?? undefined} />
            <UbButton testID="expense-remove-confirm" variant="give" fullWidth busy={busy} disabled={!why.trim()} onPress={() => void run(() => removeExpense(sheet.id, why.trim(), key.current), t('library.payment.removed', { amount: rupees(sheet.amount) }))}>{t('library.payment.remove')}</UbButton>
          </View>
        ) : null}
      </UbActionSheet>
    </Back>
  );
}

/** Dev's /library/books: each book with how many copies are in and who has the rest; add, give, take back. */
export function BooksScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const today = todayIst();
  const { canWrite } = useAccess();
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Book[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [sheet, setSheet] = useState<{ kind: 'add' } | { kind: 'book'; book: Book } | { kind: 'give'; book: Book } | null>(null);
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [copies, setCopies] = useState('1');
  const [code, setCode] = useState('');
  const [find, setFind] = useState('');
  const [students, setStudents] = useState<Student[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const key = useRef(uuid4());
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  // Dev's book scan: one scan opens that book (give or take back); an unknown code opens Add with it filled.
  const searchScan = useScanButton((scanned) => {
    void listBooks({ code: scanned }).then((found) => {
      setError(null);
      if (found[0]) setSheet({ kind: 'book', book: found[0] });
      else if (canWrite) {
        setTitle(''); setAuthor(''); setCopies('1'); setCode(scanned);
        dispatch(snackbarShown({ message: t('library.books.scan.new', { code: scanned }) }));
        setSheet({ kind: 'add' });
      } else dispatch(snackbarShown({ message: t('library.books.noMatch') }));
    }, () => dispatch(snackbarShown({ message: t('library.books.error') })));
  }, 'books-scan');
  const codeScan = useScanButton(setCode, 'book-code-scan');
  useEffect(() => {
    const c = new AbortController();
    const timer = setTimeout(() => listBooks({ q: q.trim() || undefined }, c.signal).then((r) => { setRows(r); setFailed(false); markReady('library-books'); }, () => !c.signal.aborted && setFailed(true)), q ? 250 : 0);
    return () => { clearTimeout(timer); c.abort(); };
  }, [q, nonce]);
  useEffect(() => {
    if (sheet?.kind !== 'give') return undefined;
    const c = new AbortController();
    const timer = setTimeout(() => listStudents({ q: find.trim(), pageSize: 20 }, c.signal).then((p) => setStudents([...p.rows]), () => undefined), 250);
    return () => { clearTimeout(timer); c.abort(); };
  }, [find, sheet]);
  const run = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      key.current = uuid4();
      setSheet(null);
      dispatch(snackbarShown({ message: done }));
      reload();
    } catch (thrown) {
      const e = toApiError(thrown);
      setError(Object.values((e.details ?? {}) as Record<string, string[]>)[0]?.[0] ?? (e.message || t('library.books.saveError')));
    } finally {
      setBusy(false);
    }
  };
  return (
    <UbScreen testID="screen-library-books" kind="pushed" title={t('library.books.title')} back={{ label: t('app.common.back'), onPress: useLibraryNav().pop, testID: 'books-back' }}
      overlay={canWrite ? <UbFab testID="book-add" label={t('library.books.add')} onPress={() => { setTitle(''); setAuthor(''); setCopies('1'); setCode(''); setError(null); setSheet({ kind: 'add' }); }} /> : undefined}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={BRAND.teal} colors={[BRAND.teal]} />}>
        <UbText variant="body" tone="ink2">{t('library.books.subtitle')}</UbText>
        <UbSearchInput testID="books-search" value={q} onChange={setQ} placeholder={t('library.books.search')} clearLabel={t('library.common.close')} scan={searchScan} />
        {!rows && failed ? <UbEmptyState testID="books-error" icon="wifi" tone="give" alert title={t('library.books.error')} description="" /> : null}
        {!rows && !failed ? <UbSkeleton count={4} label={t('library.common.loading')} /> : null}
        {rows && !rows.length ? (q.trim() ? <UbEmptyState testID="books-no-match" icon="search" title={t('library.books.noMatch')} description="" /> : <UbEmptyState testID="books-none" icon="book" title={t('library.books.none')} description={t('library.books.noneBody')} />) : null}
        {rows?.length ? (
          <View>
            {rows.map((b, i) => (
              <UbListRow key={b.id} testID="book-row" title={b.title} sub={[b.author, b.out.length ? t('library.books.withNames', { names: b.out.map((o) => o.student).join(', ') }) : null].filter(Boolean).join(' · ')}
                trailing={<UbBadge tone={b.left ? 'get' : 'warn'} label={b.left === b.copies ? t('library.books.allIn') : b.left ? t('library.books.leftOf', { left: b.left, copies: b.copies }) : t('library.books.allOut')} />}
                first={i === 0} last={i === rows.length - 1} chevron onPress={() => { setError(null); setSheet({ kind: 'book', book: b }); }} />
            ))}
          </View>
        ) : null}
      </ScrollView>
      <UbActionSheet open={!!sheet} onClose={() => setSheet(null)}
        footer={sheet?.kind === 'add' ? <UbButton testID="book-save" fullWidth busy={busy} disabled={!title.trim() || !(Number(copies) > 0)} onPress={() => void run(() => saveBook({ title: title.trim(), author: author.trim(), copies, code: code.trim() }, null, key.current), t('library.books.saved', { title: title.trim() }))}>{t('library.common.save')}</UbButton> : undefined}
        title={sheet?.kind === 'add' ? t('library.books.add') : sheet?.kind === 'give' ? t('library.books.giveTo') : sheet ? sheet.book.title : ''} closeLabel={t('library.common.close')}>
        {sheet?.kind === 'add' ? (
          <View style={styles.pad}>
            <UbField testID="book-title" label={t('library.books.titleLabel')} value={title} maxLength={160} onChangeText={setTitle} />
            <UbField testID="book-author" label={`${t('library.books.author')} (${t('library.common.optional')})`} value={author} maxLength={120} onChangeText={setAuthor} />
            <UbField testID="book-copies" label={t('library.books.copies')} value={copies} keyboardType="number-pad" maxLength={3} onChangeText={(x) => /^\d{0,3}$/.test(x) && setCopies(x)} />
            <UbField testID="book-code" label={`${t('library.books.code')} (${t('library.common.optional')})`} hint={t('library.books.codeHint')} value={code} maxLength={40} autoCorrect={false} autoCapitalize="characters" onChangeText={setCode} error={error ?? undefined} />
            {codeScan ? <UbButton testID={codeScan.testID} variant="outline" fullWidth onPress={codeScan.onPress}>{t('library.books.scan.open')}</UbButton> : null}

          </View>
        ) : sheet?.kind === 'book' ? (
          <View style={styles.pad}>
            {sheet.book.out.map((o) => (
              <View key={o.id} style={styles.row}>
                <UbText variant="body" style={styles.grow}>{`${o.student} · ${t('library.books.since', { date: shortDate(o.givenOn, today) })}`}</UbText>
                {canWrite ? <UbButton testID="book-take-back" variant="outline" busy={busy} onPress={() => void run(() => takeBack(o.id, key.current), t('library.books.backDone', { name: o.student }))}>{t('library.books.takeBack')}</UbButton> : null}
              </View>
            ))}
            {error ? <UbText variant="caption" tone="give">{error}</UbText> : null}
            {canWrite && sheet.book.left > 0 ? <UbButton testID="book-give" fullWidth onPress={() => { setFind(''); setSheet({ kind: 'give', book: sheet.book }); }}>{t('library.books.give')}</UbButton> : null}
          </View>
        ) : sheet?.kind === 'give' ? (
          <>
            <UbSearchInput testID="book-give-find" value={find} onChange={setFind} placeholder={t('library.students.search')} clearLabel={t('library.common.close')} />
            {students.map((s) => (
              <UbSheetOption key={s.id} testID={`book-give-${s.id}`} label={s.name} selected={false}
                onPress={() => void run(() => giveBook(sheet.book.id, s.id, key.current), t('library.books.giveDone', { title: sheet.book.title, name: s.name }))} />
            ))}
          </>
        ) : null}
      </UbActionSheet>
    </UbScreen>
  );
}

/** Dev's /library/settings (owner): the name on messages, UPI ID, when a fee shows Due soon, and each shift's monthly fee. */
export function LibrarySettingsScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const { canManage } = useAccess();
  const [s, setS] = useState<LibrarySettings | null>(null);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [fees, setFees] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);
  const [signAs, setSignAs] = useState('');
  const [upi, setUpi] = useState('');
  const [soon, setSoon] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!canManage) return undefined;
    const c = new AbortController();
    Promise.all([getSettings(c.signal), listShifts(c.signal)]).then(([r, sh]) => {
      setS(r); setSignAs(r.signAs); setUpi(r.upiId); setSoon(String(r.dueSoonDays)); setShifts(sh);
      setFees(Object.fromEntries(sh.map((x) => [x.id, x.monthlyFee.endsWith('.00') ? x.monthlyFee.slice(0, -3) : x.monthlyFee])));
      markReady('library-settings');
    }, () => !c.signal.aborted && setFailed(true));
    return () => c.abort();
  }, [canManage]);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await saveSettings({ signAs: signAs.trim(), upiId: upi.trim(), dueSoonDays: soon });
      for (const sh of shifts) {
        if (fees[sh.id] !== undefined && Number(fees[sh.id]) !== Number(sh.monthlyFee)) await saveShift({ name: sh.name, monthlyFee: fees[sh.id], fullDay: sh.fullDay }, sh.id);
      }
      dispatch(snackbarShown({ message: t('library.settings.saved') }));
    } catch (thrown) {
      const e = toApiError(thrown);
      setError(Object.values((e.details ?? {}) as Record<string, string[]>)[0]?.[0] ?? (e.message || t('library.settings.saveError')));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Back title={t('library.nav.settings')} testID="screen-library-settings"
      footer={canManage && s ? (
        <View style={[styles.foot, { backgroundColor: colours.surface, borderTopColor: colours.line }]}>
          <UbButton testID="library-settings-save" fullWidth busy={busy} onPress={() => void save()}>{t('library.common.save')}</UbButton>
        </View>
      ) : undefined}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        {!canManage ? <UbEmptyState testID="library-settings-owner-only" icon="shield" title={t('library.common.ownerOnly.title')} description={t('library.common.ownerOnly.body')} /> : null}
        {canManage && !s && failed ? <UbEmptyState testID="library-settings-error" icon="wifi" tone="give" alert title={t('library.settings.error')} description="" /> : null}
        {canManage && !s && !failed ? <UbSkeleton count={3} label={t('library.common.loading')} /> : null}
        {s ? (
          <>
            <UbText variant="sectionHead">{t('library.settings.fees')}</UbText>
            {shifts.map((sh) => (
              <UbField key={sh.id} testID={`library-fee-${sh.id}`} label={t('library.settings.feeFor', { name: sh.name })} prefix="₹" value={fees[sh.id] ?? ''} keyboardType="decimal-pad"
                onChangeText={(x) => MONEY.test(x) && setFees((f) => ({ ...f, [sh.id]: x }))} />
            ))}
            <UbField testID="library-sign-as" label={t('library.settings.name')} hint={t('library.settings.nameHint', { name: s.name })} value={signAs} maxLength={60} onChangeText={setSignAs} />
            <UbField testID="library-upi" label={t('lending.settings.upi')} value={upi} autoCapitalize="none" maxLength={60} onChangeText={setUpi} />
            <UbField testID="library-due-soon" label={t('library.settings.dueSoon')} hint={t('library.settings.dueSoonHint')} value={soon} keyboardType="number-pad" maxLength={2} onChangeText={(x) => /^\d{0,2}$/.test(x) && setSoon(x)} error={error ?? undefined} />
          </>
        ) : null}
      </ScrollView>
    </Back>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 120, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, padding: 16, flexDirection: 'row', gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1, minWidth: 0 },
  pad: { padding: 16, gap: 12 },
  foot: { paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1 },
});
