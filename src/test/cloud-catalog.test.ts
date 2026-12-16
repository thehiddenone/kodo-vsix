import * as assert from 'assert';

import {
  CATALOG_TTL_SECONDS,
  CATALOG_VENDORS,
  catalogResolvesUnlistedPicks,
  cloudPickDisplay,
  isCatalogStale,
  mergeCloudModels,
  parseTierDefaults,
  storedCloudTiers,
  vendorsDueForRefresh,
} from '../cloud-catalog-policy';
import type { CloudRegistry, CloudVendorInfo } from '../llm-registry-types';
import {
  bedrockModelFactsText,
  catalogStatusText,
  formatMaxOutput,
  formatModelPrice,
  formatRelativeTime,
  formatTokenCount,
  isDeprecatedPick,
  modelFactsText,
  modelOptions,
  openRouterModelFactsText,
  selectedTierModel,
  selectedUniformModel,
} from '../settings-webview/cloudCatalog';
import type { BedrockModelInfo, CloudVendorRegistryInfo, OpenRouterModelInfo } from '../settings-webview/types';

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

  test('OpenRouter keeps its fixed defaults and Bedrock its region defaults under stored picks', () => {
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

suite('Deprecated stored picks', () => {
  const info = vendorInfo({ deprecated_model_ids: ['old'] });
  const VISIBLE = [{ id: 'small', name: 'Small' }, { id: 'big', name: 'Big' }];

  test('a deprecated pick is shown as itself, labelled deprecated, in the sidebar', () => {
    assert.deepStrictEqual(cloudPickDisplay(info, 'old', 'big'), {
      modelId: 'old',
      options: [...VISIBLE, { id: 'old', name: 'old (deprecated)' }],
    });
  });

  test('a pick in neither list shows the tier default in the sidebar', () => {
    assert.deepStrictEqual(cloudPickDisplay(info, 'gone', 'big'), { modelId: 'big', options: VISIBLE });
  });

  test('a listed pick is shown as-is in the sidebar, with no extra option', () => {
    assert.deepStrictEqual(cloudPickDisplay(info, 'small', 'big'), { modelId: 'small', options: VISIBLE });
  });

  test('the sidebar falls back to the first model, or nothing for an empty catalog', () => {
    assert.strictEqual(cloudPickDisplay(info, 'gone', undefined).modelId, 'small');
    assert.strictEqual(cloudPickDisplay(info, null, 'gone').modelId, 'small');
    assert.deepStrictEqual(cloudPickDisplay({ ...info, models: [] }, 'gone', 'big'), { modelId: '', options: [] });
  });

  test('a server without deprecated ids shows the tier default in the sidebar', () => {
    assert.strictEqual(cloudPickDisplay(vendorInfo(), 'old', 'big').modelId, 'big');
  });

  test('the vendor tab selects a deprecated pick and offers it as a labelled option', () => {
    const current = selectedTierModel(info, 'high', 'old');
    assert.strictEqual(current, 'old');
    assert.strictEqual(isDeprecatedPick(info, current), true);
    assert.deepStrictEqual(modelOptions(info, current), [...VISIBLE, { id: 'old', name: 'old (deprecated)' }]);
  });

  test('the vendor tab shows the tier default for a pick in neither list', () => {
    const current = selectedTierModel(info, 'high', 'gone');
    assert.strictEqual(current, 'big');
    assert.strictEqual(isDeprecatedPick(info, current), false);
    assert.deepStrictEqual(modelOptions(info, current), VISIBLE);
  });

  test('the uniform picker keeps a deprecated pick and drops a gone one', () => {
    assert.strictEqual(selectedUniformModel(info, 'old'), 'old');
    assert.strictEqual(selectedUniformModel(info, 'gone'), 'small');
    assert.strictEqual(selectedUniformModel(info, null), 'small');
    assert.strictEqual(selectedUniformModel(info, 'big'), 'big');
  });
});

function openRouterModel(overrides: Partial<OpenRouterModelInfo> = {}): OpenRouterModelInfo {
  return {
    id: 'vendor/model',
    name: 'Vendor: Model',
    context_length: 1_000_000,
    price_prompt: 0.000002,
    price_completion: 0.00001,
    price_cache_read: 0,
    price_cache_write: 0,
    supports_reasoning: true,
    ...overrides,
  };
}

suite('OpenRouter model facts', () => {
  test('output limit, listed efforts and the default', () => {
    const model = openRouterModel({
      max_completion_tokens: 128_000,
      reasoning_efforts: ['none', 'low', 'medium', 'high'],
      reasoning_default: 'medium',
      reasoning_mandatory: false,
      alias_target: '',
    });
    assert.strictEqual(openRouterModelFactsText(model), 'Max output 128K tokens · Reasoning: none, low, medium, high (default medium)');
  });

  test('a model that always reasons', () => {
    const model = openRouterModel({ reasoning_efforts: ['low', 'high'], reasoning_mandatory: true });
    assert.strictEqual(openRouterModelFactsText(model), 'Always reasons: low, high');
  });

  test('every effort, and no effort choice', () => {
    assert.strictEqual(openRouterModelFactsText(openRouterModel({ reasoning_efforts: null })), 'Reasoning: any effort');
    assert.strictEqual(openRouterModelFactsText(openRouterModel({ reasoning_efforts: [] })), 'Reasoning: no effort choice');
  });

  test('a model without reasoning', () => {
    const model = openRouterModel({ supports_reasoning: false, reasoning_efforts: [], max_completion_tokens: 0 });
    assert.strictEqual(openRouterModelFactsText(model), 'No reasoning');
  });

  test('an alias names its target first', () => {
    const model = openRouterModel({ alias_target: 'vendor/model-5', reasoning_efforts: null, max_completion_tokens: 64_000 });
    assert.strictEqual(openRouterModelFactsText(model), 'Alias of vendor/model-5 · Max output 64K tokens · Reasoning: any effort');
  });

  test('an older server without the new fields still says whether the model reasons', () => {
    assert.strictEqual(openRouterModelFactsText(openRouterModel()), 'Reasoning');
    assert.strictEqual(openRouterModelFactsText(openRouterModel({ supports_reasoning: false })), 'No reasoning');
  });
});

suite('Bedrock tier defaults', () => {
  test('only the four tiers with a non-empty id are kept', () => {
    assert.deepStrictEqual(
      parseTierDefaults({ low: 'global.a', medium: '', high: 7, max: 'eu.b', extra: 'x' }),
      { low: 'global.a', max: 'eu.b' },
    );
  });

  test('an older server that sends none yields null', () => {
    assert.strictEqual(parseTierDefaults(undefined), null);
    assert.strictEqual(parseTierDefaults(['low']), null);
  });
});

function bedrockModel(overrides: Partial<BedrockModelInfo> = {}): BedrockModelInfo {
  return {
    id: 'global.anthropic.claude-opus-5-5',
    name: 'Global Claude Opus 5.5',
    provider: 'Anthropic',
    context_length: 1_000_000,
    inference_profile: true,
    supports_streaming: true,
    ...overrides,
  };
}

suite('Bedrock model facts', () => {
  test('price, output limit, effort levels and caching', () => {
    const model = bedrockModel({
      pricing: { input: 4, output: 20, cache_write: 5, cache_read: 0.2 },
      max_output_tokens: 128_000,
      thinking_tiers: ['low', 'medium', 'high', 'xhigh', 'max'],
      thinking_default: 'medium',
      tool_use: 'supported',
      prompt_caching: true,
    });
    assert.strictEqual(
      bedrockModelFactsText(model),
      '$4.00 input / $20.00 output per 1M tokens · Max output 128K tokens · '
        + 'Effort: low, medium, high, xhigh, max (default medium) · Prompt caching',
    );
  });

  test('an unpriced model without effort control and undocumented tools says so', () => {
    const model = bedrockModel({ pricing: null, thinking_tiers: [], tool_use: 'unknown' });
    assert.strictEqual(
      bedrockModelFactsText(model),
      'price unknown · No effort control · Tool use not documented by AWS',
    );
  });

  test('an older server sends no facts at all', () => {
    assert.strictEqual(bedrockModelFactsText(bedrockModel()), null);
  });
});
