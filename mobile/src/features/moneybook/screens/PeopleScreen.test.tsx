import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok, type FakeCall } from '../../../test/fakeApi';
import { PEOPLE_META, person, renderApp, SESSION } from '../../../test/renderApp';
import { todayIst } from '../../../utils/dates';

/** The People list, signed in, through the real store and transport. */
const withPeople = (people: (call: FakeCall) => ReturnType<typeof ok> | ReturnType<typeof apiError>) =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(SESSION);
    if (call.url === '/moneybook/people') return people(call);
    return apiError(404, 'not_found');
  });

describe('PeopleScreen', () => {
  it('shows the two figures and each row in the web\'s words', async () => {
    withPeople(() =>
      ok(
        [
          person('p1', 'Ramesh Kumar', '4500.00', { last_entry_date: todayIst(), last_entry_note: 'Rent share' }),
          person('p2', 'Sita Devi', '-1500.00'),
          person('p3', 'Mohan', '0.00'),
        ],
        PEOPLE_META(3)
      )
    );
    await renderApp({ signedIn: true });
    expect(await screen.findByText('Ramesh Kumar')).toBeTruthy();
    expect(screen.getByText('Today · Rent share')).toBeTruthy();
    // Once as the To get figure, once on the row.
    expect(screen.getAllByText('₹4,500')).toHaveLength(2);
    expect(screen.getAllByText('₹1,500')).toHaveLength(2);
    // The settled row says it (the Settled choice now lives in the Filter sheet).
    expect(screen.getAllByText('Settled').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('No entries yet')).toHaveLength(2);
    // The rows' sides AND the figure labels both say To get / To give.
    expect(screen.getAllByText('To get').length).toBeGreaterThanOrEqual(2);
  });

  it('invites the first person on an empty book and hides the search', async () => {
    withPeople(() => ok([], PEOPLE_META(0)));
    await renderApp({ signedIn: true });
    expect(await screen.findByText('Your Money Book is empty')).toBeTruthy();
    expect(screen.queryByTestId('moneybook-search')).toBeNull();
  });

  /** The web's PTY-02 lesson: a control that lights up is not a control that filters — assert the request. */
  it('searches on the server, debounced, and says when nobody matches', async () => {
    withPeople(({ params }) =>
      params?.q ? ok([], PEOPLE_META(0)) : ok([person('p1', 'Ramesh', '10.00')], PEOPLE_META(1))
    );
    await renderApp({ signedIn: true });
    await screen.findByText('Ramesh');
    await fireEvent.changeText(screen.getByTestId('moneybook-search'), 'Zed');
    expect(await screen.findByText('No one called “Zed”')).toBeTruthy();
    expect(screen.getByText('Check the spelling, or add them now.')).toBeTruthy();
    expect(screen.getByText('Add “Zed”')).toBeTruthy();
    expect(calls.some((c) => c.url === '/moneybook/people' && c.params?.q === 'Zed')).toBe(true);
  });

  it('sends the chosen filter and sort to the server', async () => {
    withPeople(() => ok([person('p1', 'Ramesh', '10.00')], PEOPLE_META(1)));
    await renderApp({ signedIn: true });
    await screen.findByText('Ramesh');
    // Components v2: both live in the Filter sheet opened from the search pill.
    await fireEvent.press(screen.getByTestId('moneybook-filter'));
    await fireEvent.press(await screen.findByTestId('moneybook-filters-give'));
    await fireEvent.press(screen.getByTestId('moneybook-filter'));
    const sheet = await screen.findByTestId('action-sheet');
    await fireEvent.press(within(sheet).getByText('Name, A to Z'));
    await waitFor(() =>
      expect(calls.some((c) => c.params?.balance === 'give' && c.params?.sort === 'name')).toBe(true)
    );
  });

  it('loads the next page as the list nears its end, keeping what is on screen', async () => {
    withPeople(({ params }) =>
      params?.page === 2
        ? ok([person('p26', 'Page Two', '1.00')], PEOPLE_META(26, 2))
        : ok(Array.from({ length: 25 }, (_, i) => person(`p${i}`, `Person ${i}`, '1.00')), PEOPLE_META(26))
    );
    const { store } = await renderApp({ signedIn: true });
    await screen.findByText('Person 0');
    await fireEvent(screen.getByTestId('moneybook-list'), 'onEndReached');
    // The list is virtualised, so row 26 is asserted in the store, not on screen.
    await waitFor(() => expect(store.getState().moneybook.people?.rows).toHaveLength(26));
    expect(store.getState().moneybook.people?.rows[25].name).toBe('Page Two');
    expect(calls.filter((c) => c.params?.page === 2)).toHaveLength(1);
    expect(screen.getByText('Person 0')).toBeTruthy();
  });

  it('says it failed and retries on Try again', async () => {
    let fail = true;
    withPeople(() => (fail ? apiError(500, 'server_error') : ok([person('p1', 'Back', '1.00')], PEOPLE_META(1))));
    await renderApp({ signedIn: true });
    expect(await screen.findByText('Could not load this')).toBeTruthy();
    fail = false;
    await fireEvent.press(screen.getByTestId('moneybook-retry'));
    expect(await screen.findByText('Back')).toBeTruthy();
  });
});

describe('PeopleScreen when a later load fails', () => {
  /** Silent before: a failed refresh with the book showing said nothing at all. */
  it('keeps the list and says "no signal" in the snackbar', async () => {
    let offline = false;
    installFakeApi((call) => {
      if (call.url === '/auth/me') return ok(SESSION);
      if (offline) throw Object.assign(new Error('Network Error'), { isAxiosError: true });
      return ok([person('p1', 'Still Here', '1.00')], PEOPLE_META(1));
    });
    await renderApp({ signedIn: true });
    await screen.findByText('Still Here');
    offline = true;
    const list = screen.getByTestId('moneybook-list');
    await act(async () => {
      list.props.refreshControl.props.onRefresh();
    });
    expect(await screen.findByTestId('snackbar')).toHaveTextContent('No signal — showing saved data');
    expect(screen.getByText('Still Here')).toBeTruthy();
  });

  /** `load` must not change identity when the first page lands, or the list fetches twice. */
  it('asks for the first page once', async () => {
    withPeople(() => ok([person('p1', 'Once', '1.00')], PEOPLE_META(1)));
    await renderApp({ signedIn: true });
    await screen.findByText('Once');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 400));
    });
    expect(calls.filter((c) => c.url === '/moneybook/people')).toHaveLength(1);
  });
});

describe('PeopleScreen in Hindi', () => {
  /** The account's language wins over the phone's, as on the web; money stays Latin digits. */
  it('draws the book in Hindi for a Hindi account, with Latin-digit rupees', async () => {
    installFakeApi((call) => {
      if (call.url === '/auth/me') return ok({ ...SESSION, user: { ...SESSION.user, locale: 'hi' } });
      return ok([person('p1', 'रमेश', '4500.00')], PEOPLE_META(1));
    });
    await renderApp({ signedIn: true });
    expect(await screen.findByText('मनी बुक')).toBeTruthy();
    expect(screen.getByText('लोग')).toBeTruthy();
    expect(screen.getAllByText('लेने हैं').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('₹4,500')).toHaveLength(2);
  });
});
