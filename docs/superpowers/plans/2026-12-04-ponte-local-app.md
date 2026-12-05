# Ponte Local App — Implementation Plan

> **Atualização (v2.0.0):** a primeira versão saiu em Electron; depois a UI foi
> reescrita em **GTK4 + libadwaita** (widgets nativos, Python/PyGObject) e os
> ícones passaram a ser SF Symbols. O plano abaixo descreve a primeira
> tentativa (Electron); o código atual está em `app/ponte_local/`.

> **For agentic workers:** Execute task-by-task. Steps use checkbox (`- [ ]`)
> syntax for tracking. The user opted out of questions; build, verify, release.

**Goal:** A native desktop app (Electron) for Linux first and Windows next that
starts/stops the Ponte Local agent, switches its modes, handles the supervised
approval dialog, guides first-run relay setup, and auto-updates itself from
GitHub releases. Ship an AppImage.

**Architecture:** Electron main process owns the window, tray, updater and the
agent child process. The renderer is plain HTML/CSS/JS behind a narrow preload
API (contextIsolation on, nodeIntegration off). The agent is the existing
single-file `agente/agent.js`, copied into `~/ponte-agent/agent.js` and spawned
with `ELECTRON_RUN_AS_NODE=1`; the app writes the same `ponte.config.json` the
CLI uses. Modes map to `run`/`auto`/`godMode` in that config; changing a mode
restarts the child. `electron-builder` produces the AppImage; `electron-updater`
uses GitHub releases.

**Tech stack:** Electron, electron-builder, electron-updater, Node built-ins,
plain HTML/CSS/JS. No frontend framework, no bundler.

**Spec:** user requirements in this session (native window; Linux first,
Windows next; Connect/Disconnect; mode switch; supervised approval dialog;
self-update; guided relay setup as a wizard with the relay on a server).

## Global Constraints

- Do not change the agent's security model or the relay protocol.
- The app must reuse `~/ponte-agent/ponte.config.json` (tokens only in 0600 files).
- Closing the window hides to tray; Quit/Disconnect stops the child.
- Renderer never gets Node; all privileged work via IPC.
- Linux AppImage is the first deliverable; Windows NSIS is a later target.
- Keep the repo's agent/npm release flow intact; this is a separate `app/` package.
- No new runtime dependency in the agent. App dependencies live in `app/`.

## Review Focus

- Token handling: an empty/unchanged password field must not erase the saved token.
- Agent lifecycle: double-click Connect, quit during start, and stale child must not duplicate agents.
- Supervised mode: approval prompt split across stdout chunks must still show; timeout rejects.
- Config changes while connected: mode switch must restart exactly once; AI-side god_mode changes reflect in UI.
- Updater: dev mode must not crash; AppImage must install the downloaded update on quit.

---

### Task 1: Scaffold `app/` and build config

**Files:** `app/package.json`, `app/src/main.js`, `app/src/preload.js`,
`app/src/renderer/index.html`, `app/src/renderer/styles.css`,
`app/src/renderer/renderer.js`, `app/build/icon.png`, `.gitignore`.

- [ ] Create the package with `main: src/main.js`, scripts `start`, `build`,
      `screenshot`, `test`, deps `electron-updater`; devDeps `electron`,
      `electron-builder`.
- [ ] Add electron-builder config: appId `com.micsxnn.ponte-local`, productName
      `Ponte Local`, AppImage target, icon, artifactName
      `Ponte-Local-${version}.${ext}`, extraResources `../agente/agent.js` →
      `agente/agent.js`, publish github owner `micsxnn` repo `ponte-local`.
- [ ] Create a 512×512 icon from the project banner/logo.
- [ ] Ignore `app/node_modules/`, `app/dist/`.
- [ ] Verify `node --check` on every JS file.

### Task 2: Config, agent sync and version helpers

**Files:** `app/src/config.js`, `app/src/versions.js`, `app/test/config.test.js`.

**Interfaces produced:** `readConfig(dataDir)`, `writeConfig(dataDir, cfg)`,
`mergeConfig(current, patch)`, `copyBundledAgent(bundledPath, dataDir)`,
`compareVersions(a, b)`, `agentVersion(sourceText)`, `generateToken(bytes)`.

