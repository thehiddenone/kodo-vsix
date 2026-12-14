/**
 * Client side of the seven direct cloud vendors' fetched model catalogs
 * (kodo/doc/CLOUD_CATALOG.md §8 triggers 1–4): wires the window's one
 * `CloudCatalogRefresher` (`../cloud-catalog-refresher.ts`) to the active
 * keys, the control channel and the surfaces that show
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
import { CATALOG_SWEEP_INTERVAL_SECONDS } from '../cloud-catalog-policy';
import { CloudCatalogRefresher } from '../cloud-catalog-refresher';
import type { CloudCatalogRefreshResult } from '../cloud-catalog-refresher';
import type { CloudRegistry, CloudVendorInfo } from '../llm-registry-types';
import { pushCloudAiSettingsState } from './cloud-ai-settings';
import { sendControlAwait } from './control-send';
import { state } from './state';

export type { CloudCatalogRefreshResult } from '../cloud-catalog-refresher';

/** The server's fetch is capped at 30 s; leave room for the round trip. */
const REFRESH_TIMEOUT_MS = 40_000;

/** Replace *vendor*'s registry entry and show it on every surface that lists
 *  its models or reads its tier defaults. */
function applyVendorRegistry(vendor: string, info: CloudVendorInfo): void {
  state.cloudRegistryState = { ...state.cloudRegistryState, [vendor]: info };
  state.sidebarProvider?.update({ cloudRegistry: state.cloudRegistryState });
  pushCloudAiSettingsState();
}

/**
 * Adopt the whole `cloud_registry` a `config.reload.ack` carries (kodo/doc/
 * WS_PROTOCOL.md §7.5) and show it everywhere. A setting can move a vendor's
 * `tier_defaults` (Meta's `meta_contributor_tier`), so the reloaded registry
 * replaces this window's copy rather than waiting for the next `hello.ack`.
 */
export function applyReloadedCloudRegistry(registry: CloudRegistry): void {
  state.cloudRegistryState = registry;
  state.sidebarProvider?.update({ cloudRegistry: state.cloudRegistryState });
  pushCloudAiSettingsState();
}

const refresher = new CloudCatalogRefresher({
  activeKey: async (vendor) =>
    state.extensionContext ? cloudCredentials.getActiveKey(state.extensionContext, vendor) : undefined,
  send: (vendor, apiKey) =>
    sendControlAwait('cloud.models.refresh', { vendor, api_key: apiKey }, REFRESH_TIMEOUT_MS),
  adopt: applyVendorRegistry,
  registry: () => state.cloudRegistryState,
  now: () => Date.now() / 1000,
});

/**
 * Ask the server to re-fetch *vendor*'s catalog with the vendor's active key
 * and adopt the registry entry it replies with (see
 * {@link CloudCatalogRefresher.refresh}).
 *
 * @throws When the server cannot be reached or does not answer in time.
 */
export function refreshCloudCatalog(vendor: string): Promise<CloudCatalogRefreshResult> {
  return refresher.refresh(vendor);
}

/** Refresh *vendor*'s catalog without reporting anything — for the triggers
 *  the user did not ask for by name (a key added or made active). */
export function refreshCloudCatalogSilently(vendor: string): Promise<void> {
  return refresher.refreshSilently(vendor);
}

/**
 * Refresh every catalog that is still the shipped snapshot or older than the
 * TTL, for each vendor with an active key — sequentially and silently. Run on
 * every `hello.ack` and by the sweep timer.
 */
export function refreshStaleCloudCatalogs(): Promise<void> {
  return refresher.sweepStale();
}

/** Re-run {@link refreshStaleCloudCatalogs} every
 *  {@link CATALOG_SWEEP_INTERVAL_SECONDS} while the window is open; the
 *  interval is cleared when the extension deactivates. */
export function startCloudCatalogTimer(context: vscode.ExtensionContext): void {
  const timer = setInterval(() => {
    void refreshStaleCloudCatalogs();
  }, CATALOG_SWEEP_INTERVAL_SECONDS * 1000);
  context.subscriptions.push({ dispose: () => clearInterval(timer) });
}
