import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { PEOPLE_META, renderApp, SESSION } from '../../../test/renderApp';

const row = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id, membership_id: `m-${id}`, name, role: 'owner', is_default: false, status: 'active', tenant_status: 'active', onboarding_step: 5, primary_app: '', ...over,
});
const ME = { ...SESSION, tenants: [row('t1', 'Old Shop')], active_tenant_id: 't1', landing: { kind: 'choose_business' } };
const NEW = { id: 't9', name: 'Sharma Kirana Store', business_type: 'kirana', state_code: '23', address: { city: 'Indore' }, phone: '+919876543210', gstin: null, onboarding_step: 2 };

const server = (over: (url: string, method: string) => ReturnType<typeof ok> | ReturnType<typeof apiError> | undefined = () => undefined) =>
  installFakeApi((call) => {
    const answer = over(call.url, call.method);
    if (answer) return answer;
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/memberships/apps') return ok([{ tenant_id: 't1', apps: ['shop'] }]);
    if (call.url === '/tenants/resumable') return ok({ tenant: null });
    if (call.url === '/tenants' && call.method === 'POST') return { status: 201, body: { data: { tenant: NEW } } };
    if (call.url === '/auth/switch-tenant') return ok({ ...ME, active_tenant_id: 't9', access_token: 'a9', refresh_token: 'r9' });
    if (call.url === '/tenants/current') return ok(NEW);
    if (call.url === '/moneybook/people') return ok([], PEOPLE_META(0));
    if (call.url === '/reports/dashboard') return ok({ tiles: {}, recent_activity: [], low_stock_items: [], first_use: {} });
    return apiError(404, 'not_found');
  });

const openSetup = async () => {
  await renderApp({ signedIn: true });
  await fireEvent.press(await screen.findByTestId('tab-more'));
  await fireEvent.press(await screen.findByTestId('more-apps'));
  await fireEvent.press(await screen.findByTestId('apps-businesses'));
  await fireEvent.press(await screen.findByTestId('hub-start'));
  return screen.findByTestId('screen-setup-kind');
};

const fillShop = async () => {
  await fireEvent.press(await screen.findByTestId('setup-kind-kirana'));
  await screen.findByTestId('screen-setup-shop');
  await fireEvent.changeText(screen.getByTestId('setup-name'), 'Sharma Kirana Store');
  await fireEvent.changeText(screen.getByTestId('setup-city'), 'Indore');
  await fireEvent.press(screen.getByTestId('setup-state'));
  await screen.findByTestId('setup-state-23');
  await fireEvent.press(screen.getByRole('radio', { name: 'Madhya Pradesh' }));
  await screen.findByText('Madhya Pradesh');
};

