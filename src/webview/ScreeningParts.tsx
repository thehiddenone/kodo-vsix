/** Command screening pieces shared by the tool card, the permission panel and
 *  the feed (kodo doc/COMMAND_SCREENING.md §9). */

import type { ScreeningStage } from '../command-screening';
import { stageLine, uniqueSentences } from '../command-screening';
import { INLINE_CODE_RE } from './calloutSegments';
import { BouncingDots } from './indicators';
import { styles } from './styles';

/** "Running in the sandbox …" under a run_command card. */
export function ScreeningLine({ stage }: { stage: ScreeningStage }) {
  const text = stageLine(stage);
  if (text === '') {
    return null;
  }
  return (
    <div style={styles.screeningLine}>
      {`🛡️ ${text} `}<BouncingDots />
    </div>
  );
}

/** A list of blocked actions or grants, as plain sentences. */
export function SentenceList({ sentences }: { sentences: string[] }) {
  return (
    <ul style={styles.screeningList}>
      {uniqueSentences(sentences).map((sentence) => (
        <li key={sentence}>{sentence}</li>
      ))}
    </ul>
  );
}

/** The expert's own words. Only `code` spans are rendered: the text can repeat
 *  what a command printed, so it must not produce links or callouts. */
export function ExpertText({ text }: { text: string }) {
  // Splitting on a pattern with one capture group puts the code at odd indexes.
  return (
    <>
      {text.split(INLINE_CODE_RE).map((piece, i) =>
        i % 2 === 1 ? <code key={i} style={styles.mdCode}>{piece}</code> : piece,
      )}
    </>
  );
}
