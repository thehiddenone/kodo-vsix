import { useEffect, useState } from 'preact/hooks';
import type { NotesSettings } from './types';
import { vscode } from './vscode';

const DELIVERY_OPTIONS: { value: NotesSettings['delivery']; label: string; description: string }[] = [
  {
    value: 'on_demand',
    label: 'Agents look for notes when they need them',
    description:
      'An agent searches the notes by keyword when it starts on a task. Until then nothing is added to the '
      + "conversation, so this takes the least room in the model's context window (the amount of text the model "
      + 'can hold at once).',
  },
  {
    value: 'match_prompt',
    label: 'Kōdo attaches matching notes to each prompt',
    description:
      'Kōdo compares your prompt with the keywords of every note and adds the name, category and keywords of each '
      + 'matching note to your message. The agent opens the notes that look useful. This takes a little more room.',
  },
  {
    value: 'list_all',
    label: 'Agents always get the list of all notes',
    description:
      'Agents get the list of all notes with every prompt, as background. This takes the most room, and more with '
      + 'every note. With a local model, the first reply after a note was added or changed also starts more slowly, '
      + 'because the model reads the whole conversation again.',
  },
];

export function NotesSection({ notes }: { notes: NotesSettings }) {
  // `set_notes_settings` is a round trip to the kodo server, so the choice is
  // shown at once from local state and reconciled when the server confirms,
  // as in GeneralSection's StuckDetectionSection.
  const [delivery, setDelivery] = useState(notes.delivery);
  useEffect(() => setDelivery(notes.delivery), [notes]);
  const choose = (next: NotesSettings['delivery']) => {
    setDelivery(next);
    vscode.postMessage({ type: 'set_notes_settings', delivery: next });
  };
  return (
    <div>
      <h2>Notes</h2>
      <p className="intro-text">
        Notes are short files in which Kōdo&apos;s agents keep what they learned for later sessions: what you
        prefer, facts about a project, problems they ran into before. Notes for all projects are in{' '}
        <code>~/.kodo/notes</code>. Notes for one project are in that project&apos;s <code>.kodo/notes</code> folder.
      </p>
      <div className="section-subheading">How should agents get to their notes?</div>
      <div className="radio-group">
        {DELIVERY_OPTIONS.map((option) => (
          <label className="radio-row radio-row-described" key={option.value}>
            <input
              type="radio"
              name="notes-delivery"
              checked={delivery === option.value}
              onChange={(e) => (e.target as HTMLInputElement).checked && choose(option.value)}
            />
            <div>
              <strong>{option.label}</strong>
              <p className="radio-description">{option.description}</p>
            </div>
          </label>
        ))}
      </div>
    </div>
  );
}
