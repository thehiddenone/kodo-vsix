import { styles } from './styles';
import type { LastCallTokens, ContextStats, SubsessionContextStats } from './types';
import { formatTokens } from './format';
import { sessionParamsLine } from './paramChanges';
import type { SessionLineInput } from './paramChanges';
interface UsagePanelProps {
  sessionName: string;
  /** The session's working directory (`''` when it has none). */
  workingDir: string;
  /** Whether {@link workingDir} is one of this window's workspace folders. */
  workingDirOpen: boolean;
  /** Add the working directory to this window's workspace. */
  onOpenWorkingDir: () => void;
  /** The LLM + Session Parameters line under the name (kodo/doc/SESSION_LLM_BINDING.md D13). */
  sessionLine: SessionLineInput;
  cumulativeInputTokens: number;
  cumulativeInputTokensUncached: number;
  cumulativeOutputTokens: number;
  lastCallTokens: LastCallTokens | null;
  contextStats: ContextStats | null;
  subsessionContextStats: SubsessionContextStats | null;
  compacting: boolean;
  onCompact: () => void;
}

export function UsagePanel({ sessionName, workingDir, workingDirOpen, onOpenWorkingDir, sessionLine, cumulativeInputTokens, cumulativeInputTokensUncached, cumulativeOutputTokens, lastCallTokens, contextStats, subsessionContextStats, compacting, onCompact }: UsagePanelProps) {
  // Always render the header line so the session name is visible from the
  // very first frame — before a title is generated.
  return (
    <div style={styles.usagePanel}>
      <div style={styles.usageName}>
        Session name: <strong>{sessionName || 'Unnamed Session'}</strong>
      </div>
      {/* Always one line, so the header never changes height. Kōdo never adds
          a scaffolded project to the window itself; the button beside the
          path is how the user does (as is the 📂 below Send). */}
      <div style={styles.usageWorkingDir}>
        <span style={styles.usageWorkingDirLabel}>Working directory:</span>
        <span style={styles.usageWorkingDirPath} title={workingDir || undefined}>
          {workingDir || 'none'}
        </span>
        {workingDir !== '' && !workingDirOpen && (
          <button
            type="button"
            style={styles.workingDirOpenBtn}
            onClick={onOpenWorkingDir}
            title="Open the working directory in the VS Code workspace"
          >
            {'📂'}
          </button>
        )}
      </div>
      <div style={styles.usageLlmLine}>{sessionParamsLine(sessionLine)}</div>
      <div style={styles.usageStatsLine}>
        <span style={styles.usageTotals}>
          Total input/output tokens: <strong>{cumulativeInputTokens.toLocaleString()}/{cumulativeOutputTokens.toLocaleString()}</strong>
          {cumulativeInputTokensUncached !== cumulativeInputTokens && (
            <> ({cumulativeInputTokensUncached.toLocaleString()} uncached)</>
          )}
        </span>
        {lastCallTokens !== null && (
          <span style={styles.usageDetail}>
            {' '}| last call: {lastCallTokens.input}↑ {lastCallTokens.output}↓
            {lastCallTokens.cache_read > 0 && ` ${lastCallTokens.cache_read}✦cached`}
          </span>
        )}
        {contextStats !== null && (
          <>
            <span style={styles.usageDetail}>
              {' '}| context: <strong>{formatTokens(contextStats.currentTokens)}</strong>
              {' / '}{formatTokens(contextStats.limitTokens)}
              {' ('}{contextStats.percent.toFixed(0)}%)
            </span>
            {subsessionContextStats !== null && (
              <span style={styles.usageDetail}>
                {' '}| subsession context: <strong>{formatTokens(subsessionContextStats.currentTokens)}</strong>
                {' / '}{formatTokens(subsessionContextStats.limitTokens)}
                {' ('}{subsessionContextStats.percent.toFixed(0)}%)
              </span>
            )}
            <button
              style={contextStats.canCompact && !compacting ? styles.compactBtn : styles.compactBtnDisabled}
              onClick={onCompact}
              disabled={!contextStats.canCompact || compacting}
              title={compacting ? 'Compaction in progress' : contextStats.canCompact ? 'Summarise and reset the LLM context now' : 'Available once the current turn has finished'}
            >
              Compact now
            </button>
          </>
        )}
      </div>
    </div>
  );
}
