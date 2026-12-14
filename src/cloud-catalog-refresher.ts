/**
 * The `cloud.models.refresh` round trips for the seven direct cloud vendors'
 * fetched model catalogs (kodo/doc/CLOUD_CATALOG.md §8 triggers 1–4): one
 * vendor on request, or every stale catalog in an unattended sweep. Free of
 * `vscode` on purpose: the key lookup, the control channel and the surfaces
 * that show a registry entry are injected, so the sequencing can be tested on
 * its own. `extension/cloud-catalog.ts` wires it to the extension.
 *
 * The key leaves only inside the payload handed to `send`; nothing here logs
 * or keeps it beyond the one request in flight.
 */

import { isCatalogVendor, vendorsDueForRefresh } from './cloud-catalog-policy';
import type { CloudRegistry, CloudVendorInfo } from './llm-registry-types';

/** What one refresh attempt came to:
 *  - `refreshed`: the server fetched and stored a new catalog.
 *  - `failed`: the server tried and failed; `error` says why.
 *  - `no_key`: nothing was sent, because the vendor has no active key.
 *  - `not_catalog`: nothing was sent, because the vendor is not a catalog vendor.
 *
 *  `registryAdopted` says whether the reply carried a registry entry that now
 *  shows on every surface; on a failure it holds the `refresh_error` the
 *  vendor tab shows, so the error needs no other report. */
export interface CloudCatalogRefreshResult {
  outcome: 'refreshed' | 'failed' | 'no_key' | 'not_catalog';
  error: string | null;
  registryAdopted: boolean;
}

/** What the refresher needs from its host. */
export interface CloudCatalogRefresherHost {
  /** The vendor's active API key, or `undefined` when it has none. */
  activeKey: (vendor: string) => Promise<string | undefined>;
  /** Send `cloud.models.refresh` and resolve with the ack's payload; rejects
   *  when the server cannot be reached or does not answer in time. */
  send: (vendor: string, apiKey: string) => Promise<Record<string, unknown>>;
  /** Show *info* as *vendor*'s registry entry everywhere. */
  adopt: (vendor: string, info: CloudVendorInfo) => void;
  /** The registry as the window knows it now. */
  registry: () => CloudRegistry;
  /** Now, in epoch seconds. */
  now: () => number;
}

interface PendingRefresh {
  apiKey: string;
  result: Promise<CloudCatalogRefreshResult>;
}

function isVendorInfo(value: unknown): value is CloudVendorInfo {
  return Boolean(value) && typeof value === 'object' && Array.isArray((value as { models?: unknown }).models);
}

/**
 * Sends catalog refreshes one vendor request at a time: a request for a vendor
 * that already has one in flight with the same key shares its result, and one
 * with a different key waits for it, so each vendor API call is made once and
 * replies land in the order they were asked for.
 */
export class CloudCatalogRefresher {
  private readonly host: CloudCatalogRefresherHost;
  private readonly pending = new Map<string, PendingRefresh>();
  private sweep: Promise<void> | null = null;

  /**
   * @param host The key lookup, control channel and registry surfaces to use.
   */
  constructor(host: CloudCatalogRefresherHost) {
    this.host = host;
  }

  /**
   * Ask the server to re-fetch *vendor*'s catalog with the vendor's active key,
   * and adopt the registry entry it replies with — on failure too, since that
   * entry carries the `refresh_error` the vendor tab shows.
   *
   * Sends nothing for a vendor that is not a catalog vendor or has no active key.
   *
   * @throws When the server cannot be reached or does not answer in time.
   */
  async refresh(vendor: string): Promise<CloudCatalogRefreshResult> {
    if (!isCatalogVendor(vendor)) {
      return { outcome: 'not_catalog', error: null, registryAdopted: false };
    }
    const apiKey = await this.host.activeKey(vendor);
    if (!apiKey) {
      return { outcome: 'no_key', error: null, registryAdopted: false };
    }
    const running = this.pending.get(vendor);
    if (running && running.apiKey === apiKey) {
      return running.result;
    }
    const before = running ? running.result.then(() => undefined, () => undefined) : Promise.resolve();
    const request: PendingRefresh = { apiKey, result: before.then(() => this.sendRefresh(vendor, apiKey)) };
    this.pending.set(vendor, request);
    try {
      return await request.result;
    } finally {
      if (this.pending.get(vendor) === request) {
        this.pending.delete(vendor);
      }
    }
  }

  /** {@link refresh} without reporting anything — for the triggers the user
   *  did not ask for by name. */
  async refreshSilently(vendor: string): Promise<void> {
    try {
      await this.refresh(vendor);
    } catch {
      // Silent on purpose: the next hello.ack or timer tick retries.
    }
  }

  /**
   * Refresh every catalog that is still the shipped snapshot or older than the
   * TTL, for each vendor with an active key — one at a time and silently. A
   * sweep started while another runs shares it.
   */
  sweepStale(): Promise<void> {
    if (!this.sweep) {
      this.sweep = this.runSweep().finally(() => {
        this.sweep = null;
      });
    }
    return this.sweep;
  }

  private async runSweep(): Promise<void> {
    const registry = this.host.registry();
    const keyed = new Set<string>();
    for (const vendor of Object.keys(registry)) {
      if (isCatalogVendor(vendor) && (await this.host.activeKey(vendor))) {
        keyed.add(vendor);
      }
    }
    // One at a time: each refresh is a vendor API call made by the one server
    // every window shares.
    for (const vendor of vendorsDueForRefresh(registry, (v) => keyed.has(v), this.host.now())) {
      await this.refreshSilently(vendor);
    }
  }

  private async sendRefresh(vendor: string, apiKey: string): Promise<CloudCatalogRefreshResult> {
    const reply = await this.host.send(vendor, apiKey);
    const registryAdopted = isVendorInfo(reply.registry);
    if (isVendorInfo(reply.registry)) {
      this.host.adopt(vendor, reply.registry);
    }
    if (reply.ok === true) {
      return { outcome: 'refreshed', error: null, registryAdopted };
    }
    const error = typeof reply.error === 'string' && reply.error ? reply.error : 'the model list could not be refreshed';
    return { outcome: 'failed', error, registryAdopted };
  }
}