- [ ] Write failing tests for: token preserved when patch token is empty;
      mode mapping (off/supervised/auto/god); version compare; bundled agent
      copy only when newer; 0600 mode on config.
- [ ] Implement the helpers using only Node built-ins.
- [ ] Run `node --test app/test/config.test.js` → pass.

### Task 3: Agent manager

**Files:** `app/src/agent-manager.js`, `app/test/agent-manager.test.js`,
`app/test/fixtures/fake-agent.js`.

**Interfaces produced:** `class AgentManager extends EventEmitter` with
`start()`, `stop()`, `setMode(mode)`, `answerApproval(ok)`, `getState()`;
events `state`, `log`, `approval`, `update`.

- [ ] Tests with a fake agent: start emits running; stdout "Conectado à ponte"
      sets connected; "RELAY RECUSOU O TOKEN" sets error; stop kills child;
      mode change restarts once; approval prompt split across chunks emits
      `approval`; answer writes `s\n`/`n\n`; double start is a no-op.
- [ ] Implement spawn with `process.execPath` + `ELECTRON_RUN_AS_NODE=1`,
      `PONTE_HOME`, piped stdio, line buffering, ANSI stripping, 500-line log
      ring, 60 s approval auto-reject.
- [ ] Run `node --test app/test/agent-manager.test.js` → pass.

### Task 4: Main process, tray, updater and IPC

**Files:** `app/src/main.js`, `app/src/updater.js`, `app/src/preload.js`.

- [ ] Single-instance lock; create BrowserWindow (1280×820, native frame,
      dark background); tray icon with Open/Connect/Disconnect/Quit; closing
      hides to tray.
- [ ] IPC: get-state, get-config (masked token), save-config, connect,
      disconnect, set-mode, answer-approval, open-data-dir, open-external,
      check-update, install-update, get-logs.
- [ ] `updater.js`: electron-updater GitHub provider, skip in dev, forward
      checking/available/downloaded/error to renderer; install on quit.
- [ ] Add `--screenshot <path>` dev flag: load renderer with demo state,
      capturePage, save PNG, exit.
- [ ] Verify `node --check` and launch under the existing DISPLAY.

### Task 5: Renderer UI

**Files:** `app/src/renderer/index.html`, `styles.css`, `renderer.js`.

- [ ] Layout: title bar area, status card (dot, state, hostname, mode, relay,
      uptime), primary Connect/Disconnect button, mode segmented control
      (Desligado, Supervisionado, Autônomo, Deus with warning), update banner,
      live log panel, settings button.
- [ ] First-run/setup wizard: tabs "Já tenho uma ponte" and "Criar uma ponte";
      create tab generates admin+agent tokens, shows copyable `.env` block and
      hosted-relay checklist; both end in URL+token form and Connect.
- [ ] Supervised approval modal: command, cwd, timeout, Approve/Reject,
      countdown; auto-reject at 55 s.
- [ ] Settings drawer: relay URL, token (password, blank = keep), home dir,
      data folder, version, update check.
- [ ] Use textContent for all dynamic text; no innerHTML with agent logs.
- [ ] Screenshot with `--screenshot`, inspect the PNG, fix spacing/contrast,
      repeat until clean.

### Task 6: Build and smoke test AppImage

**Files:** `app/package.json`, `app/build/*`.

- [ ] `npm install` in `app/`.
- [ ] `npm run build` → `app/dist/Ponte-Local-1.0.0.AppImage`.
- [ ] Run `app/dist/Ponte-Local-1.0.0.AppImage --appimage-extract-and-run --screenshot /tmp/app-appimage.png`
      (or exec with `--appimage-extract`) and verify the window renders.
- [ ] Confirm `latest-linux.yml` and blockmap exist.

### Task 7: Documentation, release and GitHub assets

**Files:** `README.md`, `docs/superpowers/plans/2026-12-04-ponte-local-app.md`,
`app/README.md`.

- [ ] Document install/run, where config/tokens live, modes, supervised dialog,
      updater, and that the relay still lives on a server (wizard guides it).
- [ ] Commit app source and docs.
- [ ] Build final AppImage; tag `v2.15.0`; push main and tag.
- [ ] `gh release create v2.15.0` with AppImage, `latest-linux.yml`, blockmap,
      and release notes.
- [ ] Verify the release assets and the update feed.
