import { useEffect, useState } from 'preact/hooks';
import { SelectRow } from './SelectRow';
import type { CommandScreeningSettings } from '../command-screening';
import type {
  DefaultAgentSettings,
  HousekeeperLlmSettings,
  StuckDetectionSettings,
  UiSettings,
  UiSettingsPatch,
} from './types';
import { vscode } from './vscode';

// 'system' resolves to the runtime's local IANA zone (host-side format.ts's
// resolveTimeZone); every other value is a real IANA zone id used as-is —
// 'UTC' plus a curated set of common hubs, not an exhaustive list.
const TIMEZONE_OPTIONS: [string, string][] = [
  ['system', 'System locale'],
  ['UTC', 'UTC'],
  ['America/Los_Angeles', 'Pacific Time (Los Angeles)'],
  ['America/Denver', 'Mountain Time (Denver)'],
  ['America/Chicago', 'Central Time (Chicago)'],
  ['America/New_York', 'Eastern Time (New York)'],
  ['America/Sao_Paulo', 'São Paulo'],
  ['Europe/London', 'London'],
  ['Europe/Paris', 'Paris / Berlin'],
  ['Europe/Moscow', 'Moscow'],
  ['Asia/Kolkata', 'India (Kolkata)'],
  ['Asia/Singapore', 'Singapore / Hong Kong'],
  ['Asia/Tokyo', 'Tokyo'],
  ['Australia/Sydney', 'Sydney'],
];

// <dateOrder>_<12h|24h> — mirrors webview/types.ts's ClockFormatPreset union
// (kept as plain strings here, see host-side UiSettings doc comment).
const CLOCK_FORMAT_OPTIONS: [string, string][] = [
  ['ymd_24h', 'YYYY-MM-DD, 24-hour (2026-07-23 14:41)'],
  ['ymd_12h', 'YYYY-MM-DD, 12-hour (2026-07-23 2:41 PM)'],
  ['mdy_24h', 'MM/DD/YYYY, 24-hour (07/23/2026 14:41)'],
  ['mdy_12h', 'MM/DD/YYYY, 12-hour (07/23/2026 2:41 PM)'],
  ['dmy_24h', 'DD/MM/YYYY, 24-hour (23/07/2026 14:41)'],
  ['dmy_12h', 'DD/MM/YYYY, 12-hour (23/07/2026 2:41 PM)'],
];

const AUTO_SCROLL_OPTIONS: [UiSettings['autoScroll'], string][] = [
  ['off', 'Off'],
  ['auto', 'Auto'],
  ['always', 'Always'],
];

const STUCK_ACTIVE_OPTIONS: [StuckDetectionSettings['active'], string][] = [
  ['off', 'Off'],
  ['local_only', 'Only for local LLMs'],
  ['local_and_cloud', 'Both local LLMs and cloud LLMs'],
];

function SessionPlacementSection({ uiSettings }: { uiSettings: UiSettings }) {
  return (
    <div>
      <div className="section-subheading">Where sessions open</div>
      <p className="intro-text">
        When this is cleared, new sessions open in the Kōdo view in VS Code's Secondary Side Bar (VS Code 1.106 or
        later).
      </p>
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={uiSettings.sessionsInTabs}
          onChange={(e) => vscode.postMessage({
            type: 'set_ui_settings',
            patch: { sessionsInTabs: (e.target as HTMLInputElement).checked },
          })}
        />
        Open Kōdo sessions in editor tabs instead of the Secondary Side Bar
      </label>
    </div>
  );
}

