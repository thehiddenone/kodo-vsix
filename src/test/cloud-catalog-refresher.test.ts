import * as assert from 'assert';

import { CATALOG_TTL_SECONDS, CATALOG_VENDORS } from '../cloud-catalog-policy';
import { CloudCatalogRefresher } from '../cloud-catalog-refresher';
import type { CloudRegistry, CloudVendorInfo } from '../llm-registry-types';

const NOW = 1_765_650_000;

function vendorInfo(overrides: Partial<CloudVendorInfo> = {}): CloudVendorInfo {
  return {
    display_name: 'Vendor',
    models: [{ model_id: 'small', name: 'Small', description: '', context_window: 0, recommendation: '' }],
    fetched_at: null,
    refresh_error: null,
    tier_defaults: { low: 'small', medium: 'small', high: 'small', max: 'small' },
    ...overrides,
  };
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

interface SentRequest {
  vendor: string;
  apiKey: string;
  reply: Deferred<Record<string, unknown>>;
}

/** A host whose server answers only when the test resolves a request. */
class FakeHost {
  keys: Record<string, string> = {};
  registryState: CloudRegistry = {};
  readonly sent: SentRequest[] = [];
  readonly adopted: Array<[string, CloudVendorInfo]> = [];

  readonly refresher = new CloudCatalogRefresher({
    activeKey: async (vendor) => this.keys[vendor],
    send: (vendor, apiKey) => {
      const reply = deferred<Record<string, unknown>>();
      this.sent.push({ vendor, apiKey, reply });
      return reply.promise;
    },
    adopt: (vendor, info) => {
      this.adopted.push([vendor, info]);
    },
    registry: () => this.registryState,
    now: () => NOW,
  });
}

/** Let every queued promise callback run. */
async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    await Promise.resolve();
  }
}

const [VENDOR, OTHER] = CATALOG_VENDORS;

