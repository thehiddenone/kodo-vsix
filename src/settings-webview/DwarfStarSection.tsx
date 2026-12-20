import type { DwarfStarBuild, DwarfStarInfo, LocalRegistryEntry } from './types';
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

/** One extra build (kodo/doc/DS4_BACKEND.md D33): its commit, or "not
 *  installed yet", and the installed models that run on it, by their card
 *  names. An outdated or missing one says Install/Update fixes it. */
function ExtraBuild({ build, names }: { build: DwarfStarBuild; names: Map<string, string> }) {
  const models = build.neededBy.map((name) => names.get(name) ?? name);
  return (
    <>
      <p className="value-line">
        <span>{build.branch}</span> build{models.length > 0 ? ` (for ${models.join(', ')})` : ''}:{' '}
        {build.installedCommit ? <Commit sha={build.installedCommit} /> : <span className="value-code">not installed yet</span>}
      </p>
      {!build.upToDate && (
        <p className="value-line">
          {build.installedCommit
            ? `Please update DwarfStar to the recommended ${build.branch} revision.`
            : `Install DwarfStar to build it: ${models.length === 1 ? 'this model needs' : 'these models need'} DwarfStar's ${build.branch} branch.`}
        </p>
      )}
    </>
  );
}

/** The "DwarfStar" section of Local Inference (kodo/doc/DS4_BACKEND.md §4).
 *  DwarfStar has no releases, so where the llama.cpp section shows build
 *  numbers this shows the commit built here. A build of another commit than
 *  the one this Kōdo version pins asks for an update and enables Update.
 *  A model only another DwarfStar branch runs (Amazon Ergo) gets an extra
 *  build beside the main one, listed under it with the models that need it;
 *  Install/Update brings every listed build up to date, Uninstall removes all. */
export function DwarfStarSection({ dwarfStar, localRegistry }: { dwarfStar: DwarfStarInfo; localRegistry: LocalRegistryEntry[] }) {
  const { busy, checking, upToDate, problem, extraBuilds } = dwarfStar;
  const installed = Boolean(dwarfStar.installedCommit) || extraBuilds.some((b) => b.installedCommit);
  const unsupported = Boolean(problem);
  // A build of another commit than the one this Kōdo version pins: say so and
  // enable Update, whatever the server's up_to_date says.
  const outdated = Boolean(
    dwarfStar.installedCommit && dwarfStar.pinnedCommit && dwarfStar.installedCommit !== dwarfStar.pinnedCommit,
  );
  const mainCurrent = upToDate && !outdated;
  const current = mainCurrent && dwarfStar.allUpToDate && extraBuilds.every((b) => b.upToDate);
  const names = new Map(localRegistry.map((e) => [e.name, e.description || e.name]));
  return (
    <div>
      <div className="section-subheading">DwarfStar</div>
      <p className="intro-text">
        DwarfStar (ds4) is a second local inference engine that runs a few very large models, such as DeepSeek V4.1
        Flash, Qwen3.8-Flash-Next, GLM-5.3-Flash, Mistral 5 Flash Preview and Amazon Ergo, on Apple Silicon Macs, by default streaming their routed experts from the SSD; a build DwarfStar intends to run
        fully resident, such as GLM-5.3-Flash Q2, loads whole. Kōdo builds it from source at a pinned commit and checks the
        source download against a pinned SHA-256; Amazon Ergo runs on a second build, from DwarfStar's ergo branch, which
        Kōdo keeps beside the first. Installing a DwarfStar model installs the DwarfStar it needs too.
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
      {extraBuilds.map((build) => (
        <ExtraBuild key={build.branch} build={build} names={names} />
      ))}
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
              title={extraBuilds.some((b) => b.installedCommit) ? 'Removes every DwarfStar build.' : undefined}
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
