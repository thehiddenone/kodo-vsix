/**
 * Rules for the seven direct cloud vendors' fetched model catalogs
 * (kodo/doc/CLOUD_CATALOG.md §8–§10): which catalogs are due for a
 * `cloud.models.refresh`, how the per-tier model picks are filled in from
 * a catalog's `tier_defaults`, and which model a picker shows for a pick. Pure on purpose: no `vscode` import, so the
 * rules can be tested on their own. `extension/cloud-catalog.ts` owns the
 * keys, the round trips and the timer.
 *
 * All times are epoch seconds, as the server sends them.
 */

import { EFFORT_LEVELS } from './llm-registry-types';
import type { CloudRegistry, CloudVendorInfo } from './llm-registry-types';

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

/** How often an open window re-runs the stale-catalog sweep (§8 trigger 4).
 *  The sweep refreshes only catalogs at least {@link CATALOG_TTL_SECONDS} old,
 *  so ticking once per TTL would skip a catalog fetched seconds after the
 *  previous tick and let it age to almost twice the TTL; an hourly tick keeps
 *  every keyed catalog within an hour of the TTL and sends nothing while all
 *  of them are current. */
export const CATALOG_SWEEP_INTERVAL_SECONDS = 3600;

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
 * Whether the server resolves a stored pick that *vendor*'s catalog does not
 * list instead of failing on it: true for a catalog vendor whose registry
 * entry comes from a server with fetched catalogs (`fetched_at` present). Such
 * a server uses a deprecated id as-is and swaps a removed one for the tier
 * default (kodo/doc/CLOUD_CATALOG.md D2, §10), and the served `models` list
 * leaves deprecated models out, so an unlisted id never makes a session's LLM
 * unavailable. An older server, or a vendor outside the catalog set, keeps the
 * "no longer offered" check.
 */
export function catalogResolvesUnlistedPicks(registry: CloudRegistry, vendor: string): boolean {
  const info = registry[vendor];
  return isCatalogVendor(vendor) && info !== undefined && info.fetched_at !== undefined;
}

/**
 * *vendor*'s per-tier picks exactly as settings.json stores them under
 * `models.cloud` (*storedCloud*, unvalidated): string picks for the four
 * effort tiers only, no defaults filled in. This is what the server captures
 * as a session's cloud selection (`LlmSelection.from_settings`), so it is what
 * a bound session's selection is compared against.
 */
export function storedCloudTiers(storedCloud: unknown, vendor: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!storedCloud || typeof storedCloud !== 'object') {
    return result;
  }
  const effortMap = (storedCloud as Record<string, unknown>)[vendor];
  if (!effortMap || typeof effortMap !== 'object') {
    return result;
  }
  for (const effort of EFFORT_LEVELS) {
    const modelId = (effortMap as Record<string, unknown>)[effort];
    if (typeof modelId === 'string') {
      result[effort] = modelId;
    }
  }
  return result;
}

/**
 * A server-sent `{tier: model_id}` map (`hello.ack`'s `bedrock_tier_defaults`,
 * `bedrock.models.refresh.ack`'s `tier_defaults`), kept to the four effort
 * tiers with a non-empty string id; `null` when *raw* is not an object at all
 * (an older server that sends none).
 */
export function parseTierDefaults(raw: unknown): Record<string, string> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const out: Record<string, string> = {};
  for (const effort of EFFORT_LEVELS) {
    const modelId = (raw as Record<string, unknown>)[effort];
    if (typeof modelId === 'string' && modelId) {
      out[effort] = modelId;
    }
  }
  return out;
}

/**
 * vendor -> effort tier -> model id, as the settings surfaces show it.
 *
 * Starts from *fallbacks* (the vendors whose defaults do not come from
 * `cloud_registry`: OpenRouter's fixed ones, Bedrock's per-region ones),
 * gives every catalog vendor an entry (`{}` until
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

/** One catalog-vendor model picker as the sidebar renders it: the `<option>`s
 *  to offer and the one selected. */
export interface CloudPickDisplay {
  /** The selected model id; `''` when the catalog has no models yet. */
  modelId: string;
  options: Array<{ id: string; name: string }>;
}

/**
 * What a catalog vendor's picker shows for *pick* (kodo/doc/CLOUD_CATALOG.md
 * D2, §10) — the model the server runs for it. A pick the catalog lists is
 * selected as-is. A pick named in `deprecated_model_ids` still runs, so it is
 * selected too, as an extra option labelled "(deprecated)" since `models`
 * hides it. Any other pick is gone from the catalog and the server runs
 * *fallback* (the tier default) instead, so that is selected — or the first
 * model, when *fallback* is not listed either.
 */
export function cloudPickDisplay(
  info: CloudVendorInfo,
  pick: string | null | undefined,
  fallback: string | undefined,
): CloudPickDisplay {
  const options = info.models.map((m) => ({ id: m.model_id, name: m.name }));
  const listed = (id: string | null | undefined): id is string => Boolean(id) && options.some((o) => o.id === id);
  if (listed(pick)) {
    return { modelId: pick, options };
  }
  if (pick && (info.deprecated_model_ids ?? []).includes(pick)) {
    return { modelId: pick, options: [...options, { id: pick, name: `${pick} (deprecated)` }] };
  }
  return { modelId: listed(fallback) ? fallback : (options[0]?.id ?? ''), options };
}
