import { NativeModules } from 'react-native';

import { asFormFile, canPickPhoto, canScan, pickPhoto, scanCode } from './media';

/** A phone without the module (iOS, or a JS test) must look exactly as before: no buttons, no throws. */
describe('ADR-065 media wrapper', () => {
  afterEach(() => {
    delete NativeModules.YkMedia;
  });

  it('offers nothing where the module is absent', async () => {
    expect(await canScan()).toBe(false);
    expect(await scanCode()).toBeNull();
    expect(canPickPhoto()).toBe(false);
    expect(await pickPhoto('camera')).toBeNull();
  });

  it('trims a scan and treats blank as cancelled', async () => {
    NativeModules.YkMedia = { scan: jest.fn().mockResolvedValueOnce('  8901030 ').mockResolvedValueOnce('   ') };
    expect(await scanCode()).toBe('8901030');
    expect(await scanCode()).toBeNull();
  });

  it('sends a picked photo as the file part React Native uploads', () => {
    expect(asFormFile({ uri: 'file:///c/p.jpg', name: 'p.jpg', type: 'image/jpeg', size: 1 })).toEqual({ uri: 'file:///c/p.jpg', name: 'p.jpg', type: 'image/jpeg' });
  });
});
