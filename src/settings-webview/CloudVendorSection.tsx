import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { awsSetupMachine, awsSetupNotices } from './awsSetup';
import { CUSTOM_PROFILE_VALUE, DEFAULT_CHAIN_VALUE, selectedProfileValue } from './bedrockProfile';
import {
  DEPRECATED_PICK_NOTE,
  bedrockModelFactsText,
  catalogStatusText,
  isDeprecatedPick,
  modelFactsText,
  modelOptions,
  openRouterModelFactsText,
  selectedTierModel,
  selectedUniformModel,
} from './cloudCatalog';
import { BEDROCK_REGIONS, CLOUD_VENDORS, EFFORT_EXAMPLES, EFFORT_LABELS, EFFORT_LEVELS } from './types';
import type { ApiKeyEntry, AwsSetupStatus, BedrockModelInfo, BedrockTokenStatus, CloudRegistry, CloudUniformEntry, CloudVendorRegistryInfo, EffortLevel, OpenRouterModelInfo } from './types';
import { vscode } from './vscode';

function CloudKeysSection({ vendor, vendorLabel, keys, onAddKey }: {
  vendor: string;
  vendorLabel: string;
  keys: ApiKeyEntry[];
  onAddKey: () => void;
}) {
  return (
    <div className="keys-section">
      <div className="section-heading">API access keys</div>
      <hr className="section-divider" />
      {keys.length === 0 ? (
        <div id="no-keys-msg">No API keys configured for {vendorLabel} yet.</div>
      ) : (
        keys.map((key) => (
          <div className="key-row" key={key.uuid}>
            <span className="key-name">{key.name}</span>
            {key.active ? (
              <span className="key-active-badge">Active</span>
            ) : (
              <button
                className="secondary-btn"
                onClick={() => vscode.postMessage({ type: 'make_active', vendor, uuid: key.uuid })}
              >
                Make active
              </button>
            )}
            <button
              className="secondary-btn"
              onClick={() => vscode.postMessage({ type: 'forget_key', vendor, uuid: key.uuid })}
            >
              Forget this key
            </button>
          </div>
        ))
      )}
      <button id="add-key-btn" style={{ marginTop: '15px' }} onClick={onAddKey}>Add new API access key</button>
    </div>
  );
}

