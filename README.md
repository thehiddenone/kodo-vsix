# Kōdo

<p align="center">
    <img src="images/kodo256px.png" width="256px" height="256px" alt="Kodo"/>
</p>

[![VS Code Marketplace](https://vsmarketplacebadges.dev/version/StanislavMorozov.vs-kodo.svg)](https://marketplace.visualstudio.com/items?itemName=StanislavMorozov.vs-kodo)

**Kōdo** turns natural language into working code through a multi-agent LLM workflow, and it's built from the ground up to run that workflow on your own hardware, model included. No subscription, no API key, no round trip to someone else's datacenter.

That's the pitch. [Honest status](#honest-status) says how much of it holds up today. Read that section before you decide this is going to solve your afternoon.

<!-- SCREENSHOT SLOT 1 — the money shot. A Problem Solver session mid-flight: streaming agent output, a tool call card with its checkpoint links, the usage panel visible. This is the one image most people will actually look at.
<img src="https://raw.githubusercontent.com/thehiddenone/kodo-vsix/main/images/screenshot-session.png" alt="A Kōdo session running in VS Code" width="900">
-->

## What you get

- **Local models on your own GPU.** A curated catalogue of 262 builds across 35 families, each checked against your machine's real VRAM and RAM before you download it. You can also import any other GGUF from Hugging Face. Kōdo installs and manages llama.cpp for you. With a local model, nothing leaves your machine at all.
- **Models larger than your memory.** A second engine, DwarfStar, streams the experts of huge MoE models from your SSD. A Mac can run DeepSeek V4.1 Flash, a 748B-parameter model, from a file several times the size of its RAM. See [Bigger than your memory](#bigger-than-your-memory-dwarfstar).
- **Nine cloud providers** if you'd rather use a hosted model: Anthropic, OpenAI, Meta, Google, Alibaba, DeepSeek, Kimi, OpenRouter, and AWS Bedrock.
- **Agents that ask before they build.** Most AI coding tools live or die by your prompt. In guided mode, Kōdo's agents interview you, probe the goal, and surface the decisions you didn't know you had to make. See [Two ways to work](#two-ways-to-work).
- **A full undo history you can actually reach.** Kōdo commits every change an agent makes to a shadow git mirror inside `.kodo/checkpoints/`, without touching, or needing, a repository of your own. Undo or redo a single change, roll the whole workspace back to any point and forward again, diff any two states.
- **Side-by-side file diffs right in the session.** Kōdo's own diff panel slides over the conversation: removed lines in red, added lines in green, changed words highlighted. With Edit Control on, you approve each write before it lands. Select lines on the new side and click **+ Add feedback** to tell the agent what to change.
- **A security layer on every tool call**: permissive, defensive, or smart. In smart mode, Kōdo analyses shell commands for anything that reaches outside your workspace. On a Mac, and on Linux with `bubblewrap`, a command it can't clear runs in a sandbox first: it can write only in your workspace and temp folders, and it has no network. If the sandbox blocks something, a security expert, an AI agent, allows it, asks you, or denies it with an explanation. Without a sandbox, Kōdo asks you. You can turn an answer into a permanent allow-rule, per session or globally.
- **Crash-safe sessions.** Kōdo saves every session as it runs and resumes it where it stopped: mid-turn, after a crash, after a window reload. Sessions run side by side in tabs across VS Code windows, all against one shared local server.
- **Your own agents and skills.** Install agents into `~/.kodo/agents` and [Agent Skills](https://github.com/anthropics/skills) into `~/.kodo/skills`. **Kōdo Settings → Agents** copies a built-in agent for you to edit, validates agents, and benchmarks them, and the **Agent Builder** agent writes or revises agents with you.
- **Streamed agent output** with thinking blocks, tool-call cards, web research, and a watchdog that steps in when a model loops on its own thinking.

Scope, stated plainly: Kōdo currently targets **backend software** (logic, APIs, data pipelines), where tests can answer "did it work". Frontend work is on the roadmap.

## Install and first run

Install [Kōdo from the VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=StanislavMorozov.vs-kodo), open a folder, and click the **Kōdo** icon in the activity bar. That's it. You do **not** need Python, Node, or a clone of anything.

On first activation Kōdo sets itself up and shows progress in a notification:

- downloads `uv` into `~/.kodo/bin/`,
- creates a Python 3.12 venv at `~/.kodo/venv/` (uv fetches the interpreter if you don't have one),
- installs the [`py-kodo`](https://pypi.org/project/py-kodo/) server package from PyPI, pinned to this extension's exact version,
- starts the server and connects.

That takes a couple of minutes on a normal connection. The slow part comes next, and you'll measure it in tens or hundreds of gigabytes.

When the extension updates itself, Kōdo upgrades `py-kodo` to match on the next activation. A running server can't have its own package replaced (on Windows it locks the files), so Kōdo shuts the shared server down, upgrades, and starts a fresh one; other windows reconnect on their own. If the upgrade fails, Kōdo starts on the version already installed.

Then pick how you want to drive it.

### Path A — a local model (the point of the project)

1. **Kōdo: Settings** → **Local Inference**.
2. Install **llama.cpp** from the panel. Kōdo fetches a prebuilt release, keeps it in `~/.kodo/llama.cpp/`, and can pin, update, or uninstall it later.
3. Pick a model from the catalogue and download it. Kōdo checks the build against your machine's real VRAM and RAM *before* the download starts: red if it won't run, yellow if it'll crawl. Downloads pause, resume, survive restarts, and handle split-shard GGUFs on their own.
4. Activate it (**Kōdo: Use Local LLM via llama.cpp**, or the sidebar card) and start a session.

**Any GGUF on Hugging Face, not just the catalogue.** Click **Add local LLM (GGUF) from huggingface.com**, then search for a repository or paste its id. The Model Importer agent takes it from there. It reads the repository, picks one quant per precision tier, reads each quant's GGUF header for context length and built-in multi-token prediction (MTP), finds standalone MTP draft heads if the repo has them, and adds everything to your local LLMs in `~/.kodo/local_llms/`. The imported models then sit next to the built-in ones, with the same hardware check, downloads, and settings. The agent works in its own session tab, which you can watch but not type into, and nothing downloads until you install a quant. The same panel also adds a GGUF already on your disk, or a llama-server you run elsewhere.

**Picking a model.** The catalogue has 262 builds across 35 families. Older families, such as Qwen 3.6, Qwen3 Coder, and GPT-OSS, sit in a separate Historical list; the tables below cover the current ones. Each name links to the Hugging Face repository Kōdo downloads from, which links on to the original model card. "Smallest machine" is the catalogue's estimate, in GB of RAM or unified memory, for the family's smallest build at its default context. Three things matter more than the name:

- **Parameters decide quality, roughly.** Within one generation, a bigger model reasons better. A 9B model handles focused edits; for multi-step work across a codebase, aim for 27B and up.
- **Dense or MoE decides speed.** A dense model runs every weight on every token. A mixture-of-experts (MoE) model, written like 35B-A3B, runs only its active slice (3B here), so it generates several times faster than a dense model of the same size. Dense models tend to give more quality per gigabyte; MoE models give more speed.
- **The quant decides the download.** Q4 to Q5 is the usual sweet spot. Q2 and the IQ1–IQ2 builds fit smaller machines but lose noticeable quality; Q8 and BF16 cost two to four times the memory of Q4 for a small gain. Context costs memory too: a model with a 512K or 1M context can need more memory for its KV cache than for its weights.

Notes that mention "Kōdo sessions" come from real use; the rest describe the model and its card, not a test result.

*Tight hardware: a 12–16GB GPU, or a 16–24GB Mac.*

| Model | Size | Download | Smallest machine | Notes |
| --- | --- | --- | --- | --- |
| [Nanbeige 4.3 3B](https://huggingface.co/Nanbeige/Nanbeige4.3-3B-GGUF) | 3B dense, 512K context | 2.8–8.3GB | 24GB | Tiny weights, big context: about 16GB in total at 128K, 10GB at 64K. Its predecessor, 4.2 3B, trailed Ornith 1.0 9B in Kōdo sessions by much less than the size gap suggests. |
| [Ornith 1.5 9B](https://huggingface.co/bartowski/Ornith-1.5-9B-GGUF) | 9B dense | 4.1–17.9GB | 8GB | Successor to Ornith 1.0 9B, which punched well above its size class in Kōdo sessions. A good first try on a small GPU. |
| [Qwen 3.8 9B Distill](https://huggingface.co/empero-ai/Qwen3.8-9B-Distill-GGUF) | 9B dense, MTP | 5.8–18.4GB | 12GB | Qwen 3.5 9B retrained by empero-ai on Qwen 3.8 outputs. Not an Alibaba release. |
| [Qwen 3.5 9B](https://huggingface.co/unsloth/Qwen3.5-9B-MTP-GGUF) | 9B dense, MTP | 4.1–17.9GB | 8GB | The plain Alibaba model the distill above starts from. |
| [Granite 4.2 8B](https://huggingface.co/bartowski/granite-4.2-8b-GGUF) | 8B dense | 3.6–17.6GB | 16GB | IBM's small reasoning model. |

*The middle: a 16GB GPU with system RAM to spill into, or a 32–64GB Mac.*

| Model | Size | Download | Smallest machine | Notes |
| --- | --- | --- | --- | --- |
| [Qwen 4 35B-A3B](https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF) | 35B MoE, 3B active, 1M context, MTP | 22.3–113GB | 48GB | The newest Qwen. Its 1M default context is why it needs more memory than the other 35B-A3B models. |
| [Ornith 1.5 35B-A3B](https://huggingface.co/bartowski/Ornith-1.5-35B-A3B-GGUF) | 35B MoE, 3B active, MTP | 13.6–71.1GB | 32GB | Successor to Ornith 1.0 35B-A3B, which was very good in Kōdo sessions. |
| [Laguna XS 2.1](https://huggingface.co/bartowski/Laguna-XS-2.1-GGUF) | 33B | 12.4–66.9GB | 24GB | Poolside's smaller model. Holds its own next to Qwen and Ornith in Kōdo sessions. |
| [Qwen 3.8 27B](https://huggingface.co/unsloth/Qwen3.8-27B-GGUF) | 27B dense, MTP | 9–54.7GB | 24GB | Dense, so noticeably slower than the 35B-A3B MoE models. |
| [Gemma 4 26B-A4B](https://huggingface.co/unsloth/gemma-4-26B-A4B-it-GGUF) | 26B MoE, 4B active | 9.9–27.6GB | 16GB | Small downloads. Less stable in Kōdo sessions than Qwen, Ornith, and Laguna. |
| [Gemma 4 31B](https://huggingface.co/unsloth/gemma-4-31B-it-GGUF) | 31B dense | 8.5–35GB | 16GB | The dense sibling of the model above. |
| [Inkling 2 Mini](https://huggingface.co/unsloth/Inkling-2-Mini-GGUF) | 26B MoE, 3.4B active, 1M context | 8–22.9GB | 24GB | Thinking Machines Lab's looped MoE. On Apple Silicon it runs 3–7× slower until llama.cpp fixes a Metal gap. |
| [Nemotron 3.5 30B-A3B](https://huggingface.co/bartowski/NVIDIA-Nemotron-3.5-Lightning-30B-A3B-GGUF) | 30B MoE, 3B active | 18.9–65.9GB | 24GB | NVIDIA's MoE. |
| [Muse Glimmer 30B](https://huggingface.co/unsloth/Muse-Glimmer-30B-GGUF) | 30B dense | 10.7–55.7GB | 16GB | Meta's open distillation of its cloud Muse Spark model. Sliding-window attention keeps its KV cache small. |
| [Granite 4.2 30B](https://huggingface.co/bartowski/granite-4.2-30b-GGUF) | 30B dense | 11.5–58.6GB | 32GB | IBM trained it with agentic RL for software engineering and terminal use. |
| [K2 Horizon 32B](https://huggingface.co/bartowski/K2-Horizon-32B-GGUF) | 32B dense, 512K context | 13.4–69.6GB | 36GB | Fully open: training data, recipe, and code are public. |
| [Nanbeige 4.3 33B](https://huggingface.co/bartowski/Nanbeige_Nanbeige4.3-33B-GGUF) | 33B dense, 512K context | 13.5–66.2GB | 36GB | Its card compares it with Qwen 3.8 27B, Muse Glimmer 30B, and Gemma 4 31B. |

*Serious hardware: a 48–128GB Mac, or an RTX Pro card with 48–96GB of VRAM.*

| Model | Size | Download | Smallest machine | Notes |
| --- | --- | --- | --- | --- |
| [Laguna S 2.1](https://huggingface.co/unsloth/Laguna-S-2.1-GGUF) | 118B | 33.8–128GB | 48GB | Poolside's big model, and the strongest of the models tried in Kōdo sessions so far. |
| [Ornith 1.5 122B](https://huggingface.co/unsloth/Ornith-1.5-122B-GGUF) | 122B MoE, MTP | 40.4–249GB | 48GB | The largest Ornith. |
| [Ling 3.0 Flash](https://huggingface.co/bartowski/Ling-3.0-flash-GGUF) | 124B MoE, 5.1B active, MTP | 46.3–255GB | 56GB | Mostly linear attention, so its KV cache stays tiny at long context. |
| [Qwen 3.8 Flash Next](https://huggingface.co/unsloth/Qwen3.8-Flash-Next-GGUF) | 125B MoE, 6B active | 72.5–354GB | 96GB | Context is almost free; the weights are the whole cost. DwarfStar also runs it on smaller Macs (below). |

**The hardware answer you actually want.** Roughly: **16GB of VRAM** on a PC, **48GB of unified memory** on a Mac. Some models run in less. The panel checks *your* machine for each build, and you should trust it over any number in a README, including the ones above. One asymmetry: the per-model Mac guidance is better grounded than the discrete-GPU guidance. And most of these models would run better with hand-tuned llama.cpp arguments than with Kōdo's defaults; nobody has done that tuning pass yet.

### Bigger than your memory: DwarfStar

llama.cpp needs the whole model in VRAM or RAM. Kōdo's second engine, antirez's [DwarfStar](https://github.com/antirez/ds4), doesn't. It keeps the dense weights in memory and reads the MoE experts from the model file on your SSD when it needs them, caching the busy ones in RAM. The catalogue lists 64GB of unified memory as the minimum for DeepSeek V4.1 Flash's 366GB Q2 build. On a 128GB M5 Max, a 502GB build generated about 12 tokens a second in a short test (not a benchmark).

Kōdo ships five DwarfStar families: **DeepSeek V4.1 Flash** (748B), **Qwen3.8-Flash-Next**, **GLM-5.3-Flash**, **Mistral 5 Flash Preview**, and **Amazon Ergo** (1.1T). DwarfStar has its own section under llama.cpp in the Local Inference panel. Kōdo builds DwarfStar from a pinned commit, checks the source download's SHA-256, and shows the commit hash as its version. Amazon Ergo runs only on DwarfStar's `ergo` branch, so Kōdo builds that branch next to the main one. Installing a DwarfStar model installs DwarfStar too, and the sidebar button then reads **Start DwarfStar**. A file that fits in memory can run without streaming; GLM-5.3-Flash Q2 does by default on a 128GB Mac.

DwarfStar runs on Apple Silicon only, and streaming is slow; see the [warnings](#before-you-hit-run--the-honest-warnings).

### Path B — a cloud model

**Kōdo: Settings** → **Anthropic**, **OpenAI**, **Meta**, **Google**, **Alibaba**, **DeepSeek**, or **Kimi** → add an API key, assign models to the four effort tiers, done. Keys live in VS Code's encrypted secret storage, never in a file or an environment variable, and Kōdo hands them to the local server over the loopback socket at runtime. Meta's tab also offers an opt-in "contributor" tier: much cheaper pricing in exchange for letting Meta train future models on your traffic. It's off by default, and Kōdo shows a warning when you turn it on (it's only available in some countries).

**Expect to pay more than a subscription would cost.** Kōdo calls each vendor's API with your key, so you pay per token at API prices. A flat-rate subscription to the same vendor's own coding tools will likely cost less for the same amount of work. A multi-agent workflow also uses a lot of tokens: every sub-agent reads its own inputs, and every critic re-reads what the author wrote. Prompt caching and effort tiers bring the bill down, but don't close that gap. Kōdo shows an estimate of each session's running cost (except on AWS Bedrock, see below), so you can watch it as you go. It's an approximation from token counts and published prices, not your actual bill; the vendor's billing page has the real number.

Two more tabs are **aggregators**. Instead of a fixed lineup, they fetch their model catalogue at runtime and give you a searchable picker.

- **OpenRouter**: one API key, hundreds of models from many providers. In Auto mode OpenRouter picks a model per request; in Manual mode you assign a model to each effort tier.
- **AWS Bedrock**: models served from **your own AWS account**, billed through AWS. Pick an AWS profile from your `~/.aws` configuration (or the default credential chain) and a region; the catalogue depends on the region. Kōdo generates a short-term token from that profile, keeps it in VS Code's secret storage, and renews it automatically. It stores no AWS keys. The credentials need `bedrock:CallWithBearerToken`, `bedrock:InvokeModelWithResponseStream`, `bedrock:ListFoundationModels`, and `bedrock:ListInferenceProfiles`. Bedrock reports no per-call cost, so usage there shows tokens without a dollar figure.

<!-- SCREENSHOT SLOT 2 — Kōdo Settings, Local Inference tab: the model catalogue with hardware-fit badges and a download in progress. Shows off the thing that took the longest to build.
<img src="https://raw.githubusercontent.com/thehiddenone/kodo-vsix/main/images/screenshot-local-inference.png" alt="Local Inference settings with the model catalogue" width="900">
-->

## Two ways to work

**The Problem Solver** is the everyday entrance, and the mode people actually use. Point it at any codebase, Kōdo-built or not, and ask for a change, a fix, or a written investigation. For substantial work it runs dedicated Investigator, Planner, and Developer sub-agents. Small asks it just does, with no ceremony for a one-file change.

**Guided mode** takes a green-field idea to a tested system through staged specification and review: narrative → architecture → per-component requirements, design, and test plans → tests written *before* implementation → code that iterates until those tests pass. Author/critic pairs check every stage, and you approve or send feedback at each gate. It's the more ambitious mode and, right now, the one to trust least. See [Honest status](#honest-status); that's a warning, not modesty.

To be explicit, this isn't the same rigor at a smaller scale: the Problem Solver has **no test-first rule and no critic checking its diff**. That's a real capability gap, and a deliberate choice: the Problem Solver won't get a critic. The plan is still to bring the two modes together, by teaching the Problem Solver to work on guided projects and update the spec alongside the code.

## Before you hit "run" — the honest warnings

**Local models die on long sessions.** Kōdo parses a local model's tool calls out of its raw token stream, and local models get that format wrong far more often than hosted APIs do. Kōdo fights this with grammar-constrained parsing, salvaging tool calls the model wrote as plain prose (after asking you, because salvaging silently is the kind of shortcut that bites you later), stripping stray `<think>` tags, a cyclic-thinking detector. It helps. It isn't a cure. Sessions still fall over.

**Out-of-memory protection is the weakest part of the system.** The hardware check is real, but it's an *estimate*. Some numbers are off in either direction, and nobody has checked them on enough real machines. Custom llama.cpp flavors skip the guidance entirely. Most important: Kōdo is developed on a 128GB M5 Max, where everything fits, so the failure path is the least-tested code in the project. If you're close to your machine's limit, be careful and save your work first.

**DwarfStar is slow.** Even a short prompt reads every layer's experts from the SSD, so the first token can take 15 seconds, and Amazon Ergo generates under 2 tokens a second. You trade speed for a model you otherwise couldn't run at all.

**Guided mode has no track record.** The stages run, the gates work, the checkpoints land. Nobody has yet shown that chaining all of it on a real, non-trivial project produces something worth the ceremony. Use the Problem Solver.

**Model downloads are enormous.** llama.cpp builds run from under 3GB to over 350GB, and DwarfStar builds from 97GB to 502GB. Kōdo itself starts fast; the wait is HuggingFace's bandwidth.

**The UI has rough edges.** It works and people use it daily, but it hasn't had a polish pass. Expect places where the wiring shows.

## Platforms

| Platform | State |
| --- | --- |
| **macOS (Apple Silicon)** | Primary. Used daily, including local inference with Metal offload. The only platform DwarfStar runs on. |
| **Windows** | Real. Used and tested regularly. |
| **Linux** | Least tested by a wide margin, and honestly, tested under WSL2 rather than on a real Linux box. Nobody has verified a CUDA llama.cpp build. It should work. Nobody has proven it. |

## Where your things live

Everything global goes under `~/.kodo/`: the venv, the llama.cpp and DwarfStar builds, model files, logs, settings, every saved session, and the notes and standing instructions (`kodo.md`) for all projects. Per-project state (specs, the checkpoint mirror, and the project's own notes and `kodo.md`) lives in a `.kodo/` directory inside the workspace. Cloud API keys are in none of those files; they live in VS Code's encrypted secret storage.

There is exactly **one Kōdo server per machine**: a background process that every window shares, which is why parallel sessions in different windows behave sanely. It survives window reloads and shuts itself down a few seconds after the last window disconnects. You never need to kill it.

**When something breaks**, look first at the **"Kodo Server"** output channel (View → Output). It shows the shared server log: startup errors, tracebacks, and the exact command that launched the server. Two failures cause most problems:

- **The server never comes up.** Almost always a corrupt venv. Kōdo already retries once with a fresh one. If it's still stuck, delete `~/.kodo/venv/` and reload the window; Kōdo rebuilds it automatically.
- **The `py-kodo` install or upgrade fails.** The `uv pip install` error appears in the output channel. For a step-by-step trace of setup and upgrades (the exact commands, their exit codes, each retry), run **Kōdo: Show Diagnostics Log**. If the log shows the server still running when the upgrade starts, Kōdo failed to stop it; on Windows the server then keeps its files locked.

A leftover `~/.kodo/kodo-server` file after a crash or reboot is harmless. Kōdo sees that the process is gone, removes the file, and starts fresh.

## Roadmap

In rough priority order. "Roadmap" means "not built yet".

1. **Guided mode earning its keep.** v1.0 ships when Kōdo shows it can do the work, not when a feature list is done. `kodo-harbor` runs real Kōdo sessions end-to-end in benchmark sandboxes, with no VS Code and no human. v1.0 ships when a battery of medium-to-high-complexity scenarios builds cleanly there with all generated tests passing: an HTTP/HTTPS server in C++ or Rust, a transactional in-memory database, a distributed-consensus key/value store. Kōdo hasn't passed that battery yet.
2. **Hybrid local↔cloud routing.** Treat local and cloud models as one pool: a small local model triages each step and hands off to a frontier model only when the work needs one, keeping routine steps on your own GPU.
3. **More cloud providers.** Nine are wired up, including the OpenRouter and AWS Bedrock aggregators; the list isn't closed.
4. **Interactive console mode**, so you can use `py-kodo` without VS Code. Today `kodo-headless` runs only a single prompt.
5. **Spec and code staying in sync.** The long-term goal: the spec is the source of truth and code is derived from it, so you update the spec and Kōdo handles the rest. That includes teaching the Problem Solver to work on guided projects, so an urgent fix never leaves the two out of sync.
6. **Frontend and UI work**, lifting today's backend-only scope limit.

## Honest status

Early-stage. That's meant literally, not as the usual README hedge for "basically done, but legally we have to say this."

Guided mode is mostly untested end-to-end and hasn't yet produced a delivery good enough to point at and say "see, this is why you'd use it."

The Problem Solver is in much better shape, mostly because people have actually driven it, hard and often, including on Kōdo's own codebase. Most of Kōdo is written with Claude Code (different tool, unfortunate name overlap, sorry), and lately Kōdo has written parts of itself too. No recursive-slop feedback loop so far. Either that's mildly encouraging, or nobody has pushed hard enough to find out.

And none of this closes the gap with a frontier hosted model, and it isn't meant to. A 9–35B GGUF running on the desk next to you won't out-plan or out-code a current heavyweight, and no amount of context engineering, checkpointing, or agent choreography changes that.

Kōdo's wager is narrower and, hopefully, truer: most real engineering work doesn't need frontier-grade reasoning if the workflow around a smaller model stops wasting the reasoning it has. Small, dense contexts instead of one ever-growing transcript. Tests as the definition of done. Iteration paid for in electricity and patience rather than tokens.

It's a stubborn wager, not a proven one, and the work on it continues, slowly, on ordinary hardware.

## Links and development

- **Kōdo server** (Python, the engine): [github.com/thehiddenone/kodo](https://github.com/thehiddenone/kodo). Start with its [README](https://github.com/thehiddenone/kodo/blob/main/README.md) and the design docs in [`doc/`](https://github.com/thehiddenone/kodo/tree/main/doc), which cover the workflow, agents, wire protocol, security model, checkpointing, and local inference in far more depth than this page.
- **This extension**: [github.com/thehiddenone/kodo-vsix](https://github.com/thehiddenone/kodo-vsix), published on the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=StanislavMorozov.vs-kodo).
- **Licence**: Apache 2.0.

Building from source needs Node.js 24 and VS Code ≥ 1.90. Run `npm install`, then press **F5** to launch an Extension Development Host. Set `KODO_DEV_PATH` to a local `kodo` checkout to install the server editable from source instead of from PyPI. Code changes reach the server live. When the `[project]` tables in the checkout's `pyproject.toml` change (a new dependency or script), the next activation stops the shared server and re-runs the editable install. The extension is TypeScript, bundled with esbuild, with Preact webviews.

```bash
npm install
npm run compile     # type-check + lint + dev bundle
npm run package     # production bundle
npm test            # integration tests via @vscode/test-cli
```
