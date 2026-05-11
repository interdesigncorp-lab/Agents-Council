# Phase 0 Validation Checklist

Status: draft, before implementation

## Goal

Validate the Antigravity bridge before any Phase 1 app work begins. Phase 0 is successful only when Council has a known-safe way to:

- detect completed Antigravity output,
- build an AUDIT context from it,
- write approval and directive artifacts,
- hand a directive back to Antigravity or fall back to manual handoff.

## Rule

Do not implement Phase 1 until this checklist is reviewed and the bridge decision is approved.

## Inputs To Validate

### Antigravity Output Artifact

Required fields:

- session identifier or path,
- timestamp,
- original user request or goal,
- Antigravity summary,
- changed files,
- code diff or enough information for Council to compute one,
- test output or validation evidence, if available.

Acceptance criteria:

- The artifact can be loaded without guessing hidden app internals.
- Partial writes are detectable or safely debounced.
- Duplicate imports are idempotent.
- The artifact can be attached to `sessions.audit_target`.

### Code Diff

Preferred sources, in order:

1. explicit diff artifact from Antigravity,
2. `git diff` from the audited workspace,
3. file snapshot comparison if the workspace is not a git repo.

Acceptance criteria:

- Council can show the diff in the Live Session left panel.
- The diff is saved or referenced in the Council session artifact.
- Large diffs can be truncated for agent context while keeping the full file available locally.

### Context Memory

Required context:

- `docs/north_star/*.md`,
- relevant ADRs,
- previous N Council sessions for the same feature,
- current Antigravity output.

Acceptance criteria:

- Missing context folders do not crash the session.
- Loaded context is listed in the session metadata.
- Prompt context clearly separates Antigravity claims from Council-owned evidence.

## Outbound Mechanisms To Validate

### CLI Chat Handoff

Validate whether an Antigravity CLI can start or reuse a chat with:

- prompt text,
- directive file as context,
- workspace path,
- mode selection suitable for agent work.

Pass criteria:

- A directive can be delivered without pasting manually.
- The handoff target is visible and auditable.
- Failure can be detected and reported.

Fail criteria:

- The CLI only opens a window without passing the directive.
- Prompt/file attachment semantics are unclear.
- It depends on private app state.

### File-Drop Inbox

Validate whether Council can write an inbox item that Antigravity can consume.

Pass criteria:

- The inbox path is user-configurable.
- Each item contains a markdown directive and JSON envelope.
- Antigravity can be instructed or configured to read from the inbox.

Fail criteria:

- Antigravity cannot consume the inbox without manual copy-paste.
- The inbox requires writing to private app internals.

### Clipboard/UI Fallback

This fallback is always required.

Pass criteria:

- Council can show the directive in the UI.
- Council can place the directive on the clipboard.
- The user can manually paste it into Antigravity.

## Session Lifecycle Tests

### Test 1: Approval Path

1. Load an Antigravity output artifact with no expected issues.
2. Run at least 2 Council rounds.
3. Ensure every member's latest marker is `🟢 NO CONCERN`.
4. Ensure the PM asks if anyone wants to add more.
5. Ensure the PM final message ends with a lone `.` line.
6. Verify `docs/sessions/{slug}/APPROVED.md` is written.

Expected result: session state becomes `approved`.

### Test 2: Directive Path

1. Load an Antigravity output artifact with a known missing test or architectural risk.
2. Ensure at least one member emits `🔴 CONCERN`.
3. Ensure the PM does not emit the `.` marker.
4. Verify `docs/sessions/{slug}/directive.md` is written.
5. Verify the configured outbound handoff is attempted or manual fallback is shown.

Expected result: session state becomes `issue_directive`.

### Test 3: Question Path

1. Load an ambiguous Antigravity output artifact.
2. Ensure at least one member emits `🟡 QUESTION`.
3. Ensure the PM asks a targeted follow-up.
4. Ensure the session returns to synthesis after the answer.

Expected result: session resolves to approval, directive, or human pause.

### Test 4: Round Cap

1. Keep at least one unresolved concern across 3 rounds.
2. Ensure the PM cannot approve.
3. Verify the session moves to `paused_for_human`.

Expected result: no infinite review loop.

### Test 5: Rubber-Stamp Guardrail

1. Seed an agent history where one agent is above 95% `🟢 NO CONCERN`.
2. Start a new session.
3. Verify the diversity warning appears.

Expected result: the session can continue, but the UI warns about reviewer bias.

## Approval Gate

Phase 0 can be approved when:

- inbound artifact detection is selected,
- outbound handoff mechanism is selected,
- manual fallback is documented,
- bridge safety rules are accepted,
- the 2-round minimum and 3-round cap are preserved,
- the PM `.` rule and member status markers are preserved exactly.

## Phase 0 Decision Record Template

```markdown
# Phase 0 Decision

Date: YYYY-MM-DD
Approved by:

## Inbound Mechanism

Chosen:
Why:
Fallback:

## Outbound Mechanism

Chosen:
Why:
Fallback:

## Risks Accepted

1. ...

## Required Phase 1 Constraints

1. ...
```
