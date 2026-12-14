import * as assert from 'assert';

import {
  CATALOG_TTL_SECONDS,
  CATALOG_VENDORS,
  catalogResolvesUnlistedPicks,
  isCatalogStale,
  mergeCloudModels,
  storedCloudTiers,
  vendorsDueForRefresh,
} from '../cloud-catalog-policy';
import type { CloudRegistry, CloudVendorInfo } from '../llm-registry-types';
import {
  catalogStatusText,
  formatMaxOutput,
  formatModelPrice,
  formatRelativeTime,
  formatTokenCount,
  modelFactsText,
  selectedTierModel,
} from '../settings-webview/cloudCatalog';
import type { CloudVendorRegistryInfo } from '../settings-webview/types';

const NOW = 1_765_650_000;

function vendorInfo(overrides: Partial<CloudVendorInfo> = {}): CloudVendorInfo {
  return {
    display_name: 'Vendor',
    models: [
      { model_id: 'small', name: 'Small', description: '', context_window: 0, recommendation: '' },
      { model_id: 'big', name: 'Big', description: '', context_window: 0, recommendation: '' },
    ],
    fetched_at: null,
    refresh_error: null,
    tier_defaults: { low: 'small', medium: 'small', high: 'big', max: 'big' },
    ...overrides,
  };
}

/** Every catalog vendor with the same entry. */
function registryOf(info: CloudVendorInfo): CloudRegistry {
  return Object.fromEntries(CATALOG_VENDORS.map((v) => [v, info]));
}

const FIXED = {
  openrouter: { low: 'openrouter/auto', medium: 'openrouter/auto', high: 'openrouter/auto', max: 'openrouter/auto' },
  bedrock: { low: 'us.a', medium: 'us.a', high: 'us.a', max: 'us.a' },
};

suite('Cloud catalog staleness', () => {
  test('the shipped snapshot is always stale', () => {
    const registry = registryOf(vendorInfo({ fetched_at: null }));
    for (const vendor of CATALOG_VENDORS) {
      assert.strictEqual(isCatalogStale(registry, vendor, NOW), true, vendor);
    }
  });

  test('a fetch is stale once it is as old as the TTL', () => {
    const fresh = registryOf(vendorInfo({ fetched_at: NOW - CATALOG_TTL_SECONDS + 1 }));
    const old = registryOf(vendorInfo({ fetched_at: NOW - CATALOG_TTL_SECONDS }));
    for (const vendor of CATALOG_VENDORS) {
      assert.strictEqual(isCatalogStale(fresh, vendor, NOW), false, vendor);
      assert.strictEqual(isCatalogStale(old, vendor, NOW), true, vendor);
    }
  });

  test('a server without fetched catalogs is never asked to refresh', () => {
    const info = vendorInfo();
    delete info.fetched_at;
    const registry = registryOf(info);
    assert.deepStrictEqual(vendorsDueForRefresh(registry, () => true, NOW), []);
  });

  test('vendors outside the catalog set are never refreshed', () => {
    const registry: CloudRegistry = { ...registryOf(vendorInfo()), openrouter: vendorInfo(), bedrock: vendorInfo() };
    const due = vendorsDueForRefresh(registry, () => true, NOW);
    assert.deepStrictEqual(due, [...CATALOG_VENDORS]);
  });

  test('only vendors with an active key and a stale catalog are due, in catalog order', () => {
    const keyed = new Set(CATALOG_VENDORS.filter((_, i) => i % 2 === 0));
    const registry = registryOf(vendorInfo({ fetched_at: null }));
    const freshVendor = [...keyed][0];
    registry[freshVendor] = vendorInfo({ fetched_at: NOW - 60 });

    const due = vendorsDueForRefresh(registry, (v) => keyed.has(v), NOW);

    assert.deepStrictEqual(due, CATALOG_VENDORS.filter((v) => keyed.has(v) && v !== freshVendor));
  });

  test('a vendor missing from the registry is not due', () => {
    const [missing, ...rest] = CATALOG_VENDORS;
    const registry = Object.fromEntries(rest.map((v) => [v, vendorInfo()]));
    assert.ok(!vendorsDueForRefresh(registry, () => true, NOW).includes(missing));
  });
});

suite('Cloud tier defaults', () => {
  test('unset tiers come from the catalog tier defaults', () => {
    const registry = registryOf(vendorInfo());
    const merged = mergeCloudModels(undefined, registry, FIXED);
    for (const vendor of CATALOG_VENDORS) {
      assert.deepStrictEqual(merged[vendor], registry[vendor].tier_defaults, vendor);
    }
  });

  test('stored picks win over tier defaults, tier by tier', () => {
    const [vendor] = CATALOG_VENDORS;
    const merged = mergeCloudModels({ [vendor]: { high: 'small', max: 42 } }, registryOf(vendorInfo()), FIXED);
    assert.deepStrictEqual(merged[vendor], { low: 'small', medium: 'small', high: 'small', max: 'big' });
  });

  test('a catalog vendor whose catalog has not arrived has only its stored picks', () => {
    const [vendor, other] = CATALOG_VENDORS;
    const merged = mergeCloudModels({ [vendor]: { low: 'picked' } }, {}, FIXED);
    assert.deepStrictEqual(merged[vendor], { low: 'picked' });
    assert.deepStrictEqual(merged[other], {});
  });

  test('OpenRouter and Bedrock keep their fixed defaults', () => {
    const merged = mergeCloudModels({ bedrock: { low: 'us.b' } }, registryOf(vendorInfo()), FIXED);
    assert.deepStrictEqual(merged.openrouter, FIXED.openrouter);
    assert.deepStrictEqual(merged.bedrock, { ...FIXED.bedrock, low: 'us.b' });
  });

  test('malformed settings are ignored', () => {
    const merged = mergeCloudModels('nonsense', registryOf(vendorInfo()), FIXED);
    assert.deepStrictEqual(merged[CATALOG_VENDORS[0]], vendorInfo().tier_defaults);
  });
});

