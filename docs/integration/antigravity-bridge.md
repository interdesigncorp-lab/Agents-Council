# Antigravity Bridge Decision Document

Status: Phase 0 draft, pending approval

Related files:

- `docs/integration/phase0-validation.md`
- `docs/integration/bridge-config.example.json`
- `docs/prompts/audit-council-prompts.md`

## Purpose

This document defines the Phase 0 decision for connecting Council to Antigravity in both directions:

- inbound: detect completed Antigravity work and start an AUDIT session,
- outbound: send Council approval or correction directives back toward Antigravity.

No Phase 1 implementation should begin until this document is reviewed and approved.

## Requirements From Council Spec

- AUDIT mode is the default workflow.
- Council must ingest Antigravity session output: session log plus code diff.
- Council must write one of two final artifacts:
  - `docs/sessions/{slug}/APPROVED.md`
  - `docs/sessions/{slug}/directive.md`
- The bridge must support a safe manual fallback.
- Autonomous outbound handoff must be configurable and explicit.

## Decision Summary

Use a configurable bridge with two independent adapters:

1. `AntigravityOutputWatcher` for inbound session detection.
2. `AntigravityInputSink` for outbound directives and approval notices.

Phase 0 should validate adapters in this order:

1. CLI chat handoff, if Antigravity exposes a stable command for starting or reusing an agent chat with prompt and file context.
2. File-drop inbox, if a user-configured directory can be watched by Antigravity or its project conventions.
3. Manual clipboard/UI handoff, always available as the baseline fallback.
4. URL scheme handoff, only if it can be proven stable and can carry or reference directive content safely.

Council must not write directly into private Antigravity application state unless the user explicitly configures that path and Phase 0 proves it is stable.

Default first implementation recommendation:

- inbound: user-configured file watcher,
- outbound: manual clipboard/UI fallback first,
- optional autonomous outbound: CLI chat handoff only after Phase 0 validation,
- persistent source of truth: Council-owned files under `docs/sessions/{slug}/`.

## Inbound: Output Watching

### Preferred Shape

The user configures an Antigravity output root. Council watches that root for completed session artifacts.

Example conceptual config:

```json
{
  "mode": "audit",
  "antigravityOutputRoots": [
    "/path/to/antigravity/output"
  ],
  "quietPeriodMs": 2000,
  "includeGitDiff": true
}
```

See `docs/integration/bridge-config.example.json` for the full draft configuration shape.

### Detection Algorithm

1. Watch configured output roots for new or modified files.
2. Debounce events until the target files are quiet for `quietPeriodMs`.
3. Identify the session slug from directory name, metadata, or timestamp.
4. Load session log and available artifacts.
5. Capture a code diff from the audited workspace if configured.
6. Create a Council session with:
   - `mode = 'audit'`
   - `audit_target = {path_or_external_id}`
7. Enter `building_audit_context`.

### Completion Signal

Preferred completion signal:

- explicit Antigravity "done" or final artifact marker, if available.

Fallback completion signal:

- file quiet period plus no active write handles observed by the watcher.

### Inbound Acceptance Criteria

- A new Antigravity output can be detected without polling the whole filesystem.
- A duplicate output does not create duplicate Council sessions.
- The watcher survives partial writes and waits until files are stable.
- The audit target path or ID is persisted on the Council session.

## Outbound: Input Feeding

### Output Types

Council produces two outbound messages.

Approval:

```markdown
# Council Approval

Mode: audit
Audit target: {audit_target}
Approved at: {timestamp}

Council approved your work.
```

Correction directive:

```markdown
# Council Directive

Mode: audit
Audit target: {audit_target}

## Required Fixes

1. ...

## Evidence Required In Antigravity Response

1. ...
```

### Candidate Input Mechanisms

#### Option A: CLI Chat Handoff

Council invokes a stable Antigravity CLI command with:

- the directive prompt,
- `directive.md` as attached context,
- the audited workspace path,
- a reuse-window or new-window choice.

Pros:

- Most direct autonomous path.
- Keeps Antigravity as the actor.
- Easy to log and retry.

Cons:

- Requires stable CLI semantics.
- May open UI instead of running headlessly.
- Needs validation for prompt length and file context.

Phase 0 decision: preferred if validated.

#### Option B: File-Drop Inbox

Council writes a directive envelope into a configured directory that Antigravity or the user treats as an inbox.

Pros:

- Simple and auditable.
- Does not depend on UI automation.
- Works well with manual or semi-automatic workflows.

Cons:

- Requires Antigravity to watch or manually consume the inbox.
- May need an additional convention or skill inside Antigravity.

Phase 0 decision: preferred fallback for semi-autonomous workflows.

#### Option C: Clipboard/UI Handoff

Council copies the directive to the clipboard and shows it in the UI.

Pros:

- Safe baseline.
- No private app-state writes.
- Works even when automation is not validated.

Cons:

- Manual.
- Does not fully close the automation loop.

Phase 0 decision: required fallback.

#### Option D: URL Scheme

Council opens an Antigravity URL with a prompt or file reference.

Pros:

- Native macOS-style handoff if supported.

Cons:

- URL size limits.
- Escaping and privacy risks.
- Needs proof that the scheme accepts chat payloads, not only app launch/open behavior.

Phase 0 decision: optional only after validation.

## Bridge Data Contract

Each handoff should use a small envelope around the actual directive:

```json
{
  "schema": "council.antigravity_handoff.v1",
  "mode": "audit",
  "sessionSlug": "{slug}",
  "auditTarget": "{path_or_external_id}",
  "kind": "approval_or_directive",
  "artifactPath": "docs/sessions/{slug}/directive.md",
  "createdAt": "{iso_timestamp}"
}
```

The directive markdown remains the human-readable source of truth. The JSON envelope is for automation.

## Safety Rules

- Do not write into Antigravity private application state by default.
- Do not send directives autonomously until the user approves the bridge configuration.
- Always keep a copy under `docs/sessions/{slug}/`.
- If outbound handoff fails, preserve the directive and switch the session to manual handoff.
- Redact secrets from session logs before including them in Council prompts.
- Log bridge operations with timestamps and target paths.

## Open Questions For Phase 0 Validation

1. What exact directory or artifact format should represent completed Antigravity output?
2. Can Antigravity reliably include both session log and code diff in its output?
3. Is there a stable CLI path for starting an Antigravity chat with prompt plus file context?
4. Can a file-drop inbox trigger Antigravity automatically, or is it only a manual convention?
5. Does the Antigravity URL scheme support chat prompts or only app/file opening?
6. Should Council send approval notices back to Antigravity automatically, or only persist `APPROVED.md`?

## Recommended Phase 0 Result

Approve this bridge only if Phase 0 proves at least:

- one reliable inbound detection path,
- one reliable outbound directive path,
- a manual fallback,
- no dependency on fragile private state,
- reproducible local instructions for configuring the bridge.

If CLI chat handoff is stable, use it for outbound directives. If not, use file-drop plus clipboard fallback for the first implementation.

Use `docs/integration/phase0-validation.md` as the approval checklist.

## Non-Goals

- No Phase 1 Tauri implementation in this document.
- No agent orchestration implementation in this document.
- No direct modification of Antigravity internals.
- No assumption that Antigravity private storage paths are stable.
