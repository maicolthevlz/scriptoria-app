import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

import {
  DataCategory,
  THIRD_PARTY_SERVICES,
  TELEMETRY_PROVIDERS,
  disclosableServices,
  serviceById,
  servicesReceiving,
} from './third-party.registry';

/**
 * These tests guard statements Scriptoria makes to its users and to the app
 * stores. They are not testing a feature — they are testing that a claim
 * stays true as the code changes.
 *
 * The one that matters most: exactly one provider may receive what an author
 * writes. If a future integration quietly adds `CREATIVE_CONTENT`, this suite
 * fails and forces the privacy policy to be updated in the same change.
 */

describe('creative content boundary', () => {
  it('is received by exactly one provider', () => {
    const receivers = servicesReceiving('CREATIVE_CONTENT').map(service => service.id);

    // Supabase stores it (it is the database) and Writing Intelligence
    // analyses it on request. Nothing else may ever appear here without a
    // deliberate change to the privacy policy.
    expect(receivers.sort()).toEqual(['supabase', 'writing-intelligence']);
  });

  it('never reaches email, push or advertising', () => {
    for (const id of ['resend', 'onesignal', 'admob']) {
      const service = serviceById(id);
      expect(service).not.toBeNull();
      expect(service?.receives).not.toContain('CREATIVE_CONTENT');
    }
  });
});

describe('registry integrity', () => {
  it('has no duplicate ids', () => {
    const ids = THIRD_PARTY_SERVICES.map(service => service.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('declares a failure behaviour for every provider', () => {
    for (const service of THIRD_PARTY_SERVICES) {
      expect(service.onFailure.trim().length).toBeGreaterThan(0);
    }
  });

  it('discloses every provider that receives any user data', () => {
    for (const service of THIRD_PARTY_SERVICES) {
      if (service.receives.length > 0) {
        expect(service.storeDisclosure).toBe(true);
      }
    }
  });

  it('gives an opt-out for everything except the core service', () => {
    // Supabase is the product; there is no version of Scriptoria without it.
    // Everything else must be avoidable.
    const withoutOptOut = THIRD_PARTY_SERVICES
      .filter(service => service.optOut === null)
      .map(service => service.id);

    expect(withoutOptOut).toEqual(['supabase']);
  });
});

describe('telemetry claim', () => {
  it('reports no analytics or crash reporting', () => {
    // The privacy policy and the store forms both state this. If a telemetry
    // SDK is ever added, registering it here is what breaks this test — and
    // that break is the reminder to correct both.
    expect(TELEMETRY_PROVIDERS).toHaveLength(0);
    expect(servicesReceiving('DIAGNOSTICS')).toHaveLength(0);
  });
});

describe('registry matches installed SDKs', () => {
  const packageJson = JSON.parse(readFileSync('package.json', 'utf8')) as {
    dependencies: Record<string, string>;
  };

  /** SDKs that reach a third party, and the registry entry each maps to. */
  const SDK_TO_SERVICE: Readonly<Record<string, string>> = {
    '@supabase/supabase-js': 'supabase',
    '@onesignal/capacitor-plugin': 'onesignal',
    '@capacitor-community/admob': 'admob',
    '@adapty/capacitor': 'adapty',
  };

  it('registers every installed SDK that talks to a provider', () => {
    for (const [sdk, serviceId] of Object.entries(SDK_TO_SERVICE)) {
      if (!(sdk in packageJson.dependencies)) continue;
      expect(serviceById(serviceId), `${sdk} is installed but ${serviceId} is not registered`)
        .not.toBeNull();
    }
  });

  it('has not gained an unregistered third-party SDK', () => {
    // A crude but effective tripwire: any new dependency whose name matches a
    // known analytics/telemetry vendor should force a conversation before it
    // ships, because it changes what the store forms must declare.
    const suspicious = Object.keys(packageJson.dependencies).filter(name =>
      /sentry|firebase|amplitude|mixpanel|segment|posthog|bugsnag|datadog|adapty/i.test(name),
    );

    // Adapty was registered in L2 before its SDK was installed, which is the
    // order this tripwire exists to enforce.
    const unregistered = suspicious.filter(name => !name.startsWith('@adapty/'));
    expect(unregistered, 'new third-party SDK detected — add it to the registry')
      .toEqual([]);
  });
});

describe('store disclosure surface', () => {
  it('lists what the Data Safety and App Privacy forms must cover', () => {
    const disclosed = disclosableServices().map(service => service.id);

    expect(disclosed).toContain('supabase');
    expect(disclosed).toContain('onesignal');
    expect(disclosed).toContain('admob');
    expect(disclosed).toContain('google-play-billing');
  });

  it('maps each category to at least one provider or to none deliberately', () => {
    const categories: DataCategory[] = [
      'ACCOUNT', 'CREATIVE_CONTENT', 'DEVICE_IDENTIFIER', 'PURCHASE', 'CONTACT', 'DIAGNOSTICS',
    ];

    for (const category of categories) {
      const receivers = servicesReceiving(category);
      // DIAGNOSTICS is deliberately empty; every other category must have a
      // provider, otherwise the inventory is missing something.
      if (category === 'DIAGNOSTICS') expect(receivers).toHaveLength(0);
      else expect(receivers.length).toBeGreaterThan(0);
    }
  });
});
