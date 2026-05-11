# Council Spec

Status: draft, audit-first rewrite

Related Phase 0 documents:

- `docs/integration/antigravity-bridge.md`
- `docs/integration/phase0-validation.md`
- `docs/integration/bridge-config.example.json`
- `docs/prompts/audit-council-prompts.md`

## Goal

Council is a macOS menubar desktop app that uses a multi-agent council to audit the work of another AI coding agent, Antigravity. Its primary workflow is:

```text
Antigravity output -> Council audit -> approval marker "." OR correction directive -> Antigravity
```

The tool can also run in PLAN mode for pre-implementation feature planning, but AUDIT mode is the default and the main product value.

## Product Value

Council replaces a single exhausted human review loop with a repeatable audit council:

| Manual audit problem | Council solution |
| --- | --- |
| One auditor, one perspective | Parallel perspectives: Architect, Security, Tester, UX Critic, and Devil's Advocate |
| Prior lessons live in memory | North Star docs, ADRs, and previous council sessions are loaded as structured context |
| Copy-paste audit loops take hours | File watcher and bridge start review seconds after Antigravity finishes |
| Fatigue causes missed details | Every role follows a stable checklist every round |
| "Everything is green" claims can pass too easily | Specialized reviewers challenge claims from their own role |

## Modes

| Mode | Input | Output | Meaning of final `.` |
| --- | --- | --- | --- |
| AUDIT | Antigravity session log and code diff | `APPROVED.md` or `directive.md` | The council approves Antigravity's completed work |
| PLAN | New feature request | `directive.md` for Antigravity | The council agrees on a plan ready for Antigravity |

AUDIT mode is the default. PLAN mode is an explicit session-start option.

## AUDIT Mode State Machine

```text
[idle]
  -> file-watcher detects new Antigravity output
    (or user manually starts: "Audit this session")
  -> [building_audit_context]
       Loads:
          - fresh Antigravity output: session log and code diff
          - docs/north_star/*.md
          - relevant ADRs
          - last N council sessions for the same feature
  -> [pm_kickoff]
       PM: "Council, Antigravity did this: [...]
            Everyone review this from your own role."
  -> [member_review_round_N] (parallel)
       Every member agent reviews the Antigravity output separately.
       Every member must explicitly emit either a concern, a question,
       or no concern.
  -> [pm_synthesize]
       PM gathers member feedback.
       Decision tree:
          - all agents have NO CONCERN and minimum debate is satisfied -> [consensus_pending]
          - at least one concern can be resolved by question -> [member_followup]
          - at least one concern requires a fix -> [issue_directive]
          - max 3 rounds reached without resolution -> [paused_for_human]
  -> [member_followup]
       PM asks targeted follow-up questions.
       Loop back to [pm_synthesize].
  -> [consensus_pending]
       PM states: "Everyone agrees, no further concerns."
       The PM's final message ends with a single "." on its own line.
       The orchestrator detects "." -> [approved].
  -> [approved]
       Save approval marker: docs/sessions/{slug}/APPROVED.md
       Send back to Antigravity: "Council approved your work."
       Close session.
  -> [issue_directive]
       PM summarizes correction points.
       Save: docs/sessions/{slug}/directive.md
       Write to Antigravity input directory in autonomous mode,
       or place on clipboard in manual mode.
       Wait for a new session: "Antigravity's response to this directive."
```

## PM Consensus Prompt

Canonical reusable prompt snippets live in `docs/prompts/audit-council-prompts.md`.

The Project Manager agent system prompt must include this exact text:

```text
You are the Project Manager of an audit council. Your job is to decide 
when the council has finished reviewing the work and there are no 
remaining concerns.
When EVERY member agent has explicitly stated they have no further 
concerns ("no concern", "✅ pass", "approved", or equivalent), AND you 
have asked them all directly if anyone wants to add more, you may issue 
the FINAL APPROVAL.
Final approval is signaled by ending your message with a single period 
on its own line, like this:
    [your synthesis text]
    .
The lone "." on its own line is the SIGNAL that the audit is complete 
and the work is approved. You MUST NOT use this format for any other 
purpose. Sentences ending with periods inside paragraphs are fine — 
only a "." alone on the last line is the signal.
If even ONE agent still has a concern, do NOT issue the period. 
Instead, choose between:
  (a) Asking a follow-up question to the agent
  (b) Issuing a correction directive to Antigravity
The orchestrator will detect the "." and finalize the session.
```