suite('Cloud catalog session checks', () => {
  test('a server with fetched catalogs resolves unlisted picks for every catalog vendor', () => {
    const registry = registryOf(vendorInfo({ fetched_at: NOW }));
    for (const vendor of CATALOG_VENDORS) {
      assert.strictEqual(catalogResolvesUnlistedPicks(registry, vendor), true, vendor);
    }
  });

  test('an older server without fetched catalogs keeps the missing-model check', () => {
    const info = vendorInfo();
    delete info.fetched_at;
    const registry = registryOf(info);
    for (const vendor of CATALOG_VENDORS) {
      assert.strictEqual(catalogResolvesUnlistedPicks(registry, vendor), false, vendor);
    }
  });

  test('vendors outside the catalog set keep the missing-model check', () => {
    const registry: CloudRegistry = { openrouter: vendorInfo(), bedrock: vendorInfo() };
    assert.strictEqual(catalogResolvesUnlistedPicks(registry, 'openrouter'), false);
    assert.strictEqual(catalogResolvesUnlistedPicks(registry, 'bedrock'), false);
  });

  test('stored tiers are the settings.json picks with no defaults filled in', () => {
    const [vendor] = CATALOG_VENDORS;
    const stored = { [vendor]: { high: 'big', bogus: 'x', max: 7 } };
    assert.deepStrictEqual(storedCloudTiers(stored, vendor), { high: 'big' });
    assert.deepStrictEqual(storedCloudTiers({}, vendor), {});
    assert.deepStrictEqual(storedCloudTiers(undefined, vendor), {});
  });
});

suite('Cloud catalog display text', () => {
  test('relative times', () => {
    assert.strictEqual(formatRelativeTime(NOW - 10, NOW), 'just now');
    assert.strictEqual(formatRelativeTime(NOW - 60, NOW), '1 minute ago');
    assert.strictEqual(formatRelativeTime(NOW - 5 * 3600 - 30, NOW), '5 hours ago');
    assert.strictEqual(formatRelativeTime(NOW - 2 * 86_400, NOW), '2 days ago');
    assert.strictEqual(formatRelativeTime(NOW + 100, NOW), 'just now');
  });

  test('status line', () => {
    const info: CloudVendorRegistryInfo = { display_name: 'V', models: [] };
    assert.strictEqual(catalogStatusText(info, NOW), null);
    assert.strictEqual(catalogStatusText({ ...info, fetched_at: null }, NOW), 'Built-in list (not yet fetched)');
    assert.strictEqual(catalogStatusText({ ...info, fetched_at: NOW - 7200 }, NOW), 'Updated 2 hours ago');
  });

  test('price line', () => {
    assert.strictEqual(formatModelPrice(undefined), null);
    assert.strictEqual(formatModelPrice(null), 'price unknown');
    assert.strictEqual(
      formatModelPrice({ input: 4, output: 20, cache_write: 5, cache_read: 0.2 }),
      '$4.00 input / $20.00 output per 1M tokens',
    );
  });

  test('max output line', () => {
    assert.strictEqual(formatTokenCount(128_000), '128K');
    assert.strictEqual(formatTokenCount(1_000_000), '1M');
    assert.strictEqual(formatTokenCount(8_192), '8.2K');
    assert.strictEqual(formatTokenCount(512), '512');
    assert.strictEqual(formatTokenCount(999_999), '1M');
    assert.strictEqual(formatTokenCount(999_949), '999.9K');
    assert.strictEqual(formatMaxOutput({ model_id: 'm', name: 'M', max_output_tokens: 64_000 }), 'Max output 64K tokens');
    assert.strictEqual(formatMaxOutput({ model_id: 'm', name: 'M', max_output_tokens: 0 }), null);
    assert.strictEqual(formatMaxOutput({ model_id: 'm', name: 'M' }), null);
  });

  test('model facts line', () => {
    assert.strictEqual(
      modelFactsText({ model_id: 'm', name: 'M', pricing: null, max_output_tokens: 64_000 }),
      'price unknown · Max output 64K tokens',
    );
    assert.strictEqual(modelFactsText({ model_id: 'm', name: 'M', pricing: null }), 'price unknown');
    assert.strictEqual(modelFactsText({ model_id: 'm', name: 'M' }), null);
  });

  test('an unlisted pick shows the tier default, then the first model', () => {
    const info: CloudVendorRegistryInfo = vendorInfo();
    assert.strictEqual(selectedTierModel(info, 'low', 'big'), 'big');
    assert.strictEqual(selectedTierModel(info, 'high', 'retired-model'), 'big');
    assert.strictEqual(selectedTierModel(info, 'high', undefined), 'big');
    assert.strictEqual(selectedTierModel({ ...info, tier_defaults: {} }, 'high', 'retired-model'), 'small');
  });
});
