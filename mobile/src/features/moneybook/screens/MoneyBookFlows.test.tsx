import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Linking, NativeModules } from 'react-native';

import { apiError, calls, installFakeApi, ok, type FakeCall } from '../../../test/fakeApi';
import { PEOPLE_META, person, renderApp, SESSION } from '../../../test/renderApp';
import { todayIst } from '../../../utils/dates';
import { typeKey } from './EntryScreen';

const ENTRY = (over: Record<string, unknown> = {}) => ({
  id: 'e1',
  person_id: 'p1',
  kind: 'gave',
  amount: '1200.00',
  note: 'Cement bags',
  entry_date: todayIst(),
  created_at: `${todayIst()}T09:10:00+00:00`,
  balance_after: '1200.00',
  ...over,
});

/** A small fake Money Book server: one person, their entries, and whatever the test adds. */
const book = (extra?: (call: FakeCall) => ReturnType<typeof ok> | ReturnType<typeof apiError> | undefined) => {
  installFakeApi((call) => {
    const answer = extra?.(call);
    if (answer) return answer;
    if (call.url === '/auth/me') return ok(SESSION);
    if (call.url === '/moneybook/people') return ok([person('p1', 'Ramesh Kumar', '1200.00', { mobile: '9876543210', last_entry_date: todayIst() })], PEOPLE_META(1));
    if (call.url === '/moneybook/people/p1') return ok(person('p1', 'Ramesh Kumar', '1200.00', { mobile: '9876543210' }));
    if (call.url === '/moneybook/people/p1/entries' && call.method === 'GET') return ok([ENTRY()], { page: 1, page_size: 50, total: 1 });
    return apiError(404, 'not_found');
  });
};

