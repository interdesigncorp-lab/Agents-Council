# Agents Council

Audit-first macOS desktop app for reviewing Antigravity output with a multi-agent LLM council.

## Run

```bash
npm install
npm run dev
```

Production-style local build:

```bash
npm run build
npm start
```

## Current Implementation

- Electron desktop shell with macOS tray menu.
- React three-panel audit UI:
  - Antigravity output and diff,
  - Agents Council debate transcript,
  - per-agent status markers and bridge settings.
- Local JSON persistence under `data/`.
- Audit artifacts under `docs/sessions/{slug}/`.
- LLM provider layer:
  - local deterministic mock reviewers by default,
  - OpenAI-compatible API adapter,
  - Anthropic API adapter.
- Antigravity bridge:
  - manual clipboard handoff,
  - file-drop outbox,
  - optional CLI chat handoff when autonomous outbound is enabled,
  - Direct Chat over local Chrome DevTools Protocol (CDP) when Antigravity is launched with remote debugging.

## Environment Variables

OpenAI-compatible provider:

```bash
export OPENAI_API_KEY=...
```

Anthropic provider:

```bash
export ANTHROPIC_API_KEY=...
```

The app defaults to mock reviewers so it can run without API keys.

You can also set API keys inside the app in the Settings panel. Those values are stored locally in `data/config.json`, which is ignored by git.

## Double-Click Start

In Finder, double-click:

```text
Start Agents Council.command
```

The command file installs dependencies if needed, then starts the Agents Council desktop app. The old `Start Council.command` launcher is kept as a compatibility shortcut.

Debug mode with DevTools:

```bash
COUNCIL_DEBUG=1 npm run dev
```

## Direct Antigravity Chat

Agents Council can read and send text to the live Antigravity chat UI through a local CDP port.

1. Double-click:

```text
Start Antigravity Debug.command
```

2. Open Agents Council Settings.
3. Enable `Direct Chat (CDP)`.
4. Keep host `127.0.0.1`, port `9000`, and target hint `antigravity`.
5. Set outbound mode to `Direct Chat (CDP)` if directives should be sent straight into Antigravity chat.

The CDP port should stay local only. Do not expose it to the network.

## Audit Flow

1. Start Antigravity with `Start Antigravity Debug.command`.
2. In Agents Council, start a Live Audit from the active Antigravity chat.
3. Run an Agents Council round.
3. Member agents emit one of:
   - `🔴 CONCERN`
   - `🟡 QUESTION`
   - `🟢 NO CONCERN`
4. The PM synthesizes the round.
5. If blockers remain, Agents Council writes `docs/sessions/{slug}/directive.md`.
6. If every agent is green after at least two rounds, the PM emits the final `.` marker and Agents Council writes `docs/sessions/{slug}/APPROVED.md`.

File/folder based audit is still available as a fallback from the left rail.

## Key Docs

- `docs/councilspec.md`
- `docs/integration/antigravity-bridge.md`
- `docs/integration/phase0-validation.md`
- `docs/prompts/audit-council-prompts.md`
