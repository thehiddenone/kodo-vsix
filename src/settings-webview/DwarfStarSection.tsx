import type { DwarfStarBuild, DwarfStarInfo } from './types';
import { vscode } from './vscode';

const DS4_REPO_URL = 'https://github.com/antirez/ds4';
/** The main build's branch: its state is the status reply's top-level fields. */
const MAIN_BRANCH = 'main';

/** A commit hash as the panel shows it: the first 12 characters, linked. */
function Commit({ sha }: { sha: string }) {
  return (
    <a href={`${DS4_REPO_URL}/commit/${sha}`} className="value-code" title={sha}>
      {sha.slice(0, 12)}
    </a>
  );
}

/** One build's line, in the notation `DwarfStar-<branch>: <commit>`: the
 *  installed commit (linked), or "not installed yet". */
function BuildLine({ branch, installedCommit, checking }: { branch: string; installedCommit: string | null; checking?: boolean }) {
  return (
    <p className="value-line">
      DwarfStar-{branch}:{' '}
      {checking ? (
        <span className="value-code">checking…</span>
      ) : installedCommit ? (
        <Commit sha={installedCommit} />
      ) : (
        <span className="value-code">not installed yet</span>
      )}
    </p>
  );
}

/** The "DwarfStar" section of Local Inference (kodo/doc/DS4_BACKEND.md §4).
 *  DwarfStar has no releases, so where the llama.cpp section shows build
 *  numbers this shows commits. Kōdo pins one commit per DwarfStar branch
 *  (main, and ergo for Amazon Ergo) and installing DwarfStar always builds
 *  every one of them (D43), so the section lists one `DwarfStar-<branch>:`
 *  line per build, then "DwarfStar is up to date." when every build is at
 *  its pin, or an update request (with Update enabled) when one is missing or
 *  at another commit. Uninstall removes every build. */
export function DwarfStarSection({ dwarfStar }: { dwarfStar: DwarfStarInfo }) {
  const { busy, checking, upToDate, problem, extraBuilds } = dwarfStar;
  const builds: DwarfStarBuild[] = [
    {
      branch: MAIN_BRANCH,
      pinnedCommit: dwarfStar.pinnedCommit ?? '',
      installedCommit: dwarfStar.installedCommit,
      // A build of another commit than the one this Kōdo version pins is out
      // of date, whatever the server's up_to_date says.
      upToDate: upToDate && dwarfStar.installedCommit === dwarfStar.pinnedCommit,
    },
    ...extraBuilds,
  ];
  const installed = builds.some((b) => b.installedCommit);
  const unsupported = Boolean(problem);
  const known = Boolean(dwarfStar.pinnedCommit);
  const current = known && dwarfStar.allUpToDate && builds.every((b) => b.upToDate);
  // Something is built but not every build is at its pin: a missing build
  // (the ergo one, after an install from before D43) asks for an update too.
  const outdated = known && installed && !current;
  return (
    <div>
      <div className="section-subheading">DwarfStar</div>
      <p className="intro-text">
        DwarfStar (ds4) is a second local inference engine that runs a few very large models, such as DeepSeek V4.1
        Flash, Qwen3.8-Flash-Next, GLM-5.3-Flash, Mistral 5 Flash Preview and Amazon Ergo, on Apple Silicon Macs, by default streaming their routed experts from the SSD; a build DwarfStar intends to run
        fully resident, such as GLM-5.3-Flash Q2, loads whole. Kōdo builds it from source at two pinned commits, one
        from DwarfStar's main branch and one from its ergo branch, which only Amazon Ergo runs on, and checks each source
        download against a pinned SHA-256. Installing DwarfStar, or a DwarfStar model, installs both.
      </p>
      <p className="value-line">
        Project page: <a href={DS4_REPO_URL} className="value-code">{DS4_REPO_URL}</a>
      </p>
      {builds.map((build) => (
        <BuildLine
          key={build.branch}
          branch={build.branch}
          installedCommit={build.installedCommit}
          checking={checking && !known}
        />
      ))}
      {unsupported && <p className="value-line">{problem}.</p>}
      {current && <p className="value-line">DwarfStar is up to date.</p>}
      {outdated && <p className="value-line">Please update DwarfStar to the recommended revision.</p>}
      <div className="btn-row">
        <button
          disabled={busy || checking || current || unsupported || !known}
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
              title="Removes every DwarfStar build."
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