describe('setting up a business on the phone', () => {
  /** "Start another business" used to open the website; the phone now has the four steps. */
  it('walks the four steps and makes the business with the server, once', async () => {
    server();
    await openSetup();
    expect(screen.getByText('What do you sell?')).toBeTruthy();
    expect(screen.getByText('Step 1 of 4')).toBeTruthy();
    await fillShop();
    await fireEvent.press(screen.getByTestId('setup-next'));
    await screen.findByTestId('screen-setup-gst');

    const post = calls.filter((c) => c.url === '/tenants' && c.method === 'POST');
    expect(post).toHaveLength(1);
    expect(post[0].data).toMatchObject({ name: 'Sharma Kirana Store', business_type: 'kirana', state_code: '23' });
    expect(post[0].headers['Idempotency-Key']).toBeTruthy();
    // The pair for the new shop is asked for before anything is written against it.
    expect(calls.find((c) => c.url === '/auth/switch-tenant')?.data).toMatchObject({ tenant_id: 't9' });
    expect(calls.find((c) => c.url === '/tenants/current')?.data).toMatchObject({ address: { city: 'Indore' }, onboarding_step: 2 });

    await fireEvent.press(screen.getByTestId('setup-gst'));
    await fireEvent.changeText(screen.getByTestId('setup-gstin'), '23abcde1234f1z8');
    expect(await screen.findByText('We fill your state from it: Madhya Pradesh.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('setup-finish'));
    expect(await screen.findByTestId('screen-setup-ready')).toBeTruthy();
    expect(screen.getByText('Sharma Kirana Store is ready')).toBeTruthy();
    const patches = calls.filter((c) => c.url === '/tenants/current' && c.method === 'PATCH').map((c) => c.data);
    expect(patches).toContainEqual(expect.objectContaining({ gst_type: 'regular', gstin: '23ABCDE1234F1Z8', state_code: '23', onboarding_step: 3 }));
    expect(patches).toContainEqual(expect.objectContaining({ onboarding_step: 4 }));
  });

  /** Back to fix a typo in the name must edit the business, never make a second one. */
  it('edits rather than makes a second business when step 2 is saved again', async () => {
    server();
    await openSetup();
    await fillShop();
    await fireEvent.press(screen.getByTestId('setup-next'));
    await screen.findByTestId('screen-setup-gst');
    await fireEvent.press(screen.getByTestId('setup-back'));
    await screen.findByTestId('screen-setup-shop');
    await fireEvent.changeText(screen.getByTestId('setup-name'), 'Sharma General Store');
    await fireEvent.press(screen.getByTestId('setup-next'));
    await screen.findByTestId('screen-setup-gst');
    expect(calls.filter((c) => c.url === '/tenants' && c.method === 'POST')).toHaveLength(1);
    expect(calls.filter((c) => c.url === '/tenants/current').map((c) => c.data)).toContainEqual(expect.objectContaining({ name: 'Sharma General Store' }));
  });

  it('refuses without a name or a state, and sends nothing', async () => {
    server();
    await openSetup();
    await fireEvent.press(await screen.findByTestId('setup-kind-medical'));
    await fireEvent.press(await screen.findByTestId('setup-next'));
    expect(await screen.findByText("Enter your shop's name.")).toBeTruthy();
    expect(screen.getByText('Choose your state.')).toBeTruthy();
    expect(calls.some((c) => c.url === '/tenants')).toBe(false);
  });

  it('refuses a GSTIN of the wrong shape before asking the server', async () => {
    server();
    await openSetup();
    await fillShop();
    await fireEvent.press(screen.getByTestId('setup-next'));
    await screen.findByTestId('screen-setup-gst');
    await fireEvent.press(screen.getByTestId('setup-gst'));
    await fireEvent.changeText(screen.getByTestId('setup-gstin'), '12345');
    await fireEvent.press(screen.getByTestId('setup-finish'));
    expect(await screen.findByTestId('setup-gstin-error')).toBeTruthy();
    expect(calls.some((c) => (c.data as Record<string, unknown> | undefined)?.onboarding_step === 4)).toBe(false);
  });

  /**
   * The server checks the 15th character; the phone did not, so a number one
   * letter off passed every step and was refused at the end as "Invalid GSTIN".
   * And the refusal stayed red after a corrected number was typed.
   */
  it('refuses a wrong check character at once, and clears it when a right number is typed', async () => {
    server();
    await openSetup();
    await fillShop();
    await fireEvent.press(screen.getByTestId('setup-next'));
    await screen.findByTestId('screen-setup-gst');
    await fireEvent.press(screen.getByTestId('setup-gst'));
    await fireEvent.changeText(screen.getByTestId('setup-gstin'), '23ABCDE1234F1Z5');
    await fireEvent.press(screen.getByTestId('setup-finish'));
    expect(await screen.findByTestId('setup-gstin-error')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('setup-gstin'), '23ABCDE1234F1Z8');
    expect(screen.queryByTestId('setup-gstin-error')).toBeNull();
    expect(screen.getByText('We fill your state from it: Madhya Pradesh.')).toBeTruthy();
  });

  /** The server's GSTIN-taken refusal was English, in the banner, on a Hindi screen. */
  it('says a GSTIN already in use under the field, in its own words', async () => {
    server((url, method) =>
      url === '/tenants/current' && method === 'PATCH' && calls.filter((c) => c.url === '/tenants/current').length > 1
        ? apiError(409, 'gstin_in_use')
        : undefined
    );
    await openSetup();
    await fillShop();
    await fireEvent.press(screen.getByTestId('setup-next'));
    await screen.findByTestId('screen-setup-gst');
    await fireEvent.press(screen.getByTestId('setup-gst'));
    await fireEvent.changeText(screen.getByTestId('setup-gstin'), '23ABCDE1234F1Z8');
    await fireEvent.press(screen.getByTestId('setup-finish'));
    expect(await screen.findByTestId('setup-gstin-error')).toHaveTextContent('This GSTIN is already used by another business', { exact: false });
    expect(screen.queryByTestId('setup-error')).toBeNull();
  });

  it('shows the server\'s own refusal under the field it names', async () => {
    server((url, method) => (url === '/tenants' && method === 'POST' ? apiError(400, 'validation_error', { name: ['A business with this name already exists.'] }) : undefined));
    await openSetup();
    await fillShop();
    await fireEvent.press(screen.getByTestId('setup-next'));
    expect(await screen.findByText('A business with this name already exists.')).toBeTruthy();
    expect(screen.getByTestId('screen-setup-shop')).toBeTruthy();
  });

  /** An unfinished business is continued with what it already has, not started blank. */
  it('fills in an unfinished business', async () => {
    server((url) => (url === '/tenants/resumable' ? ok({ tenant: { ...NEW, name: 'Half Done Store', onboarding_step: 1 } }) : undefined));
    await openSetup();
    await fireEvent.press(await screen.findByTestId('setup-kind-kirana'));
    await waitFor(() => expect(screen.getByTestId('setup-name').props.value).toBe('Half Done Store'));
    expect(screen.getByText('Madhya Pradesh')).toBeTruthy();
  });

  it('opens the new business on its Home when done', async () => {
    server();
    await openSetup();
    await fillShop();
    await fireEvent.press(screen.getByTestId('setup-next'));
    await screen.findByTestId('screen-setup-gst');
    await fireEvent.press(screen.getByTestId('setup-finish'));
    await fireEvent.press(await screen.findByTestId('setup-open'));
    expect(await screen.findByTestId('screen-business-home')).toBeTruthy();
  });

  const fillRest = async () => {
    await screen.findByTestId('screen-setup-shop');
    await fireEvent.changeText(screen.getByTestId('setup-name'), 'Sharma Traders');
    await fireEvent.press(screen.getByTestId('setup-state'));
    await screen.findByTestId('setup-state-23');
    await fireEvent.press(screen.getByRole('radio', { name: 'Madhya Pradesh' }));
    await fireEvent.press(screen.getByTestId('setup-next'));
    await screen.findByTestId('screen-setup-gst');
    return calls.find((c) => c.url === '/tenants' && c.method === 'POST')?.data as Record<string, unknown>;
  };

  /** Owner, 12 Dec 2026: "many options missing" — the website's ten kinds, not six. */
  it('offers all ten of the website\'s shop kinds', async () => {
    server();
    await openSetup();
    for (const k of ['kirana', 'medical', 'electronics', 'garments', 'hardware', 'auto_parts', 'wholesale', 'food', 'jewellery', 'other'])
      expect(screen.getByTestId(`setup-kind-${k}`)).toBeTruthy();
  });

  it('asks "Wholesale of what?" and saves that kind with sells_wholesale', async () => {
    server();
    await openSetup();
    await fireEvent.press(screen.getByTestId('setup-kind-wholesale'));
    expect(await screen.findByText('Wholesale of what?')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('setup-wholesale-garments'));
    expect(await fillRest()).toMatchObject({ business_type: 'garments', sells_wholesale: true });
  });

  it('asks Other which kind, then its needs, and sends the switches', async () => {
    server();
    await openSetup();
    await fireEvent.press(screen.getByTestId('setup-kind-other'));
    await fireEvent.press(await screen.findByTestId('setup-other-agri'));
    await screen.findByTestId('screen-setup-needs');
    await fireEvent.press(screen.getByTestId('setup-needs-next'));
    expect(await fillRest()).toMatchObject({ business_type: 'agri', features: { batches: true, service_items: false, alt_units: false, variants: false } });
  });

  /** Owner, 12 Dec 2026: the State sheet had 36 rows and no search. */
  it('finds a state by typing, in English or Hindi, and says when nothing matches', async () => {
    server();
    await openSetup();
    await fireEvent.press(screen.getByTestId('setup-kind-kirana'));
    await fireEvent.press(await screen.findByTestId('setup-state'));
    await fireEvent.changeText(await screen.findByTestId('setup-state-search'), 'madhya');
    expect(screen.getByTestId('setup-state-23')).toBeTruthy();
    expect(screen.queryByTestId('setup-state-07')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('setup-state-search'), 'दिल्ली');
    expect(screen.getByTestId('setup-state-07')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('setup-state-search'), 'zzz');
    expect(screen.getByTestId('setup-state-none')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('setup-state-search'), 'madhya');
    await fireEvent.press(screen.getByTestId('setup-state-23'));
    expect(await screen.findByText('Madhya Pradesh')).toBeTruthy();
  });
});

