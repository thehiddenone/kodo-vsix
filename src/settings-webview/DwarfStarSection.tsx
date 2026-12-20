import type { DwarfStarInfo } from './types';
import { vscode } from './vscode';

const DS4_REPO_URL = 'https://github.com/antirez/ds4';

/** A commit hash as the panel shows it: the first 12 characters, linked. */
function Commit({ sha }: { sha: string }) {
  return (
    <a href={`${DS4_REPO_URL}/commit/${sha}`} className="value-code" title={sha}>
      {sha.slice(0, 12)}
    </a>
  );
}

/** The "DwarfStar" section of Local Inference (kodo/doc/DS4_BACKEND.md §4).
 *  DwarfStar has no releases, so where the llama.cpp section shows build
 *  numbers this shows the commit built here. A build of another commit than
 *  the one this Kōdo version pins asks for an update and enables Update. */
export function DwarfStarSection({ dwarfStar }: { dwarfStar: DwarfStarInfo }) {
  const installed = Boolean(dwarfStar.installedCommit);
  const { busy, checking, upToDate, problem } = dwarfStar;
  const unsupported = Boolean(problem);
  // A build of another commit than the one this Kōdo version pins: say so and
  // enable Update, whatever the server's up_to_date says.
  const outdated = Boolean(
    dwarfStar.installedCommit && dwarfStar.pinnedCommit && dwarfStar.installedCommit !== dwarfStar.pinnedCommit,
  );
  const current = upToDate && !outdated;
  return (
    <div>
      <div className="section-subheading">DwarfStar</div>
      <p className="intro-text">
        DwarfStar (ds4) is a second local inference engine that runs a few very large models, such as DeepSeek V4.1
        Flash, Qwen3.8-Flash-Next, GLM-5.3-Flash and Mistral 5 Flash Preview, on Apple Silicon Macs, by default streaming their routed experts from the SSD; a build DwarfStar intends to run
        fully resident, such as GLM-5.3-Flash Q2, loads whole. Kōdo builds it from source at a pinned commit and checks the
        source download against a pinned SHA-256. Installing a DwarfStar model installs DwarfStar too.
      </p>
      <p className="value-line">
        Installed commit:{' '}
        {checking && !dwarfStar.pinnedCommit ? (
          <span className="value-code">checking…</span>
        ) : dwarfStar.installedCommit ? (
          <Commit sha={dwarfStar.installedCommit} />
        ) : (
          <span className="value-code">not installed yet</span>
        )}
      </p>
      {unsupported && <p className="value-line">{problem}.</p>}
      {current && <p className="value-line">DwarfStar is up to date.</p>}
      {outdated && <p className="value-line">Please update DwarfStar to the recommended revision.</p>}
      <div className="btn-row">
        <button
          disabled={busy || checking || current || unsupported || !dwarfStar.pinnedCommit}
          title={unsupported ? problem : current ? 'DwarfStar is up to date.' : undefined}
          onClick={() => vscode.postMessage({ type: 'install_dwarfstar' })}
        >
          {installed ? 'Update DwarfStar' : 'Install DwarfStar'}
        </button>
        {installed && (
          <>
            <span className="btn-separator" />
            <button
              className="secondary-btn"
              disabled={busy}
              onClick={() => vscode.postMessage({ type: 'uninstall_dwarfstar' })}
            >
              Uninstall DwarfStar
            </button>
          </>
        )}
      </div>
    </div>
  );
}