function EffortSection({ vendor, info, effort, modelId, disabled }: {
  vendor: string;
  info: CloudVendorRegistryInfo;
  effort: EffortLevel;
  modelId: string | undefined;
  /** Locked while the vendor's "use one model for all effort levels"
   *  shortcut is enabled (see {@link UniformModelSection}) -- that shortcut
   *  overrides every tier server-side, so editing one here would be
   *  misleading even though the underlying selection is preserved
   *  untouched. */
  disabled?: boolean;
}) {
  const current = selectedTierModel(info, effort, modelId);
  const selected = info.models.find((m) => m.model_id === current) ?? null;
  const facts = selected ? modelFactsText(selected) : null;
  return (
    <div className={disabled ? 'effort-locked' : undefined}>
      <div className="effort-title">{EFFORT_LABELS[effort]}</div>
      <div className="effort-example">{EFFORT_EXAMPLES[effort]}</div>
      <select
        className="settings-select model-select"
        value={current}
        disabled={disabled}
        onChange={(e) => vscode.postMessage({
          type: 'set_cloud_model', vendor, effort, model_id: (e.target as HTMLSelectElement).value,
        })}
      >
        {modelOptions(info, current).map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
      </select>
      {disabled ? (
        <div className="model-detail">
          <span className="model-recommendation">Locked to the shortcut model while "use one model for all effort levels" is on.</span>
        </div>
      ) : isDeprecatedPick(info, current) && !selected ? (
        <div className="model-detail">
          <span className="model-name">{current}</span>
          <span className="model-recommendation">{DEPRECATED_PICK_NOTE}</span>
        </div>
      ) : selected && (
        <div className="model-detail">
          <span className="model-name">{selected.name}</span>
          {selected.recommendation && <span className="model-recommendation">{selected.recommendation}</span>}
          {facts && <span className="model-recommendation">{facts}</span>}
        </div>
      )}
    </div>
  );
}

/** Vendor-wide "use one model for all effort levels" shortcut — an
 * alternative to picking a model per effort tier below, for a user who just
 * wants one specific cloud model handling every call to this vendor. Checking
 * the box reveals `picker` (a vendor-appropriate model chooser passed in by
 * the caller) and disables the four per-tier rows beneath; the underlying
 * `models.cloud.<vendor>` map is deliberately left untouched while this is on
 * (kodo/doc/SETTINGS.md's `models.cloud_uniform`) — same non-destructive-
 * override shape as OpenRouter's Auto mode, so unchecking restores whatever
 * was picked per-tier before, with no data loss. */
function UniformModelSection({ enabled, checkboxDisabled, lockedNote, picker, onToggle }: {
  enabled: boolean;
  /** Disabled (and unable to be checked) while a vendor-specific competing
   *  toggle is active — only OpenRouter's Auto mode does this today. */
  checkboxDisabled: boolean;
  /** Shown under the checkbox instead of the picker when `checkboxDisabled`
   *  explains why (e.g. "...while Auto mode is on"). */
  lockedNote?: string;
  picker: ComponentChildren;
  onToggle: (enabled: boolean) => void;
}) {
  return (
    <div>
      <hr className="section-divider" />
      <div className="section-heading">Use one model for all effort levels</div>
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={enabled}
          disabled={checkboxDisabled}
          onChange={(e) => onToggle((e.target as HTMLInputElement).checked)}
        />
        Use the same model for every effort level
      </label>
      {checkboxDisabled && lockedNote && (
        <div className="model-detail">
          <span className="model-recommendation">{lockedNote}</span>
        </div>
      )}
      {enabled && !checkboxDisabled && picker}
    </div>
  );
}

/** Plain-`<select>` model picker for {@link UniformModelSection} on a
 * catalog vendor (Anthropic/OpenAI/Meta/Google/Alibaba/
 * DeepSeek/Kimi) — mirrors {@link EffortSection}'s own `<select>` exactly,
 * just writing `model_id` rather than one effort tier. */
function UniformModelSelect({ info, modelId, onSelect }: {
  info: CloudVendorRegistryInfo;
  modelId: string | null;
  onSelect: (modelId: string) => void;
}) {
  const current = selectedUniformModel(info, modelId);
  const selected = info.models.find((m) => m.model_id === current);
  const facts = selected ? modelFactsText(selected) : isDeprecatedPick(info, current) ? DEPRECATED_PICK_NOTE : null;
  return (
    <div>
      <select
        className="settings-select model-select"
        value={current}
        onChange={(e) => onSelect((e.target as HTMLSelectElement).value)}
      >
        {modelOptions(info, current).map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
      </select>
      {facts && (
        <div className="model-detail">
          <span className="model-recommendation">{facts}</span>
        </div>
      )}
    </div>
  );
}

/** The vendor's model catalog status and its "Refresh model list" button
 * (kodo/doc/CLOUD_CATALOG.md §8 trigger 3) — the same block OpenRouter's tab
 * has, for a catalog the server fetches from the vendor's API with the active
 * key. Hidden for a server that predates fetched catalogs. */
function CatalogRefreshSection({ info, hasKey, onRefresh }: {
  info: CloudVendorRegistryInfo;
  hasKey: boolean;
  onRefresh: () => void;
}) {
  const status = catalogStatusText(info, Date.now() / 1000);
  if (status === null) {
    return null;
  }
  return (
    <div>
      <hr className="section-divider" />
      <div className="section-heading">Model catalog</div>
      <p className="intro-text">
        {info.models.length} models available. {status}.
        {!hasKey && ' Add an API access key to fetch the current list from the vendor.'}
      </p>
      {info.refresh_error && (
        <p className="intro-text catalog-refresh-error">Last refresh failed: {info.refresh_error}</p>
      )}
      <button className="secondary-btn" onClick={onRefresh}>Refresh model list</button>
    </div>
  );
}

/** Meta-only: the account-wide "contributor" pricing tier toggle
 * (kodo/doc/SETTINGS.md §2.2a) -- trades a heavy discount for permission to
 * train future Meta models on the account's prompts/completions. Off by
 * default; turning it on shows a persistent warning (reusing the same
 * `.ram-warning.yellow` treatment the Local Inference tab uses for its own
 * "heads up" banners) since real-world eligibility is country-restricted and
 * kodo-vsix has no way to verify it client-side. */
function MetaContributorSection({ enabled, onChange }: {
  enabled: boolean;
  onChange: (enabled: boolean) => void;
}) {
  return (
    <div>
      <hr className="section-divider" />
      <div className="section-heading">Contributor tier</div>
      <p className="intro-text">
        Meta offers a heavily discounted "contributor" tier in exchange for permission to use your prompts
        and completions to train future Meta models. It applies only to the models Meta offers a
        contributor variant of; every other Meta model keeps running at standard prices. While it is on,
        each effort level you have not picked a model for defaults to a contributor model. Off by
        default — your traffic is never used for training unless you turn this on.
      </p>
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => onChange((e.target as HTMLInputElement).checked)}
        />
        Enable the contributor tier for Meta
      </label>
      {enabled && (
        <div className="ram-warning yellow">
          ⚠️ The contributor tier is only available in selected countries. Check Meta's Model API
          documentation online to confirm your account is eligible before relying on it.
        </div>
      )}
    </div>
  );
}

function CloudVendorPanel({
  vendor, info, keys, modelsByVendor, onAddKey, metaContributorTier, onSetMetaContributorTier,
  cloudUniform, onSetCloudUniformEnabled, onSetCloudUniformModel,
}: {
  vendor: string;
  info: CloudVendorRegistryInfo;
  keys: ApiKeyEntry[];
  modelsByVendor: Record<string, string>;
  onAddKey: () => void;
  metaContributorTier: boolean;
  onSetMetaContributorTier: (enabled: boolean) => void;
  cloudUniform: CloudUniformEntry;
  onSetCloudUniformEnabled: (enabled: boolean) => void;
  onSetCloudUniformModel: (modelId: string) => void;
}) {
  const vendorMeta = CLOUD_VENDORS[vendor] || { icon: '🧩' };
  return (
    <div>
      <h2>{vendorMeta.icon} {info.display_name} LLMs</h2>
      <hr className="section-divider" />
      <p className="intro-text">
        Configure access to {info.display_name}&apos;s models: add or remove API access tokens, and choose which
        model handles each level of effort, from quick low-effort subagent tasks up to the hardest max-effort
        problems.
      </p>
      <CloudKeysSection vendor={vendor} vendorLabel={info.display_name} keys={keys} onAddKey={onAddKey} />
      <CatalogRefreshSection
        info={info}
        hasKey={keys.length > 0}
        onRefresh={() => vscode.postMessage({ type: 'refresh_cloud_catalog', vendor })}
      />
      <UniformModelSection
        enabled={cloudUniform.enabled}
        checkboxDisabled={false}
        picker={<UniformModelSelect info={info} modelId={cloudUniform.modelId} onSelect={onSetCloudUniformModel} />}
        onToggle={onSetCloudUniformEnabled}
      />
      {EFFORT_LEVELS.map((effort) => (
        <div key={effort}>
          <hr className="section-divider" />
          <EffortSection
            vendor={vendor}
            info={info}
            effort={effort}
            modelId={modelsByVendor[effort]}
            disabled={cloudUniform.enabled}
          />
        </div>
      ))}
      {vendor === 'meta' && (
        <MetaContributorSection enabled={metaContributorTier} onChange={onSetMetaContributorTier} />
      )}
    </div>
  );
}

const OPENROUTER_AUTO_MODEL_ID = 'openrouter/auto';
const MAX_MODEL_PICKER_RESULTS = 40;

/** One row in {@link CatalogModelPicker}, normalised from whichever
 * fetched-catalog vendor is being rendered. */
interface PickerOption {
  id: string;
  name: string;
  /** Optional trailing note on the row, e.g. Bedrock's provider name. */
  hint?: string;
}

/** Search-as-you-type combobox over a fetched model catalog -- OpenRouter's
 * ~414 models (kodo/doc/LLM_REGISTRY.md §3a) or AWS Bedrock's regional
 * catalog (§3b). Either list is pushed whole (hello.ack's
 * `openrouter_catalog`/`bedrock_catalog`) and filtered client-side here, no
 * per-keystroke round trip. Replaces EffortSection's plain <select> for those
 * two vendors, since a several-hundred-option <select> is unusable. */
function CatalogModelPicker({ modelId, options, disabled, placeholderNoun, hasKey, missingKeyText, onSelect }: {
  modelId: string;
  options: PickerOption[];
  disabled: boolean;
  /** Plural noun for the empty/placeholder copy, e.g. "models". */
  placeholderNoun: string;
  /** Whether this vendor has at least one API key/credential configured --
   * without one the catalog can never populate, so the empty state should
   * say so rather than claim to still be loading. */
  hasKey: boolean;
  /** The empty state without a credential, for a vendor that has no API key. */
  missingKeyText?: string;
  onSelect: (modelId: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const blurTimer = useRef<number | undefined>(undefined);
  const inputRef = useRef<HTMLInputElement>(null);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = q
      ? options.filter(
          (m) =>
            m.id.toLowerCase().includes(q) ||
            m.name.toLowerCase().includes(q) ||
            (m.hint ?? '').toLowerCase().includes(q),
        )
      : options;
    return matches.slice(0, MAX_MODEL_PICKER_RESULTS);
  }, [query, options]);

  const current = options.find((m) => m.id === modelId) ?? null;

  function pick(id: string) {
    onSelect(id);
    setQuery('');
    setOpen(false);
    inputRef.current?.blur();
  }

  return (
    <div className="model-picker">
      {modelId && (
        <div className="model-picker-current">
          Selected: <span className="value-code">{modelId}</span>
          {current && current.name !== modelId && ` — ${current.name}`}
        </div>
      )}
      <input
        ref={inputRef}
        type="text"
        className="model-picker-input"
        disabled={disabled}
        placeholder={
          options.length
            ? `Search ${options.length} ${placeholderNoun}…`
            : hasKey
              ? 'Loading model list…'
              : missingKeyText ?? 'API key is required to load model list'
        }
        value={query}
        onInput={(e) => { setQuery((e.target as HTMLInputElement).value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        // A click on the already-focused box toggles the list; the first
        // click is left to onFocus, which opens it.
        onMouseDown={(e) => {
          if (document.activeElement === e.currentTarget) { setOpen((o) => !o); }
        }}
        onBlur={() => { blurTimer.current = window.setTimeout(() => setOpen(false), 150); }}
      />
      {open && !disabled && (
        <div className="model-picker-dropdown">
          {results.length === 0 ? (
            <div className="model-picker-empty">No matching models.</div>
          ) : (
            results.map((m) => (
              <div
                key={m.id}
                className="model-picker-option"
                onMouseDown={(e) => {
                  e.preventDefault();
                  if (blurTimer.current !== undefined) { window.clearTimeout(blurTimer.current); }
                  pick(m.id);
                }}
              >
                <div className="model-picker-option-id">{m.id}</div>
                <div className="model-picker-option-name">{m.hint ? `${m.hint} — ${m.name}` : m.name}</div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

/** The detail line under an OpenRouter picker (alias, output limit,
 *  reasoning support), in the same `.model-detail` slot the catalog vendors'
 *  pickers use; nothing when the pick is not in the catalog. */
function OpenRouterModelFacts({ catalog, modelId }: { catalog: OpenRouterModelInfo[]; modelId: string }) {
  const model = catalog.find((m) => m.id === modelId);
  const facts = model ? openRouterModelFactsText(model) : null;
  return facts ? (
    <div className="model-detail">
      <span className="model-recommendation">{facts}</span>
    </div>
  ) : null;
}

function OpenRouterEffortSection({ effort, modelId, catalog, options, autoMode, uniformEnabled, hasKey, onSelect }: {
  effort: EffortLevel;
  modelId: string | undefined;
  catalog: OpenRouterModelInfo[];
  options: PickerOption[];
  autoMode: boolean;
  /** The "use one model for all effort levels" shortcut (see
   *  {@link UniformModelSection}) -- mutually exclusive with `autoMode` at
   *  the UI layer, but both lock this row the same way. */
  uniformEnabled: boolean;
  hasKey: boolean;
  onSelect: (modelId: string) => void;
}) {
  const locked = autoMode || uniformEnabled;
  const current = modelId || OPENROUTER_AUTO_MODEL_ID;
  return (
    <div className={locked ? 'effort-locked' : undefined}>
      <div className="effort-title">{EFFORT_LABELS[effort]}</div>
      <div className="effort-example">{EFFORT_EXAMPLES[effort]}</div>
      <CatalogModelPicker
        modelId={current}
        options={options}
        disabled={locked}
        placeholderNoun="models"
        hasKey={hasKey}
        onSelect={onSelect}
      />
      {locked ? (
        <div className="model-detail">
          <span className="model-recommendation">
            {autoMode
              ? 'Locked to the auto router while Auto mode is on.'
              : 'Locked to the shortcut model while "use one model for all effort levels" is on.'}
          </span>
        </div>
      ) : (
        <OpenRouterModelFacts catalog={catalog} modelId={current} />
      )}
    </div>
  );
}

/** OpenRouter has no CloudRegistry entry (kodo has no compiled-in model tuple
 * for it -- kodo/doc/LLM_REGISTRY.md §3a), so it needs its own panel rather
 * than CloudVendorPanel's plain-<select> EffortSection, which assumes a
 * short, static per-vendor model list. */
function OpenRouterVendorPanel({
  keys, modelsByVendor, catalog, autoMode, onAddKey, onSetAutoMode, onRefreshCatalog,
  cloudUniform, onSetCloudUniformEnabled, onSetCloudUniformModel,
}: {
  keys: ApiKeyEntry[];
  modelsByVendor: Record<string, string>;
  catalog: OpenRouterModelInfo[];
  autoMode: boolean;
  onAddKey: () => void;
  onSetAutoMode: (enabled: boolean) => void;
  onRefreshCatalog: () => void;
  cloudUniform: CloudUniformEntry;
  onSetCloudUniformEnabled: (enabled: boolean) => void;
  onSetCloudUniformModel: (modelId: string) => void;
}) {
  const vendorMeta = CLOUD_VENDORS.openrouter || { icon: '🔀' };
  const pickerOptions = useMemo(
    () => catalog.map((m) => ({ id: m.id, name: m.name })),
    [catalog],
  );
  return (
    <div>
      <h2>{vendorMeta.icon} OpenRouter LLMs</h2>
      <hr className="section-divider" />
      <p className="intro-text">
        OpenRouter aggregates hundreds of models from many providers behind a single API key. In Auto mode,
        OpenRouter picks a model for every request; switch to Manual mode to choose a specific model for each
        level of effort instead.
      </p>
      <CloudKeysSection vendor="openrouter" vendorLabel="OpenRouter" keys={keys} onAddKey={onAddKey} />
      <hr className="section-divider" />
      <div className="section-heading">Model catalog</div>
      <p className="intro-text">
        {catalog.length
          ? `${catalog.length} models available.`
          : 'Model list not loaded yet — this fills in shortly after the Kōdo server starts.'}
      </p>
      <button className="secondary-btn" onClick={onRefreshCatalog}>Refresh model list</button>
      <hr className="section-divider" />
      <div className="section-heading">Auto mode</div>
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={autoMode}
          disabled={cloudUniform.enabled}
          onChange={(e) => onSetAutoMode((e.target as HTMLInputElement).checked)}
        />
        Let OpenRouter automatically pick a model for every effort level
      </label>
      {cloudUniform.enabled && (
        <div className="model-detail">
          <span className="model-recommendation">
            Turn off "use one model for all effort levels" below to use Auto mode instead.
          </span>
        </div>
      )}
      <UniformModelSection
        enabled={cloudUniform.enabled}
        checkboxDisabled={autoMode}
        lockedNote='Turn off Auto mode above to use one specific model for every effort level instead.'
        picker={(
          <div>
            <CatalogModelPicker
              modelId={cloudUniform.modelId || ''}
              options={pickerOptions}
              disabled={false}
              placeholderNoun="models"
              hasKey={keys.length > 0}
              onSelect={onSetCloudUniformModel}
            />
            <OpenRouterModelFacts catalog={catalog} modelId={cloudUniform.modelId || ''} />
          </div>
        )}
        onToggle={onSetCloudUniformEnabled}
      />
      {EFFORT_LEVELS.map((effort) => (
        <div key={effort}>
          <hr className="section-divider" />
          <OpenRouterEffortSection
            effort={effort}
            modelId={modelsByVendor[effort]}
            catalog={catalog}
            options={pickerOptions}
            autoMode={autoMode}
            uniformEnabled={cloudUniform.enabled}
            hasKey={keys.length > 0}
            onSelect={(model_id) => vscode.postMessage({ type: 'set_cloud_model', vendor: 'openrouter', effort, model_id })}
          />
        </div>
      ))}
    </div>
  );
}

const BEDROCK_MISSING_KEY_TEXT = 'AWS credentials are required to load model list';

/** How the token line under the profile picker reads. */
function bedrockTokenLine(token: BedrockTokenStatus): string {
  if (token.error) {
    return `Could not get a token: ${token.error}`;
  }
  if (token.hasToken) {
    const until = new Date(token.expiresAt * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return `Token valid until ${until}, refreshed automatically.`;
  }
  return 'A token is generated the first time Bedrock is used.';
}

/** The AWS CLI and AWS profile checks at the top of the profile section,
 *  with a way to fix each: install the CLI, or run `aws configure` to make a
 *  first profile. Neither blocks anything, because "Default credential chain"
 *  also works from environment variables or an instance role
 *  (`extension/aws-setup.ts`). Silent until something has been checked. */
function AwsSetupChecks({ status, profiles }: { status: AwsSetupStatus; profiles: string[] }) {
  const { cliMissing, noProfiles, ready } = awsSetupNotices(status, profiles);
  const machine = awsSetupMachine(status);
  const recheck = () => vscode.postMessage({ type: 'refresh_bedrock_profiles' });
  if (ready) {
    return (
      <div className="aws-setup-ok">
        ✓ AWS CLI found at <span className="value-code">{status.cliPath}</span>
        {' · '}{profiles.length === 1 ? '1 AWS profile' : `${profiles.length} AWS profiles`} on {machine}.
      </div>
    );
  }
  if (!cliMissing && !noProfiles) {
    return null;
  }
  return (
    <div className="aws-setup-notice">
      {cliMissing && (
        <div>
          <p>
            The AWS CLI is not installed on {machine}. Kōdo doesn't need it to call Bedrock, but it is how you
            sign in (<span className="value-code">aws sso login</span>) and set up the profiles Kōdo reads
            (<span className="value-code">aws configure</span>). Installing it opens a terminal that runs AWS's
            installer for your system and asks for administrator rights.
          </p>
          <div className="btn-row">
            <button onClick={() => vscode.postMessage({ type: 'install_aws_cli' })}>Install AWS CLI</button>
            <button className="secondary-btn" onClick={recheck}>Check again</button>
          </div>
        </div>
      )}
      {noProfiles && (
        <div>
          <p>
            No AWS profiles found on {machine}: there is no <span className="value-code">~/.aws/config</span> or{' '}
            <span className="value-code">~/.aws/credentials</span>.{' '}
            {cliMissing ? 'Install the AWS CLI, then set one up. ' : 'Set one up with single sign-on, or with an IAM user\'s access key. '}
            "Default credential chain" still works without one when credentials come from environment variables
            or an instance role.
          </p>
          {!cliMissing && (
            <div className="btn-row">
              <button onClick={() => vscode.postMessage({ type: 'run_aws_configure', mode: 'sso' })}>
                Set up with SSO
              </button>
              <button className="secondary-btn" onClick={() => vscode.postMessage({ type: 'run_aws_configure', mode: 'keys' })}>
                Set up with an access key
              </button>
              <button className="secondary-btn" onClick={recheck}>Check again</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Which AWS credentials Bedrock's short-term token is minted from. Takes the
 *  place of the "API access keys" section every other vendor has: there is
 *  nothing stored to manage, only a profile to point at, and the region is
 *  chosen right below. See kodo/doc/LLM_REGISTRY.md §3b. */
function BedrockProfileSection({ profile, profiles, token, awsSetup, onChange }: {
  profile: string;
  profiles: string[];
  token: BedrockTokenStatus;
  awsSetup: AwsSetupStatus;
  onChange: (profile: string) => void;
}) {
  // Picking "Custom" saves nothing until a name is typed, so that choice only
  // lives here. selectedProfileValue covers the saved case.
  const [customChosen, setCustomChosen] = useState(false);
  const [customName, setCustomName] = useState('');
  useEffect(() => { vscode.postMessage({ type: 'refresh_bedrock_profiles' }); }, []);

  const selected = selectedProfileValue(profile, profiles, customChosen);
  const isCustom = selected === CUSTOM_PROFILE_VALUE;
  const shownName = customChosen ? customName : isCustom ? profile : '';

  function choose(value: string) {
    if (value === CUSTOM_PROFILE_VALUE) {
      setCustomChosen(true);
      setCustomName('');
      return;
    }
    setCustomChosen(false);
    onChange(value);
  }

  function commitCustomName(name: string) {
    const trimmed = name.trim();
    if (trimmed && trimmed !== profile) {
      onChange(trimmed);
    }
    if (trimmed) {
      setCustomChosen(false);
    }
  }

  return (
    <div>
      <div className="section-heading">AWS profile</div>
      <hr className="section-divider" />
      <p className="intro-text">
        Kōdo uses this profile's credentials to generate a short-term Bedrock token, valid for up to an hour
        and renewed automatically. The credentials need <span className="value-code">bedrock:CallWithBearerToken</span>,{' '}
        <span className="value-code">bedrock:InvokeModelWithResponseStream</span>,{' '}
        <span className="value-code">bedrock:ListFoundationModels</span> and{' '}
        <span className="value-code">bedrock:ListInferenceProfiles</span>, and the models you want must be
        enabled for your account in the Bedrock console.
      </p>
      <AwsSetupChecks status={awsSetup} profiles={profiles} />
      <select
        className="settings-select model-select"
        aria-label="AWS profile"
        value={selected}
        onChange={(e) => choose((e.target as HTMLSelectElement).value)}
      >
        <option value={DEFAULT_CHAIN_VALUE}>Default credential chain</option>
        {profiles.map((name) => <option key={name} value={name}>{name}</option>)}
        <option value={CUSTOM_PROFILE_VALUE}>Custom</option>
      </select>
      <input
        type="text"
        className="bedrock-profile-input"
        aria-label="Custom AWS profile name"
        autocomplete="off"
        placeholder="Profile name"
        disabled={!isCustom}
        value={shownName}
        onInput={(e) => { setCustomChosen(true); setCustomName((e.target as HTMLInputElement).value); }}
        onBlur={(e) => commitCustomName((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { commitCustomName((e.target as HTMLInputElement).value); } }}
      />
      <div className={token.error ? 'bedrock-token-line bedrock-token-error' : 'bedrock-token-line'}>
        {bedrockTokenLine(token)}
      </div>
    </div>
  );
}

/** Bedrock is regional: which models exist, which cross-region inference
 * profiles can serve them, and what they cost all depend on the region — so
 * changing it also invalidates the fetched model catalog (which is why the
 * host drops and re-fetches it, see `cloud-ai-settings.ts`). */
function BedrockRegionSection({ region, onChange }: {
  region: string;
  onChange: (region: string) => void;
}) {
  const known = BEDROCK_REGIONS.includes(region) ? BEDROCK_REGIONS : [region, ...BEDROCK_REGIONS];
  return (
    <div>
      <div className="section-heading">AWS region</div>
      <p className="intro-text">
        Bedrock is regional — the models available to you, and the cross-region inference profiles that can
        serve them, both depend on this. Changing it reloads the model list below.
      </p>
      <select
        className="settings-select model-select"
        value={region}
        onChange={(e) => onChange((e.target as HTMLSelectElement).value)}
      >
        {known.map((r) => <option key={r} value={r}>{r}</option>)}
      </select>
    </div>
  );
}

function BedrockModelFacts({ catalog, modelId }: { catalog: BedrockModelInfo[]; modelId: string }) {
  const model = catalog.find((m) => m.id === modelId);
  const facts = model ? bedrockModelFactsText(model) : null;
  return facts ? (
    <div className="model-detail">
      <span className="model-recommendation">{facts}</span>
    </div>
  ) : null;
}

function BedrockEffortSection({ effort, modelId, catalog, options, disabled, hasKey, onSelect }: {
  effort: EffortLevel;
  modelId: string | undefined;
  catalog: BedrockModelInfo[];
  options: PickerOption[];
  /** Locked while the "use one model for all effort levels" shortcut is
   *  enabled (see {@link UniformModelSection}) -- Bedrock has no Auto mode
   *  to compete with, so this is the only source of a locked row here. */
  disabled: boolean;
  hasKey: boolean;
  onSelect: (modelId: string) => void;
}) {
  return (
    <div className={disabled ? 'effort-locked' : undefined}>
      <div className="effort-title">{EFFORT_LABELS[effort]}</div>
      <div className="effort-example">{EFFORT_EXAMPLES[effort]}</div>
      <CatalogModelPicker
        modelId={modelId || ''}
        options={options}
        disabled={disabled}
        placeholderNoun="models and inference profiles"
        hasKey={hasKey}
        missingKeyText={BEDROCK_MISSING_KEY_TEXT}
        onSelect={onSelect}
      />
      {disabled ? (
        <div className="model-detail">
          <span className="model-recommendation">Locked to the shortcut model while "use one model for all effort levels" is on.</span>
        </div>
      ) : (
        <BedrockModelFacts catalog={catalog} modelId={modelId || ''} />
      )}
    </div>
  );
}

/** Bedrock has no CloudRegistry entry either (its catalog is fetched per
 * region, not compiled in — kodo/doc/LLM_REGISTRY.md §3b), so like OpenRouter
 * it needs its own panel rather than CloudVendorPanel's plain-&lt;select&gt;
 * EffortSection. It differs from the OpenRouter panel in three places: the
 * credentials are a key *pair*, there is a region to choose, and there is no
 * Auto mode — Bedrock has no router pseudo-model, so every effort tier names
 * a concrete model or inference profile. */
function BedrockVendorPanel({
  modelsByVendor, catalog, region, profile, profiles, token, awsSetup, onSetRegion, onSetProfile, onRefreshCatalog,
  cloudUniform, onSetCloudUniformEnabled, onSetCloudUniformModel,
}: {
  modelsByVendor: Record<string, string>;
  catalog: BedrockModelInfo[];
  region: string;
  profile: string;
  profiles: string[];
  token: BedrockTokenStatus;
  awsSetup: AwsSetupStatus;
  onSetRegion: (region: string) => void;
  onSetProfile: (profile: string) => void;
  onRefreshCatalog: () => void;
  cloudUniform: CloudUniformEntry;
  onSetCloudUniformEnabled: (enabled: boolean) => void;
  onSetCloudUniformModel: (modelId: string) => void;
}) {
  const vendorMeta = CLOUD_VENDORS.bedrock || { icon: '🟧' };
  // Cross-region inference profiles are what most Bedrock models must be
  // called through, so they are labelled as such rather than left looking
  // like duplicate entries.
  const pickerOptions = useMemo(
    () => catalog.map((m) => ({
      id: m.id,
      name: m.inference_profile ? `${m.name} (cross-region profile)` : m.name,
      hint: m.provider,
    })),
    [catalog],
  );
  return (
    <div>
      <h2>{vendorMeta.icon} AWS Bedrock LLMs</h2>
      <hr className="section-divider" />
      <p className="intro-text">
        Bedrock serves models from many providers through your own AWS account, billed to AWS rather than to
        each vendor separately. Pick a region, then assign one of its models — or a cross-region inference
        profile — to each level of effort.
      </p>
      <BedrockProfileSection profile={profile} profiles={profiles} token={token} awsSetup={awsSetup} onChange={onSetProfile} />
      <hr className="section-divider" />
      <BedrockRegionSection region={region} onChange={onSetRegion} />
      <hr className="section-divider" />
      <div className="section-heading">Model catalog</div>
      <p className="intro-text">
        {catalog.length
          ? `${catalog.length} models and inference profiles available in ${region}.`
          : `Model list not loaded for ${region} yet. Choose a profile above, then refresh. Kōdo fetches the list from your own AWS account.`}
      </p>
      <button className="secondary-btn" onClick={onRefreshCatalog}>Refresh model list</button>
      <UniformModelSection
        enabled={cloudUniform.enabled}
        checkboxDisabled={false}
        picker={(
          <>
            <CatalogModelPicker
              modelId={cloudUniform.modelId || ''}
              options={pickerOptions}
              disabled={false}
              placeholderNoun="models and inference profiles"
              hasKey={token.hasToken}
              missingKeyText={BEDROCK_MISSING_KEY_TEXT}
              onSelect={onSetCloudUniformModel}
            />
            <BedrockModelFacts catalog={catalog} modelId={cloudUniform.modelId || ''} />
          </>
        )}
        onToggle={onSetCloudUniformEnabled}
      />
      {EFFORT_LEVELS.map((effort) => (
        <div key={effort}>
          <hr className="section-divider" />
          <BedrockEffortSection
            effort={effort}
            modelId={modelsByVendor[effort]}
            catalog={catalog}
            options={pickerOptions}
            disabled={cloudUniform.enabled}
            hasKey={token.hasToken}
            onSelect={(model_id) => vscode.postMessage({ type: 'set_cloud_model', vendor: 'bedrock', effort, model_id })}
          />
        </div>
      ))}
    </div>
  );
}

function CloudComingSoon({ vendor }: { vendor: string }) {
  const vendorMeta = CLOUD_VENDORS[vendor] || { icon: '🧩', label: vendor, coming_soon_text: 'Support for this vendor is on the way.' };
  return (
    <div className="coming-soon">
      <h2>{vendorMeta.icon} {vendorMeta.label}</h2>
      <hr className="section-divider" />
      <p>{vendorMeta.coming_soon_text}</p>
      <span className="badge">Coming soon</span>
    </div>
  );
}

interface CloudVendorSectionProps {
  vendor: string;
  cloudRegistry: CloudRegistry;
  modelsByVendor: Record<string, Record<string, string>>;
  keysByVendor: Record<string, ApiKeyEntry[]>;
  onAddKey: (vendor: string) => void;
  metaContributorTier: boolean;
  onSetMetaContributorTier: (enabled: boolean) => void;
  openRouterCatalog: OpenRouterModelInfo[];
  openRouterAutoMode: boolean;
  onSetOpenRouterAutoMode: (enabled: boolean) => void;
  onRefreshOpenRouterCatalog: () => void;
  bedrockCatalog: BedrockModelInfo[];
  bedrockRegion: string;
  onSetBedrockRegion: (region: string) => void;
  bedrockProfile: string;
  bedrockProfiles: string[];
  bedrockToken: BedrockTokenStatus;
  /** The AWS CLI and profile checks (see AwsSetupChecks). */
  awsSetup: AwsSetupStatus;
  onSetBedrockProfile: (profile: string) => void;
  onRefreshBedrockCatalog: () => void;
  /** vendor -> its "use one model for all effort levels" shortcut state
   *  (kodo/doc/SETTINGS.md's `models.cloud_uniform`). */
  cloudUniform: Record<string, CloudUniformEntry>;
  onSetCloudUniformEnabled: (vendor: string, enabled: boolean) => void;
  onSetCloudUniformModel: (vendor: string, modelId: string) => void;
}

const EMPTY_CLOUD_UNIFORM: CloudUniformEntry = { enabled: false, modelId: null };

export function CloudVendorSection({
  vendor, cloudRegistry, modelsByVendor, keysByVendor, onAddKey, metaContributorTier, onSetMetaContributorTier,
  openRouterCatalog, openRouterAutoMode, onSetOpenRouterAutoMode, onRefreshOpenRouterCatalog,
  bedrockCatalog, bedrockRegion, onSetBedrockRegion, onRefreshBedrockCatalog,
  bedrockProfile, bedrockProfiles, bedrockToken, awsSetup, onSetBedrockProfile,
  cloudUniform, onSetCloudUniformEnabled, onSetCloudUniformModel,
}: CloudVendorSectionProps) {
  const uniform = cloudUniform[vendor] ?? EMPTY_CLOUD_UNIFORM;
  // OpenRouter deliberately has no cloudRegistry entry (no compiled-in model
  // tuple -- kodo/doc/LLM_REGISTRY.md §3a), so it must be checked before the
  // registry lookup below, or it would incorrectly fall through to
  // CloudComingSoon.
  if (vendor === 'openrouter') {
    return (
      <OpenRouterVendorPanel
        keys={keysByVendor.openrouter || []}
        modelsByVendor={modelsByVendor.openrouter || {}}
        catalog={openRouterCatalog}
        autoMode={openRouterAutoMode}
        onAddKey={() => onAddKey('openrouter')}
        onSetAutoMode={onSetOpenRouterAutoMode}
        onRefreshCatalog={onRefreshOpenRouterCatalog}
        cloudUniform={uniform}
        onSetCloudUniformEnabled={(enabled) => onSetCloudUniformEnabled('openrouter', enabled)}
        onSetCloudUniformModel={(modelId) => onSetCloudUniformModel('openrouter', modelId)}
      />
    );
  }
  // Bedrock has no cloudRegistry entry either, for the same reason -- see
  // BedrockVendorPanel.
  if (vendor === 'bedrock') {
    return (
      <BedrockVendorPanel
        modelsByVendor={modelsByVendor.bedrock || {}}
        catalog={bedrockCatalog}
        region={bedrockRegion}
        profile={bedrockProfile}
        profiles={bedrockProfiles}
        token={bedrockToken}
        awsSetup={awsSetup}
        onSetRegion={onSetBedrockRegion}
        onSetProfile={onSetBedrockProfile}
        onRefreshCatalog={onRefreshBedrockCatalog}
        cloudUniform={uniform}
        onSetCloudUniformEnabled={(enabled) => onSetCloudUniformEnabled('bedrock', enabled)}
        onSetCloudUniformModel={(modelId) => onSetCloudUniformModel('bedrock', modelId)}
      />
    );
  }
  const info = cloudRegistry[vendor];
  if (!info) {
    return <CloudComingSoon vendor={vendor} />;
  }
  return (
    <CloudVendorPanel
      vendor={vendor}
      info={info}
      keys={keysByVendor[vendor] || []}
      modelsByVendor={modelsByVendor[vendor] || {}}
      onAddKey={() => onAddKey(vendor)}
      metaContributorTier={metaContributorTier}
      onSetMetaContributorTier={onSetMetaContributorTier}
      cloudUniform={uniform}
      onSetCloudUniformEnabled={(enabled) => onSetCloudUniformEnabled(vendor, enabled)}
      onSetCloudUniformModel={(modelId) => onSetCloudUniformModel(vendor, modelId)}
    />
  );
}