describe('Money Book flows', () => {
  /**
   * The tiles are the whole book's. Behind a chip the list's own totals are the
   * filtered set's, so a filtered refetch must read the book's too, or an entry
   * saved behind a chip left the tiles showing the old figure (monkey, emulator).
   */
  it('keeps the To get tile the whole book’s after an entry saved behind a chip', async () => {
    let toGet = '4500.00';
    book((call) => {
      if (call.url !== '/moneybook/people') return undefined;
      const filtered = call.params?.balance && call.params.balance !== 'all';
      return ok([], { ...PEOPLE_META(filtered ? 0 : 1), totals: { ...PEOPLE_META(1).totals, to_get: filtered ? '1.00' : toGet } });
    });
    await renderApp({ signedIn: true });
    expect(await screen.findByText('₹4,500')).toBeTruthy();
    toGet = '5000.00';
    await fireEvent.press(screen.getByTestId('moneybook-filter'));
    await fireEvent.press(await screen.findByText(/^To get · /));
    expect(await screen.findByText('₹5,000')).toBeTruthy();
  });

  it('opens a person from the list, with what you will get and their entries', async () => {
    book();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByText('Ramesh Kumar'));
    expect(await screen.findByTestId('screen-person')).toBeTruthy();
    expect(screen.getByText('To get from Ramesh')).toBeTruthy();
    expect(screen.getByText(/\+91 98765 43210 · since /)).toBeTruthy();
    expect(await screen.findByText('Cement bags')).toBeTruthy();
    // The entry's line: its time in India, and the balance after it.
    expect(screen.getByText('2:40 pm · Balance ₹1,200')).toBeTruthy();
  });

  /** The phone had no way out of a wrong entry; the website removes it with a reason and keeps it, marked. */
  it('removes an entry with a reason, keyed once, and reads the book again', async () => {
    let removed = false;
    book((call) => {
      if (call.url === '/moneybook/entries/e1/remove') {
        removed = true;
        return ok(ENTRY({ id: 'r1', status: 'removed' }), { person: person('p1', 'Ramesh Kumar', '0.00') });
      }
      if (removed && call.url === '/moneybook/people/p1') return ok(person('p1', 'Ramesh Kumar', '0.00'));
      if (removed && call.url === '/moneybook/people/p1/entries') return ok([], { page: 1, page_size: 50, total: 0 });
      return undefined;
    });
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByText('Ramesh Kumar'));
    await fireEvent.press(await screen.findByText('Cement bags'));
    expect(screen.getAllByText('The old entry stays in the book, marked removed.').length).toBeGreaterThan(0);
    await fireEvent.press(screen.getByTestId('entry-remove'));
    await fireEvent.changeText(await screen.findByTestId('entry-reason'), '  typed twice ');
    await fireEvent.press(screen.getByTestId('entry-remove-confirm'));
    await waitFor(() => expect(calls.some((c) => c.url === '/moneybook/entries/e1/remove')).toBe(true));
    const post = calls.find((c) => c.url === '/moneybook/entries/e1/remove');
    expect(post?.data).toEqual({ reason: 'typed twice' });
    expect(post?.headers['Idempotency-Key']).toBeTruthy();
    expect(await screen.findByTestId('snackbar')).toHaveTextContent('Removed. Settled.');
    await waitFor(() => expect(screen.queryByText('Cement bags')).toBeNull());
  });

  /** Change opens the entry as it was and replaces it; the server keeps the old one. */
  it('changes an entry, starting from its own amount and note', async () => {
    book((call) =>
      call.url === '/moneybook/entries/e1/replace' ? ok(ENTRY({ id: 'e9' }), { person: person('p1', 'Ramesh Kumar', '1500.00') }) : undefined
    );
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByText('Ramesh Kumar'));
    await fireEvent.press(await screen.findByText('Cement bags'));
    await fireEvent.press(screen.getByTestId('entry-change'));
    expect(await screen.findByText('Change entry')).toBeTruthy();
    expect(screen.getByTestId('entry-amount')).toHaveTextContent('₹1200');
    expect(screen.getByDisplayValue('Cement bags')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('key-del'));
    await fireEvent.press(screen.getByTestId('key-del'));
    await fireEvent.press(screen.getByTestId('key-5'));
    await fireEvent.press(screen.getByTestId('key-0'));
    // The old ₹1,200 comes off before the new ₹1,250 goes on.
    expect(screen.getByText('After this: you will get ₹1,250')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('entry-save'));
    await waitFor(() => expect(calls.some((c) => c.url === '/moneybook/entries/e1/replace')).toBe(true));
    expect(calls.find((c) => c.url === '/moneybook/entries/e1/replace')?.data).toMatchObject({ kind: 'gave', amount: '1250.00', note: 'Cement bags', entry_date: todayIst() });
    expect(await screen.findByTestId('snackbar')).toHaveTextContent('Changed. ₹1,500 to get.');
    expect(calls.some((c) => c.method === 'POST' && c.url === '/moneybook/people/p1/entries')).toBe(false);
  });

  /** Show removed asks the server for them; they are struck and cannot be acted on. */
  it('shows removed entries only when asked, with the reason, and offers no actions on them', async () => {
    book((call) =>
      call.url === '/moneybook/people/p1/entries' && call.params?.include_removed === 'true'
        ? ok([ENTRY(), ENTRY({ id: 'r0', kind: 'got', status: 'removed', reason: 'typed twice', note: '' }), ENTRY({ id: 'e0', status: 'removed', note: 'Old cement' })], { page: 1, page_size: 50, total: 3 })
        : undefined
    );
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByText('Ramesh Kumar'));
    await screen.findByText('Cement bags');
    expect(screen.queryByText('Old cement')).toBeNull();
    await fireEvent.press(screen.getByTestId('person-show-removed'));
    expect(await screen.findByText('Old cement')).toBeTruthy();
    // The row that took it back is titled by its reason, never by a bare time over a "You got".
    expect(screen.getByText('typed twice')).toBeTruthy();
    expect(screen.getAllByText(/Removed$/)).toHaveLength(2);
    await fireEvent.press(screen.getByText('Old cement'));
    expect(screen.queryByTestId('entry-remove')).toBeNull();
  });

  /** The amount is typed on the screen's own pad; the POST carries exactly what was typed. */
  it('writes a You got entry and returns to the person with the new balance', async () => {
    book((call) =>
      call.url.includes('preview=true')
        ? ok({ balance: '1200.00', balance_after: '700.00' })
        : call.url === '/moneybook/people/p1/entries' && call.method === 'POST'
        ? { status: 201, body: { data: ENTRY({ id: 'e2', kind: 'got', amount: '500.00', note: '', balance_after: '700.00' }), meta: { person: person('p1', 'Ramesh Kumar', '700.00') } } }
        : undefined
    );
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByText('Ramesh Kumar'));
    await fireEvent.press(await screen.findByTestId('person-got'));
    for (const key of ['5', '0', '0']) await fireEvent.press(screen.getByTestId(`key-${key}`));
    expect(screen.getByTestId('entry-amount')).toHaveTextContent('₹500');
    // The server's own figure, asked once for the settled amount, not once per key.
    expect(await screen.findByText('After this: you will get ₹700')).toBeTruthy();
    const asked = calls.filter((c) => c.url.includes('preview=true'));
    expect(asked).toHaveLength(1);
    expect(asked[0]?.data).toMatchObject({ kind: 'got', amount: '500.00' });
    await fireEvent.press(screen.getByTestId('entry-save'));
    await waitFor(() => expect(screen.getByTestId('screen-person')).toBeTruthy());
    const post = calls.find((c) => c.method === 'POST' && !c.url.includes('preview'));
    expect(post?.data).toMatchObject({ kind: 'got', amount: '500.00', entry_date: todayIst() });
    expect(post?.headers['Idempotency-Key']).toBeTruthy();
    expect(await screen.findByTestId('snackbar')).toHaveTextContent('Saved ₹500 · Ramesh Kumar');
  });

  it('refuses to save an entry with no amount, and says so', async () => {
    book();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByText('Ramesh Kumar'));
    await fireEvent.press(await screen.findByTestId('person-gave'));
    await fireEvent.press(screen.getByTestId('entry-save'));
    expect(screen.getByTestId('entry-error')).toHaveTextContent('Enter an amount.');
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('adds a person and opens their page', async () => {
    book((call) =>
      call.url === '/moneybook/people' && call.method === 'POST' ? { status: 201, body: { data: person('p1', 'Ramesh Kumar', '0.00') } } : undefined
    );
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('moneybook-add'));
    await fireEvent.changeText(screen.getByTestId('add-name'), '  Ramesh Kumar ');
    await fireEvent.changeText(screen.getByTestId('add-mobile'), '98765 43210');
    await fireEvent.press(screen.getByTestId('add-save'));
    expect(await screen.findByTestId('screen-person')).toBeTruthy();
    expect(calls.find((c) => c.method === 'POST')?.data).toEqual({ name: 'Ramesh Kumar', mobile: '9876543210' });
  });

  /** The canvas's "Pick from phone contacts": Android's own picker fills Name and Mobile, +91 dropped. */
  it('fills the person from a phone contact', async () => {
    NativeModules.YkMedia = { pickContact: jest.fn().mockResolvedValue({ name: 'Ramesh Kumar', phone: '+91 98765 43210' }) };
    try {
      book((call) =>
        call.url === '/moneybook/people' && call.method === 'POST' ? { status: 201, body: { data: person('p1', 'Ramesh Kumar', '0.00') } } : undefined
      );
      await renderApp({ signedIn: true });
      await fireEvent.press(await screen.findByTestId('moneybook-add'));
      await fireEvent.press(screen.getByTestId('add-from-contacts'));
      await waitFor(() => expect(screen.getByTestId('add-mobile').props.value).toBe('9876543210'));
      await fireEvent.press(screen.getByTestId('add-save'));
      await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.data).toEqual({ name: 'Ramesh Kumar', mobile: '9876543210' }));
    } finally {
      delete NativeModules.YkMedia;
    }
  });

  it('will not add a person without a name, or with a mobile that is not Indian', async () => {
    book();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('moneybook-add'));
    await fireEvent.press(screen.getByTestId('add-save'));
    expect(screen.getByTestId('add-name-error')).toHaveTextContent('Enter a name.');
    await fireEvent.changeText(screen.getByTestId('add-name'), 'Sita');
    await fireEvent.changeText(screen.getByTestId('add-mobile'), '12345');
    await fireEvent.press(screen.getByTestId('add-save'));
    expect(screen.getByTestId('add-mobile-error')).toBeTruthy();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  /** Remind never sends by itself: it opens WhatsApp with the server's text, then logs that it did. */
  /** The website's ⋯ → Edit person: the same form, prefilled, saved with PATCH, the page showing the new name. */
  it('edits a person from their page and shows the saved name', async () => {
    let name = 'Ramesh Kumar';
    book((call) => {
      if (call.url !== '/moneybook/people/p1') return undefined;
      if (call.method === 'PATCH') name = String((call.data as { name: string }).name);
      return ok(person('p1', name, '1200.00', { mobile: '9876543210' }));
    });
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByText('Ramesh Kumar'));
    await fireEvent.press(await screen.findByTestId('person-more'));
    await fireEvent.press(screen.getByTestId('person-edit'));
    expect(await screen.findByText('Edit person')).toBeTruthy();
    expect(screen.getByDisplayValue('9876543210')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('add-name'), 'Ramesh Verma');
    await fireEvent.press(screen.getByTestId('add-save'));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.data).toEqual({ name: 'Ramesh Verma', mobile: '9876543210' }));
    expect(await screen.findByTestId('screen-person')).toBeTruthy();
    expect(await screen.findByText('Ramesh Verma')).toBeTruthy();
    expect(calls.some((c) => c.method === 'POST' && c.url === '/moneybook/people')).toBe(false);
  });

  it('calls the person on their own number', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    book();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByText('Ramesh Kumar'));
    await fireEvent.press(await screen.findByTestId('person-call'));
    expect(open).toHaveBeenCalledWith('tel:+919876543210');
    open.mockRestore();
  });

  /** The person's report asks the server for that person only (the website's `?person=`). */
  it("opens one person's report, asking for that person only", async () => {
    book((call) =>
      call.url === '/moneybook/report'
        ? ok([{ ...ENTRY(), person_name: 'Ramesh Kumar' }], { total: 1, summary: { you_gave: '1200.00', you_got: '0.00', to_get_now: '1200.00', to_give_now: '0.00', people_to_get: 1, people_to_give: 0 } })
        : undefined
    );
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByText('Ramesh Kumar'));
    await fireEvent.press(await screen.findByTestId('person-report'));
    expect(await screen.findByText('Report · Ramesh Kumar')).toBeTruthy();
    await waitFor(() => expect(calls.find((c) => c.url === '/moneybook/report')?.params).toMatchObject({ person: 'p1' }));
    expect(await screen.findByTestId('report-entry')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('report-back'));
    expect(await screen.findByTestId('screen-person')).toBeTruthy();
  });

  it('reminds on WhatsApp with the server-written message, and logs it', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    book((call) => {
      if (call.url === '/moneybook/reminders/text') return ok({ text: 'Hi Ramesh, ₹1,200 is pending.' });
      if (call.url === '/moneybook/reminders' && call.method === 'POST') return { status: 201, body: { data: {} } };
      return undefined;
    });
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByText('Ramesh Kumar'));
    await fireEvent.press(await screen.findByTestId('person-remind'));
    await waitFor(() => expect(open).toHaveBeenCalledWith(`https://wa.me/919876543210?text=${encodeURIComponent('Hi Ramesh, ₹1,200 is pending.')}`));
    await waitFor(() => expect(calls.some((c) => c.url === '/moneybook/reminders' && c.method === 'POST')).toBe(true));
    open.mockRestore();
  });

  /**
   * Old dues used the owner's own number of days on the website (the server's
   * setting, `meta.days`) and a fixed 30 on the phone: an owner who set 45 saw
   * different people on each. The phone now asks without `days` first.
   */
  it('takes the Old dues days from the owner\'s setting on the server', async () => {
    book((call) => {
      if (call.url !== '/moneybook/old-dues') return undefined;
      const days = call.params?.days;
      if (days === 90) return ok([person('p1', 'Ramesh Kumar', '1200.00', { last_entry_date: '2026-01-01' })], { page: 1, page_size: 100, total: 1, days: 90 });
      return ok([], { page: 1, page_size: 100, total: 0, days: 45 });
    });
    await renderApp({ signedIn: true });
    await screen.findByText('Ramesh Kumar');
    await fireEvent.press(screen.getByTestId('tab-oldDues'));
    expect(await screen.findByTestId('old-due-row')).toBeTruthy();
    expect(screen.getAllByText('Over 90 days').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Over 45 days').length).toBeGreaterThan(0);
    const asked = calls.filter((c) => c.url === '/moneybook/old-dues').map((c) => c.params?.days);
    expect(asked).toEqual([undefined, 90]);
  });

  /** The website's Reminders log says which way a reminder went and what it said; the phone's Reminded rows now do too. */
  it('shows how a reminder went and its words on a Reminded row', async () => {
    book((call) => {
      if (call.url === '/moneybook/reminders' && call.method === 'GET')
        return ok([{ id: 'r1', person_id: 'p1', person_name: 'Ramesh Kumar', tone: 'polite', channel: 'whatsapp', text: 'Hi Ramesh, ₹1,200 is pending.', opened_at: `${todayIst()}T09:00:00+00:00` }], { page: 1, page_size: 100, total: 1 });
      return undefined;
    });
    await renderApp({ signedIn: true });
    await screen.findByText('Ramesh Kumar');
    await fireEvent.press(screen.getByTestId('tab-reminders'));
    await fireEvent.press(await screen.findByText('Reminded'));
    expect(await screen.findByText(/WhatsApp · Hi Ramesh, ₹1,200 is pending\./)).toBeTruthy();
  });

  /**
   * The promised day (owner, 11 Dec): Reminders sorts people into Late, Due
   * today and Coming, and opens on Late, so the person to chase is first.
   */
  it('buckets people by the day they promised, late first', async () => {
    const today = todayIst();
    const shift = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
    book((call) => {
      if (call.url === '/moneybook/people') return ok([
        person('p1', 'Ramesh Kumar', '1200.00', { mobile: '9876543210', promise_on: shift(-2) }),
        person('p2', 'Sita Devi', '500.00', { mobile: '9876543211', promise_on: today }),
        person('p3', 'Mohan Lal', '800.00', { mobile: '9876543212', promise_on: shift(5) }),
        person('p4', 'Paid Up', '-100.00', { promise_on: shift(-1) }),
      ], PEOPLE_META(4));
      if (call.url === '/moneybook/reminders') return ok([], { page: 1, page_size: 100, total: 0 });
      return undefined;
    });
    await renderApp({ signedIn: true });
    await screen.findByText('Ramesh Kumar');
    await fireEvent.press(screen.getByTestId('tab-reminders'));
    expect(await screen.findByText('Late · 1')).toBeTruthy();
    expect(screen.getByText('Due today · 1')).toBeTruthy();
    expect(screen.getByText('Coming · 1')).toBeTruthy();
    await waitFor(() => expect(screen.getAllByTestId('reminder-row')).toHaveLength(1));
    expect(screen.getByText(/Promised .* · late/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('reminder-chips-coming'));
    await waitFor(() => expect(screen.getByText('Mohan Lal')).toBeTruthy());
    expect(screen.queryByText('Paid Up')).toBeNull();
  });

  it('sets the day a person promised to pay', async () => {
    const tomorrow = new Date(Date.parse(`${todayIst()}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    book((call) =>
      call.url === '/moneybook/people/p1' && call.method === 'PATCH'
        ? ok(person('p1', 'Ramesh Kumar', '1200.00', { mobile: '9876543210', promise_on: tomorrow }))
        : undefined,
    );
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByText('Ramesh Kumar'));
    await fireEvent.press(await screen.findByTestId('person-promise'));
    await fireEvent.press(await screen.findByTestId('promise-1'));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.data).toEqual({ promise_on: tomorrow }));
    expect(await screen.findByText(/^Promised to pay /)).toBeTruthy();
  });

  it('moves between the five tabs', async () => {
    book((call) => {
      if (call.url === '/moneybook/report') return ok([], { page: 1, page_size: 100, total: 0, summary: { you_gave: '0.00', you_got: '0.00', to_get_now: '0', to_give_now: '0', people_to_get: 0, people_to_give: 0 } });
      if (call.url === '/moneybook/old-dues') return ok([], { page: 1, page_size: 100, total: 0, days: 30 });
      if (call.url === '/moneybook/reminders') return ok([], { page: 1, page_size: 100, total: 0 });
      return undefined;
    });
    await renderApp({ signedIn: true });
    await screen.findByText('Ramesh Kumar');
    await fireEvent.press(screen.getByTestId('tab-reminders'));
    expect(await screen.findByTestId('screen-reminders')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('tab-report'));
    expect(await screen.findByText('No entries in this period')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('tab-oldDues'));
    expect(await screen.findByText('No old dues')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('tab-more'));
    expect(await screen.findByTestId('more-sign-out')).toBeTruthy();
  });
});

describe('the amount pad', () => {
  it.each([
    ['', '0', '0'],
    ['0', '5', '5'],
    ['12', '.', '12.'],
    ['12.5', '.', '12.5'],
    ['12.50', '7', '12.50'],
    ['', '.', '0.'],
    ['123', '⌫', '12'],
    ['10000000', '0', '10000000'],
  ])('%s then %s gives %s', (current, key, next) => {
    expect(typeKey(current, key)).toBe(next);
  });
});

