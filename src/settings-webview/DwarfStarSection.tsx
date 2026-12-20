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
 *  numbers this shows commit hashes: the one built here and the one this
 *  Kōdo version pins (and verifies by the source tarball's SHA-256). */
export function DwarfStarSection({ dwarfStar }: { dwarfStar: DwarfStarInfo }) {
  const installed = Boolean(dwarfStar.installedCommit);
  const { busy, checking, upToDate, problem } = dwarfStar;
  const unsupported = Boolean(problem);
  return (
    <div>
      <div className="section-subheading">DwarfStar</div>
      <p className="intro-text">
        DwarfStar (ds4) is a second local inference engine that runs a few very large models, such as DeepSeek V4.1
        Flash, from the SSD on Apple Silicon Macs. Kōdo builds it from source at a pinned commit and checks the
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
      <p className="value-line">
        Commit this Kōdo version builds:{' '}
        {dwarfStar.pinnedCommit ? <Commit sha={dwarfStar.pinnedCommit} /> : <span className="value-code">unknown</span>}
      </p>
      {unsupported && <p className="value-line">{problem}.</p>}
      {upToDate && <p className="value-line">DwarfStar is up to date: the pinned commit is built.</p>}
      <div className="btn-row">
        <button
          disabled={busy || checking || upToDate || unsupported || !dwarfStar.pinnedCommit}
          title={
            unsupported
              ? problem
              : upToDate
                ? 'The pinned DwarfStar commit is already built.'
                : undefined
          }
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
