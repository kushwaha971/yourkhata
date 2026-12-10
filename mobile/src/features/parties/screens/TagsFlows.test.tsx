import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { PEOPLE_META, renderApp, SESSION } from '../../../test/renderApp';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const TAGS = [
  { id: 'g1', name: 'Route 2', color: 'viz-2', party_count: 34 },
  { id: 'g2', name: 'Camp Area', color: null, party_count: 1 },
  { id: 'g3', name: 'old', color: 'viz-8', party_count: 0 },
];

type Reply = { status: number; body: unknown };
const server = (over: (c: { url: string; method: string; data?: Record<string, unknown> }) => Reply | null = () => null, me: object = ME) =>
  installFakeApi((call) => {
    const mine = over(call);
    if (mine) return mine;
    if (call.url === '/auth/me') return ok(me);
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/parties') return ok([], PEOPLE_META(0));
    if (call.url === '/parties/tags' && call.method === 'GET') return ok(TAGS);
    if (call.url === '/parties/tags/g3?dry_run=true') return ok({ party_count: 0 });
    if (call.url === '/parties/tags/g1?dry_run=true') return new Promise<Reply>(() => undefined); // still in flight
    return apiError(404, 'not_found');
  });

const open = async () => {
  await renderApp({ signedIn: true });
  await fireEvent.press(await screen.findByTestId('tab-parties'));
  await fireEvent.press(await screen.findByTestId('parties-tags'));
  await screen.findByTestId('tags-list');
};
const menu = async (name: string) => {
  const rows = screen.getAllByTestId('tag-row');
  const i = rows.findIndex((r) => String(r.props.accessibilityLabel).includes(name));
  await fireEvent.press(screen.getAllByTestId('tag-more')[Math.max(0, i)]!);
};

/** Dev's /parties/tags (PTY-05 FR-7) on the phone. */
describe('Tags', () => {
  it('lists every tag with its contacts, the ceiling stated, sorted by name', async () => {
    server();
    await open();
    expect(screen.getByText('3 of 200 tags used')).toBeTruthy();
    expect(screen.getByText('34 contacts')).toBeTruthy();
    expect(screen.getByText('1 contact')).toBeTruthy();
    expect(screen.getByText('Not used yet')).toBeTruthy();
    const names = screen.getAllByTestId('tag-row').map((r) => r.props.accessibilityLabel as string);
    expect(names[0]).toContain('Camp Area');
  });

  /** The count is the way to the contacts: Customers, filtered by the tag. */
  it('opens Customers filtered by the tag', async () => {
    server();
    await open();
    await fireEvent.press(screen.getByText('34 contacts'));
    await waitFor(() => expect(calls.filter((c) => c.url === '/parties').map((c) => c.params?.tag)).toContain('Route 2'));
  });

  /** A comma would split `?tag=A,B` into tags that do not exist (EC-14). */
  it('refuses a comma, and says when a new tag already existed', async () => {
    server((c) => (c.url === '/parties/tags' && c.method === 'POST' ? { status: 200, body: { data: { id: 'g2', name: 'Camp Area', color: null } } } : null));
    await open();
    await fireEvent.press(screen.getByTestId('tags-new'));
    await fireEvent.changeText(screen.getByTestId('tag-name'), 'Camp, East');
    expect(screen.getByText('Commas and semicolons are not allowed.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('tag-save'));
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    await fireEvent.changeText(screen.getByTestId('tag-name'), 'camp area');
    await fireEvent.press(screen.getByTestId('tag-save'));
    expect(await screen.findByText('“Camp Area” already existed, so it was used.')).toBeTruthy();
  });

  /** A rename onto a name that exists is offered as the merge it is. */
  it('offers Merge when a rename collides', async () => {
    server((c) => {
      if (c.url === '/parties/tags/g3' && c.method === 'PATCH') return apiError(409, 'tag_name_taken', { existing_tag_id: 'g1' });
      if (c.url === '/parties/tags/g3/merge') return ok({ id: 'g1', name: 'Route 2', color: 'viz-2' });
      return null;
    });
    await open();
    await menu('old');
    await fireEvent.press(await screen.findByTestId('tag-rename'));
    await fireEvent.changeText(screen.getByTestId('tag-name'), 'Route 2');
    await fireEvent.press(screen.getByTestId('tag-save'));
    await fireEvent.press(await screen.findByTestId('tag-merge-instead'));
    await waitFor(() => expect(calls.find((c) => c.url === '/parties/tags/g3/merge')?.data).toEqual({ into_tag_id: 'g1' }));
  });

  /** "Checking…" until the server's count lands — never a false "No contact is using it". */
  it('states the server\'s count before a delete', async () => {
    server((c) => (c.url === '/parties/tags/g3' && c.method === 'DELETE' ? { status: 204, body: {} } : null));
    await open();
    await menu('Route 2');
    await fireEvent.press(await screen.findByTestId('tag-delete'));
    expect(await screen.findByText('Checking how many contacts use it…')).toBeTruthy();
    expect(screen.getByTestId('tag-delete-confirm').props.accessibilityState?.disabled).toBe(true);
  });

  it('hides New and the menu without the rights', async () => {
    server(() => null, { ...ME, permissions: ['parties.party.read'] });
    await open();
    expect(screen.queryByTestId('tags-new')).toBeNull();
    expect(screen.queryByTestId('tag-more')).toBeNull();
  });
});
