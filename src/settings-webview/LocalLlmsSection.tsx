import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { DownloadsSection, UpdatesBanner } from './DownloadsSection';
import {
  LLM_FILTER_MIN_CHARS, llmFilterNeedle, matchesLlmFilter, ramWarning, splitLlmCards,
} from './localLlmUtils';
import type { LlmCardGroups } from './localLlmUtils';
import { ModelCard } from './ModelCard';
import type { LocalDownloadState, LocalRegistryEntry, UiSettings } from './types';
import { vscode } from './vscode';

interface LocalLlmsSectionProps {
  localRegistry: LocalRegistryEntry[];
  downloads: LocalDownloadState[];
  updatableNames: string[];
  isMac: boolean;
  detectedVramGb: number | null;
  detectedRamGb: number | null;
  installedLlamaCppVersion: string | null;
  uiSettings: UiSettings;
  onAddHf: () => void;
  onAddFile: () => void;
  onAddServer: () => void;
  onConfigure: (name: string) => void;
  onManageProfiles: (name: string) => void;
}

/** A local-LLM filter box. Purely client-side: the query lives in the
 *  parent's component state and never reaches the host or the settings. */
function LlmFilterInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <input
      type="search"
      className="llm-filter-input"
      autocomplete="off"
      spellcheck={false}
      placeholder={`Filter by quant name or Hugging Face repo (${LLM_FILTER_MIN_CHARS}+ characters)`}
      value={value}
      onInput={(e) => onChange((e.target as HTMLInputElement).value)}
    />
  );
}

/** One family-grouped card list ("Modern LLM quants" or "Historical LLM
 *  quants"). Each group header reads "(matched of total)" while the text
 *  filter drops some of its entries, else just "(total)". */
function LlmCardGroupList({ cards, expandedGroups, onToggle, renderCard }: {
  cards: LlmCardGroups;
  expandedGroups: Set<string>;
  onToggle: (key: string) => void;
  renderCard: (entry: LocalRegistryEntry) => ComponentChildren;
}) {
  return (
    <>
      {[...cards.groups.entries()].map(([key, entries]) => {
        const expanded = expandedGroups.has(key);
        const total = cards.totals.get(key) ?? entries.length;
        return (
          <div className="base-llm-group" key={key}>
            <div className={'group-header' + (expanded ? ' expanded' : '')} onClick={() => onToggle(key)}>
              <span className="chevron">▶</span>
              <span className="group-title">{key}</span>
              <span className="group-count">
                ({entries.length === total ? total : `${entries.length} of ${total}`})
              </span>
            </div>
            <div className={'group-body' + (expanded ? ' expanded' : '')}>
              {entries.map(renderCard)}
            </div>
          </div>
        );
      })}
    </>
  );
}

