import type { ComponentChildren } from 'preact';
import {
  blockedSentence,
  grantSentence,
  permissionSourceText,
  reviewHeadline,
} from '../command-screening';
import { ExpertText, SentenceList } from './ScreeningParts';
import { styles } from './styles';
import type { ReviewRuleState, SessionEntry } from './types';

type ReviewEntry = Extract<SessionEntry, { type: 'security_review' }>;

/** Above this much text the details start folded. */
const FOLD_CHARS = 500;

function Row({ name, children }: { name: string; children: ComponentChildren }) {
  return (
    <tr>
      <td style={styles.toolCallParamName}>{name}</td>
      <td style={styles.toolCallParamValue}>{children}</td>
    </tr>
  );
}

function RuleChoice({
  shape,
  rule,
  onAdd,
}: {
  shape: string;
  rule: ReviewRuleState;
  onAdd: (scope: 'session' | 'global') => void;
}) {
  if (rule.status === 'added') {
    return (
      <div style={styles.securityReviewChoice}>
        ✓ Commands like <span style={styles.permissionRuleOfferShape}>{shape}</span> are now always allowed
        {rule.scope === 'global' ? ' in all sessions.' : ' in this session.'}
      </div>
    );
  }
  const busy = rule.status === 'pending';
  const style = busy ? { ...styles.securityReviewBtn, ...styles.securityReviewBtnBusy } : styles.securityReviewBtn;
  return (
    <>
      <div style={styles.securityReviewChoice}>
        <span>
          Always allow commands like <span style={styles.permissionRuleOfferShape}>{shape}</span>, without the sandbox:
        </span>
        <button type="button" style={style} disabled={busy} onClick={() => onAdd('session')}>
          this session
        </button>
        <button type="button" style={style} disabled={busy} onClick={() => onAdd('global')}>
          all sessions
        </button>
      </div>
      {rule.error !== '' && <div style={styles.securityReviewError}>The rule was not added: {rule.error}</div>}
    </>
  );
}

/**
 * One decision of the security expert (kodo doc/COMMAND_SCREENING.md §9). With
 * screening the user sees fewer prompts, so this is where they see what was
 * decided without them. An `allow` also offers the "always allow" choices a
 * permission prompt would have offered. They always say "without the sandbox":
 * an allowed command runs confined, one that a stored rule covers does not.
 */
export function SecurityReviewView({
  entry,
  onAddRule,
}: {
  entry: ReviewEntry;
  onAddRule: (part: number, scope: 'session' | 'global') => void;
}) {
  const { review, rules } = entry;
  const blocked = review.blocked.map(blockedSentence);
  const grants = review.grants.map(grantSentence);
  const length = [review.command, ...blocked, ...grants, review.permission?.quote ?? '', review.note?.text ?? '']
    .join('').length;

  const details = (
    <div style={styles.toolCallBox}>
      <table style={styles.toolCallTable}>
        <tbody>
          <Row name="command">{review.command}</Row>
          {blocked.length > 0 && <Row name="tried to"><SentenceList sentences={blocked} /></Row>}
          {grants.length > 0 && (
            <Row name={review.verdict === 'allow' ? 'allowed to' : 'needs to'}><SentenceList sentences={grants} /></Row>
          )}
          {review.permission !== null && (
            <Row name="permission">
              {`“${review.permission.quote}”`}
              <span style={styles.securityReviewSource} title={review.permission.path || undefined}>
                {` (from ${permissionSourceText(review.permission.source)})`}
              </span>
            </Row>
          )}
          {review.note !== null && <Row name="note written">{`${review.note.name}: ${review.note.text}`}</Row>}
        </tbody>
      </table>
    </div>
  );

  return (
    <div>
      <div style={styles.securityRuleAdded}>
        <span style={styles.securityRuleAddedIcon}>🛡️</span>
        <span>
          <strong>Security expert:</strong> {reviewHeadline(review)}{' '}
          <ExpertText text={review.explanation} />
        </span>
      </div>
      {length > FOLD_CHARS ? (
        <details style={styles.thinkingBlock}>
          <summary style={styles.thinkingSummary}>Show the command and the details</summary>
          {details}
        </details>
      ) : (
        details
      )}
      {review.verdict === 'allow' &&
        review.parts.map((part, i) =>
          part.ruleOffer === null ? null : (
            <div key={i} style={styles.securityReviewPart}>
              {review.parts.length > 1 && <div style={styles.permissionPartReason}>{part.reason}</div>}
              <RuleChoice
                shape={`${part.ruleOffer.executable} ${part.ruleOffer.subcommand}`.trim()}
                rule={rules[i]}
                onAdd={(scope) => onAddRule(i, scope)}
              />
            </div>
          ),
        )}
    </div>
  );
}