function PromptSubmitSection({ uiSettings }: { uiSettings: UiSettings }) {
  const post = (patch: UiSettingsPatch) => vscode.postMessage({ type: 'set_ui_settings', patch });
  return (
    <div>
      <div className="section-subheading">How to submit a prompt</div>
      <p className="intro-text">
        Choose which key sends your prompt to Kōdo, and which one adds a new line in the input box instead.
      </p>
      <div className="radio-group">
        <label className="radio-row">
          <input
            type="radio"
            name="enter-submits"
            checked={!uiSettings.enterSubmits}
            onChange={(e) => (e.target as HTMLInputElement).checked && post({ enterSubmits: false })}
          />
          Enter adds a new line, Shift+Enter sends the prompt
        </label>
        <label className="radio-row">
          <input
            type="radio"
            name="enter-submits"
            checked={uiSettings.enterSubmits}
            onChange={(e) => (e.target as HTMLInputElement).checked && post({ enterSubmits: true })}
          />
          Shift+Enter adds a new line, Enter sends the prompt
        </label>
      </div>
    </div>
  );
}

function ShowTimestampsSection({ uiSettings }: { uiSettings: UiSettings }) {
  const post = (patch: UiSettingsPatch) => vscode.postMessage({ type: 'set_ui_settings', patch });
  const disabled = !uiSettings.showTimestamps;
  return (
    <div>
      <div className="section-subheading">Show Timestamps</div>
      <p className="intro-text">
        Show when each message, response, and tool call happened, as a small line above it in the conversation.
      </p>
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={uiSettings.showTimestamps}
          onChange={(e) => post({ showTimestamps: (e.target as HTMLInputElement).checked })}
        />
        Show timestamps
      </label>
      <SelectRow
        labelText="Time zone"
        options={TIMEZONE_OPTIONS}
        value={uiSettings.timezone}
        disabled={disabled}
        onChange={(value) => post({ timezone: value })}
      />
      <SelectRow
        labelText="Format"
        options={CLOCK_FORMAT_OPTIONS}
        value={uiSettings.clockFormat}
        disabled={disabled}
        onChange={(value) => post({ clockFormat: value })}
      />
    </div>
  );
}

function AutoScrollSection({ uiSettings }: { uiSettings: UiSettings }) {
  const post = (patch: UiSettingsPatch) => vscode.postMessage({ type: 'set_ui_settings', patch });
  return (
    <div>
      <div className="section-subheading">Auto-scroll</div>
      <p className="intro-text">
        Control whether the conversation follows new content as it streams in. <strong>Off</strong> never
        auto-scrolls. <strong>Auto</strong> follows new content while you&apos;re scrolled to the bottom, and stops
        the instant you scroll up to read something earlier — scroll back to the bottom to turn it on again.{' '}
        <strong>Always</strong> keeps jumping to the bottom as new content arrives, even if you&apos;ve scrolled up.
      </p>
      <div className="radio-group">
        {AUTO_SCROLL_OPTIONS.map(([value, label]) => (
          <label className="radio-row" key={value}>
            <input
              type="radio"
              name="auto-scroll"
              checked={uiSettings.autoScroll === value}
              onChange={(e) => (e.target as HTMLInputElement).checked && post({ autoScroll: value })}
            />
            {label}
          </label>
        ))}
      </div>
    </div>
  );
}

function HousekeeperLlmSection({ housekeeperLlm }: { housekeeperLlm: HousekeeperLlmSettings }) {
  // Same optimistic-local-state + WS-round-trip shape as StuckDetectionSection
  // below (`housekeeper_llm.set` is a real awaited round trip to the kodo
  // server, kodo-settings-bridge.ts's `onKodoSettingsMessage`) — the
  // selection sticks immediately in the UI while the actual model swap
  // (download if needed, stop the old server, start the new one) happens
  // silently in the background.
  const [selected, setSelected] = useState(housekeeperLlm.selected);
  useEffect(() => setSelected(housekeeperLlm.selected), [housekeeperLlm.selected]);
  const selectedOption = housekeeperLlm.options.find((option) => option.id === selected);
  return (
    <div>
      <div className="section-subheading">Housekeeper LLM</div>
      <p className="intro-text">
        Kōdo runs a small local model in the background to write session titles and opening
        greetings. Choose which one to use.
      </p>
      {selectedOption && (
        <p className="intro-text">
          Selected housekeeper LLM: {selectedOption.name}
          <br />
          Description: {selectedOption.description}
        </p>
      )}
      <div className="radio-group">
        {housekeeperLlm.options.map((option) => (
          <label className="radio-row" key={option.id}>
            <input
              type="radio"
              name="housekeeper-llm"
              checked={selected === option.id}
              onChange={(e) => {
                if (!(e.target as HTMLInputElement).checked) {
                  return;
                }
                setSelected(option.id);
                vscode.postMessage({ type: 'set_housekeeper_llm', id: option.id });
              }}
            />
            {option.name}
          </label>
        ))}
      </div>
    </div>
  );
}

