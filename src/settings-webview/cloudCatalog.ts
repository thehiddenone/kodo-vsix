/**
 * Display text for the seven direct cloud vendors' fetched catalogs
 * (kodo/doc/CLOUD_CATALOG.md §8–§10): the vendor tab's catalog status line,
 * each model's price / output-limit line and which model a picker shows,
 * deprecated picks included; plus the OpenRouter and AWS Bedrock model detail
 * lines. Pure, so
 * it can be tested on its own. Times are epoch seconds, as the server sends
 * them.
 */

import type {
  BedrockModelInfo,
  CloudModelInfo,
  CloudModelPricing,
  CloudVendorRegistryInfo,
  EffortLevel,
  OpenRouterModelInfo,
} from './types';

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

/** Whether *modelId* is one of the vendor's deprecated catalog models — hidden
 *  from `models`, yet still run as-is when stored as a pick
 *  (kodo/doc/CLOUD_CATALOG.md §10). */
export function isDeprecatedPick(info: CloudVendorRegistryInfo, modelId: string | null | undefined): boolean {
  return Boolean(modelId) && (info.deprecated_model_ids ?? []).includes(modelId as string);
}

function isListed(info: CloudVendorRegistryInfo, modelId: string | null | undefined): modelId is string {
  return Boolean(modelId) && info.models.some((m) => m.model_id === modelId);
}

/**
 * The model an effort tier's picker shows as selected — what the server runs
 * for the tier (kodo/doc/CLOUD_CATALOG.md D2, §10): the stored pick if the
 * catalog lists it or names it deprecated, else the tier's catalog default,
 * else the first model.
 */
export function selectedTierModel(
  info: CloudVendorRegistryInfo,
  effort: EffortLevel,
  modelId: string | undefined,
): string | undefined {
  if (isListed(info, modelId) || isDeprecatedPick(info, modelId)) {
    return modelId;
  }
  const tierDefault = info.tier_defaults?.[effort];
  return isListed(info, tierDefault) ? tierDefault : info.models[0]?.model_id;
}

/** The model the "use one model for all effort levels" picker shows as
 *  selected: the stored pick if the catalog lists it or names it deprecated,
 *  else the first model. */
export function selectedUniformModel(info: CloudVendorRegistryInfo, modelId: string | null): string | undefined {
  return isListed(info, modelId) || isDeprecatedPick(info, modelId) ? (modelId as string) : info.models[0]?.model_id;
}

/** One `<option>` of a catalog vendor's model `<select>`. */
export interface ModelOption {
  id: string;
  name: string;
}

/** The `<option>`s of a picker whose selection is *current*: the visible
 *  models, plus *current* labelled "(deprecated)" when it is a deprecated pick,
 *  so the picker can show it although the catalog hides it. */
export function modelOptions(info: CloudVendorRegistryInfo, current: string | undefined): ModelOption[] {
  const options = info.models.map((m) => ({ id: m.model_id, name: m.name }));
  if (current && !isListed(info, current) && isDeprecatedPick(info, current)) {
    options.push({ id: current, name: `${current} (deprecated)` });
  }
  return options;
}

/** The detail line under a deprecated pick, which has no catalog entry. */
export const DEPRECATED_PICK_NOTE =
  'Deprecated: the vendor no longer lists this model, but your stored pick still runs until the vendor retires it.';

/** "Reasoning: low, medium, high (default medium)"-style text for an
 *  OpenRouter model, or `null` when the server sent too little to say. */
function openRouterReasoningText(model: OpenRouterModelInfo): string | null {
  if (!model.supports_reasoning) {
    return 'No reasoning';
  }
  const head = model.reasoning_mandatory ? 'Always reasons' : 'Reasoning';
  const efforts = model.reasoning_efforts;
  const fallback = model.reasoning_default ? ` (default ${model.reasoning_default})` : '';
  if (efforts === undefined) {
    return head;
  }
  if (efforts === null) {
    return `${head}: any effort${fallback}`;
  }
  if (efforts.length === 0) {
    return `${head}: no effort choice`;
  }
  return `${head}: ${efforts.join(', ')}${fallback}`;
}

/** An OpenRouter model's detail line — the alias it resolves to, its output
 *  limit and its reasoning support — or `null` when there is nothing to show. */
export function openRouterModelFactsText(model: OpenRouterModelInfo): string | null {
  const facts: string[] = [];
  if (model.alias_target) {
    facts.push(`Alias of ${model.alias_target}`);
  }
  const maxOutput = model.max_completion_tokens ?? 0;
  if (maxOutput > 0) {
    facts.push(`Max output ${formatTokenCount(maxOutput)} tokens`);
  }
  const reasoning = openRouterReasoningText(model);
  if (reasoning !== null) {
    facts.push(reasoning);
  }
  return facts.length ? facts.join(' · ') : null;
}

/** An AWS Bedrock model's detail line — price, output limit, the effort tiers
 *  Kōdo sends it and prompt caching — or `null` when the server sent none of
 *  those facts (an older server). */
export function bedrockModelFactsText(model: BedrockModelInfo): string | null {
  const facts: string[] = [];
  const price = formatModelPrice(model.pricing);
  if (price !== null) {
    facts.push(price);
  }
  const maxOutput = model.max_output_tokens ?? 0;
  if (maxOutput > 0) {
    facts.push(`Max output ${formatTokenCount(maxOutput)} tokens`);
  }
  const tiers = model.thinking_tiers;
  if (tiers !== undefined) {
    const fallback = model.thinking_default ? ` (default ${model.thinking_default})` : '';
    facts.push(tiers.length ? `Effort: ${tiers.join(', ')}${fallback}` : 'No effort control');
  }
  if (model.prompt_caching) {
    facts.push('Prompt caching');
  }
  if (model.tool_use === 'unknown') {
    facts.push('Tool use not documented by AWS');
  }
  return facts.length ? facts.join(' · ') : null;
}
