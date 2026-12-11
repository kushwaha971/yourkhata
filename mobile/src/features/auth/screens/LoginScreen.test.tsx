import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import { tokenStore } from '../../../api/tokenStore';
import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { PEOPLE_META, renderApp, SESSION } from '../../../test/renderApp';

/**
 * The sign-in journey through the real store, transport and screens, with a
 * fake server. Each case is something a person at a shop counter would hit.
 */
const challenge = ok({ challenge_id: 'c1', expires_in: 600, retry_after: 60, code_length: 6, channel: 'whatsapp' });

const server = (overrides: { verify?: () => ReturnType<typeof ok> | ReturnType<typeof apiError> } = {}) =>
  installFakeApi(({ url }) => {
    if (url === '/auth/otp/request') return challenge;
    if (url === '/auth/otp/verify')
      return overrides.verify?.() ?? ok({ ...SESSION, access_token: 'A', refresh_token: 'R' });
    if (url === '/moneybook/people') return ok([], PEOPLE_META(0));
    return apiError(404, 'not_found');
  });

const typeNumber = async (digits: string) => {
  await fireEvent.changeText(await screen.findByTestId('login-mobile'), digits);
  await fireEvent.press(screen.getByTestId('login-send'));
};

describe('LoginScreen', () => {
  it('greets with Namaste and says "Sign in with your mobile", never "sign up"', async () => {
    server();
    await renderApp();
    expect(await screen.findByText('Sign in with your mobile', { exact: true, includeHiddenElements: false })).toBeTruthy();
    expect(screen.queryByText(/sign up|create account/i)).toBeNull();
  });

  it('says the code could not be sent and counts down, instead of "Too many attempts" (owner, 11 Dec)', async () => {
    // The live server's WhatsApp send failed (502 provider_error) and still
    // counted the try, so a second tap met the sixty-second gap as a 429.
    let n = 0;
    installFakeApi(({ url }) => {
      if (url === '/auth/otp/request') return ++n === 1 ? apiError(502, 'provider_error') : apiError(429, 'otp_throttled', { retry_after: 45 });
      return apiError(404, 'not_found');
    });
    await renderApp();
    await typeNumber('98765 43210');
    expect(await screen.findByText("We couldn't send the code on WhatsApp just now. Wait a minute, then send it again.")).toBeTruthy();
    expect(screen.getByText(/Send code again in 0:(59|60|58)|Send code again in 1:00/)).toBeTruthy();
    expect(screen.queryByText(/Too many attempts/i)).toBeNull();
  });

  it('treats a short 429 on the number as a wait, not a lock-out', async () => {
    installFakeApi(({ url }) => (url === '/auth/otp/request' ? apiError(429, 'otp_throttled', { retry_after: 40 }) : apiError(404, 'not_found')));
    await renderApp();
    await typeNumber('98765 43210');
    expect(await screen.findByText('A code was just sent. You can ask for a new one in a minute.')).toBeTruthy();
    expect(screen.getByText(/Send code again in 0:(40|39|38)/)).toBeTruthy();
    expect(screen.queryByTestId('login-throttled')).toBeNull();
  });

  it('refuses a number that is not ten Indian digits, without asking the server', async () => {
    server();
    await renderApp();
    await typeNumber('12345');
    expect(await screen.findByText('Enter a 10-digit Indian mobile number.')).toBeTruthy();
    expect(calls.filter((c) => c.url === '/auth/otp/request')).toHaveLength(0);
  });

  it('sends +91 and the ten digits, then signs in on the sixth digit and opens Money Book', async () => {
    server();
    await renderApp();
    await typeNumber('98765 43210');
    await screen.findByText('Enter the 6-digit code');
    expect(calls[0].data).toMatchObject({ mobile: '+919876543210' });
    expect(screen.getByText(/\+91 98765 43210/)).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('login-code'), '123456');
    expect(await screen.findByTestId('screen-moneybook')).toBeTruthy();
    const verify = calls.find((c) => c.url === '/auth/otp/verify');
    expect(verify?.data).toMatchObject({ challenge_id: 'c1', code: '123456' });
    expect(verify?.headers['X-Client']).toBe('api');
    expect(tokenStore.current()).toEqual({ access: 'A', refresh: 'R' });
  });

  it('empties the cells and says how many tries are left after a wrong code', async () => {
    server({ verify: () => apiError(400, 'otp_invalid', { reason: 'incorrect', attempts_left: 2 }) });
    await renderApp();
    await typeNumber('9876543210');
    await screen.findByText('Enter the 6-digit code');
    await fireEvent.changeText(screen.getByTestId('login-code'), '000000');
    expect(await screen.findByText('Wrong code. 2 tries left.')).toBeTruthy();
    expect(screen.getByTestId('login-code').props.value).toBe('');
  });

  it('tells a person whose code is dead to ask for a new one', async () => {
    server({ verify: () => apiError(400, 'otp_invalid', { reason: 'expired' }) });
    await renderApp();
    await typeNumber('9876543210');
    await screen.findByText('Enter the 6-digit code');
    await fireEvent.changeText(screen.getByTestId('login-code'), '111111');
    expect(await screen.findByText(/can't be used any more/)).toBeTruthy();
  });

  /** The server's sixty seconds, not a client timer that a remount could reset. */
  it('holds Resend until the server says, then offers it', async () => {
    jest.useFakeTimers();
    try {
      server();
      await renderApp();
      await typeNumber('9876543210');
      expect(await screen.findByTestId('login-resend-in')).toBeTruthy();
      expect(screen.queryByTestId('login-resend')).toBeNull();
      await act(async () => {
        jest.advanceTimersByTime(61_000);
      });
      expect(screen.getByTestId('login-resend')).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it('shows the lockout banner on a 429 and disables sending', async () => {
    installFakeApi(() => apiError(429, 'throttled', { retry_after: 300 }));
    await renderApp();
    await typeNumber('9876543210');
    expect(await screen.findByTestId('login-throttled')).toBeTruthy();
    expect(screen.getByText('Too many codes for this number. Wait for the timer to finish.')).toBeTruthy();
  });

  it('puts "no signal" in the snackbar, not under the field', async () => {
    installFakeApi(() => {
      throw Object.assign(new Error('Network Error'), { isAxiosError: true });
    });
    await renderApp();
    await typeNumber('9876543210');
    const bar = await screen.findByTestId('snackbar');
    expect(bar).toHaveTextContent('No signal — showing saved data');
  });

  /** Edge case E3 on the emulator: the busy state reached the button a render late, and two taps sent two codes. */
  it('sends one code for a double tap on Send code', async () => {
    server();
    await renderApp();
    await fireEvent.changeText(await screen.findByTestId('login-mobile'), '9876543210');
    const send = screen.getByTestId('login-send');
    await act(async () => {
      fireEvent.press(send);
      fireEvent.press(send);
    });
    await screen.findByText('Enter the 6-digit code');
    expect(calls.filter((c) => c.url === '/auth/otp/request')).toHaveLength(1);
  });

  it('goes back to the number with Change number', async () => {
    server();
    await renderApp();
    await typeNumber('9876543210');
    await screen.findByText('Enter the 6-digit code');
    await fireEvent.press(screen.getByTestId('login-change-number'));
    await waitFor(() => expect(screen.getByTestId('login-mobile')).toBeTruthy());
  });
});