function DefaultAgentSection({ defaultAgent }: { defaultAgent: DefaultAgentSettings }) {
  // Same optimistic-local-state + WS-round-trip shape as HousekeeperLlmSection
  // above: `default_agent.set` is a real awaited round trip to the kodo server,
  // and the choice sticks in the UI immediately.
  const [selected, setSelected] = useState(defaultAgent.selected);
  useEffect(() => setSelected(defaultAgent.selected), [defaultAgent.selected]);
  // What "use the shipped default" actually resolves to right now. Shown on the
  // row so the choice is never a blind one.
  const shipped = defaultAgent.agents.find((a) => a.name === defaultAgent.effective);
  const shippedLabel = shipped?.label ?? defaultAgent.effective;
  const choose = (name: string) => {
    setSelected(name);
    vscode.postMessage({ type: 'set_default_agent', name });
  };
  return (
    <div>
      <div className="section-subheading">Default agent</div>
      <p className="intro-text">
        Which agent a new session starts on. You can still switch agents per session from Session
        Parameters; this only decides where each one begins.
      </p>
      <div className="radio-group">
        <label className="radio-row" key="">
          <input
            type="radio"
            name="default-agent"
            checked={selected === ''}
            onChange={(e) => {
              if ((e.target as HTMLInputElement).checked) {
                choose('');
              }
            }}
          />
          {shippedLabel ? `Use Kōdo's default (${shippedLabel})` : "Use Kōdo's default"}
        </label>
        {defaultAgent.agents.map((agent) => (
          <label className="radio-row" key={agent.name}>
            <input
              type="radio"
              name="default-agent"
              checked={selected === agent.name}
              onChange={(e) => {
                if ((e.target as HTMLInputElement).checked) {
                  choose(agent.name);
                }
              }}
            />
            {agent.label}
          </label>
        ))}
      </div>
    </div>
  );
}

function StuckDetectionSection({ stuckDetection }: { stuckDetection: StuckDetectionSettings }) {
  // Unlike ShowTimestamps/uiSettings (a local file write, echoed back
  // synchronously) or the cloud-model <select> (pushed back synchronously
  // too), `set_stuck_detection` is a real awaited WS round trip to the kodo
  // server (kodo-settings-bridge.ts's `onKodoSettingsMessage`). The original
  // wrote `_state.stuckDetection` optimistically and re-rendered before that
  // resolved; mirror that here with local state, reconciled from the prop
  // once the server confirms (or left as-is on failure — same as the
  // original, which never explicitly reverted an optimistic write either).
  const [local, setLocal] = useState(stuckDetection);
  useEffect(() => setLocal(stuckDetection), [stuckDetection]);
  const post = (next: StuckDetectionSettings) => {
    setLocal(next);
    vscode.postMessage({ type: 'set_stuck_detection', ...next });
  };
  const disabled = local.active === 'off';
  return (
    <div>
      <div className="section-subheading">Detect Stuck Agentic Workflows</div>
      <p className="intro-text">
        Sometimes a model stops before it&apos;s actually finished a task — for example, it replies with nothing
        useful, or just &quot;Done.&quot; When Kōdo notices this happening, it can nudge the model to pick up where
        it left off and finish the job.
      </p>
      <div className="radio-group">
        {STUCK_ACTIVE_OPTIONS.map(([value, label]) => (
          <label className="radio-row" key={value}>
            <input
              type="radio"
              name="stuck-active"
              checked={local.active === value}
              onChange={(e) => (e.target as HTMLInputElement).checked && post({ ...local, active: value })}
            />
            {label}
          </label>
        ))}
      </div>
      <label className="checkbox-row">
        <input
          type="checkbox"
          disabled={disabled}
          checked={local.scope === 'top_level_and_subagents'}
          onChange={(e) => post({
            ...local,
            scope: (e.target as HTMLInputElement).checked ? 'top_level_and_subagents' : 'top_level',
          })}
        />
        Also watch sub-agent turns
      </label>
      <label className="checkbox-row">
        <input
          type="checkbox"
          disabled={disabled}
          checked={local.auto_unstuck_interactive}
          onChange={(e) => post({
            ...local,
            auto_unstuck_interactive: (e.target as HTMLInputElement).checked,
          })}
        />
        Nudge LLM automatically without asking me
      </label>
    </div>
  );
}