export function LocalLlmsSection({
  localRegistry, downloads, updatableNames, isMac, detectedVramGb, detectedRamGb, installedLlamaCppVersion, uiSettings,
  onAddHf, onAddFile, onAddServer, onConfigure, onManageProfiles,
}: LocalLlmsSectionProps) {
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [installedExpanded, setInstalledExpanded] = useState(false);
  const [installedFilter, setInstalledFilter] = useState('');
  const [quantsFilter, setQuantsFilter] = useState('');
  const installedNeedle = llmFilterNeedle(installedFilter);
  const quantsNeedle = llmFilterNeedle(quantsFilter);

  const downloadingNames = new Set(downloads.map((d) => d.name));
  const cardProps = {
    downloadingNames, updatableNames, isMac, detectedVramGb, detectedRamGb, installedLlamaCppVersion, onConfigure, onManageProfiles,
  };

  const installed = localRegistry.filter((e) => e.installed);
  const shownInstalled = installed.filter((e) => matchesLlmFilter(e, installedNeedle));

  // "Show all LLM quants…" unchecked hides entries the detected VRAM+RAM
  // can't run (ramWarning's red/yellow cases) from the cards below —
  // installed entries are exempt regardless, since uninstalling something
  // already on disk isn't this checkbox's job.
  const cardEntries = uiSettings.showAllLocalLlmQuants
    ? localRegistry
    : localRegistry.filter((e) => e.installed || !ramWarning(e, detectedVramGb, detectedRamGb));

  // The cards split into "Modern LLM quants" and "Historical LLM quants" by
  // the server's `historical` flag (missing = modern). One filter box and the
  // checkbox above serve both lists. An active filter drops non-matching
  // cards, so a group left empty disappears entirely. Groups keep their
  // expanded/collapsed state while filtering; the header count reads
  // "matched of total" (total = what the group holds with the RAM/VRAM
  // filter alone) unless every entry matched.
  const { modern, historical } = splitLlmCards(cardEntries, quantsNeedle);
  const modernCount = localRegistry.filter((e) => e.historical !== true).length;
  const historicalCount = localRegistry.length - modernCount;
  const renderCard = (entry: LocalRegistryEntry) => <ModelCard key={entry.name} entry={entry} {...cardProps} />;

  /** The empty-state text of a card list holding no visible group, or `null`
   *  when it has groups to show. */
  function emptyListMessage(cards: LlmCardGroups, era: 'modern' | 'historical'): string | null {
    if (cards.groups.size > 0) { return null; }
    if (quantsNeedle !== null) {
      return `No ${era} quant matches "${quantsFilter.trim()}"`
        + (uiSettings.showAllLocalLlmQuants
          ? '.'
          : ' among those this system can run — check "Show all LLM quants" above to search them all.');
    }
    return `Every ${era} quant is hidden because this system's detected RAM/VRAM is below what it needs — check `
      + '"Show all LLM quants" above to see them anyway.';
  }
  const modernEmpty = emptyListMessage(modern, 'modern');
  const historicalEmpty = emptyListMessage(historical, 'historical');

  function toggleGroup(key: string) {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) { next.delete(key); } else { next.add(key); }
      return next;
    });
  }

  return (
    <div>
      <div className="section-subheading">Local LLMs</div>

      <p className="explain">
        Give a GGUF repository on huggingface.com to the Model Importer agent: it picks one quant per precision
        tier and adds them to your local registry, with MTP speculative decoding where the GGUF supports it.
      </p>
      <button className="action-btn" onClick={onAddHf}>Add local LLM (GGUF) from huggingface.com</button>
      <div className="spacer" />

      <p className="explain">Add a GGUF file you already have on disk.</p>
      <button className="action-btn" onClick={onAddFile}>Add local LLM (GGUF) from file</button>
      <div className="spacer" />

      <p className="explain">
        Point Kōdo at a llama-server (or OpenAI-compatible) instance you host yourself — on this machine or
        anywhere else on your network.
      </p>
      <button className="action-btn" onClick={onAddServer}>Add a link to self-hosted llama-server</button>

      <hr className="divider" />

      <DownloadsSection downloads={downloads} localRegistry={localRegistry} />
      <UpdatesBanner updatableNames={updatableNames} localRegistry={localRegistry} />

      <div id="installed-section">
        <div className="base-llm-group">
          <div className={'group-header' + (installedExpanded ? ' expanded' : '')} onClick={() => setInstalledExpanded((v) => !v)}>
            <span className="chevron">▶</span>
            <span className="group-title">Installed</span>
            <span className="group-count">
              ({shownInstalled.length === installed.length ? installed.length : `${shownInstalled.length} of ${installed.length}`})
            </span>
          </div>
          <div className={'group-body' + (installedExpanded ? ' expanded' : '')}>
            {installed.length === 0 ? (
              <div id="empty-msg">Nothing installed yet — download one of the quants below.</div>
            ) : (
              <>
                <LlmFilterInput value={installedFilter} onChange={setInstalledFilter} />
                {shownInstalled.length === 0 ? (
                  <div id="empty-msg">No installed LLM matches &quot;{installedFilter.trim()}&quot;.</div>
                ) : (
                  shownInstalled.map((entry) => <ModelCard key={entry.name} entry={entry} {...cardProps} />)
                )}
              </>
            )}
          </div>
        </div>
        <hr className="divider" />
      </div>

      <div className="section-heading">Modern LLM quants</div>
      <p className="explain">
        Browse the quants below and click &quot;Download and Install&quot; to fetch one — once it finishes, it
        shows up above under Installed and is ready to use.
      </p>

      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={uiSettings.showAllLocalLlmQuants}
          onChange={(e) => vscode.postMessage({
            type: 'set_ui_settings',
            ...uiSettings,
            showAllLocalLlmQuants: (e.target as HTMLInputElement).checked,
          })}
        />
        Show all LLM quants including those that will not run on this system due to insufficient RAM/VRAM
      </label>

      {localRegistry.length > 0 && <LlmFilterInput value={quantsFilter} onChange={setQuantsFilter} />}

      <div id="cards">
        {localRegistry.length === 0 ? (
          <div id="empty-msg">No local LLMs yet — add one above.</div>
        ) : modernCount === 0 ? (
          <div id="empty-msg">No modern quants — every LLM in your registry is listed under Historical LLM quants below.</div>
        ) : modernEmpty !== null ? (
          <div id="empty-msg">{modernEmpty}</div>
        ) : (
          <LlmCardGroupList cards={modern} expandedGroups={expandedGroups} onToggle={toggleGroup} renderCard={renderCard} />
        )}
      </div>

      {historicalCount > 0 && (
        <div id="historical-section">
          <hr className="divider" />
          <div className="section-heading">Historical LLM quants</div>
          <p className="explain">
            Older releases, and models a newer one in the same size class has superseded. The checkbox and the
            filter above apply here too.
          </p>
          <div id="historical-cards">
            {historicalEmpty !== null ? (
              <div id="empty-msg">{historicalEmpty}</div>
            ) : (
              <LlmCardGroupList
                cards={historical} expandedGroups={expandedGroups} onToggle={toggleGroup} renderCard={renderCard}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
