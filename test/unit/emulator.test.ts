import { describe, expect, it } from 'vitest';
import { emulatorHost } from '../../src/lib/emulator';

describe('emulatorHost', () => {
  it('is off unless switched on', () => {
    expect(emulatorHost('development', {})).toBeNull();
    expect(emulatorHost('development', { useEmulator: 'false', host: '192.168.0.2' })).toBeNull();
  });

  it('defaults to the host machine as seen from the Android emulator', () => {
    expect(emulatorHost('development', { useEmulator: 'true' })).toBe('10.0.2.2');
    expect(emulatorHost('development', { useEmulator: 'true', host: '' })).toBe('10.0.2.2');
  });

  it('uses the given host, for a physical device', () => {
    expect(emulatorHost('development', { useEmulator: 'true', host: '192.168.0.2' })).toBe('192.168.0.2');
  });

  it('is never used by a production build', () => {
    expect(emulatorHost('production', { useEmulator: 'true', host: '192.168.0.2' })).toBeNull();
    expect(emulatorHost(undefined, { useEmulator: 'true' })).toBeNull();
  });
});