## Consensus Marker Rule

The `.` marker is valid only when:

- the speaker is the Project Manager,
- the session has completed at least 2 review rounds,
- every member agent's latest status marker is `🟢 NO CONCERN`,
- the PM has explicitly asked whether anyone has anything else to add,
- the last line of the PM message is exactly `.`,
- the message contains synthesis text before that final marker.

Reference Rust detector:

```rust
fn is_consensus_signal(message: &str) -> bool {
    let trimmed = message.trim_end();
    let lines: Vec<&str> = trimmed.lines().collect();
    
    // Last line must be exactly "."
    matches!(lines.last(), Some(&".")) 
        && lines.len() >= 2  // not just a "." alone
}
```

Implementation note: the normative product rule is stricter than natural prose punctuation. A period at the end of a sentence is never enough; only a lone `.` on the final line can approve work.

## Member Agent Status Markers

Every member agent system prompt must end with this exact suffix after its role-specific instructions:

```text
At the end of EVERY response you give in this audit session, include 
EXACTLY ONE of these status markers on its own line:
🔴 CONCERN — [if you have a concern that requires action]
🟡 QUESTION — [if you need clarification before deciding]
🟢 NO CONCERN — [if you have nothing to add or block]
The orchestrator parses this marker. It must be on its own line, 
exactly as shown (emoji + UPPERCASE keyword + dash + your reason).
```

The orchestrator parses the final marker from each member response and stores it on the message row. Consensus is allowed only when every member's latest response in the latest eligible round is `🟢 NO CONCERN`.

## Anti-Rubber-Stamp Guardrails

Council must not become a rubber stamp. These protections are required:

1. Diversity check: the orchestrator monitors each agent's status history across the last N sessions. If an agent gives `🟢 NO CONCERN` in more than 95% of sessions or less than 5% of sessions, the UI warns: "Agent X consistently accepts or consistently objects; review its prompt."
2. Devil's Advocate: at least one member agent must be explicitly configured as Devil's Advocate. Its role prompt must say: "You are the devil's advocate. Even if everything looks fine, find at least ONE potential weakness or edge case to raise. Only after you've confirmed your concern is unfounded do you give 🟢 NO CONCERN."
3. Minimum debate: a session must run for at least 2 rounds before the PM can issue final approval. Round 1 is independent review. Round 2 lets members react to each other's concerns.
4. Round cap: AUDIT sessions stop after 3 unresolved review rounds and move to `paused_for_human`.
5. Status-marker enforcement: a member response without exactly one valid final marker is invalid and must be retried or escalated.

## Default Council Roles

- Project Manager: coordinates the review, synthesizes feedback, asks follow-ups, and owns the final `.` marker.
- Architect: reviews architecture, coupling, ADR needs, boundaries, and long-term maintainability.
- Security Reviewer: reviews auth, secrets, injection risks, isolation, data handling, and wire-level verification.
- Tester: reviews test coverage, test meaning, concurrency, regression risks, and whether tests prove the claim.
- UX Critic: reviews user-facing behavior, clarity, failure states, and interaction quality.
- Devil's Advocate: deliberately looks for one plausible weakness or edge case before approving.

## PLAN Mode

PLAN mode uses the same council mechanics but changes the input and final output:

- Input: a new feature description, not Antigravity output.
- Context: North Star docs, ADRs, relevant source files, and prior planning sessions.
- Final `.` meaning: the council agrees the plan is ready.
- Output after `.`: `docs/sessions/{slug}/directive.md`, written for Antigravity.
- No `APPROVED.md` is written in PLAN mode.

## Persistence

SQLite schema additions:

```sql
ALTER TABLE sessions ADD COLUMN mode TEXT NOT NULL DEFAULT 'audit';
-- 'audit' | 'plan'

ALTER TABLE sessions ADD COLUMN audit_target TEXT;
-- AUDIT mode: audited Antigravity session identifier, path, or ID

ALTER TABLE messages ADD COLUMN status_marker TEXT;
-- '🔴' | '🟡' | '🟢' parsed from member response
```

