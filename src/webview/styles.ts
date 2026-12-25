// Inline style objects shared across the Kōdo WebView components.

// COMPOSER_SIDE_WIDTH — the width of *both* outer button clusters of the prompt
// composer: the left column's Agent / Session / Sampling buttons and the right
// column's 2×3 grid. Equal on purpose: `composerRow` centres the whole
// [left | prompt | right] group once the prompt hits its 800px cap, and equal
// sides are what keep the prompt itself centred in the panel. 150px fits the
// longest left label — a 16-character agent name plus "…" (AgentButton.tsx) —
// at 14px with the button's 8px padding.
const COMPOSER_SIDE_WIDTH = '150px';

export const styles = {
  root: {
    fontFamily: 'var(--vscode-editor-font-family, monospace)',
    fontSize: 'var(--vscode-editor-font-size, 13px)',
    background: 'var(--vscode-editor-background)',
    color: 'var(--vscode-editor-foreground)',
    display: 'flex',
    flexDirection: 'column',
    height: '100vh',
    padding: '12px',
    boxSizing: 'border-box',
  },
  attachBtn: {
    background: 'transparent',
    color: '#c8a400',
    border: '1px solid #c8a400',
    borderRadius: '2px',
    cursor: 'pointer',
    fontSize: '16px',
    fontWeight: 'bold',
    flexShrink: 0,
  },
  reconnectBtn: {
    background: 'transparent',
    color: '#c8a400',
    border: '1px solid #c8a400',
    borderRadius: '2px',
    cursor: 'pointer',
    fontSize: '16px',
    flexShrink: 0,
  },
  // The single attachment row under the textarea in the composer's centre
  // column. Its height is reserved whether or not anything is attached, so
  // the textarea doesn't jump when the first chip lands. One row only: chips
  // shrink (names ellipsize) instead of wrapping, so every attachment stays
  // on screen. `overflowX: auto` is the last resort for a centre column too
  // narrow even for the squeezed chips — scrolling beats clipping an
  // attachment out of reach of its 🗑.
  attachArea: {
    flex: '0 0 auto',
    minWidth: 0,
    height: '22px',
    marginTop: '6px',
    display: 'flex',
    flexWrap: 'nowrap' as const,
    alignItems: 'center',
    gap: '4px',
    overflowX: 'auto' as const,
    overflowY: 'hidden' as const,
  },
  attachChip: {
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    // Shrinkable: 140px when there is room, squeezed (name ellipsized by
    // attachChipName) when the row holds more chips than it can fit.
    flex: '0 1 auto',
    minWidth: '28px',
    maxWidth: '140px',
    boxSizing: 'border-box' as const,
    padding: '2px 6px',
    border: '1px solid #c8a400',
    borderRadius: '6px',
    background: 'transparent',
    fontSize: '11px',
    height: '22px',
  },
  attachChipName: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap' as const,
  },
  attachChipRemove: {
    flexShrink: 0,
    cursor: 'pointer',
    fontSize: '11px',
    lineHeight: 1,
  },
  globalStopBtn: {
    background: 'transparent',
    color: 'var(--vscode-errorForeground)',
    border: '1px solid var(--vscode-errorForeground)',
    borderRadius: '2px',
    cursor: 'pointer',
    fontSize: '16px',
    flexShrink: 0,
  },
  deleteBtn: {
    background: 'transparent',
    color: 'var(--vscode-errorForeground)',
    border: '1px solid var(--vscode-errorForeground)',
    borderRadius: '2px',
    cursor: 'pointer',
    fontSize: '16px',
    flexShrink: 0,
  },
  resumeBanner: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    background: 'var(--vscode-notifications-background, var(--vscode-editor-background))',
    border: '1px solid var(--vscode-focusBorder)',
    borderRadius: '4px',
    padding: '6px 10px',
    marginBottom: '6px',
    fontSize: '12px',
  },
  resumeText: { flex: 1 },
  resumeBtn: {
    background: 'var(--vscode-button-background)',
    color: 'var(--vscode-button-foreground)',
    border: 'none',
    borderRadius: '2px',
    padding: '3px 10px',
    cursor: 'pointer',
    fontSize: '11px',
    fontWeight: 'bold',
    flexShrink: 0,
  },
  resumeDismissBtn: {
    background: 'transparent',
    color: 'var(--vscode-descriptionForeground)',
    border: 'none',
    cursor: 'pointer',
    fontSize: '11px',
    flexShrink: 0,
  },
  throttleToast: {
    position: 'fixed',
    top: '10px',
    left: '12px',
    right: '12px',
    zIndex: 1000,
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    background: 'var(--vscode-notifications-background, var(--vscode-editor-background))',
    border: '1px solid var(--vscode-notificationsWarningIcon-foreground, var(--vscode-focusBorder))',
    borderRadius: '4px',
    padding: '8px 10px',
    fontSize: '12px',
    boxShadow: '0 2px 8px rgba(0, 0, 0, 0.35)',
  },
  throttleToastText: { flex: 1 },
  throttleToastCloseBtn: {
    background: 'transparent',
    color: 'var(--vscode-descriptionForeground)',
    border: 'none',
    cursor: 'pointer',
    fontSize: '14px',
    lineHeight: 1,
    padding: '2px 4px',
    flexShrink: 0,
  },
  pingBtn: {
    background: 'var(--vscode-button-secondaryBackground, var(--vscode-button-background))',
    color: 'var(--vscode-button-secondaryForeground, var(--vscode-button-foreground))',
    border: 'none',
    borderRadius: '2px',
    padding: '2px 8px',
    cursor: 'pointer',
    fontSize: '11px',
  },
  pongLine: {
    color: 'var(--vscode-descriptionForeground)',
    fontSize: '11px',
    marginBottom: '4px',
  },
  usagePanel: {
    fontSize: '11px',
    color: 'var(--vscode-descriptionForeground)',
    marginBottom: '6px',
    padding: '4px 0',
    borderBottom: '1px solid var(--vscode-panel-border)',
  },
  usageName: { marginBottom: '2px', color: 'var(--vscode-foreground)' },
  // "Working directory: <path> [📂]" under the session name: one line, the
  // path ellipsized (full path in its tooltip) so the header never grows.
  usageWorkingDir: {
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    marginBottom: '2px',
    color: 'var(--vscode-foreground)',
    minWidth: 0,
  },
  usageWorkingDirLabel: { flexShrink: 0 },
  usageWorkingDirPath: {
    fontFamily: 'var(--vscode-editor-font-family)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap' as const,
    minWidth: 0,
  },
  workingDirOpenBtn: {
    background: 'transparent',
    border: '1px solid #c8a400',
    borderRadius: '2px',
    padding: '0 4px',
    cursor: 'pointer',
    fontSize: '10px',
    lineHeight: '14px',
    flexShrink: 0,
  },
  // The session's LLM + Session Parameters line under "Session name:"
  // (kodo/doc/SESSION_LLM_BINDING.md D13).
  usageLlmLine: { marginBottom: '2px', color: 'var(--vscode-foreground)', overflowWrap: 'anywhere' as const },
  usageLlmNext: { opacity: 0.8 },
  // The change element (`session_params` entry) placed before a prompt.
  paramsCard: {
    margin: '8px 0 4px',
    padding: '4px 8px',
    borderLeft: '2px solid var(--vscode-textLink-foreground)',
    fontSize: '11px',
    color: 'var(--vscode-descriptionForeground)',
  },
  paramsTitle: { color: 'var(--vscode-foreground)', fontWeight: 600, marginBottom: '2px' },
  paramsRow: { overflowWrap: 'anywhere' as const },
  usageStatsLine: { display: 'flex', alignItems: 'center', flexWrap: 'wrap' as const, gap: '2px' },
  usageTotals: { fontVariantNumeric: 'tabular-nums' },
  usageDetail: { opacity: 0.8 },
  compactBtn: {
    marginLeft: '8px',
    background: 'transparent',
    color: 'var(--vscode-textLink-foreground)',
    border: '1px solid var(--vscode-textLink-foreground)',
    borderRadius: '2px',
    padding: '1px 8px',
    cursor: 'pointer',
    fontSize: '10px',
    flexShrink: 0,
  },
  compactBtnDisabled: {
    marginLeft: '8px',
    background: 'transparent',
    color: 'var(--vscode-descriptionForeground)',
    border: '1px solid var(--vscode-panel-border)',
    borderRadius: '2px',
    padding: '1px 8px',
    cursor: 'default',
    fontSize: '10px',
    opacity: 0.6,
    flexShrink: 0,
  },
  // Left column of the composer (composerRow): the Agent button
  // (AgentButton.tsx), the Session button (ModeControls.tsx, which
  // holds the four remaining per-session controls that used to be a stack of
  // five cycling toggles before Agent had its own popup), and the Sampling
  // button.
  sessionCol: {
    // COMPOSER_SIDE_WIDTH, filled edge to edge by its buttons: no slack either
    // side, so the 32px `composerRow` gap is the whole distance to the prompt.
    flex: `0 0 ${COMPOSER_SIDE_WIDTH}`,
    boxSizing: 'border-box' as const,
    // COMPOSER_GRID_HEIGHT: deliberately the same height as composerRight's
    // button grid (3 rows of 32px + 2 gaps of 8px = 112px), written as the same
    // arithmetic so it survives a change to either. Both outer columns are
    // bottom-anchored by composerRow's `alignItems: flex-end`, so pinning this
    // height is what keeps the Session button level with the ↑ / + / 📂 row —
    // and, crucially, what stops it moving when the textarea grows upward. A
    // column sized by its content would ride the row's top edge instead.
    height: 'calc(3 * 32px + 2 * 8px)',
    display: 'flex',
    flexDirection: 'column' as const,
    // The three buttons — Agent, Session, Sampling — are 32px tall with an
    // 8px gap, i.e. exactly composerRight's row track and row gap, so
    // 3 × 32 + 2 × 8 fills this 112px box precisely and each left button sits
    // level with the grid row beside it.
    justifyContent: 'flex-start' as const,
    alignItems: 'stretch' as const,
    gap: '8px',
  },
  // Wraps only the button, and is the popup's positioning context: the popup is
  // absolutely placed against *this* box, so its bottom-left corner meets the
  // button's top-left corner whatever the column around it does.
  sessionBtnWrap: {
    position: 'relative' as const,
    // COMPOSER_SIDE_WIDTH — must equal `sessionBtn`'s own width (this element
    // wraps one of them: Agent and Session each anchor a popup).
    width: COMPOSER_SIDE_WIDTH,
    flex: 'none' as const,
  },
  sessionBtn: {
    // COMPOSER_SIDE_WIDTH, the full width of `sessionCol`. Sampling sits
    // directly in the column; Agent and Session are each wrapped in a
    // `sessionBtnWrap` of the same width, since each anchors its own popup.
    width: COMPOSER_SIDE_WIDTH,
    // Matches composerRight's 32px grid row, so the three left buttons line up
    // with the three button rows across the textarea.
    height: '32px',
    boxSizing: 'border-box' as const,
    padding: '0 8px',
    // 14px: the right-hand grid's 16px is tuned for a lone glyph, these buttons
    // carry words.
    fontSize: '14px',
    whiteSpace: 'nowrap' as const,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    cursor: 'pointer',
    // The neutral, grey-bordered treatment the ⚙ and 🎛 buttons used to carry in
    // the right-hand grid, inherited when those two moved into this column as
    // (former) "Kōdo Settings" and "Sampling Parameters": transparent ground,
    // descriptionForeground for both text and border. It reads as "opens a
    // surface" rather than "acts on the session", which is what all three of
    // these buttons do — and it sets them apart from the coloured, session-
    // acting buttons on the right (green send, yellow attach, red stop/delete).
    // This is now the only definition of that palette; `samplingBtn` and
    // `kodoSettingsBtn` were deleted with the buttons that used them.
    background: 'transparent',
    color: 'var(--vscode-descriptionForeground)',
    border: '1px solid var(--vscode-descriptionForeground)',
    borderRadius: '2px',
  },
  // Greyed-out look while the session is disconnected — the popup's contents
  // would all be unactionable, so the button itself refuses to open.
  sessionBtnDisabled: {
    opacity: 0.5,
    cursor: 'not-allowed' as const,
  },
  // The popup itself. `bottom: 100%` + `left: 0` put its bottom-left edge flush
  // against the button's top-left edge (the requested anchoring), and it opens
  // upward because the composer sits at the bottom of the WebView. `maxHeight`
  // is NOT set here: ModeControls measures the space actually available above
  // the button on open and applies it inline, so a short panel scrolls the menu
  // instead of letting it escape off the top of the view.
  sessionMenu: {
    position: 'absolute' as const,
    bottom: '100%',
    left: 0,
    // 960px — three times the original 320px, at the user's request, so the
    // option descriptions get a comfortable measure instead of wrapping every
    // few words.
    width: '960px',
    // The popup's left edge sits at the button's left edge, which moves once
    // `composerRow` centres a wide composer, so the real cap — the room from
    // that edge to the viewport's right edge, less a 12px margin — is measured
    // on open by `useMenuPopup` and applied inline. This is only the bound for
    // the unmeasured first layout: the button's leftmost position (12px of
    // `root` padding) plus the same 12px margin.
    maxWidth: 'calc(100vw - 24px)',
    boxSizing: 'border-box' as const,
    overflowY: 'auto' as const,
    padding: '6px 0',
    textAlign: 'left' as const,
    fontSize: '13px',
    background: 'var(--vscode-menu-background, var(--vscode-editorWidget-background))',
    color: 'var(--vscode-menu-foreground, var(--vscode-editorWidget-foreground))',
    border: '1px solid var(--vscode-menu-border, var(--vscode-widget-border))',
    borderRadius: '4px',
    boxShadow: '0 2px 8px var(--vscode-widget-shadow, rgba(0, 0, 0, 0.35))',
    zIndex: 1000,
  },
  // "## Agent", "## Mode", … — one row per single-choice group heading, holding
  // the title and, to its right on the SAME line, the group's status/lock note.
  //
  // The note sharing this line is the whole point of the row: it appears and
  // disappears as session state changes (a turn starts, Autonomous is toggled,
  // the model changes), and on its own line that would add and remove height,
  // making the menu jump under the pointer. `lineHeight` is pinned here and
  // inherited by both children so the row is exactly one line tall whether or
  // not a note is present.
  sessionGroupHeader: {
    display: 'flex',
    alignItems: 'baseline',
    gap: '10px',
    padding: '4px 12px 2px',
    fontSize: '11px',
    lineHeight: '15px',
    opacity: 0.75,
  },
  // The title itself. The uppercase/letter-spacing treatment lives here rather
  // than on the row, so the note beside it is NOT uppercased.
  sessionGroupTitle: {
    flex: 'none' as const,
    fontWeight: 600,
    textTransform: 'uppercase' as const,
    letterSpacing: '0.05em',
  },
  // The status/lock note: "Queued for the next prompt — currently X.",
  // "Locked to Allow All while Autonomous mode is in effect.", "This LLM does
  // not have thinking mode." Rendered only when there is something to say.
  //
  // `nowrap` + ellipsis (with `minWidth: 0` to let the flex item actually
  // shrink) is the guard that keeps the no-jump promise: a note too long for
  // the row truncates instead of wrapping onto a second line. At the popup's
  // 960px there is ~800px spare, so no current note comes close.
  sessionGroupNote: {
    flex: '0 1 auto' as const,
    minWidth: 0,
    fontStyle: 'italic' as const,
    whiteSpace: 'nowrap' as const,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  // A sentence under a group's rows (what Autonomous means for commands).
  sessionGroupText: {
    padding: '2px 8px 4px',
    fontSize: '11px',
    lineHeight: 1.35,
    opacity: 0.85,
    whiteSpace: 'normal' as const,
  },
  // Separator between two groups, matching the `---` rules in the design.
  sessionGroupDivider: {
    border: 'none',
    borderTop: '1px solid var(--vscode-menu-separatorBackground, var(--vscode-widget-border))',
    margin: '5px 0',
  },
  // One radio row: the ◉/○ marker, then the option name over its description.
  // A <button>, so it is clickable and focusable without any extra handling.
  sessionOption: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '8px',
    width: '100%',
    boxSizing: 'border-box' as const,
    padding: '4px 12px 5px',
    border: 'none',
    borderRadius: 0,
    background: 'transparent',
    color: 'inherit',
    font: 'inherit',
    textAlign: 'left' as const,
    cursor: 'pointer',
  },
  // Hover highlight. VS Code webviews give inline styles no `:hover` to lean
  // on, so ModeControls tracks it per row in state — the same trick
  // FooterButton uses for `:active`.
  sessionOptionHover: {
    background: 'var(--vscode-menu-selectionBackground, var(--vscode-list-hoverBackground))',
    color: 'var(--vscode-menu-selectionForeground, inherit)',
  },
  // A row in a group that cannot currently be changed (Edit/Tool Control under
  // Autonomous, Thinking on a model with no tiers, anything while
  // disconnected). Still shows which option is selected — the group note says
  // why it is fixed.
  sessionOptionDisabled: {
    opacity: 0.5,
    cursor: 'default' as const,
  },
  // The ◉/○ marker. Fixed width, centred, so the two glyphs (whose natural
  // advances can differ) occupy the same box and toggling moves nothing;
  // lineHeight matches the label's so the row height is unchanged.
  sessionRadio: {
    flex: 'none' as const,
    width: '15px',
    textAlign: 'center' as const,
    fontSize: '14px',
    lineHeight: '17px',
  },
  // Fixed width so labels line up whatever each emoji's natural advance is;
  // lineHeight matches the label's so the glyph sits on its first line.
  sessionGlyph: {
    flex: 'none' as const,
    width: '18px',
    textAlign: 'center' as const,
    fontSize: '13px',
    lineHeight: '17px',
  },
  // The option name: an inline `BoldReserved` cell (MenuPrimitives.tsx), so
  // bolding the selected row's name changes no box size.
  sessionOptionLabel: {
    display: 'inline-grid',
    fontSize: '13px',
    lineHeight: '17px',
  },
  // The option description, under the name. A block-level `BoldReserved` cell:
  // its height is that of the bold rendering, so a description that would wrap
  // onto one more line when bold already has that line reserved.
  sessionOptionDesc: {
    display: 'grid',
    marginTop: '1px',
    fontSize: '11px',
    lineHeight: 1.35,
    opacity: 0.75,
  },
  // The three stacked layers of a `BoldReserved` cell: the visible text at
  // normal or bold weight, and the invisible always-bold copy that sizes the
  // cell.
  boldReservedText: {
    gridArea: '1 / 1',
  },
  boldReservedBold: {
    gridArea: '1 / 1',
    fontWeight: 'bold' as const,
  },
  boldReservedGhost: {
    gridArea: '1 / 1',
    fontWeight: 'bold' as const,
    visibility: 'hidden' as const,
  },
  stream: {
    flex: 1,
    overflowY: 'auto',
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    borderTop: '1px solid var(--vscode-panel-border)',
    paddingTop: '8px',
    marginBottom: '8px',
    minHeight: '80px',
  },
  /** "Show Timestamps" line rendered above a user_message/assistant_response/
   *  tool_call block (App.tsx/SessionEntryView.tsx) — deliberately small and
   *  low-contrast so it never competes with the content it labels; its own
   *  top margin carries the block's usual "gap from whatever came before"
   *  spacing, with almost none below so it reads as attached to the block
   *  underneath it. */
  timestampLine: {
    fontSize: '11px',
    color: 'var(--vscode-descriptionForeground)',
    marginTop: '14px',
    marginBottom: '2px',
  },
  userPrompt: {
    // Chat bubble pinned to the right edge (marginLeft:auto), sized to a fixed
    // share of the WebView width rather than shrinking to fit its content.
    background: 'var(--vscode-input-background)',
    // Yellow-ish accent matching the active prompt edit box / attach-file chips.
    border: '1px solid #c8a400',
    borderRadius: '6px',
    padding: '12px 20px',
    marginTop: '40px',
    marginBottom: '40px',
    marginLeft: 'auto',
    width: '80%',
    boxSizing: 'border-box' as const,
    color: 'var(--vscode-input-foreground)',
    // Match the agent-response font (inherited editor font), one notch larger.
    fontFamily: 'var(--vscode-editor-font-family, monospace)',
    fontSize: 'calc(var(--vscode-editor-font-size, 13px) + 2px)',
    textAlign: 'left',
  },
  userPromptText: {
    whiteSpace: 'pre-wrap' as const,
    wordBreak: 'break-word' as const,
  },
  userPromptAttachments: {
    display: 'flex',
    flexWrap: 'wrap' as const,
    gap: '4px',
    justifyContent: 'flex-start',
    marginTop: '8px',
  },
  sentAttachChip: {
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    maxWidth: '160px',
    boxSizing: 'border-box' as const,
    padding: '2px 8px',
    border: '1px solid #c8a400',
    borderRadius: '6px',
    background: 'transparent',
    fontSize: '11px',
    height: '22px',
    cursor: 'pointer',
    textAlign: 'left' as const,
  },
  sentAttachIcon: {
    flexShrink: 0,
    fontSize: '11px',
    lineHeight: 1,
  },
  agentTokens: {
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
  },
  mdRoot: {
    whiteSpace: 'normal' as const,
    wordBreak: 'break-word' as const,
    lineHeight: 1.5,
  },
  mdP: {
    margin: '0.4em 0',
  },
  mdHeadingBase: {
    fontWeight: 600,
    lineHeight: 1.3,
    margin: '0.6em 0 0.3em',
  },
  mdBold: {
    fontWeight: 600,
  },
  mdCode: {
    fontFamily: 'var(--vscode-editor-font-family, monospace)',
    fontSize: '0.9em',
    background: 'var(--vscode-textCodeBlock-background, rgba(127,127,127,0.18))',
    padding: '0.1em 0.3em',
    borderRadius: '3px',
  },
  mdPreWrap: {
    position: 'relative' as const,
    margin: '0.5em 0',
  },
  mdPre: {
    fontFamily: 'var(--vscode-editor-font-family, monospace)',
    fontSize: '0.9em',
    background: 'var(--vscode-textCodeBlock-background, rgba(127,127,127,0.12))',
    padding: '8px 10px',
    borderRadius: '4px',
    overflowX: 'auto' as const,
    margin: 0,
    whiteSpace: 'pre' as const,
  },
  mdCopyBtn: {
    position: 'absolute' as const,
    top: '6px',
    right: '6px',
    background: 'var(--vscode-editor-background)',
    color: 'var(--vscode-descriptionForeground)',
    border: '1px solid var(--vscode-descriptionForeground)',
    borderRadius: '2px',
    width: '24px',
    height: '24px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    fontSize: '12px',
    padding: 0,
  },
  mdUl: {
    margin: '0.3em 0',
    paddingLeft: '1.4em',
  },
  mdOl: {
    margin: '0.3em 0',
    // The message font is the (typically monospace) VS Code editor font, whose
    // digits are wider than a proportional font's — 1.4em clips the "1" down
    // to just its trailing dot. 2.4em leaves room for two-digit markers too.
    paddingLeft: '2.4em',
  },
  mdLi: {
    margin: '0.15em 0',
  },
  mdTableWrap: {
    overflowX: 'auto' as const,
    margin: '0.5em 0',
  },
  mdTable: {
    borderCollapse: 'collapse' as const,
    borderSpacing: 0,
    width: 'max-content',
    maxWidth: '100%',
  },
  mdTh: {
    border: '1px solid var(--vscode-panel-border, rgba(127,127,127,0.4))',
    padding: '4px 10px',
    textAlign: 'left' as const,
    fontWeight: 600,
    background: 'rgba(127,127,127,0.14)',
  },
  mdTd: {
    border: '1px solid var(--vscode-panel-border, rgba(127,127,127,0.4))',
    padding: '4px 10px',
  },
  mdQuote: {
    borderLeft: '3px solid var(--vscode-textBlockQuote-border, rgba(127,127,127,0.4))',
    margin: '0.5em 0',
    padding: '0.2em 0 0.2em 0.8em',
    color: 'var(--vscode-descriptionForeground)',
  },
  mdHr: {
    border: 'none',
    borderTop: '1px solid var(--vscode-panel-border, rgba(127,127,127,0.3))',
    margin: '0.8em 0',
  },
  mdLink: {
    color: 'var(--vscode-textLink-foreground)',
    textDecoration: 'underline' as const,
  },
  kodoBody: {
    flex: 1,
    minWidth: 0,
  },
  awaitingLine: {
    color: 'var(--vscode-descriptionForeground)',
    fontStyle: 'italic',
    fontSize: '12px',
    marginTop: '6px',
    marginBottom: '4px',
    letterSpacing: '0.02em',
  },
  statusResponse: {
    color: 'var(--vscode-descriptionForeground)',
    fontSize: '11px',
    marginTop: '4px',
    marginBottom: '2px',
    fontStyle: 'italic',
  },
  thinkingBlock: {
    marginTop: '6px',
    marginBottom: '4px',
    fontSize: '12px',
  },
  thinkingSummary: {
    cursor: 'pointer',
    color: 'var(--vscode-descriptionForeground)',
    fontStyle: 'italic',
    userSelect: 'none' as const,
    listStyle: 'none',
  },
  thinkingContent: {
    color: 'var(--vscode-descriptionForeground)',
    fontSize: '11px',
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    padding: '4px 0 4px 12px',
    borderLeft: '2px solid var(--vscode-panel-border)',
    marginTop: '4px',
  },
  toolgenName: {
    background: 'var(--vscode-badge-background)',
    color: 'var(--vscode-badge-foreground)',
    borderRadius: '3px',
    padding: '1px 5px',
    fontFamily: 'monospace',
    fontSize: '11px',
    fontWeight: 'bold' as const,
    fontStyle: 'normal' as const,
  },
  toolgenMeta: {
    fontVariantNumeric: 'tabular-nums' as const,
    opacity: 0.8,
    marginTop: '2px',
    fontSize: '11px',
  },
  toolgenDone: {
    color: 'var(--vscode-descriptionForeground)',
    fontSize: '11px',
    fontStyle: 'italic',
    marginTop: '4px',
    marginBottom: '2px',
  },
  toolCall: {
    fontSize: '12px',
    marginTop: '4px',
    marginBottom: '2px',
    display: 'flex',
    flexWrap: 'wrap' as const,
    gap: '4px',
    alignItems: 'baseline',
  },
  toolCallName: {
    background: 'var(--vscode-badge-background)',
    color: 'var(--vscode-badge-foreground)',
    borderRadius: '3px',
    padding: '1px 5px',
    fontFamily: 'monospace',
    fontSize: '11px',
    fontWeight: 'bold',
    flexShrink: 0,
  },
  toolCallOk: {
    color: 'var(--vscode-charts-green, var(--vscode-testing-iconPassed, #3fb950))',
    fontWeight: 'bold' as const,
  },
  toolCallFail: {
    color: 'var(--vscode-charts-red, var(--vscode-testing-iconFailed, #f85149))',
    fontWeight: 'bold' as const,
  },
  toolCallDesc: {
    color: 'var(--vscode-descriptionForeground)',
    fontSize: '11px',
  },
  runCommandProgress: {
    fontSize: '11px',
    fontFamily: 'monospace',
    color: 'var(--vscode-descriptionForeground)',
    marginLeft: '4px',
    marginTop: '2px',
    marginBottom: '4px',
    whiteSpace: 'pre' as const,
  },
  runCommandBar: {
    color: 'var(--vscode-charts-blue, var(--vscode-textLink-foreground))',
  },
  webSearchNote: {
    padding: '1px 0',
  },
  webSearchReport: {
    marginTop: '8px',
    paddingTop: '6px',
    borderTop: '1px solid var(--vscode-panel-border)',
  },
  webSearchReportHeading: {
    fontWeight: 'bold' as const,
    marginBottom: '4px',
  },
  webSearchReportRow: {
    marginBottom: '4px',
    whiteSpace: 'pre-wrap' as const,
    wordBreak: 'break-word' as const,
  },
  toolCallBox: {
    border: '1px solid var(--vscode-widget-border, rgba(128,128,128,0.25))',
    borderRadius: '6px',
    padding: '4px 8px',
    marginTop: '3px',
    marginBottom: '4px',
    marginLeft: '4px',
    background: 'var(--vscode-editorWidget-background, var(--vscode-editor-inactiveSelectionBackground, rgba(128,128,128,0.08)))',
  },
  toolCallBoxClickable: {
    cursor: 'pointer',
  },
  diffLinkBox: {
    color: 'var(--vscode-textLink-foreground)',
    fontSize: '12px',
  },
  // Right-docked group holding the "open this file" / "undo this change" links
  // on a tool call's header row. `marginLeft: auto` absorbs the row's slack so
  // the whole group (and only the group) pins to the right edge, regardless of
  // which of the two links are actually present.
  toolCallActions: {
    display: 'flex',
    alignItems: 'baseline',
    gap: '8px',
    marginLeft: 'auto',
    flexShrink: 0,
  },
  openFileLink: {
    color: 'var(--vscode-textLink-foreground)',
    fontSize: '11px',
    cursor: 'pointer',
    flexShrink: 0,
    marginRight: '16px',
  },
  undoChangeLink: {
    color: 'var(--vscode-textLink-foreground)',
    fontSize: '11px',
    cursor: 'pointer',
    flexShrink: 0,
  },
  // Right-aligned row hosting the "Rollback / Roll forward to this state" link
  // beneath a tool call's detail box — docked to the right edge like the
  // undo/redo link above it, rather than the old full-width box.
  rollbackRow: {
    display: 'flex',
    justifyContent: 'flex-end',
    marginTop: '3px',
    marginBottom: '4px',
    marginLeft: '4px',
  },
  rollbackLink: {
    display: 'flex',
    alignItems: 'center',
    color: 'var(--vscode-textLink-foreground)',
    fontSize: '11px',
    cursor: 'pointer',
    flexShrink: 0,
  },
  rollbackIcon: {
    fontSize: '14px',
    marginRight: '4px',
  },
  rollforwardIcon: {
    fontSize: '14px',
    marginRight: '4px',
    display: 'inline-block' as const,
    transform: 'scaleX(-1)',
  },
  toolCallWarn: {
    color: 'var(--vscode-editorWarning-foreground, #cca700)',
    fontSize: '11px',
    marginBottom: '4px',
  },
  toolCallTable: {
    width: '100%',
    borderCollapse: 'collapse' as const,
    fontSize: '11px',
  },
  toolCallParamName: {
    verticalAlign: 'top' as const,
    fontFamily: 'monospace',
    fontWeight: 'bold' as const,
    color: 'var(--vscode-descriptionForeground)',
    padding: '1px 8px 1px 0',
    whiteSpace: 'nowrap' as const,
    width: '1%',
  },
  toolCallParamValue: {
    verticalAlign: 'top' as const,
    fontFamily: 'monospace',
    whiteSpace: 'pre-wrap' as const,
    wordBreak: 'break-word' as const,
    padding: '1px 0',
  },
  // Sub-agent takeover dividers
  // Sub-agent task brief — the structured task handed to a spawned sub-agent.
  // Left-aligned card, deliberately distinct from the user's prompt bubble.
  subagentTask: {
    alignSelf: 'flex-start' as const,
    maxWidth: '85%',
    margin: '2px 0 8px',
    padding: '6px 10px',
    borderLeft: '3px solid var(--vscode-panel-border)',
    background: 'var(--vscode-textBlockQuote-background)',
    borderRadius: '4px',
  },
  subagentTaskLabel: {
    fontSize: '10px',
    fontWeight: 600,
    letterSpacing: '0.04em',
    textTransform: 'uppercase' as const,
    color: 'var(--vscode-descriptionForeground)',
    marginBottom: '4px',
  },
  subagentTaskText: {
    // Markdown owns the layout now; no pre-wrap so block spacing isn't doubled.
    fontSize: '12px',
    color: 'var(--vscode-foreground)',
  },
  // Collapsible subsession transcript (SubsessionGroupView) — the clickable
  // title line deliberately reads as a section heading (big + bold), never as
  // just another status line, since it is the only affordance for expanding/
  // collapsing everything the delegated sub-agent did.
  subsessionBlockTitle: {
    fontSize: '14px',
    fontWeight: 700,
    cursor: 'pointer',
    margin: '6px 0 4px',
    padding: '4px 0',
    userSelect: 'none' as const,
  },
  subsessionBlockContent: {
    borderLeft: '3px solid var(--vscode-panel-border)',
    paddingLeft: '10px',
    margin: '0 0 4px',
  },
  // A just-granted "always allow" security rule notice (WS_PROTOCOL.md §5.9d)
  // — the header row mirrors a tool call's (icon + label), and its details
  // sit in the same boxed/monospace table (toolCallBox/toolCallTable) a tool
  // call uses for its parameters, just with an info icon instead of a
  // success/failure one and only the two rows that matter (command, scope).
  securityRuleAdded: {
    fontSize: '12px',
    marginTop: '4px',
    marginBottom: '2px',
    display: 'flex',
    gap: '4px',
    alignItems: 'baseline',
  },
  securityRuleAddedIcon: {
    flexShrink: 0,
  },
  // Command screening (kodo doc/COMMAND_SCREENING.md §9): the tool card's
  // stage line, and the security expert's entry in the feed.
  screeningLine: {
    fontSize: '11px',
    color: 'var(--vscode-descriptionForeground)',
    marginLeft: '4px',
    marginTop: '2px',
    marginBottom: '2px',
  },
  screeningList: {
    margin: 0,
    paddingLeft: '16px',
    wordBreak: 'break-word',
  },
  securityReviewSource: {
    color: 'var(--vscode-descriptionForeground)',
    fontStyle: 'italic',
  },
  securityReviewPart: {
    marginLeft: '4px',
    marginBottom: '4px',
  },
  securityReviewChoice: {
    display: 'flex',
    flexWrap: 'wrap' as const,
    alignItems: 'baseline',
    gap: '6px',
    fontSize: '12px',
  },
  securityReviewBtn: {
    background: 'var(--vscode-button-secondaryBackground, transparent)',
    color: 'var(--vscode-button-secondaryForeground, var(--vscode-foreground))',
    border: '1px solid var(--vscode-panel-border)',
    borderRadius: '2px',
    padding: '1px 8px',
    fontSize: '11px',
    cursor: 'pointer',
  },
  securityReviewBtnBusy: {
    opacity: 0.5,
    cursor: 'default',
  },
  securityReviewError: {
    fontSize: '12px',
    color: 'var(--vscode-errorForeground)',
    marginTop: '2px',
  },
  // Outstanding findings offered at the approval gate for individual
  // resolution. Sits between the file list and the actions, because it is part
  // of composing the response rather than a record of it.
  gateFindings: {
    borderTop: '1px solid var(--vscode-panel-border)',
    padding: '6px 0 2px',
    marginTop: '4px',
    fontSize: '12px',
  },
  gateFindingRow: {
    display: 'flex',
    alignItems: 'baseline',
    gap: '6px',
    padding: '2px 0',
    cursor: 'pointer',
  },
  gateFindingDone: {
    textDecoration: 'line-through',
    opacity: 0.6,
  },
  gateFindingWhere: {
    color: 'var(--vscode-descriptionForeground)',
    fontFamily: 'monospace',
    fontSize: '11px',
  },
  // Review findings table (kodo doc/GUIDED_DEV_MODE.md) — the user-only view
  // of a work product's backlog after one review round. Deliberately shaped
  // like the tool-call box rather than a gate card: it is a record of what
  // happened, not something waiting on the user, and a gate card's focus
  // border would say otherwise.
  reviewFindings: {
    border: '1px solid var(--vscode-widget-border, rgba(128,128,128,0.25))',
    borderRadius: '6px',
    marginTop: '4px',
    marginBottom: '8px',
    marginLeft: '4px',
    background:
      'var(--vscode-editorWidget-background, var(--vscode-editor-inactiveSelectionBackground, rgba(128,128,128,0.08)))',
  },
  reviewFindingsHeader: {
    display: 'flex',
    alignItems: 'baseline',
    gap: '8px',
    padding: '6px 8px',
    fontSize: '12px',
    cursor: 'pointer',
    userSelect: 'none' as const,
  },
  reviewFindingsTitle: {
    fontWeight: 700,
  },
  // The iteration counter and the outstanding/fixed split — the two things
  // that make the table readable as progress rather than a snapshot.
  reviewFindingsCounter: {
    color: 'var(--vscode-descriptionForeground)',
    fontSize: '11px',
    marginLeft: 'auto',
    whiteSpace: 'nowrap' as const,
  },
  reviewFindingsBody: {
    // Wide rows scroll inside the table; the page body never scrolls sideways.
    overflowX: 'auto' as const,
    padding: '0 8px 6px',
  },
  reviewFindingsTable: {
    width: '100%',
    borderCollapse: 'collapse' as const,
    fontSize: '11px',
  },
  reviewFindingsHeadCell: {
    textAlign: 'left' as const,
    color: 'var(--vscode-descriptionForeground)',
    fontWeight: 600,
    textTransform: 'uppercase' as const,
    letterSpacing: '0.05em',
    padding: '2px 8px 4px 0',
    borderBottom: '1px solid var(--vscode-panel-border)',
    whiteSpace: 'nowrap' as const,
  },
  reviewFindingsCell: {
    verticalAlign: 'top' as const,
    padding: '3px 8px 3px 0',
    borderBottom: '1px solid var(--vscode-panel-border)',
  },
  // A fixed row is history, not work: dimmed and struck so the outstanding
  // rows above it read as the list to act on.
  reviewFindingsRowFixed: {
    opacity: 0.55,
  },
  reviewFindingsLocation: {
    fontFamily: 'monospace',
    whiteSpace: 'nowrap' as const,
  },
  reviewFindingsExtraLocation: {
    fontFamily: 'monospace',
    color: 'var(--vscode-descriptionForeground)',
    whiteSpace: 'nowrap' as const,
    display: 'block',
  },
  reviewFindingsBadge: {
    background: 'var(--vscode-badge-background)',
    color: 'var(--vscode-badge-foreground)',
    borderRadius: '3px',
    padding: '1px 4px',
    fontSize: '10px',
    whiteSpace: 'nowrap' as const,
  },
  reviewFindingsReporter: {
    color: 'var(--vscode-descriptionForeground)',
    whiteSpace: 'nowrap' as const,
  },
  // The session's work-plan widget (kodo doc/PLANNING.md). Deliberately the same
  // card shell as the findings table above — both are "here is the state of
  // something the agent is working through", and two different frames for that
  // would read as two unrelated mechanisms.
  plan: {
    border: '1px solid var(--vscode-widget-border, rgba(128,128,128,0.25))',
    borderRadius: '6px',
    marginTop: '4px',
    marginBottom: '8px',
    marginLeft: '4px',
    background:
      'var(--vscode-editorWidget-background, var(--vscode-editor-inactiveSelectionBackground, rgba(128,128,128,0.08)))',
  },
  planHeader: {
    display: 'flex',
    alignItems: 'baseline',
    gap: '8px',
    padding: '6px 8px',
    fontSize: '12px',
    cursor: 'pointer',
  },
  planTitle: {
    fontWeight: 700,
  },
  // "2 of 4 done" — the counter is what makes the widget readable at a glance
  // when it is collapsed.
  planCounter: {
    color: 'var(--vscode-descriptionForeground)',
    fontSize: '11px',
    marginLeft: 'auto',
    whiteSpace: 'nowrap' as const,
  },
  planBody: {
    padding: '0 8px 6px',
  },
  // A shortfall between what the planner reported and what the engine could use.
  // Warning-coloured because it means the plan may not cover the work.
  planIssue: {
    color: 'var(--vscode-editorWarning-foreground, #cca700)',
    fontSize: '11px',
    paddingBottom: '4px',
  },
  // Why a plan was closed unfinished. Reads as a note, not a failure — the plan
  // was dropped deliberately, and the task rows below still say how far it got.
  planAbandonReason: {
    color: 'var(--vscode-descriptionForeground)',
    fontSize: '11px',
    fontStyle: 'italic' as const,
    paddingBottom: '4px',
  },
  planTaskList: {
    listStyle: 'none' as const,
    margin: 0,
    padding: 0,
    fontSize: '12px',
  },
  planTaskRow: {
    display: 'flex',
    alignItems: 'baseline',
    gap: '6px',
    padding: '2px 0',
  },
  // Fixed-width so every title starts at the same column regardless of status —
  // a ragged left edge makes an ordered list much harder to scan.
  planTaskMarker: {
    flex: '0 0 auto',
    width: '1.2em',
    textAlign: 'center' as const,
  },
  planTaskIndex: {
    flex: '0 0 auto',
    color: 'var(--vscode-descriptionForeground)',
    fontVariantNumeric: 'tabular-nums' as const,
  },
  planTaskTitle: {
    flex: '1 1 auto',
    minWidth: 0,
  },
  // A finished task is a record, not work: dimmed and struck so the live task
  // and what is still ahead of it are what the eye lands on.
  planTaskTitleDone: {
    flex: '1 1 auto',
    minWidth: 0,
    opacity: 0.55,
    textDecoration: 'line-through' as const,
  },
  planTaskTitleCurrent: {
    flex: '1 1 auto',
    minWidth: 0,
    fontWeight: 700,
  },
  // The planner's development context. Collapsed by default and rendered small:
  // it is reference material the user may want once, not part of the progress
  // read, and it can run to several paragraphs.
  planContextToggle: {
    background: 'none',
    border: 'none',
    color: 'var(--vscode-textLink-foreground)',
    cursor: 'pointer',
    fontSize: '11px',
    padding: '4px 0 0',
    textAlign: 'left' as const,
  },
  planContext: {
    color: 'var(--vscode-descriptionForeground)',
    fontSize: '11px',
    marginTop: '2px',
    whiteSpace: 'pre-wrap' as const,
    // A long briefing scrolls inside the card rather than stretching the feed.
    maxHeight: '16em',
    overflowY: 'auto' as const,
  },
  // Any watchdog nudge (doc/STUCK_DETECTION.md §2.5) now renders via the
  // Markdown renderer's <kodo_warn> callout (markdown.tsx) — a yellow
  // warning box with its own styling — rather than a dedicated style here.
  // File events
  fileEvents: {
    borderTop: '1px solid var(--vscode-panel-border)',
    padding: '6px 0',
    marginBottom: '8px',
  },
  fileEventsHeader: {
    fontSize: '11px',
    color: 'var(--vscode-descriptionForeground)',
    marginBottom: '4px',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  },
  fileEvent: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    fontSize: '12px',
    marginBottom: '2px',
  },
  fileEventKind: {
    background: 'var(--vscode-badge-background)',
    color: 'var(--vscode-badge-foreground)',
    borderRadius: '3px',
    padding: '1px 4px',
    fontSize: '10px',
    flexShrink: 0,
  },
  fileEventPath: {
    flex: 1,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    fontFamily: 'monospace',
  },
  openBtn: {
    background: 'transparent',
    color: 'var(--vscode-textLink-foreground)',
    border: 'none',
    cursor: 'pointer',
    fontSize: '11px',
    padding: '0 4px',
    textDecoration: 'underline',
    flexShrink: 0,
  },
  // Approval gate
  gateCard: {
    border: '1px solid var(--vscode-focusBorder)',
    borderRadius: '4px',
    padding: '10px',
    marginBottom: '8px',
    background: 'var(--vscode-editor-background)',
  },
  gateHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    marginBottom: '6px',
  },
  gateType: {
    background: 'var(--vscode-badge-background)',
    color: 'var(--vscode-badge-foreground)',
    borderRadius: '3px',
    padding: '1px 5px',
    fontSize: '10px',
    fontWeight: 'bold',
  },
  gateTitle: { fontWeight: 'bold', fontSize: '13px' },
  gateSummary: {
    fontSize: '12px',
    color: 'var(--vscode-descriptionForeground)',
    marginBottom: '8px',
    fontStyle: 'italic',
  },
  gateArtifact: { marginBottom: '8px' },
  // A work product's member files, listed on the acceptance gate. The whole set
  // is accepted or rejected in one decision; the per-row toggle only chooses
  // which file a *rejection*'s feedback is anchored to.
  gateFilesHint: {
    fontSize: '11px',
    color: 'var(--vscode-descriptionForeground)',
    marginBottom: '4px',
  },
  gateFileRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    justifyContent: 'space-between',
  },
  gateFileSelect: {
    background: 'transparent',
    color: 'var(--vscode-descriptionForeground)',
    border: 'none',
    cursor: 'pointer',
    fontSize: '10px',
    padding: '0 4px',
    flexShrink: 0,
  },
  gateFileSelected: {
    background: 'transparent',
    color: 'var(--vscode-textLink-foreground)',
    border: 'none',
    cursor: 'pointer',
    fontSize: '10px',
    padding: '0 4px',
    fontWeight: 'bold',
    flexShrink: 0,
  },
  gateActions: { display: 'flex', flexDirection: 'column', gap: '6px' },
  gateTopRow: { display: 'flex', gap: '8px', alignItems: 'center' },
  agreeBtn: {
    background: 'var(--vscode-button-background)',
    color: 'var(--vscode-button-foreground)',
    border: 'none',
    borderRadius: '2px',
    padding: '6px 16px',
    cursor: 'pointer',
    fontWeight: 'bold',
    alignSelf: 'flex-start',
  },
  stopBtn: {
    background: 'transparent',
    color: 'var(--vscode-errorForeground)',
    border: '1px solid var(--vscode-errorForeground)',
    borderRadius: '2px',
    padding: '6px 12px',
    cursor: 'pointer',
    fontWeight: 'bold',
    alignSelf: 'flex-start',
  },
  feedbackRow: { display: 'flex', gap: '6px', alignItems: 'flex-end' },
  feedbackInput: {
    flex: 1,
    background: 'var(--vscode-input-background)',
    color: 'var(--vscode-input-foreground)',
    border: '1px solid var(--vscode-input-border)',
    borderRadius: '2px',
    padding: '4px 6px',
    fontFamily: 'inherit',
    fontSize: 'inherit',
    resize: 'none',
  },
  feedbackBtn: {
    background: 'var(--vscode-button-background)',
    color: 'var(--vscode-button-foreground)',
    border: 'none',
    borderRadius: '2px',
    padding: '6px 16px',
    cursor: 'pointer',
    fontSize: '12px',
    alignSelf: 'stretch',
  },
  // Security permission prompt (replaces the prompt input while pending)
  permissionCard: {
    border: '1px solid var(--vscode-inputValidation-warningBorder, var(--vscode-focusBorder))',
    borderRadius: '4px',
    padding: '10px',
    marginBottom: '8px',
    background: 'var(--vscode-editor-background)',
  },
  permissionRiskBadge: {
    marginLeft: 'auto',
    background: 'var(--vscode-inputValidation-warningBackground, var(--vscode-badge-background))',
    color: 'var(--vscode-foreground)',
    border: '1px solid var(--vscode-inputValidation-warningBorder, transparent)',
    borderRadius: '3px',
    padding: '1px 6px',
    fontSize: '10px',
    fontWeight: 'bold',
    whiteSpace: 'nowrap',
  },
  permissionRecoveredBanner: {
    fontSize: '12px',
    lineHeight: '1.4',
    background: 'var(--vscode-inputValidation-warningBackground)',
    color: 'var(--vscode-inputValidation-warningForeground, var(--vscode-foreground))',
    border: '1px solid var(--vscode-inputValidation-warningBorder, transparent)',
    borderRadius: '3px',
    padding: '6px 8px',
    marginBottom: '8px',
  },
  permissionReason: {
    fontSize: '12px',
    marginBottom: '8px',
  },
  permissionIntent: {
    fontSize: '12px',
    color: 'var(--vscode-descriptionForeground)',
    fontStyle: 'italic',
    marginBottom: '8px',
  },
  // What the sandbox blocked and what Allow would permit.
  permissionScreening: {
    fontSize: '12px',
    lineHeight: '1.5',
    marginBottom: '8px',
    maxHeight: '220px',
    overflowY: 'auto',
  },
  permissionScreeningBlock: {
    marginBottom: '6px',
  },
  permissionIntentLabel: {
    fontStyle: 'normal',
    fontWeight: 'bold',
  },
  permissionParams: {
    border: '1px solid var(--vscode-panel-border)',
    borderRadius: '3px',
    padding: '6px 8px',
    marginBottom: '8px',
    display: 'flex',
    flexDirection: 'column',
    gap: '3px',
    maxHeight: '140px',
    overflowY: 'auto',
  },
  permissionParamRow: {
    display: 'flex',
    gap: '8px',
    fontSize: '11px',
    fontFamily: 'var(--vscode-editor-font-family, monospace)',
  },
  permissionParamName: {
    color: 'var(--vscode-descriptionForeground)',
    flexShrink: 0,
    minWidth: '80px',
  },
  permissionParamValue: {
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-all',
  },
  // "Always allow <shape>" rule-offer checkboxes (doc/SECURITY_RULES_PLAN.md §2.3)
  permissionRuleOffer: {
    border: '1px solid var(--vscode-panel-border)',
    borderRadius: '3px',
    padding: '6px 8px',
    marginBottom: '8px',
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  permissionRuleOfferLabel: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    fontSize: '12px',
    cursor: 'pointer',
  },
  permissionRuleOfferShape: {
    fontFamily: 'var(--vscode-editor-font-family, monospace)',
    fontWeight: 'bold',
  },
  // Per-part breakdown for a compound command (doc/SECURITY_RULES_PLAN.md §2.6)
  // — only rendered when the ask carries more than one part.
  permissionParts: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    marginBottom: '8px',
  },
  permissionPartBlock: {
    borderLeft: '2px solid var(--vscode-panel-border)',
    paddingLeft: '8px',
  },
  permissionPartReason: {
    fontSize: '12px',
    marginBottom: '4px',
  },
  // Stuck-agent watchdog alarm (doc/STUCK_DETECTION.md) — modeled on the
  // permission card's layout, but info-blue rather than warning-amber (this
  // is a behavioral observation, not a security risk) and with no rule
  // checkboxes: there is nothing here to "always allow".
  stuckAlertCard: {
    border: '1px solid var(--vscode-inputValidation-infoBorder, var(--vscode-focusBorder))',
    borderRadius: '4px',
    padding: '10px',
    marginBottom: '8px',
    background: 'var(--vscode-editor-background)',
  },
  stuckAlertReasons: {
    fontSize: '12px',
    lineHeight: '1.5',
    marginBottom: '8px',
    paddingLeft: '18px',
  },
  stuckAlertBtn: {
    background: 'var(--vscode-button-background)',
    color: 'var(--vscode-button-foreground)',
    border: 'none',
    borderRadius: '2px',
    padding: '6px 16px',
    cursor: 'pointer',
    fontWeight: 'bold',
    alignSelf: 'flex-start',
  },
  stuckAlertDismissBtn: {
    background: 'var(--vscode-button-secondaryBackground, transparent)',
    color: 'var(--vscode-button-secondaryForeground, var(--vscode-foreground))',
    border: '1px solid var(--vscode-panel-border)',
    borderRadius: '2px',
    padding: '6px 12px',
    cursor: 'pointer',
    alignSelf: 'flex-start',
  },
  // Edit Control review gate (create_file/edit_file, WS_PROTOCOL.md §6.5b) —
  // modeled on the permission card's layout. The gated call's content/diff
  // shows in the DiffPanel overlay just above it (App.tsx); this panel only
  // ever holds the decision controls + feedback list.
  fileReviewCard: {
    border: '1px solid var(--vscode-inputValidation-warningBorder, var(--vscode-focusBorder))',
    borderRadius: '4px',
    padding: '10px',
    marginBottom: '8px',
    background: 'var(--vscode-editor-background)',
  },
  fileReviewModeBadge: {
    marginLeft: 'auto',
    background: 'var(--vscode-badge-background)',
    color: 'var(--vscode-badge-foreground)',
    borderRadius: '3px',
    padding: '1px 6px',
    fontSize: '10px',
    fontWeight: 'bold',
    whiteSpace: 'nowrap',
  },
  fileReviewPath: {
    fontSize: '12px',
    fontFamily: 'var(--vscode-editor-font-family, monospace)',
    marginBottom: '8px',
    wordBreak: 'break-all',
  },
  // Permanent "how to add feedback" instructions — always visible, not a
  // hover-only tooltip, since the selection-driven flow isn't discoverable
  // on its own.
  fileReviewInstructions: {
    fontSize: '12px',
    color: 'var(--vscode-descriptionForeground)',
    marginBottom: '8px',
    lineHeight: '1.4',
  },
  fileReviewFeedbackList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    marginBottom: '8px',
    maxHeight: '220px',
    overflowY: 'auto',
  },
  // One "yellow chip" per feedback note — same gold-outline, transparent-fill
  // look as an attached-file chip. Clicking it (outside the trash icon)
  // re-opens the composer modal to edit it.
  fileReviewFeedbackChip: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    boxSizing: 'border-box' as const,
    padding: '4px 8px',
    border: '1px solid #c8a400',
    borderRadius: '6px',
    background: 'transparent',
    fontSize: '11px',
    cursor: 'pointer',
  },
  fileReviewFeedbackChipMeta: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap' as const,
  },
  fileReviewFeedbackChipLines: {
    fontWeight: 'bold' as const,
  },
  fileReviewFeedbackChipRemove: {
    flexShrink: 0,
    background: 'transparent',
    color: 'inherit',
    border: 'none',
    cursor: 'pointer',
    fontSize: '12px',
    lineHeight: 1,
    padding: 0,
    opacity: 0.85,
  },
  fileReviewActionRow: {
    display: 'flex',
    gap: '8px',
    alignItems: 'center',
  },
  // Modal dialogs (feedback composer + remove confirmation) — a centered box
  // over a dimmed full-panel backdrop. No existing modal precedent elsewhere
  // in the WebView, so styled fresh from VS Code theme vars to match the
  // rest of the UI.
  modalOverlay: {
    position: 'fixed' as const,
    inset: 0,
    background: 'rgba(0, 0, 0, 0.5)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2000,
  },
  modalBox: {
    width: 'min(512px, 94vw)',
    boxSizing: 'border-box' as const,
    background: 'var(--vscode-editorWidget-background, var(--vscode-editor-background))',
    color: 'var(--vscode-editorWidget-foreground, var(--vscode-foreground))',
    border: '1px solid var(--vscode-widget-border, var(--vscode-focusBorder))',
    borderRadius: '6px',
    padding: '16px',
    boxShadow: '0 4px 16px rgba(0, 0, 0, 0.4)',
  },
  modalTitle: {
    fontWeight: 'bold' as const,
    fontSize: '13px',
    marginBottom: '8px',
    wordBreak: 'break-word' as const,
  },
  modalInstructions: {
    fontSize: '12px',
    color: 'var(--vscode-descriptionForeground)',
    marginBottom: '8px',
  },
  modalTextarea: {
    width: '100%',
    height: '160px',
    boxSizing: 'border-box' as const,
    background: 'var(--vscode-input-background)',
    color: 'var(--vscode-input-foreground)',
    border: '1px solid var(--vscode-input-border)',
    borderRadius: '2px',
    padding: '6px 8px',
    fontFamily: 'inherit',
    fontSize: 'inherit',
    resize: 'none' as const,
    overflow: 'auto' as const,
  },
  modalButtonRow: {
    display: 'flex',
    justifyContent: 'flex-end',
    gap: '8px',
    marginTop: '10px',
  },
  modalApplyBtnDisabled: {
    opacity: 0.5,
    cursor: 'default' as const,
  },
  modalCancelBtn: {
    background: 'transparent',
    color: 'var(--vscode-foreground)',
    border: '1px solid var(--vscode-panel-border)',
    borderRadius: '2px',
    padding: '6px 16px',
    cursor: 'pointer',
    fontWeight: 'bold' as const,
  },
  modalConfirmMessage: {
    fontSize: '12px',
    marginBottom: '4px',
  },
  // Sampling modal (kodo/doc/SAMPLING.md). Wider than the shared `modalBox`
  // and internally scrollable — it carries ~27 fields across two sections,
  // far more than the feedback composer that box was sized for.
  samplingModalBox: {
    width: 'min(640px, 96vw)',
    maxHeight: '86vh',
    boxSizing: 'border-box' as const,
    display: 'flex',
    flexDirection: 'column' as const,
    background: 'var(--vscode-editorWidget-background, var(--vscode-editor-background))',
    color: 'var(--vscode-editorWidget-foreground, var(--vscode-foreground))',
    border: '1px solid var(--vscode-widget-border, var(--vscode-focusBorder))',
    borderRadius: '6px',
    padding: '16px',
    boxShadow: '0 4px 16px rgba(0, 0, 0, 0.4)',
  },
  samplingModalBody: {
    flex: 1,
    overflowY: 'auto' as const,
    minHeight: 0,
    paddingRight: '4px',
  },
  samplingSectionHeader: {
    fontWeight: 'bold' as const,
    fontSize: '12px',
    textTransform: 'uppercase' as const,
    letterSpacing: '0.04em',
    color: 'var(--vscode-descriptionForeground)',
    margin: '12px 0 6px',
    borderBottom: '1px solid var(--vscode-panel-border)',
    paddingBottom: '4px',
  },
  samplingAdvancedToggle: {
    background: 'transparent',
    color: 'var(--vscode-textLink-foreground)',
    border: 'none',
    padding: '8px 0 4px',
    cursor: 'pointer',
    fontSize: '12px',
    fontWeight: 'bold' as const,
    textAlign: 'left' as const,
  },
  samplingField: {
    marginBottom: '10px',
  },
  samplingFieldRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
  samplingLabel: {
    flex: '0 0 60%',
    fontSize: '12px',
    minWidth: '320px',
    wordBreak: 'break-word' as const,
  },
  samplingInput: {
    flex: '0 0 30%',
    marginLeft: 'auto',
    minWidth: '160px',
    boxSizing: 'border-box' as const,
    background: 'var(--vscode-input-background)',
    color: 'var(--vscode-input-foreground)',
    border: '1px solid var(--vscode-input-border)',
    borderRadius: '2px',
    padding: '4px 6px',
    fontFamily: 'inherit',
    fontSize: '12px',
  },
  samplingOrderLabel: {
    flex: '0 0 30%',
    fontSize: '12px',
    minWidth: '160px',
    wordBreak: 'break-word' as const,
  },
  samplingOrderInput: {
    flex: '0 0 60%',
    marginLeft: 'auto',
    minWidth: '320px',
    boxSizing: 'border-box' as const,
    background: 'var(--vscode-input-background)',
    color: 'var(--vscode-input-foreground)',
    border: '1px solid var(--vscode-input-border)',
    borderRadius: '2px',
    padding: '4px 6px',
    fontFamily: 'inherit',
    fontSize: '12px',
  },
  // Shown in the input as placeholder-adjacent text: what happens if the field
  // is left blank. "launch default" when the launch args set one, otherwise
  // "server default", which is the value llama_args launched the server with.
  samplingInheritHint: {
    flex: '0 0 auto',
    fontSize: '11px',
    color: 'var(--vscode-descriptionForeground)',
    whiteSpace: 'nowrap' as const,
  },
  // Full width, deliberately NOT indented under the input column: the help
  // text is a sentence or two per parameter and reads far better across the
  // whole modal than in a 54%-wide gutter. The `samplingDivider` under it is
  // what keeps one parameter's label/input/help visually grouped now that the
  // indent no longer does that job.
  samplingHelp: {
    fontSize: '11px',
    color: 'var(--vscode-descriptionForeground)',
    marginTop: '3px',
  },
  // Closes each parameter's label/input/help group. One after every field,
  // including the last of a section — the rule then doubles as the boundary
  // before the "Advanced" toggle / the end of the scroll body.
  samplingDivider: {
    border: 'none',
    borderTop: '1px solid var(--vscode-panel-border)',
    margin: '8px 0 0',
  },
  // Yellow ⚠ between a parameter's label and its input — either the entered
  // value falls outside the recommended band the server ships for it
  // (`sensible_minimum`/`sensible_maximum`), or it's one the server would
  // silently drop outright (an unknown `samplers` stage name, unparseable
  // number). `samplingFieldIssue` (kodo/doc/SAMPLING.md §8d/§8e) covers both;
  // its `title` says which. Always rendered, one per field — `visibility`
  // toggles, not mount/unmount, so the row's layout never shifts. Disables
  // Apply for the whole modal.
  samplingWarn: {
    flex: '0 0 auto',
    color: 'var(--vscode-editorWarning-foreground, #c8a400)',
    fontSize: '13px',
    cursor: 'help',
  },
  samplingClearBtn: {
    flex: '0 0 auto',
    background: 'transparent',
    color: 'var(--vscode-descriptionForeground)',
    border: '1px solid var(--vscode-panel-border)',
    borderRadius: '2px',
    padding: '3px 7px',
    cursor: 'pointer',
    fontSize: '11px',
  },
  // ask_user question panel (in-feed, interactive until confirmed)
  askUserPanel: {
    border: '1px solid var(--vscode-focusBorder)',
    borderRadius: '4px',
    padding: '10px',
    marginTop: '12px',
    marginBottom: '12px',
    background: 'var(--vscode-editor-background)',
    // scrollIntoView(block:'start') target — keep a little breathing room so
    // the first question does not sit flush against the panel's top edge.
    scrollMarginTop: '8px',
  },
  askUserPanelFrozen: {
    border: '1px solid var(--vscode-panel-border)',
  },
  askUserQuestionBox: {
    border: '1px solid var(--vscode-panel-border)',
    borderRadius: '4px',
    padding: '8px 10px',
    marginBottom: '8px',
  },
  askUserQuestionText: {
    fontSize: '13px',
    fontWeight: 'bold',
    marginBottom: '2px',
  },
  askUserKindHint: {
    fontSize: '10px',
    color: 'var(--vscode-descriptionForeground)',
    marginBottom: '6px',
  },
  askUserOption: {
    display: 'flex',
    gap: '8px',
    alignItems: 'flex-start',
    padding: '4px 6px',
    borderRadius: '3px',
    cursor: 'pointer',
    userSelect: 'none' as const,
  },
  askUserOptionFrozen: {
    cursor: 'default',
  },
  askUserOptionSelected: {
    background: 'var(--vscode-list-activeSelectionBackground)',
    color: 'var(--vscode-list-activeSelectionForeground)',
  },
  askUserMark: {
    flexShrink: 0,
    width: '16px',
    textAlign: 'center' as const,
  },
  askUserFreeInput: {
    flex: 1,
    background: 'var(--vscode-input-background)',
    color: 'var(--vscode-input-foreground)',
    border: '1px solid var(--vscode-input-border)',
    borderRadius: '2px',
    padding: '4px 6px',
    fontFamily: 'inherit',
    fontSize: 'inherit',
    resize: 'none',
  },
  askUserFreeTextFrozen: {
    flex: 1,
    fontStyle: 'italic',
    whiteSpace: 'pre-wrap' as const,
  },
  askUserConfirmBtn: {
    background: 'var(--vscode-button-background)',
    color: 'var(--vscode-button-foreground)',
    border: 'none',
    borderRadius: '2px',
    padding: '8px 16px',
    cursor: 'pointer',
    fontWeight: 'bold',
    width: '100%',
  },
  askUserConfirmBtnDisabled: {
    opacity: 0.55,
    cursor: 'default',
  },
  askUserAnsweredNote: {
    fontSize: '11px',
    color: 'var(--vscode-descriptionForeground)',
    fontStyle: 'italic',
  },
  // Prompt composer — three columns: the fixed-width Session button column
  // (sessionCol), the responsive centre (composerCenter: textarea +
  // attachment row, capped at 800px), and the fixed button grid
  // (composerRight). `flex-end` keeps the two fixed columns pinned to the
  // bottom of the WebView while only the textarea in the middle grows upward.
  // Read-only stand-in for composerRow in a session started by `agent.run`
  // (the agent takes no input): one line of status, then 56px × 32px Stop and
  // Delete buttons. Deliberately not given composerRow's 800px cap and
  // centring (user's choice).
  // A benchmark session's view (BenchmarkPanel), in place of the chat feed.
  benchmark: {
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '10px',
    padding: '4px 4px 8px',
  },
  benchmarkHeader: {
    fontSize: '12px',
    color: 'var(--vscode-descriptionForeground)',
    display: 'flex',
    flexWrap: 'wrap' as const,
    gap: '4px 14px',
  },
  benchmarkHeaderValue: {
    color: 'var(--vscode-foreground)',
    fontFamily: 'var(--vscode-editor-font-family, monospace)',
  },
  benchmarkStatus: {
    fontSize: '13px',
    fontWeight: 600,
  },
  benchmarkLinks: {
    display: 'flex',
    gap: '14px',
    fontSize: '12px',
  },
  benchmarkLink: {
    color: 'var(--vscode-textLink-foreground)',
    cursor: 'pointer',
    background: 'none',
    border: 'none',
    padding: 0,
    font: 'inherit',
  },
  benchmarkDetail: {
    fontFamily: 'var(--vscode-editor-font-family, monospace)',
    fontSize: '11px',
    whiteSpace: 'pre-wrap' as const,
    margin: 0,
    padding: '6px 8px',
    borderRadius: '4px',
    background: 'var(--vscode-textCodeBlock-background, rgba(128,128,128,0.12))',
    color: 'var(--vscode-errorForeground)',
  },
  // A step's name above its activity inside a trial's block (BenchmarkPanel).
  // A benchmark trial's name above its steps' prompts and activity blocks.
  benchmarkTrialTitle: {
    fontSize: '14px',
    fontWeight: 700,
    margin: '16px 0 4px',
    padding: '4px 0',
  },
  benchmarkStepDivider: {
    fontSize: '12px',
    fontWeight: 600,
    color: 'var(--vscode-descriptionForeground)',
    borderBottom: '1px solid var(--vscode-panel-border)',
    margin: '10px 0 6px',
    padding: '2px 0',
  },
  benchmarkNumberCell: {
    verticalAlign: 'top' as const,
    padding: '3px 8px 3px 0',
    borderBottom: '1px solid var(--vscode-panel-border)',
    textAlign: 'right' as const,
    whiteSpace: 'nowrap' as const,
  },
  lockedRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    paddingTop: '6px',
    flexShrink: 0,
  },
  lockedText: {
    flex: '1 1 auto',
    minWidth: 0,
    color: 'var(--vscode-descriptionForeground)',
    fontSize: '12px',
  },
  lockedBtn: {
    width: '56px',
    height: '32px',
  },
  composerRow: {
    display: 'flex',
    alignItems: 'flex-end',
    // Centres the [left | prompt | right] group once the prompt reaches its
    // 800px cap (composerCenter); below that the group fills the row, so the
    // two clusters sit at the panel's edges. Either way each cluster stays
    // exactly this 32px gap away from the prompt.
    justifyContent: 'center' as const,
    gap: '32px',
    paddingTop: '6px',
    // Never squeezed by the transcript above it, however long that grows.
    flexShrink: 0,
  },
  // Centre column. `alignSelf: stretch` makes it match the row's height —
  // which at rest is the 112px both fixed columns now share — so the textarea
  // inside fills that height instead of leaving a gap above itself. (That is
  // 42px shorter than when a five-toggle stack set the row height; the extra
  // room went to the transcript, by explicit choice. Don't reintroduce a
  // minHeight to "restore" the old prompt box.)
  composerCenter: {
    flex: '1 1 auto',
    // The only column that absorbs width changes, in both directions: the two
    // fixed columns never shrink, so this one must be free to (`minWidth: 0`,
    // overriding the textarea's content-based minimum).
    minWidth: 0,
    // Past this the extra width goes to composerRow's centring, not the prompt.
    maxWidth: '800px',
    alignSelf: 'stretch',
    display: 'flex',
    flexDirection: 'column' as const,
  },
  // Right column: a 2×3 grid filling COMPOSER_SIDE_WIDTH, the same width as
  // `sessionCol`, so the two clusters mirror each other across the prompt.
  // Each button is explicitly placed (gridColumn/gridRow on its own style)
  // rather than flowed.
  //
  // Column 1 is the send button, spanning every row that reconnect does not
  // need; column 2 stacks attach / stop / delete. Reconnect, the one
  // conditional button, shares column 1 with send — taking its bottom row and
  // shortening send from a 3-row span to a 2-row one while the session's
  // workspace is closed — so the grid's footprint is identical either way.
  //
  // Its 3 × 32 + 2 × 8 = 112px height is the whole composer's at-rest height,
  // and `sessionCol` mirrors it (COMPOSER_GRID_HEIGHT) so each left-hand button
  // lands on a grid row.
  //
  // The cells are (150 − 12) / 2 = 69px wide. They were 56px while the grid
  // was narrower than the left column; widening them to match the left
  // buttons was once rejected as oversized (at 90px cells), and the user
  // chose it at this narrower width.
  composerRight: {
    flex: `0 0 ${COMPOSER_SIDE_WIDTH}`,
    display: 'grid',
    gridTemplateColumns: 'repeat(2, 1fr)',
    gridTemplateRows: 'repeat(3, 32px)',
    // row gap, column gap
    gap: '8px 12px',
  },
  input: {
    width: '100%',
    background: 'var(--vscode-input-background)',
    color: 'var(--vscode-input-foreground)',
    // Grey when disabled/not-yet-connected (unchanged); overridden to the gold
    // accent below (inputActive) while the box is actually usable, so it reads
    // as the same "yellow rectangle" as the sent-prompt bubble (userPrompt).
    border: '1px solid var(--vscode-input-border)',
    borderRadius: '6px',
    padding: '12px 20px',
    fontFamily: 'inherit',
    fontSize: 'inherit',
    resize: 'none',
    // `flex: 1` lets it fill the centre column at rest (the column is as tall
    // as the toggle stack beside it); the inline height App.tsx's handleInput
    // sets from scrollHeight is the flex basis, so typing past that fill
    // height is what actually grows the composer.
    flex: '1 1 auto',
    minHeight: '56px',
    maxHeight: '250px',
    overflowY: 'auto',
    boxSizing: 'border-box',
  },
  // Merged onto `input` only while it's enabled — matches userPrompt's gold
  // border exactly. Left out of `input` itself so the disabled state keeps
  // its plain grey vscode-input-border, unchanged.
  inputActive: {
    border: '1px solid #c8a400',
  },
  sendBtn: {
    background: 'transparent',
    color: '#2ea043',
    border: '1px solid #2ea043',
    borderRadius: '2px',
    cursor: 'pointer',
    fontSize: '16px',
  },
  // Wraps a footer button's glyph so it (not the button itself) can be nudged
  // on press, giving the four bottom-bar buttons tactile click feedback.
  footerBtnSymbol: {
    display: 'inline-block',
    transform: 'translate(0, 0)',
    transition: 'transform 0.05s ease-out',
  },
  footerBtnSymbolPressed: {
    display: 'inline-block',
    transform: 'translate(1px, 2px)',
    transition: 'transform 0.05s ease-out',
  },

  // DiffPanel (DiffPanel.tsx) — the side-by-side diff overlay. `bottom` is set
  // per render (it stops above a pending decision box); zIndex sits under the
  // review gate's modals (modalOverlay, 2000) so they still open on top.
  diffPanel: {
    position: 'fixed' as const,
    top: 0,
    left: 0,
    right: 0,
    zIndex: 1000,
    display: 'flex',
    flexDirection: 'column' as const,
    background: 'var(--vscode-editor-background)',
    color: 'var(--vscode-editor-foreground)',
    borderBottom: '1px solid var(--vscode-panel-border)',
    fontFamily: 'var(--vscode-editor-font-family, monospace)',
    fontSize: 'var(--vscode-editor-font-size, 13px)',
  },
  diffPanelHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    padding: '6px 8px 6px 12px',
    borderBottom: '1px solid var(--vscode-panel-border)',
    background: 'var(--vscode-sideBar-background, var(--vscode-editor-background))',
    flexShrink: 0,
  },
  diffPanelTitle: {
    fontWeight: 'bold' as const,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap' as const,
    minWidth: 0,
  },
  diffPanelStats: {
    fontSize: '12px',
    whiteSpace: 'nowrap' as const,
    color: 'var(--vscode-descriptionForeground)',
  },
  diffPanelStatRemoved: { color: 'var(--vscode-gitDecoration-deletedResourceForeground, #f85149)' },
  diffPanelStatAdded: { color: 'var(--vscode-gitDecoration-addedResourceForeground, #2ea043)' },
  diffPanelClose: {
    marginLeft: 'auto',
    background: 'transparent',
    border: 'none',
    color: 'var(--vscode-icon-foreground, var(--vscode-editor-foreground))',
    cursor: 'pointer',
    fontSize: '16px',
    lineHeight: 1,
    padding: '2px 6px',
    borderRadius: '3px',
    flexShrink: 0,
  },
  diffPanelNote: {
    padding: '6px 12px',
    fontSize: '12px',
    color: 'var(--vscode-descriptionForeground)',
    borderBottom: '1px solid var(--vscode-panel-border)',
    flexShrink: 0,
  },
  diffPanelBody: {
    flex: 1,
    overflow: 'auto',
    minHeight: 0,
  },
  diffPanelGrid: {
    display: 'grid',
    alignItems: 'stretch',
    lineHeight: '1.45',
  },
  diffPanelLineNo: {
    padding: '0 6px 0 8px',
    textAlign: 'right' as const,
    color: 'var(--vscode-editorLineNumber-foreground)',
    userSelect: 'none' as const,
    whiteSpace: 'nowrap' as const,
  },
  diffPanelCode: {
    padding: '0 8px 0 4px',
    whiteSpace: 'pre-wrap' as const,
    overflowWrap: 'anywhere' as const,
    minWidth: 0,
  },
  // Left code cell — a faint divider between the two halves.
  diffPanelCodeLeft: {
    borderRight: '1px solid var(--vscode-panel-border)',
  },
  diffPanelRemovedLine: { background: 'var(--vscode-diffEditor-removedLineBackground, rgba(255, 0, 0, 0.2))' },
  diffPanelAddedLine: { background: 'var(--vscode-diffEditor-insertedLineBackground, rgba(155, 185, 85, 0.2))' },
  diffPanelRemovedText: { background: 'var(--vscode-diffEditor-removedTextBackground, rgba(255, 0, 0, 0.4))' },
  diffPanelAddedText: { background: 'var(--vscode-diffEditor-insertedTextBackground, rgba(156, 204, 44, 0.4))' },
  diffPanelFiller: {
    background: 'var(--vscode-diffEditor-diagonalFill, rgba(128, 128, 128, 0.08))',
    opacity: 0.35,
  },
  diffPanelGap: {
    gridColumn: '1 / -1',
    padding: '2px 12px',
    cursor: 'pointer',
    userSelect: 'none' as const,
    fontSize: '12px',
    color: 'var(--vscode-textLink-foreground)',
    background: 'var(--vscode-editorGutter-background, rgba(128, 128, 128, 0.08))',
    borderTop: '1px solid var(--vscode-panel-border)',
    borderBottom: '1px solid var(--vscode-panel-border)',
  },
};