suite('Cloud catalog refresher', () => {
  test('a vendor outside the catalog set sends nothing', async () => {
    const host = new FakeHost();
    host.keys = { openrouter: 'k', bedrock: 'k' };
    for (const vendor of ['openrouter', 'bedrock']) {
      assert.strictEqual((await host.refresher.refresh(vendor)).outcome, 'not_catalog');
    }
    assert.strictEqual(host.sent.length, 0);
  });

  test('a vendor without an active key sends nothing', async () => {
    const host = new FakeHost();
    assert.strictEqual((await host.refresher.refresh(VENDOR)).outcome, 'no_key');
    assert.strictEqual(host.sent.length, 0);
  });

  test('a successful refresh sends the active key and adopts the registry', async () => {
    const host = new FakeHost();
    host.keys = { [VENDOR]: 'secret' };
    const info = vendorInfo({ fetched_at: NOW });

    const result = host.refresher.refresh(VENDOR);
    await settle();
    assert.deepStrictEqual(host.sent.map((r) => [r.vendor, r.apiKey]), [[VENDOR, 'secret']]);
    host.sent[0].reply.resolve({ ok: true, error: null, registry: info });

    assert.deepStrictEqual(await result, { outcome: 'refreshed', error: null, registryAdopted: true });
    assert.deepStrictEqual(host.adopted, [[VENDOR, info]]);
  });

  test('a failed refresh still adopts the registry carrying the refresh error', async () => {
    const host = new FakeHost();
    host.keys = { [VENDOR]: 'secret' };
    const info = vendorInfo({ refresh_error: 'HTTP 401' });

    const result = host.refresher.refresh(VENDOR);
    await settle();
    host.sent[0].reply.resolve({ ok: false, error: 'HTTP 401', registry: info });

    assert.deepStrictEqual(await result, { outcome: 'failed', error: 'HTTP 401', registryAdopted: true });
    assert.deepStrictEqual(host.adopted, [[VENDOR, info]]);
  });

  test('a failure without a registry says so and adopts nothing', async () => {
    const host = new FakeHost();
    host.keys = { [VENDOR]: 'secret' };

    const result = host.refresher.refresh(VENDOR);
    await settle();
    host.sent[0].reply.resolve({ ok: false, error: 'boom' });

    assert.deepStrictEqual(await result, { outcome: 'failed', error: 'boom', registryAdopted: false });
    assert.deepStrictEqual(host.adopted, []);
  });

  test('requests with the same key while one is in flight share it', async () => {
    const host = new FakeHost();
    host.keys = { [VENDOR]: 'secret' };

    const results = [host.refresher.refresh(VENDOR), host.refresher.refresh(VENDOR), host.refresher.refresh(VENDOR)];
    await settle();
    assert.strictEqual(host.sent.length, 1);
    host.sent[0].reply.resolve({ ok: true, registry: vendorInfo() });

    for (const result of await Promise.all(results)) {
      assert.strictEqual(result.outcome, 'refreshed');
    }
  });

  test('a request with a new key waits for the one in flight, so replies apply in order', async () => {
    const host = new FakeHost();
    host.keys = { [VENDOR]: 'old' };
    const first = host.refresher.refresh(VENDOR);
    await settle();
    host.keys = { [VENDOR]: 'new' };
    const second = host.refresher.refresh(VENDOR);
    await settle();
    assert.deepStrictEqual(host.sent.map((r) => r.apiKey), ['old']);

    const oldInfo = vendorInfo({ refresh_error: 'HTTP 401' });
    const newInfo = vendorInfo({ fetched_at: NOW });
    host.sent[0].reply.resolve({ ok: false, error: 'HTTP 401', registry: oldInfo });
    await first;
    await settle();
    assert.deepStrictEqual(host.sent.map((r) => r.apiKey), ['old', 'new']);
    host.sent[1].reply.resolve({ ok: true, registry: newInfo });
    await second;

    assert.deepStrictEqual(host.adopted.map(([, info]) => info), [oldInfo, newInfo]);
  });

  test('different vendors refresh independently', async () => {
    const host = new FakeHost();
    host.keys = { [VENDOR]: 'a', [OTHER]: 'b' };
    void host.refresher.refresh(VENDOR);
    void host.refresher.refresh(OTHER);
    await settle();
    assert.deepStrictEqual(host.sent.map((r) => r.vendor).sort(), [VENDOR, OTHER].sort());
  });

  test('a sweep refreshes each stale keyed catalog one at a time, and skips the rest', async () => {
    const host = new FakeHost();
    const [stale1, fresh, unkeyed, stale2] = CATALOG_VENDORS;
    host.keys = { [stale1]: 'k1', [fresh]: 'k2', [stale2]: 'k4' };
    host.registryState = {
      [stale1]: vendorInfo({ fetched_at: null }),
      [fresh]: vendorInfo({ fetched_at: NOW - 60 }),
      [unkeyed]: vendorInfo({ fetched_at: null }),
      [stale2]: vendorInfo({ fetched_at: NOW - CATALOG_TTL_SECONDS }),
    };

    const sweep = host.refresher.sweepStale();
    await settle();
    assert.deepStrictEqual(host.sent.map((r) => r.vendor), [stale1]);
    host.sent[0].reply.resolve({ ok: true, registry: vendorInfo({ fetched_at: NOW }) });
    await settle();
    assert.deepStrictEqual(host.sent.map((r) => r.vendor), [stale1, stale2]);
    host.sent[1].reply.resolve({ ok: false, error: 'down' });
    await sweep;

    assert.strictEqual(host.sent.length, 2);
  });

  test('a sweep started while another runs shares it', async () => {
    const host = new FakeHost();
    host.keys = { [VENDOR]: 'k' };
    host.registryState = { [VENDOR]: vendorInfo({ fetched_at: null }) };

    const first = host.refresher.sweepStale();
    const second = host.refresher.sweepStale();
    await settle();
    assert.strictEqual(host.sent.length, 1);
    host.sent[0].reply.resolve({ ok: true });
    await Promise.all([first, second]);
    assert.strictEqual(host.sent.length, 1);
  });

  test('a sweep survives a server that cannot be reached', async () => {
    const host = new FakeHost();
    host.keys = { [VENDOR]: 'k' };
    host.registryState = { [VENDOR]: vendorInfo({ fetched_at: null }) };
    const refresher = new CloudCatalogRefresher({
      activeKey: async () => 'k',
      send: () => Promise.reject(new Error('Timed out waiting for cloud.models.refresh response')),
      adopt: () => undefined,
      registry: () => host.registryState,
      now: () => NOW,
    });

    await refresher.sweepStale();
    await assert.rejects(refresher.refresh(VENDOR));
  });
});
