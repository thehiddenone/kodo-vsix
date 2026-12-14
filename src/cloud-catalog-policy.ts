/**
 * Rules for the seven direct cloud vendors' fetched model catalogs
 * (kodo/doc/CLOUD_CATALOG.md §8–§10): which catalogs are due for a
 * `cloud.models.refresh`, and how the per-tier model picks are filled in from
 * a catalog's `tier_defaults`. Pure on purpose: no `vscode` import, so the
 * rules can be tested on their own. `extension/cloud-catalog.ts` owns the
 * keys, the round trips and the timer.
 *
 * All times are epoch seconds, as the server sends them.
 */

import type { CloudRegistry } from './llm-registry-types';

/** The vendors whose catalog the server fetches from the vendor's own API.
 *  OpenRouter and AWS Bedrock keep their own catalogs and refresh paths. */
export const CATALOG_VENDORS: readonly string[] = [
  'anthropic',
  'openai',
  'meta',
  'google',
  'alibaba',
  'deepseek',
  'kimi',
];

/** How long a fetched catalog counts as current — the server's
 *  `CATALOG_TTL_SECONDS`. */
export const CATALOG_TTL_SECONDS = 12 * 3600;

/** Whether *vendor* is one of {@link CATALOG_VENDORS}. */
export function isCatalogVendor(vendor: string): boolean {
  return CATALOG_VENDORS.includes(vendor);
}

/**
 * Whether *registry*'s entry for *vendor* asks for a refresh: it is one of the
 * catalog vendors, the server has a fetched-catalog store for it, and that
 * store holds only the shipped snapshot (`fetched_at: null`) or a fetch older
 * than {@link CATALOG_TTL_SECONDS}.
 *
 * An entry without `fetched_at` at all comes from a server that predates
 * fetched catalogs and has no `cloud.models.refresh` to answer, so it is
 * never stale.
 */
export function isCatalogStale(registry: CloudRegistry, vendor: string, now: number): boolean {
  const info = registry[vendor];
  if (!info || !isCatalogVendor(vendor) || info.fetched_at === undefined) {
    return false;
  }
  return info.fetched_at === null || now - info.fetched_at >= CATALOG_TTL_SECONDS;
}

/** The vendors an unattended sweep refreshes, in {@link CATALOG_VENDORS}
 *  order: every stale catalog ({@link isCatalogStale}) whose vendor has an
 *  active key. */
export function vendorsDueForRefresh(
  registry: CloudRegistry,
  hasActiveKey: (vendor: string) => boolean,
  now: number,
): string[] {
  return CATALOG_VENDORS.filter((vendor) => isCatalogStale(registry, vendor, now) && hasActiveKey(vendor));
}

/**
 * vendor -> effort tier -> model id, as the settings surfaces show it.
 *
 * Starts from *fallbacks* (the vendors with fixed defaults of their own:
 * OpenRouter and Bedrock), gives every catalog vendor an entry (`{}` until
 * its catalog arrives) filled from its `tier_defaults`, then lays the stored
 * `models.cloud` picks from settings.json (*storedCloud*, unvalidated) over
 * it. Only string picks are taken; anything else in settings.json is ignored.
 */
export function mergeCloudModels(
  storedCloud: unknown,
  registry: CloudRegistry,
  fallbacks: Readonly<Record<string, Readonly<Record<string, string>>>>,
): Record<string, Record<string, string>> {
  const result: Record<string, Record<string, string>> = {};
  for (const [vendor, defaults] of Object.entries(fallbacks)) {
    result[vendor] = { ...defaults };
  }
  for (const vendor of CATALOG_VENDORS) {
    const tierDefaults: Record<string, string> = {};
    for (const [effort, modelId] of Object.entries(registry[vendor]?.tier_defaults ?? {})) {
      if (typeof modelId === 'string' && modelId) {
        tierDefaults[effort] = modelId;
      }
    }
    result[vendor] = tierDefaults;
  }
  if (storedCloud && typeof storedCloud === 'object') {
    for (const [vendor, effortMap] of Object.entries(storedCloud as Record<string, unknown>)) {
      if (effortMap && typeof effortMap === 'object') {
        const clean: Record<string, string> = { ...result[vendor] };
        for (const [effort, modelId] of Object.entries(effortMap as Record<string, unknown>)) {
          if (typeof modelId === 'string') {
            clean[effort] = modelId;
          }
        }
        result[vendor] = clean;
      }
    }
  }
  return result;
}
