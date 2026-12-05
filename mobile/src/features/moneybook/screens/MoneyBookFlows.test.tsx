import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';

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
    expect(screen.getByText('You will get')).toBeTruthy();
    expect(await screen.findByText('Cement bags')).toBeTruthy();
    // The entry's line: its time in India, and the balance after it.
    expect(screen.getByText('2:40 pm · Balance ₹1,200')).toBeTruthy();
  });

  /** The amount is typed on the screen's own pad; the POST carries exactly what was typed. */
  it('writes a You got entry and returns to the person with the new balance', async () => {
    book((call) =>
      call.url === '/moneybook/people/p1/entries' && call.method === 'POST'
        ? { status: 201, body: { data: ENTRY({ id: 'e2', kind: 'got', amount: '500.00', note: '', balance_after: '700.00' }), meta: { person: person('p1', 'Ramesh Kumar', '700.00') } } }
        : undefined
    );
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByText('Ramesh Kumar'));
    await fireEvent.press(await screen.findByTestId('person-got'));
    for (const key of ['5', '0', '0']) await fireEvent.press(screen.getByTestId(`key-${key}`));
    expect(screen.getByTestId('entry-amount')).toHaveTextContent('₹500');
    expect(screen.getByText('After this: you will get ₹700')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('entry-save'));
    await waitFor(() => expect(screen.getByTestId('screen-person')).toBeTruthy());
    const post = calls.find((c) => c.method === 'POST');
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

