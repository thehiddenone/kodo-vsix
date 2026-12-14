/**
 * Client side of the seven direct cloud vendors' fetched model catalogs
 * (kodo/doc/CLOUD_CATALOG.md §8 triggers 1–4): sends `cloud.models.refresh`
 * with the vendor's active key and folds the reply's registry entry into
 * `state.cloudRegistryState`. Which catalogs are due is decided in
 * `../cloud-catalog-policy.ts`.
 *
 * The key leaves the extension only inside the request payload, exactly as
 * `bedrock.models.refresh` already does: a control-connection handler has no
 * session to pull a key over, and the server never stores one. Nothing here
 * logs or persists it.
 */

import type * as vscode from 'vscode';
import * as cloudCredentials from '../cloud-credentials';
import { CATALOG_TTL_SECONDS, isCatalogVendor, vendorsDueForRefresh } from '../cloud-catalog-policy';
import type { CloudVendorInfo } from '../llm-registry-types';
import { pushCloudAiSettingsState } from './cloud-ai-settings';
import { sendControlAwait } from './control-send';
import { state } from './state';

/** The server's fetch is capped at 30 s; leave room for the round trip. */
const REFRESH_TIMEOUT_MS = 40_000;

/** What one refresh attempt came to:
 *  - `refreshed`: the server fetched and stored a new catalog.
 *  - `failed`: the server tried and failed; `error` says why.
 *  - `no_key`: nothing was sent, because the vendor has no active key.
 *  - `not_catalog`: nothing was sent, because *vendor* is not a catalog vendor. */
export interface CloudCatalogRefreshResult {
  outcome: 'refreshed' | 'failed' | 'no_key' | 'not_catalog';
  error: string | null;
}

/** The unattended sweep in progress, if any, so overlapping `hello.ack`s and
 *  timer ticks share one pass instead of sending duplicate refreshes. */
let sweepInFlight: Promise<void> | null = null;

function nowSeconds(): number {
  return Date.now() / 1000;
}

/** Replace *vendor*'s registry entry and show it on every surface that lists
 *  its models or reads its tier defaults. */
function applyVendorRegistry(vendor: string, info: CloudVendorInfo): void {
  state.cloudRegistryState = { ...state.cloudRegistryState, [vendor]: info };
  state.sidebarProvider?.update({ cloudRegistry: state.cloudRegistryState });
  pushCloudAiSettingsState();
}

function isVendorInfo(value: unknown): value is CloudVendorInfo {
  return Boolean(value) && typeof value === 'object' && Array.isArray((value as { models?: unknown }).models);
}

/**
 * Ask the server to re-fetch *vendor*'s catalog from the vendor's API with the
 * vendor's active key, and adopt the registry entry it replies with — on
 * failure too, since that entry carries the `refresh_error` the vendor tab
 * shows.
 *
 * Sends nothing for a vendor that is not a catalog vendor or has no active key.
 *
 * @throws When the server cannot be reached or does not answer in time.
 */
export async function refreshCloudCatalog(vendor: string): Promise<CloudCatalogRefreshResult> {
  if (!isCatalogVendor(vendor)) {
    return { outcome: 'not_catalog', error: null };
  }
  const apiKey = state.extensionContext
    ? await cloudCredentials.getActiveKey(state.extensionContext, vendor)
    : undefined;
  if (!apiKey) {
    return { outcome: 'no_key', error: null };
  }
  const reply = await sendControlAwait('cloud.models.refresh', { vendor, api_key: apiKey }, REFRESH_TIMEOUT_MS);
  if (isVendorInfo(reply.registry)) {
    applyVendorRegistry(vendor, reply.registry);
  }
  if (reply.ok === true) {
    return { outcome: 'refreshed', error: null };
  }
  const error = typeof reply.error === 'string' && reply.error ? reply.error : 'the model list could not be refreshed';
  return { outcome: 'failed', error };
}

/** Refresh *vendor*'s catalog without reporting anything — for the triggers
 *  the user did not ask for by name (a key added or made active). */
export async function refreshCloudCatalogSilently(vendor: string): Promise<void> {
  if (!isCatalogVendor(vendor)) {
    return;
  }
  try {
    await refreshCloudCatalog(vendor);
  } catch {
    // Silent on purpose: the next hello.ack or timer tick retries.
  }
}

async function sweep(): Promise<void> {
  const context = state.extensionContext;
  if (!context) {
    return;
  }
  const keyed = new Set<string>();
  for (const vendor of Object.keys(state.cloudRegistryState)) {
    if (isCatalogVendor(vendor) && (await cloudCredentials.getActiveKey(context, vendor))) {
      keyed.add(vendor);
    }
  }
  // One at a time: each refresh is a vendor API call made by the one server
  // every window shares.
  for (const vendor of vendorsDueForRefresh(state.cloudRegistryState, (v) => keyed.has(v), nowSeconds())) {
    await refreshCloudCatalogSilently(vendor);
  }
}

/**
 * Refresh every catalog that is still the shipped snapshot or older than the
 * TTL, for each vendor with an active key — sequentially and silently. Run on
 * every `hello.ack` and by the 12-hour timer.
 */
export function refreshStaleCloudCatalogs(): Promise<void> {
  if (!sweepInFlight) {
    sweepInFlight = sweep().finally(() => {
      sweepInFlight = null;
    });
  }
  return sweepInFlight;
}

/** Repeat {@link refreshStaleCloudCatalogs} every TTL while the window is
 *  open; the interval is cleared when the extension deactivates. */
export function startCloudCatalogTimer(context: vscode.ExtensionContext): void {
  const timer = setInterval(() => {
    void refreshStaleCloudCatalogs();
  }, CATALOG_TTL_SECONDS * 1000);
  context.subscriptions.push({ dispose: () => clearInterval(timer) });
}