function CommandScreeningSection({ commandScreening }: { commandScreening: CommandScreeningSettings }) {
  // Same optimistic-local-state + WS-round-trip shape as StuckDetectionSection
  // above. A failed switch is pushed back as the value still in effect.
  const [enabled, setEnabled] = useState(commandScreening.enabled);
  useEffect(() => setEnabled(commandScreening.enabled), [commandScreening]);
  const { available, reason } = commandScreening;
  return (
    <div>
      <div className="section-subheading">Command screening</div>
      <p className="intro-text">
        When Kōdo would ask you about a shell command, it first runs the command in a sandbox that can write only in
        your workspace and temp folders and has no network. If the sandbox blocks nothing, you are not asked. If it
        blocks something, Kōdo&apos;s security expert, an AI agent that uses the session&apos;s LLM, allows it, asks
        you, or denies it with an explanation. A command that a sandbox cannot make safe, such as{' '}
        <code>git reset --hard</code>, goes to the expert before it runs.
      </p>
      <p className="intro-text">
        This applies to the Smart setting of Tool Control and to Autonomous mode, where you are never asked. With
        screening off, Smart asks you about these commands, and Autonomous mode runs them without any check.
      </p>
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => {
            const next = (e.target as HTMLInputElement).checked;
            setEnabled(next);
            vscode.postMessage({ type: 'set_command_screening', enabled: next });
          }}
        />
        Screen commands in a sandbox
      </label>
      {!available && (
        <p className="intro-text">
          <strong>This setting has no effect here, because this machine has no sandbox.</strong>
          {reason !== '' && ` ${reason}`} Kōdo handles commands as if screening were off.
        </p>
      )}
    </div>
  );
}

interface GeneralSectionProps {
  uiSettings: UiSettings;
  stuckDetection: StuckDetectionSettings;
  housekeeperLlm: HousekeeperLlmSettings;
  defaultAgent: DefaultAgentSettings;
  commandScreening: CommandScreeningSettings;
}

export function GeneralSection({
  uiSettings,
  stuckDetection,
  housekeeperLlm,
  defaultAgent,
  commandScreening,
}: GeneralSectionProps) {
  return (
    <div>
      <h2>General</h2>
      <hr className="section-divider" />
      <SessionPlacementSection uiSettings={uiSettings} />
      <hr className="section-divider" />
      <PromptSubmitSection uiSettings={uiSettings} />
      <hr className="section-divider" />
      <ShowTimestampsSection uiSettings={uiSettings} />
      <hr className="section-divider" />
      <AutoScrollSection uiSettings={uiSettings} />
      <hr className="section-divider" />
      <DefaultAgentSection defaultAgent={defaultAgent} />
      <HousekeeperLlmSection housekeeperLlm={housekeeperLlm} />
      <hr className="section-divider" />
      <StuckDetectionSection stuckDetection={stuckDetection} />
      <hr className="section-divider" />
      <CommandScreeningSection commandScreening={commandScreening} />
    </div>
  );
}
