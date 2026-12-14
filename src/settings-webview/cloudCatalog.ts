/**
 * Display text for the seven direct cloud vendors' fetched catalogs
 * (kodo/doc/CLOUD_CATALOG.md §8–§9): the vendor tab's catalog status line and
 * each model's price / output-limit line. Pure, so it can be tested on its
 * own. Times are epoch seconds, as the server sends them.
 */

import type { CloudModelInfo, CloudModelPricing, CloudVendorRegistryInfo, EffortLevel } from './types';

/** "just now", "5 minutes ago", "3 hours ago", "2 days ago". */
export function formatRelativeTime(then: number, now: number): string {
  const seconds = Math.max(0, now - then);
  if (seconds < 60) {
    return 'just now';
  }
  const units: Array<[number, string]> = [[86_400, 'day'], [3_600, 'hour'], [60, 'minute']];
  for (const [size, unit] of units) {
    const count = Math.floor(seconds / size);
    if (count >= 1) {
      return `${count} ${unit}${count === 1 ? '' : 's'} ago`;
    }
  }
  return 'just now';
}

/** The vendor tab's catalog status line, or `null` when the server predates
 *  fetched catalogs (no `fetched_at` at all) and there is nothing to refresh. */
export function catalogStatusText(info: CloudVendorRegistryInfo, now: number): string | null {
  if (info.fetched_at === undefined) {
    return null;
  }
  if (info.fetched_at === null) {
    return 'Built-in list (not yet fetched)';
  }
  return `Updated ${formatRelativeTime(info.fetched_at, now)}`;
}

function formatUsd(value: number): string {
  return `$${value.toFixed(2)}`;
}

/** A model's base-tier price line; `null` when the server sent no `pricing`
 *  key at all (an older server), so the row shows nothing rather than a
 *  wrong "price unknown". */
export function formatModelPrice(pricing: CloudModelPricing | null | undefined): string | null {
  if (pricing === undefined) {
    return null;
  }
  if (pricing === null) {
    return 'price unknown';
  }
  return `${formatUsd(pricing.input)} input / ${formatUsd(pricing.output)} output per 1M tokens`;
}

/** 128000 -> "128K", 1000000 -> "1M", 8192 -> "8.2K". */
export function formatTokenCount(tokens: number): string {
  if (tokens < 1_000) {
    return String(tokens);
  }
  // Decide on the rounded value, so 999_999 reads "1M" rather than "1000K".
  const thousands = (tokens / 1_000).toFixed(1);
  if (Number(thousands) < 1_000) {
    return `${trimZero(thousands)}K`;
  }
  return `${trimZero((tokens / 1_000_000).toFixed(1))}M`;
}

function trimZero(text: string): string {
  return text.endsWith('.0') ? text.slice(0, -2) : text;
}

/** "Max output 128K tokens", or `null` when the limit is unknown. */
export function formatMaxOutput(model: CloudModelInfo): string | null {
  const tokens = model.max_output_tokens ?? 0;
  return tokens > 0 ? `Max output ${formatTokenCount(tokens)} tokens` : null;
}

/** A model's price and output-limit facts joined into one detail line, or
 *  `null` when the server sent neither. */
export function modelFactsText(model: CloudModelInfo): string | null {
  const facts = [formatModelPrice(model.pricing), formatMaxOutput(model)].filter((f): f is string => f !== null);
  return facts.length ? facts.join(' · ') : null;
}

/**
 * The model an effort tier's picker shows as selected: the stored pick if the
 * catalog lists it, else the tier's catalog default — which is what the
 * server resolves an unlisted pick to (kodo/doc/CLOUD_CATALOG.md D2) — else
 * the first model.
 */
export function selectedTierModel(
  info: CloudVendorRegistryInfo,
  effort: EffortLevel,
  modelId: string | undefined,
): string | undefined {
  const listed = (id: string | undefined): id is string => Boolean(id) && info.models.some((m) => m.model_id === id);
  if (listed(modelId)) {
    return modelId;
  }
  const tierDefault = info.tier_defaults?.[effort];
  return listed(tierDefault) ? tierDefault : info.models[0]?.model_id;
}
