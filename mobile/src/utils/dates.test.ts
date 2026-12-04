import { longDay, timeOfDay } from './dates';

describe('longDay', () => {
  /** Hermes has no Hindi calendar data: toLocaleDateString printed "Friday" on a Hindi screen. */
  it('names the day and month in the app language', () => {
    expect(longDay('2026-12-04', 'en')).toBe('Friday, 4 Dec');
    expect(longDay('2026-12-04', 'hi')).toBe('शुक्रवार, 4 दिस');
  });
});

describe('timeOfDay', () => {
  it('is India time whatever the phone zone', () => {
    expect(timeOfDay('2026-12-04T09:10:00Z')).toBe('2:40 pm');
  });
});