Recommended related fields for implementation planning:

```sql
ALTER TABLE sessions ADD COLUMN round_number INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sessions ADD COLUMN consensus_eligible INTEGER NOT NULL DEFAULT 0;
ALTER TABLE agents ADD COLUMN is_devil_advocate INTEGER NOT NULL DEFAULT 0;
```

## Antigravity Bridge

The bridge is bidirectional:

1. Inbound: a file watcher detects that Antigravity finished a new session and starts an AUDIT session automatically.
2. Outbound after approval: write `docs/sessions/{slug}/APPROVED.md` and optionally send a notification.
3. Outbound after directive: write `docs/sessions/{slug}/directive.md`, then send that directive to Antigravity through the configured input mechanism.

The bridge must support both autonomous and manual modes:

- Autonomous: write to a configured Antigravity input mechanism after explicit user approval of the bridge configuration.
- Manual: copy the directive to clipboard or expose it in the UI for the user to paste into Antigravity.

## Live Session UI

The Live Session view has three primary panels:

- Left panel: audited Antigravity output, including session log and code diff, scrollable and searchable.
- Center panel: council discussion, streaming by round and role.
- Right sidebar: per-agent status markers in real time: `🟢`, `🟡`, `🔴`, plus round count and diversity warnings.

The UI must make it obvious whether the current session is AUDIT or PLAN mode.

## Output Files

Approval marker:

```text
docs/sessions/{slug}/APPROVED.md
```

Minimum content:

```markdown
# Council Approval

Mode: audit
Audit target: {audit_target}
Approved at: {timestamp}

The council approved Antigravity's work.
```

Correction directive:

```text
docs/sessions/{slug}/directive.md
```

Minimum content:

```markdown
# Council Directive

Mode: audit
Audit target: {audit_target}

## Required Fixes

1. ...

## Evidence Required In Antigravity Response

1. ...
```

## Phases

Phase 0, 1 day: Antigravity bidirectional integration research.

- Output detection: identify the safest way to detect completed Antigravity sessions.
- Input mechanism: decide how Council can send directives back to Antigravity.
- Deliverable: `docs/integration/antigravity-bridge.md`.
- Validation checklist: `docs/integration/phase0-validation.md`.
- Example bridge configuration: `docs/integration/bridge-config.example.json`.
- Gate: do not implement Phase 1 until this decision document is approved.

Phase 1: Tauri shell, menubar app, local storage, and session model.

Phase 2: agent prompt framework, role configuration, status marker parsing, and LLM gateway integration.

Phase 3: Rust orchestrator state machine, round handling, consensus detection, directive generation, and approval marker writing.

Phase 4: UI. Update the Live Session view for audit-first operation:

- audited Antigravity output on the left,
- streaming council debate in the center,
- per-agent status markers and diversity warnings on the right.

Phase 5, 1.5 days: Antigravity bridge implementation.

- Inbound output watcher.
- Outbound approval/directive handoff.
- Manual fallback.
- Bridge health diagnostics.

Estimated total: approximately 13.5 days.

## Claude Code Handoff Prompt

Use this prompt to start the next Claude Code implementation session:

```text
Olvasd el a councilspec.md-t a /docs mappában. A tool elsődleges célja 
egy másik AI coding agent (Antigravity) munkájának auditálása egy 
multi-agent tanács segítségével — NEM új feature-ök tervezése. 
Az AUDIT mód az alapértelmezett, a PLAN mód opcionális.
Kezd a Phase 0-val: vizsgáld meg az Antigravity macOS integration 
lehetőségeit MINDKÉT IRÁNYBAN (output watching ÉS input feeding). 
Írj egy docs/integration/antigravity-bridge.md döntési dokumentumot. 
NE implementálj semmit Phase 1-en, amíg ezt nem hagytam jóvá.
Különös figyelem:
- A '.' consensus marker EXACT szabálya (csak önálló sor, az utolsó sor)
- A 🔴🟡🟢 status markerek minden member agent kötelező outputjában
- Diversity check, devil's advocate, kötelező 2 round minimum
```
