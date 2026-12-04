import type { Landing } from '../types';

import { entryDestination, WEB_PATHS } from './entryRoute';

/**
 * The web's `entryRoute` cases (landing.test.ts, owner 18 Nov 2026), asked of
 * the app's port. If the web's rule changes, these are the tests that say the
 * app still sends a person somewhere else.
 */
describe('entryDestination', () => {
  const app: Landing = { kind: 'app', tenantId: 't1', app: 'shop', path: '/dashboard' };

  /** Without this, a person with no starred business opens a business they never chose. */
  it('opens Money Book when no business is starred', () => {
    expect(entryDestination(app, [{ isDefault: false, primaryApp: '', status: 'active' }])).toEqual({ screen: 'moneybook' });
    expect(entryDestination({ kind: 'no_business' }, [])).toEqual({ screen: 'moneybook' });
    expect(entryDestination({ kind: 'choose_business' }, [{ isDefault: false, primaryApp: '', status: 'active' }])).toEqual({
      screen: 'moneybook',
    });
    expect(entryDestination(null, [])).toEqual({ screen: 'moneybook' });
  });

  it('opens a starred business on its Home, where the web would open its dashboard', () => {
    expect(entryDestination(app, [{ isDefault: true, primaryApp: 'shop', status: 'active' }])).toEqual({
      screen: 'business',
    });
  });

  it('opens Money Book in the app when the starred landing IS Money Book', () => {
    const khata: Landing = { kind: 'app', tenantId: 't1', path: `${WEB_PATHS.KHATA}/report` };
    expect(entryDestination(khata, [{ isDefault: true, primaryApp: 'moneybook', status: 'active' }])).toEqual({
      screen: 'moneybook',
    });
  });

  /** Setup marks a first business default with no app: that is not a star. */
  it('does not count the default setup gives a first business as a star', () => {
    expect(entryDestination(app, [{ isDefault: true, primaryApp: '', status: 'active' }])).toEqual({ screen: 'moneybook' });
  });

  it('ignores a starred business that is not active', () => {
    expect(entryDestination(app, [{ isDefault: true, primaryApp: 'shop', status: 'suspended' }])).toEqual({
      screen: 'moneybook',
    });
  });

  it('keeps a password change, an operator and an invitation on their own pages', () => {
    expect(entryDestination({ kind: 'set_password' }, [])).toEqual({ screen: 'web', path: '/set-password' });
    expect(entryDestination({ kind: 'admin' }, [])).toEqual({ screen: 'web', path: '/admin/tenants' });
    // The web's chooser is the phone's hub, which lists invitations too.
    expect(entryDestination({ kind: 'invitation' }, [])).toEqual({ screen: 'hub' });
  });

  it('clamps an onboarding step as the web does', () => {
    const setup: Landing = { kind: 'business_setup', tenantId: 't', step: 9 };
    expect(entryDestination(setup, [{ isDefault: true, primaryApp: 'shop', status: 'active' }])).toEqual({
      screen: 'web',
      path: '/onboarding/step/4',
    });
  });
});
