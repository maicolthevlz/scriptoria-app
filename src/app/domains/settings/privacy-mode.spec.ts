import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { PrivacyModeService } from './privacy-mode.service';

/**
 * Privacy Mode's contract is small but load-bearing: the DOM flag is what
 * every surface reacts to, so if the service and `<html>` ever disagree the
 * blur silently stops applying — and the failure mode is "the author thinks
 * their screen is hidden when it is not".
 *
 * The suite runs on the `node` environment, so `document` and `localStorage`
 * are stubbed here rather than pulling jsdom in for one service. The stubs
 * mirror only what the service actually touches.
 */

interface Stubs {
  readonly dataset: Record<string, string>;
  readonly store: Map<string, string>;
}

let stubs: Stubs;
let throwOnWrite = false;

beforeEach(() => {
  stubs = { dataset: {}, store: new Map() };
  throwOnWrite = false;

  Reflect.set(globalThis, 'document', {
    documentElement: { dataset: stubs.dataset },
  });

  Reflect.set(globalThis, 'localStorage', {
    getItem: (key: string) => stubs.store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (throwOnWrite) throw new Error('quota exceeded');
      stubs.store.set(key, value);
    },
  });
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'document');
  Reflect.deleteProperty(globalThis, 'localStorage');
});

describe('PrivacyModeService', () => {
  it('starts off and leaves the document unmarked', () => {
    const service = new PrivacyModeService();

    expect(service.enabled()).toBe(false);
    expect(stubs.dataset['privacy']).toBeUndefined();
  });

  it('marks the document when enabled and clears it when disabled', () => {
    const service = new PrivacyModeService();

    service.set(true);
    expect(stubs.dataset['privacy']).toBe('on');

    service.set(false);
    expect(stubs.dataset['privacy']).toBeUndefined();
  });

  it('toggles and reports the resulting state', () => {
    const service = new PrivacyModeService();

    expect(service.toggle()).toBe(true);
    expect(service.enabled()).toBe(true);
    expect(service.toggle()).toBe(false);
    expect(service.enabled()).toBe(false);
  });

  it('persists across a reload', () => {
    new PrivacyModeService().set(true);

    const restored = new PrivacyModeService();
    expect(restored.enabled()).toBe(true);
    expect(stubs.dataset['privacy']).toBe('on');
  });

  it('still hides the screen when storage refuses the write', () => {
    const service = new PrivacyModeService();
    throwOnWrite = true;

    expect(() => service.set(true)).not.toThrow();
    expect(service.enabled()).toBe(true);
    expect(stubs.dataset['privacy']).toBe('on');
  });

  it('ignores a redundant set so the DOM is not thrashed', () => {
    const service = new PrivacyModeService();
    service.set(true);
    service.set(true);

    expect(stubs.dataset['privacy']).toBe('on');
    expect(service.enabled()).toBe(true);
  });
});
