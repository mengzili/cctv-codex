# Codex CCTV

**A security-monitor wall for running Codex agents.**

Codex CCTV turns local Codex terminal sessions into a live surveillance grid: every agent becomes a camera feed, noisy terminal output is compressed into readable operational signals, and the moments that need human attention surface as incidents.

It is built for people who run multiple Codex sessions at once and want to know, at a glance, which agent is reading, editing, testing, stuck, failing, or done.

## Why It Exists

Normal terminals are excellent for one active task and terrible for supervising many autonomous tasks. Once several agents are running, the important signal gets buried in scrollback.

Codex CCTV treats agent work like an operations room:

- Big state words instead of terminal flood: `READING`, `EDITING`, `RUNNING`, `ASKING`, `FAILED`, `DONE`.
- Camera tiles instead of chat panes.
- Word clouds for files, commands, tools, tests, and errors.
- Gauges for progress, token pressure, and activity.
- Incident expansion only when raw detail matters.
- One-key raw terminal access when you need full control.

## Highlights

- **Real terminal ownership**: the local Node host starts actual `codex -C <workspace>` PTY sessions.
- **React Native Windows UI**: a Windows-first desktop camera wall built with React Native and React Native Windows.
- **Signal-first monitoring**: raw PTY frames, terminal screen state, and summarized CCTV state are kept separate.
- **Codex JSONL enrichment**: session JSONL events enrich feeds with token counts, tool calls, completion, failures, and subagent activity.
- **Virtual subagent cameras**: Codex subagent events become child camera feeds linked to the parent session.
- **Overflow-aware grid**: beyond 16 feeds, failed, asking, and active feeds stay visible before idle feeds.
- **Raw mode on demand**: `Tab` toggles focused tiles into raw terminal mode; `Esc` returns to surveillance mode.
- **Focused incident detail**: failures, questions, approval/input requests, blocked states, and diagnostics expand into readable bulk text.

## Architecture

```text
React Native Windows app
        |
        | WebSocket protocol
        v
Local terminal host
        |
        +-- PTY: codex -C <workspace>
        +-- Terminal screen buffer
        +-- Signal engine
        +-- ~/.codex/sessions/**/*.jsonl watcher
```

### Workspace Layout

```text
apps/cctv-rn              React Native Windows CCTV wall
packages/terminal-host    Node WebSocket host and PTY session manager
packages/signal-engine    Status, keyword, gauge, and incident reducers
packages/protocol         Shared TypeScript protocol types
```

## Quick Start

### Prerequisites

- Windows 10/11
- Node.js 20+
- npm
- Codex CLI on `PATH`
- React Native Windows prerequisites for native launch:
  - Visual Studio 2022
  - required Windows SDK / C++ components
  - `vswhere`

React Native Windows can install most native prerequisites from an elevated PowerShell:

```powershell
.\node_modules\react-native-windows\scripts\rnw-dependencies.ps1
```

### Install

```powershell
npm install
```

### Start The Host

```powershell
npm run host
```

The host listens on:

```text
ws://127.0.0.1:1978
```

### Start Metro

```powershell
npm run app
```

Metro listens on:

```text
http://localhost:8081
```

### Launch Windows App

```powershell
npm run windows
```

If the native launch fails with a Visual Studio or `vswhere` message, install the React Native Windows prerequisites above, then rerun the command.

## Operator Workflow

1. Start the terminal host.
2. Launch the CCTV wall.
3. Press **START CODEX** to create a PTY-backed Codex camera feed for the configured workspace.
4. Watch session states, keywords, gauges, and incidents.
5. Press `Tab` on the focused feed for raw terminal mode.
6. Press `Esc` to return to surveillance mode.
7. Stop a feed from its tile when it is no longer needed.

## Protocol

The UI talks to the host over WebSocket.

UI to host:

- `session.create`
- `session.resize`
- `session.input`
- `session.stop`
- `feed.focus`

Host to UI:

- `hello`
- `session.created`
- `session.error`
- `terminal.frame`
- `feed.summary`
- `feed.removed`

## Verification

```powershell
npm run typecheck
npm test
npm run build
```

Bundle-check the Windows JavaScript entry without requiring Visual Studio:

```powershell
npm exec -w @cctv/cctv-rn -- react-native bundle --platform windows --dev true --entry-file index.js --bundle-output $env:TEMP\cctv-codex-windows.bundle --assets-dest $env:TEMP --reset-cache
```

## Current Status

Codex CCTV is a working Windows-first prototype with:

- a generated React Native Windows C++ app,
- a local PTY-backed Codex terminal host,
- signal extraction and incident detection,
- JSONL enrichment,
- virtual subagent feeds,
- responsive CCTV grid behavior,
- and automated tests across the protocol, host, signal engine, and UI reducers.

Native Windows launch requires the local machine to have the React Native Windows native build prerequisites installed.

## License

MIT
