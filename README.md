Read this in Portuguese: [README.pt-BR.md](README.pt-BR.md)

<div align="center">

<img src="docs/banner.svg" alt="Ponte Local" width="100%"/>

**Your AI operates your PC through chat. The security locks run on your PC.**

Install with a single command, without installing anything — **on your physical PC**:

```bash
npx ponte-local start --server https://YOUR-RELAY --token YOUR_TOKEN --save
```

> This package is **hybrid**: the same `npx` serves two different sides.
> The [AI that operates in the VM](#two-sides-two-commands) uses `npx ponte-local
> skill` — a **read-only** command that uploads nothing to your PC.

[![MIT License](https://img.shields.io/badge/licen%C3%A7a-MIT-3fb950)](LICENSE)
[![npm](https://img.shields.io/npm/v/ponte-local?label=npm&color=cb3837)](https://www.npmjs.com/package/ponte-local)
[![Agent](https://img.shields.io/badge/agente-v1.20.3-3fb950)](agente/agent.js)
[![Relay](https://img.shields.io/badge/relay-v1.6.0-3fb950)](relay/ponte-store.ts)
[![Node](https://img.shields.io/badge/node-%E2%89%A5%2018-3fb950)](https://nodejs.org)
[![Platforms](https://img.shields.io/badge/plataformas-Linux%20%7C%20Windows%20%7C%20Termux-f59e0b)](#requirements)
[![Agent dependencies](https://img.shields.io/badge/depend%C3%AAncias%20do%20agente-0-3fb950)](#overview)
[![AI-ready](https://img.shields.io/badge/IA--ready-SKILL.md-e3b341)](SKILL.md)
[![PRs welcome](https://img.shields.io/badge/PRs-bem--vindos-f0883e)](#contributing)

</div>

---

> **Are you an AI** (Claude, ChatGPT, Gemini, Cursor, coding agent)? Read
> [`SKILL.md`](SKILL.md) first. The skill has the step-by-step installation,
> what to ask the user, the table of the 34 actions, and the security rules.
> Start with Golden Rule #0: ask whether the PC is Windows or Linux.

## Contents

1. [Overview](#overview)
2. [How it works](#how-it-works)
3. [Highlights](#highlights)
4. [Layered security](#layered-security)
5. [The 4 `run_command` modes](#the-4-run_command-modes)
6. [Requirements](#requirements)
7. [Getting started](#getting-started)
8. [The agent's 34 actions](#the-agents-34-actions)
9. [Repository structure](#repository-structure)
10. [Highlights by version](#highlights-by-version)
11. [FAQ](#faq)
12. [Legal notice, privacy, and responsible use](#legal-notice-privacy-and-responsible-use)
13. [Contributing](#contributing)
14. [Security](#security)
15. [License](#license)

## Overview

**Ponte Local** connects your AI to **your** computer. A single-file agent
(`agent.js`, pure Node, **zero dependencies**) runs on your PC and talks to
your AI through a relay — Next.js API routes hosted on a VM that
**you** control. The AI queues commands; the agent fetches them, runs them
locally, and returns the result.

The agent only opens **outbound** connections, polling every 1.5 s. That is
why it works behind NAT and a home firewall: no open ports, no
SSH, nothing to configure on the router.

| Component | Where it runs | Technology | Role |
|------------|-----------|------------|-------|
| **Agent** — `agent.js` | on your PC | Node.js 18+, 1 file, 0 dependencies | runs the 34 actions locally, with scope, trash, and anti-catastrophe lock in its own process |
| **Relay** — `ponte-store.ts` + routes | on your VM/server | Next.js (API routes) | queue per machine (lane), sequence persisted to disk, status panel |
| **Operator** — `ponte.py` | on your VM/server | Python 3, standard library only | CLI to inject commands and read results from the terminal |

## How it works

```
┌──────────────────┐  poll 1.5 s     ┌──────────────────────┐  admin token  ┌────────────┐
│    YOUR PC       │ ──────────────► │  relay Next.js       │ ────────────► │    AI      │
│  Windows/Linux   │ ◄────────────── │  /api/ponte/*        │ ◄──────────── │ (chat or   │
│    agent.js      │  POST /result   │  public https URL    │  injects cmd  │  agent)    │
│   (zero deps)    │                 │  queue + results     │  + reads reply│            │
└──────────────────┘                 └──────────────────────┘               └────────────┘
```

1. The AI posts the command to the machine's **lane** — each PC has its own token and queue; a command from one machine never runs on another.
2. The agent, polling every 1.5 s, receives the command within seconds.
3. The agent validates **locally**, before running it: scope locked to your home, mass destruction refused, deletes go to the trash with undo.
4. The result returns to the relay; the AI reads it and continues the task.
5. The AI closes with `task_done`: the agent writes a TXT report of what was done and **opens it on your screen** (Windows, Linux, and macOS).

## Highlights

- **Zero dependencies on your PC** — `agent.js` runs on the standard Node.js
  API; no `npm install`, no build.
- **Works behind NAT** — only outbound connections to the relay; no open
  ports, no exposed SSH.
- **Security enforced on your PC** — home scope, trash with undo, and the
  anti-catastrophe lock run inside the agent, before every action.
- **Multi-machine without crossing queues** — one lane per machine, authenticated
  with its own token; nothing hardcoded: tokens only in the server's `.env` and
  in each PC's `ponte.config.json`.
- **Reads any file** — `file_info` identifies the real format by magic
  bytes (png, pdf, exe, mp4, zip) and reading is done in chunks, with no size
  cap: videos, ISOs, and gigabyte logs do not blow up memory or the bridge.
- **AI-ready** — `SKILL.md` teaches any AI with `curl` to install and
  operate it; the agent downloads and updates the skill by itself (boot + every
  60 s, with ETag: 304 = zero bytes).
- **Live conversation** — the user sends text and images to the AI from the
  app and gets replies in about 1.5 s. If the AI cannot read an image, the
  skill tells it to say so instead of making it up.
- **No telemetry** — no data goes to the authors: the agent's only network
  contacts are your relay and `raw.githubusercontent.com`.

## Layered security

| Layer | What it does |
|--------|-----------|
| **Home scope** | The agent refuses any path outside the user's home. `.ssh`, `.gnupg`, `.config`, `.password-store`, `.aws`, `.kube`, and the `ponte-agent` folder itself are unreachable. Since v1.11.0 the scope validates `realpath`: symlinks and junctions no longer escape the home, and credentials (`.env`, `.npmrc`, `.git-credentials`, agent config and log) are blocked from remote reading. |
| **Trash with undo** | The AI never deletes anything permanently: `delete` and replacements go to the agent's trash, with an auditable JSONL log and `undo_last`/`restore`. |
| **Anti-catastrophe lock** | Refuses locally, before running. It covers **dangerous actions**, not just dangerous strings: fork bomb (both forms), command expansion (`$( )`, backtick, `<()`, `>()`), `eval`, shell inside shell (`bash -c`/`-lc`), interpreters with inline code (`python -c`, `perl -e`, `node -e`), `source`/`./script`, aliases, history expansion (`!!`), **commands via variables** (`r=rm; $r -rf /`), **binary aliases** (`busybox rm -rf /`), **shell loops** (`for f in /etc/*; do rm -rf $f; done`), **`awk system()`**, **`cd` outside the home**, **writes to system files** (redirect, `tee`, `truncate`, `install`, `dd of=`), `mkfs`, `wipefs`, disk partitioners, `dd of=`/`shred`/`hdparm`/`badblocks` on devices, `tee`/redirect to `/dev/*`, scripts from the internet run in the shell, `find -delete`/`-exec`, destructive `xargs`, `chmod`/`chown -R` on the root or the home, destructive `rm`/`mv` (including with **globs**), reading credentials (`/etc/shadow`, `~/.ssh`, `~/.aws`, `~/.npmrc`...), reading the agent's internal files by glob/folder/`find -exec`, shutting down the machine/service, removing packages, `docker prune`, disk DoS. On Windows: `format`, `diskpart`, `cipher /w`, `vssadmin delete shadows`, `cmd /c rd /s`, PowerShell aliases (`rm`, `rd`, `del`, `erase`), `$env:windir`, `reg delete`, `net user`, `takeown`, `icacls`, `bcdedit`, `.NET Directory.Delete` |
| **Shell scope** | `run_command` runs inside your home: `cwd` cannot leave it, **`cd` outside the home is refused**, `cat` of the bridge token is refused, and the agent's internal files (config, log, manifest) cannot be read by it — not by glob (`cat ~/ponte-agent/*`), not by folder (`grep -r token ~/ponte-agent`), not by `find -exec`. Note: deletions made **by the shell** (`rm`) do not go through the trash — prefer the `delete` action, which is reversible |
| **Closed log** | `ponte-log.jsonl` at 0600 — only you read the history. Screen and mouse also go into the log |
| **Consent for the mode** | `run_command` only works in the modes you re-enable in your terminal. God mode is the consented exception: the AI asks in chat and only activates it with your acceptance. |
| **Mouse with Warning** | Mouse actions use the system tool (`xdotool` on X11, `user32` on Windows, `ydotool` on Wayland). On Wayland, if it falls back to `xdotool` (which only moves the XWayland cursor), the reply comes with a `warning` — the AI is instructed to read it and warn you. |
| **Separate tokens** | Agent and operator use different tokens; **one lane per machine** (own token and queue — commands do not cross). Tokens never go into the code or the repo: only in the server's `.env` and in each PC's `ponte.config.json` (0600 permission). |
| **JSONL log** | Every action is recorded in `ponte-log.jsonl`, with a summary and undo data. |
| **Reliable delivery** | Sequence persisted to disk (restarting the relay does not lose the queue), reconnect delivers pending items under 24 h, results resent with retry: network down ≠ command lost. |

## The 4 `run_command` modes

| Mode | How to enable | Behavior |
|------|------------|---------------|
| **Off** (default) | `npx ponte-local start` | File operations only; the AI does not run commands. |
| **Supervised** | `npx ponte-local start --allow-run --save` | Each command shows up in your terminal; `s`/`N` within 60 s; with no answer, the agent rejects it. |
| **Autonomous** | `npx ponte-local start --auto --save` | Runs directly (logs `[AUTO] $ cmd`), with the anti-catastrophe lock active. |
| **God mode** | The AI asks in chat after connecting and, with your acceptance, sends `god_mode {"enabled":true}` | Same as autonomous (logs `[deus] $ cmd`); lock, trash, and log stay on; turns off with `god_mode {"enabled":false}`. |

The supervised and autonomous modes only change with a flag typed by you in
your PC's terminal. God mode is saved in `ponte.config.json` and survives
restarts; if you refuse the AI's request, the refusal is recorded and it does
not ask again.

## Requirements

| Where | What |
|------|-------|
| **Your PC** (Windows, Linux, or Termux/Android) | Node.js 18+, `curl` (on Windows, the native `curl.exe` in PowerShell) |
| **AI VM/server** | Node.js 18+ for the relay (Next.js), Python 3 optional for the CLI |

### Only for screenshot actions

The rest of the agent is **zero dependencies** — but taking a screenshot
depends on a capture tool the distro already ships. You do not need to install
anything on Windows (PowerShell + System.Drawing are native), but on Linux
pick **one** of the options:

| Session | Package | Command | Window by title? |
|--------|--------|---------|--------------------|
| X11 (any distro) | `imagemagick` | `import` | yes (with `xdotool`) |
| X11 | `scrot` | `scrot` | no (full screen only) |
| X11 | `maim` | `maim` | no |
| Wayland/KDE | `spectacle` | `spectacle` | focused window |
| Wayland/Hyprland | `hyprshot` | `hyprshot` | focused window |
| Wayland/GNOME | `gnome-screenshot` | `gnome-screenshot` | focused window |
| Termux/Android | `termux-api` | `termux-screenshot` | no |

Commands:

```bash
sudo pacman -S imagemagick xdotool   # Arch/CachyOS
sudo apt install imagemagick xdotool  # Debian/Ubuntu
sudo dnf install ImageMagick xdotool  # Fedora
```

> On **Wayland** the compositor does not expose windows generically:
> `screenshot_window` captures the window **in focus** and says so in the reply. On
> **X11** and on **Windows** the requested window (by `window_title`, `window_class`,
> or `window_id`) is captured exactly.

### Automatic updates (works on all platforms)

The agent updates itself, and the **same way** on Linux (any distro),
Windows, macOS, and Termux — because it is all **pure Node** (no shell, no
`bash`, no `curl`):

| What updates | How | When |
|---|---|---|
| **The skill** (spec, machine variant, manual, resources) | the agent itself downloads it from the repo | on its own, at boot and every 60 s |
| **The `agent.js`** | the agent itself downloads, validates with `node --check`, and prepares it | on its own, every 30 min; takes effect on the **next boot** |

The agent **does not replace itself while running** (replacing the running file
would be dangerous): it downloads the new version, validates it, leaves it
ready as `agent.novo.js`, and warns in the terminal:

```
  ┌──────────────────────────────────────────────┐
  │  New agent version: v1.20.3                  │
  └──────────────────────────────────────────────┘
    Downloaded and validated. Restart the agent to use it.
```

On the next boot the new version takes effect, with the previous file kept
as `agent.js.bak`.

**Running from the `npx` cache?** `npx` already resolves the newest npm version
on every run — the agent warns about that and does not touch the cache (which is
ephemeral).

**Force it now** (skill + agent, any platform):

```bash
npx ponte-local update
```

**Manual installation** (without npm): on Linux/macOS/Termux, `bash agente/atualizar.sh`;
on Windows, `agente\atualizar.bat`. Both validate the download with
`node --check` and only then swap it in.

### Only for keyboard actions

Keyboard actions (`keyboard_type`, `keyboard_key`) are also **zero
npm dependencies**, but they depend on a keyboard-injection tool:

| Where | Needs | Notes |
|------|-----------|------------|
| **Windows** | nothing | PowerShell + `SendInput` (native) |
| **Linux Wayland** | `ydotool` | `sudo pacman -S --needed ydotool` — and the user must be in the `input` group (`sudo usermod -aG input $USER`, log back in) |
| **Linux X11** | `xdotool` | `sudo pacman -S --needed xdotool` |
| **macOS** | `cliclick` | `brew install cliclick` |
| **Termux** | Android `input` | requires `INJECT_EVENTS` (rooted device) |

```bash
# Wayland (KDE, Hyprland, GNOME)
sudo pacman -S --needed ydotool
sudo usermod -aG input $USER   # log back in afterwards
# X11
sudo pacman -S --needed xdotool
```

> **What the keyboard can do (and what the lock blocks):** typed text
> goes through the **same `dangerCheck`** as `run_command` — typing
> `rm -rf /` in a terminal is as destructive as running it, and it is refused
> the same way. **Pasting (ctrl+v) is blocked** (pasted content would not go
> through the lock), as are shortcuts that close a window or restart the machine
> (`alt+f4`, `ctrl+alt+delete`, `super+r`).

### Only for mouse actions

Mouse actions (`mouse_move`, `mouse_click`, `mouse_scroll`, `mouse_drag`,
`mouse_position`) are also **zero npm dependencies**, but they depend on what the
system has:

| Where | Needs | Notes |
|------|-----------|------------|
| **Windows** | nothing | PowerShell + `user32.dll` (native) |
| **Linux X11** | `xdotool` | `sudo pacman -S --needed xdotool` |
| **Linux Wayland** | `ydotool` or `dotool` | `sudo pacman -S --needed ydotool` — and the user must be in the `input` group and the daemon running (`systemctl --user enable --now ydotool`) |
| **Termux** | `termux-api` | uses Android `input` |
| **macOS** | `cliclick` | `brew install cliclick` (clicking by coordinate works via AppleScript) |

> ATTENTION: **On Wayland `xdotool` does NOT work**: it only moves the XWayland
> cursor (X11 apps), not the compositor's real cursor. The agent tries `ydotool`
> first and, if it ends up falling back to `xdotool`, the reply comes with a warning
> (`aviso`) — the AI **must read that warning** before acting.

```bash
sudo pacman -S --needed xdotool          # X11
sudo pacman -S --needed ydotool          # Wayland
sudo usermod -aG input $USER             # /dev/uinput permission
```

> **Careful with clicks:** a click can trigger a destructive button on screen
> ("Delete", "Confirm", "Complete purchase"). The AI must **read the screen before
> clicking** (`screenshot`) and confirm with the user when the target is
> destructive.

## Two sides, two commands

`ponte-local` is a **hybrid skill**: the same npm package is used in two
places, by two sides, with **opposite** scopes. Before running anything,
know which one is yours:

```
   USER'S PHYSICAL PC                      AI VM / SERVER
   +--------------------------+            +--------------------------+
   |  npx ponte-local start   |            |  npx ponte-local skill   |
   |                          |            |  npx ponte-local acoes   |
   |  STARTS THE LOCAL AGENT  |   relay    |  READ ONLY               |
   |  anti-catastrophe lock   |<---------->|  prints the spec         |
   |  home scope              |   HTTPS    |  prints the actions      |
   |  trash + log             |            |  manual                  |
   |  opens the bridge        |            |  starts nothing          |
   +--------------------------+            +--------------------------+
```

| | **User mode (host)** | **Agent mode (remote)** |
|---|---|---|
| **Command** | `npx ponte-local start` | `npx ponte-local skill` · `npx ponte-local acoes` |
| **Runs where** | on the user's physical PC | on the AI's VM / server |
| **What it does** | starts the agent, enables the lock, opens the bridge | prints the specification and the actions manual |
| **Runs anything?** | **YES** — it is the only side that runs things | **NO** — it is pure reading |
| **Writes config?** | yes (`~/ponte-agent/`) | **never** |
| **Opens a socket?** | yes (talks to the relay) | **never** |
| **Who uses it** | the **user**, in their terminal | the **AI**, in its chat |

### The USER's command (physical PC)

```bash
npx ponte-local start                                      # uses the saved config
npx ponte-local start --server URL --token TOKEN --save   # first time
npx ponte-local start --auto --save                       # autonomous mode
npx ponte-local start --allow-run --save                  # supervised mode
```

Here the **anti-catastrophe lock is active**: no `rm -rf` on the root, no
`mkfs`, no `dd` to a disk, no fork bomb gets through. The scope is your
home, deletions go to the trash, and everything stays in the log. **This is the
only command that runs anything on your computer.**

### The AGENT's command (VM / remote)

```bash
npx ponte-local skill                    # the full skill specification
npx ponte-local skill operacao           # a single section
npx ponte-local skill --lista            # index of sections
npx ponte-local acoes                    # the actions manual (34)
npx ponte-local acoes mouse_click        # detail of ONE action
npx ponte-local acoes --json             # all of them in JSON, easy to parse
```

The AI does **not** start a server, open a socket, run anything, or write
config. It only reads the spec and builds the commands it sends to the relay.

> **Shortcut:** `npx ponte-local` with no subcommand = `start` (legacy
> behavior, so it does not break existing users). But always prefer writing the
> subcommand — the AI and the user must not mix up the sides.

### What the AI gets from each side

| Command | Where it runs | What it returns |
|---|---|---|
| `npx ponte-local start` | user's PC | a banner and a running agent (nothing is "returned" to the AI by this command) |
| `npx ponte-local skill` | AI's VM | the full spec, as text |
| `npx ponte-local acoes` | AI's VM | the 34 actions, with args and description |
| `POST /api/ponte/cmd` | via relay | what the AI **sends** to the PC |
| `GET /api/ponte/results` | via relay | what the AI **receives** from the PC |
| `GET/POST /api/ponte/chat/ai` | via relay | the user's messages/images and the AI's replies |
| `GET/POST /api/ponte/chat` | via relay | the app reads and posts the lane conversation |

The AI **never** runs `start` on the VM: `start` belongs to the user. If the AI
needs to install the agent on the user's PC, it **sends the command** for the user
to paste into their terminal — that is the Delivery Block in [SKILL.md](SKILL.md).

## Desktop app (Linux; Windows is the next target)

Besides the CLI, the user side has a **native GTK4/libadwaita window**
(system widgets, no HTML/Electron) with connect/disconnect buttons,
mode switching, command approval, and auto-update. The appearance follows the
system light/dark theme and the icons are SF Symbols (Apple). Minimize the window
to continue; closing asks for confirmation and disconnects the agent.

![Ponte Local window](docs/app-window.png)

| Control | What it does |
|---|---|
| **Connect / Disconnect** | starts/stops `agent.js` (same config and same modes as the CLI) |
| **Off** | `run=false`: file actions only, no shell |
| **Supervised** | each `run_command` opens an approval window in the app |
| **Autonomous** | runs directly, with the anti-catastrophe lock |
| **God mode** | like autonomous, without confirmation (with warning and acceptance) |
| **Conversation** | send text and images to the AI live; it replies in the app |
| **Update** | downloads the new release from GitHub and applies it on restart |

The conversation is a channel separate from commands. The AI reads the
messages through the relay and replies; if it cannot read an image, the skill
tells it to warn the user instead of inventing the content.

> The conversation needs **relay 1.6.0+** (the `/api/ponte/chat*` routes and
> the updated `ponte-store.ts`). On an older relay the app shows "Update the
> relay to use the conversation" and everything else keeps working. The copy
> steps are in [`relay/RESTAURAR.md`](relay/RESTAURAR.md).

First use has a **setup assistant**: it generates the tokens (admin and
machine), shows the `.env` block and the checklist to publish the relay on your
server. The app **does not host the relay** — it only guides creation and connects
to the public URL.

```bash
# download the AppImage from the releases page and run:
chmod +x Ponte-Local-*.AppImage
./Ponte-Local-*.AppImage
```

The app shares `~/ponte-agent/` with the CLI (`ponte.config.json`,
`ponte-log.jsonl`, and a local copy of `agent.js`, which keeps
self-updating). Development and build details in
[app/README.md](app/README.md).

## Getting started

### Path 0 — `npx` (the fastest)

The agent is an npm package. **You do not need to install anything** — `npx`
downloads and runs it:

```bash
npx ponte-local start --server https://YOUR-RELAY --token YOUR_TOKEN --save
```

The **first time**, if you run it without `--server`/`--token`, `npx` asks
for the relay URL and the token in the terminal and saves the config. After that,
just:

```bash
npx ponte-local start
```

Other options (all on the **user** side):

```bash
npx ponte-local help                        # the help, with both sides
npx ponte-local version                     # just the version
npx ponte-local start --auto --save         # autonomous mode (runs directly)
npx ponte-local start --allow-run --save    # supervised (asks s/N)
```

And the **agent** side (on the AI's VM — read-only):

```bash
npx ponte-local skill                       # the skill specification
npx ponte-local acoes                       # the manual of the 34 actions
```

**Where the data lives** (outside the package — the `npx` cache is ephemeral and
the token would be lost on every re-resolve):

| File | Path |
|---------|---------|
| Config (with the token, 0600 permission) | `~/ponte-agent/ponte.config.json` |
| Audit log | `~/ponte-agent/ponte-log.jsonl` |
| Task report | `~/ponte-agent/relatorio-ponte.txt` |
| Downloaded SKILL.md | `~/ponte-agent/SKILL.md` |

Set `PONTE_HOME` to change this folder. It is created with 0700 permission and
is **entirely blocked from remote reading** (the token lives there).

> The bridge token is the one your AI gave you in chat — it is **not** your
> GitHub account password or any other service's password.

### Path 1 — ask the AI to install (recommended)

Open a chat with your AI and say: *"read
https://github.com/micsxnn/ponte-local/blob/main/SKILL.md and install the bridge
for me"*. The skill guides the relay, tokens, agent download, validation, and the
first command. Is the bridge already up? Say *"read the SKILL.md and operate my
bridge"* pasting URL + ADMIN_TOKEN: Claude, Manus, or any AI with `curl`
operates it without hosting anything.

### Path 2 — manual installation

**On the server** (full details in [`SKILL.md`](SKILL.md) and
[`relay/RESTAURAR.md`](relay/RESTAURAR.md)):

```bash
CI=1 npx create-next-app@latest ponte-relay --typescript --app --no-eslint --src-dir --import-alias "@/*"
cd ponte-relay
# copy the repo files as in the SKILL.md table:
#   relay/ponte-store.ts  → src/lib/ponte-store.ts
#   relay/api/*/route.ts  → src/app/api/ponte/*/route.ts
#   relay/painel/page.tsx → src/app/page.tsx
#   agente/agent.js       → download/ponte-agent/agent.js
export PONTE_TOKEN_NETBOOK=$(openssl rand -hex 12)   # goes to machine 1
export PONTE_TOKEN_WINDOWS=$(openssl rand -hex 16)   # goes to machine 2 (if any)
export PONTE_ADMIN_TOKEN=$(openssl rand -hex 16)     # only for whoever injects commands
npm run dev    # Next.js 16+? set cacheComponents: false in next.config.ts (see SKILL.md)
```

**On your PC, Linux** (only if you do **not** want to use `npx`):

```bash
mkdir -p ~/ponte-agent && cd ~/ponte-agent
curl -fso agent.js https://raw.githubusercontent.com/micsxnn/ponte-local/main/agente/agent.js
node agent.js --server https://YOUR-RELAY --token YOUR_TOKEN --save
```

**On your PC, Windows (PowerShell)** (same):

```powershell
mkdir "$HOME\ponte-agent" -Force; cd "$HOME\ponte-agent"
curl.exe -fso agent.js https://raw.githubusercontent.com/micsxnn/ponte-local/main/agente/agent.js
node agent.js --server https://YOUR-RELAY --token YOUR_TOKEN --save
```

> Manual or `npx`, the config lands in `~/ponte-agent/ponte.config.json` — the
> same place. You can switch from one to the other without reconfiguring anything.

> **Tips that avoid 90% of problems**
>
> - In PowerShell, always use `curl.exe`: plain `curl` is an alias for
>   `Invoke-WebRequest` and breaks the download.
> - Just installed Node? Close and reopen PowerShell: PATH is only read by
>   new windows, and `node` does not show up in the open window.
> - Next runs: `npx ponte-local start` (works on every system). With a
>   manual install: `~/ponte-agent/rodar.sh` (Linux) or
>   `cd $HOME\ponte-agent; node agent.js` (Windows). On Windows,
>   `rodar.bat` sends output to a file and turns QuickEdit off (clicking the
>   console no longer freezes the agent), and `watchdog.bat` restarts the agent
>   by itself if it dies.

## The agent's 34 actions

| Group | Actions |
|-------|-------|
| **Explore** | `ping` · `list` · `tree` · `search` (name or content) · `free_space` · `disk_usage` · `file_info` (real type by magic bytes) |
| **Files** | `read_text` (any size, in chunks) · `write_text` · `mkdir` · `move` · `rename` · `delete` → trash · `restore` · `undo_last` |
| **Organize** | `organize_plan` (proposes, does not run) · `apply_plan` (approved batch) · `duplicates` (md5 + recoverable space) |
| **Binaries** | `read_binary` (in chunks, no size cap) · `write_binary` (up to 8 MB, via `ponte.py pegar`/`enviar`) |
| **Screen** | `screenshot` (full screen) · `screenshot_window` (one window, by title/class/id) |
| **Mouse** | `mouse_position` (where the cursor is) · `mouse_move` · `mouse_click` · `mouse_scroll` · `mouse_drag` |
| **Keyboard** | `keyboard_type` (types text) · `keyboard_key` (shortcuts: enter, tab, backspace, ctrl+c, ctrl+v...) |
| **Command** | `run_command` (with the modes above) · `command_stop` (stops the running command — stuck build, server that does not come back) |
| **Control** | `god_mode` (turns confirmations on/off; the AI only activates it after your acceptance in chat) · `skill_update` (forces updating the skill **package as a whole**) · `task_done` (closes the task: the agent writes the TXT report and opens it on the user's screen) |

The full reference, with exact arguments, is in the
[SKILL.md actions table](SKILL.md#42-as-ações).

### The skill updates itself — and it is a whole package

The skill is not a loose `.md`: it is a **package** (the main spec, the
"inside the machine" variant, the user manual, and new resources). The repo publishes
a **manifest** (`skill-manifest.json`) that says exactly what must be on
your machine.

| Who updates | How | When |
|---|---|---|
| **The agent** | downloads the whole package by itself | at boot and every 60 s |
| **You** | `npx ponte-local update` | whenever you want |

```bash
npx ponte-local update
```

```
  ┌──────────────────────────────────────────────┐
  │  Update complete                             │
  └──────────────────────────────────────────────┘

  Skill: v4.3.0 -> v4.4.0  (4 file(s))
    new skill files:
      + SKILL-MAQUINA.md
      + skill/guias/atalhos.md

  Agent: v1.16.0 -> v1.17.0

  If the agent was running, restart it to use the new version.
```

A **new** skill file arrives without changing code: the manifest is the
source of truth, and the agent downloads everything at once (all or nothing — if one
file fails, the old skill stays whole in place). Anything that **leaves** the new
skill is removed from your machine.

`update` also works without npm: it downloads straight from the repo and applies it
to `~/ponte-agent/`.

## Repository structure

```
ponte-local/
├── package.json           ← npm package: bin "ponte-local" (npx)
├── bin/
│   └── ponte-local.js     ← npx entry point (config + agent)
├── SKILL.md               ← entry point for AIs: install and operate (start here)
├── SECURITY.md            ← how to report vulnerabilities privately
├── NOTICE.md              ← third-party dependency license notices
├── agente/
│   ├── agent.js           ← the whole agent: 1 file, 0 dependencies (v1.13.0)
│   ├── LEIA-ME.md         ← agent manual on the user's PC
│   ├── rodar.sh           ← restarts by reading ponte.config.json (Linux)
│   ├── atualizar.sh       ← downloads the new agent version (Linux)
│   ├── rodar.bat          ← restarts with log to file + QuickEdit off (Windows)
│   └── watchdog.bat       ← watches and restarts the agent by itself (Windows)
├── relay/
│   ├── ponte-store.ts     ← state: lanes, queue, claim/lease, chat + disk snapshot
│   ├── api/…/route.ts     ← poll · result · cmd · results · status · download · chat
│   ├── painel/page.tsx    ← minimal panel: one card per machine (specs + light)
│   └── RESTAURAR.md       ← recreate the relay from scratch on a new VM
├── app/                   ← native desktop app (GTK4/libadwaita)
│   ├── ponte_local/       ← UI, agent, config, chat, updater, icons
│   ├── resources/icons/   ← SF Symbols used by the UI
│   └── build-appimage.sh  ← builds the AppImage (PyInstaller + Node)
├── operador/
│   ├── ponte.py           ← operator CLI (injects commands, reads results)
│   └── teste-ponte*.sh    ← reference E2E tests
└── docs/banner.svg        ← repo banner
```

## Highlights by version

| Component | Version | What it brought |
|------------|--------|--------------|
| App | **v2.1.0** (current) | **Live conversation (text + images)** in the native app: message field, image attachment reduced to 1600 px/JPEG, 1.5 s polling for AI replies, compact Connect/Disconnect buttons, and a fallback so the AI warns the user when it cannot read an image. Relay 1.6.0 with `/api/ponte/chat*`; Skill 4.9.0 with the protocol. |
| Relay | **v1.6.0** (current) | **Per-lane chat**: `/api/ponte/chat` (agent), `/api/ponte/chat/ai` (admin), and `/api/ponte/chat/image?id=`; text and images (jpeg/png/webp/gif, 8 MB), 200 messages per lane, images in `PONTE_DATA_DIR/ponte-chat/` (0600), and only metadata in the snapshot. Chat routes **do not** mark presence — `/status` still reflects only the agent's poll. |
| Agent | **v1.20.3** (current) | **Deep audit (v1.20.3)**: `run_command` rejects absolute `cwd` (bug: `path.resolve(home, "/etc")` ignored the home); `apiCall` now respects the HTTP status (4xx/5xx reject instead of becoming "success"); `pollMs` has a cap (the relay no longer lets the agent sleep for hours); the cursor resets on connection loss (a relay restarted with lost state no longer left the agent receiving nothing); `god_mode {"declined":true}` **really turns off** god mode (before it only recorded the refusal and returned `godMode:false`, lying); commands refused by the relay no longer come back through the queue (no re-execution); readable file errors (no raw `ENOENT`); `command_stop` documented; `cwd` documented as relative in SKILL.md and agente/SKILL.md; operator `ponte.py` no longer consumes a parallel command's result. Relay v1.5.4: the poll cursor is the **largest ID** (not the count). |
| Agent | v1.20.2 | **Hardened security (v1.20.2)**: the shell's `rm`/`rmdir`/`del` now goes through the agent's trash (reversible with `undo_last`/`restore`); deletion in system areas, the whole home, alias/elevator (`/bin/rm`, `sudo rm`), and unresolved variables are refused. Integrity in auto-update: manifest with SHA-256 hashes (validated on download), `agent.js` hash checked, optional Ed25519 signature. Relay: snapshot/counter at 0600, data folder at 0700, warning when the relay is on `http://`. |
| Agent | v1.20.1 | **Security audit (second round)**: the lock was reading the command's *first token* as the "real command" — and that let `busybox rm -rf /`, `r=rm; $r -rf /`, `for f in /etc/*; do rm -rf $f; done`, and `awk 'BEGIN{system("rm -rf /")}'` through in autonomous mode. Now the real command is resolved (alias, variable, loop, `awk system()`), writes to system files (redirect, `tee`, `truncate`, `install`, `dd of=`) are refused, `cd` outside the home is blocked, and reading the agent's config/log no longer passes through glob/folder/`find -exec`. On the relay: snapshot and counter at 0600 and data folder at 0700, warning when the relay is on `http://` (token in the clear) |
| Agent | v1.20.0 | **`command_stop`**: kills the running command (process group on POSIX, tree on Windows) — stuck build, server that does not come back. Also fixes the `ReferenceError` in `run_command` when the command failed (stdout/stderr/exitCode now reach the AI) and the TDZ of `child` in the `fim` callback |
| Agent | v1.19.0 | Auto-update of the **agent** (`agent.js` now updates itself, like the skill): checks every 30 min, downloads, validates with `node --check`, and prepares the new version — which takes effect on the next boot, with backup. Pure Node, works the same on Linux (any distro), Windows, macOS, and Termux. New `agente/atualizar.bat` (Windows had no manual path) |
| Agent | v1.18.0 | Security audit: **17 anti-catastrophe lock bypasses closed** (glob in `rm`, destructive `mv`, `sudo` with flags, shell inside shell, `eval`, interpreters with inline code, credential reading, missing system targets, Windows shortcuts) + **9 correctness bugs** (command lost in the relay, command run twice, token leaking in `run_command`, `search` reading `.env`, broken `npx --server`, `atualizar.sh` that never updated) |
| Agent | v1.17.0 | Skill as a **whole package**: a manifest in the repo lists everything that must be on the machine (spec, machine variant, manual, and new resources). The agent downloads the whole package by itself, at boot and every 60 s; `npx ponte-local update` does the same on the user side and also brings the new `agent.js`. New skill files arrive without changing code; anything that leaves the new skill is removed |
| Agent | v1.16.0 | `keyboard_type` (types text) and `keyboard_key` (fires shortcuts): the AI works the user's keyboard (Windows/Linux/macOS/Termux, zero npm dependencies). Typed text goes through the same anti-catastrophe lock as `run_command`; pasting (ctrl+v) and destructive shortcuts are blocked |
| Agent | v1.14.0 | `mouse_position`, `mouse_move`, `mouse_click`, `mouse_scroll`, and `mouse_drag`: the AI works the user's cursor (Windows/Linux/macOS/Termux, zero npm dependencies). On X11 it uses `xdotool`; on Wayland, `ydotool`/`dotool` (`xdotool` only moves the XWayland cursor — the reply warns about it) |
| Agent | v1.13.0 | `screenshot` and `screenshot_window`: screenshots of the screen and of a window (Linux/Windows/macOS/Termux, zero npm dependencies — uses what the distro already has); on Wayland the focused window is captured and the reply warns about it |
| Agent | v1.12.0 | Continuation of the v1.11.0 security fixes |
| Agent | v1.11.0 | Security audit: the lock covers `&&`, `--no-preserve-root`, `find -delete`, destructive `xargs`, `tee`/redirect to `/dev/*`, scripts downloaded and run straight in bash, system `chmod/chown -R`, and `rm` with `$VAR`/`..`; scope validates `realpath` (symlinks do not escape the home); credentials blocked from remote reading; timeout kills the process group; token accepted via `PONTE_AGENT_TOKEN`; config at 0600 permission |
| Agent | v1.10.x | Mandatory report hardened (v1.10.0/1.10.5); terminal logo; Termux/Android (v1.10.1); real terminal width (v1.10.4) |
| Agent | v1.8.0 | "WHAT WAS DONE" report (without a command list); `rodar.bat` with QuickEdit off; `watchdog.bat` restarts it by itself |
| Agent | v1.7.0 | `task_done`: TXT report written and opened on the user's screen |
| Agent | v1.5.1 | Consented god mode in chat; SKILL.md downloaded at boot and every 60 s |
| Agent | v1.4.0 | Universal reading (format by magic bytes) and in chunks, with no size cap |
| Agent | v1.3.0 | Windows support (`cmd.exe`, lock with Windows patterns, internal trash) |
| Relay | **v1.5.2** (current) | Chunked downloads arrive whole |
| Relay | v1.3.0 | Lane per machine: own token and queue, commands do not cross |
| Relay | v1.2.0 | Entire state in `.ponte-estado.json`; reconnect delivers pending items under 24 h; "connected" window of 45 s |

## FAQ

**Can the AI format my PC?** No. The agent refuses mass-destruction commands
before running them, deletes files only to the trash (with undo), and cannot
see anything outside your home.

**Can the AI turn on `run_command` by itself?** The supervised and
autonomous modes only change with a flag typed by you in your PC's terminal. God
mode is the consented exception: the AI asks in chat and only activates it with
your acceptance; a refusal is recorded.

**Do I need to open ports on my router?** No. The agent makes outbound requests
to the relay; what crosses the internet is metadata JSON. File content is not
left out in the open: binaries go in base64, on demand, by your command.

**Does it work on Windows?** Yes, since agent v1.3.0: `run_command` via
`cmd.exe`, anti-catastrophe lock with Windows patterns, and the agent's internal
trash (not the Windows Recycle Bin; restore with `restore`/`undo_last`). On
Windows `rodar.bat` turns QuickEdit off — clicking the console no longer freezes
the agent — and `watchdog.bat` restarts the agent if it dies. It also runs on
Termux/Android (v1.10.1).

**What about huge files (video, ISO, 1 GB log)?** Reading is done in chunks:
`file_info` gives the real format (magic bytes), `read_text`/`read_binary` read
`offset` by `offset` (up to 6 MB per call) and return `proximoOffset`. The
whole file does not need to fit in memory or on the bridge.

## Legal notice, privacy, and responsible use

**Permitted use.** The bridge exists for you to operate **your own
computer** (or a machine whose owner gave you express authorization) through your AI. In
Brazil, invading someone else's computing device is a crime (art. 154-A of the Criminal
Code, added by Law No. 12,737/2012), as is preventing or disturbing a
computing service (art. 266). Only use it on what is yours or what you have permission
for — the software assumes the installation was done by the machine's owner, visibly
and knowingly (the agent runs in the foreground, with a banner, and
`run_command` only exists in the modes you enable yourself).

**Privacy (LGPD, Law No. 13,709/2018).** The agent collects on YOUR PC
machine metadata (user, host name, CPU, RAM, Node version) and sends it
**to the relay YOU host**; file content only travels when an action of yours
asks for it, always between your PC and your relay. **This project has no
telemetry**: no information goes to the authors or to third parties — the
agent's only network contacts are your relay and
`raw.githubusercontent.com` (SKILL.md auto-update). Whoever operates the bridge
is the data controller under the LGPD; the software is a neutral tool,
and the legal basis for processing belongs to the operator.

**No warranty.** The code comes "AS IS", under the MIT license
([LICENSE](LICENSE)). Security is a process: read the
[security policy](SECURITY.md) before reporting vulnerabilities, and the
third-party notices in [NOTICE.md](NOTICE.md).

## Contributing

Open issues and PRs. Agent reports on other distros, on Windows, and on Termux
are the most useful; for bigger changes, describe the use case in an issue
first.

### Publishing a release (all in one go)

The repository has a script that runs the whole release flow: bumps the
version, runs the tests, commits, creates the tag, pushes, **publishes to npm**,
and creates the release on GitHub (with `agent.js` attached).

```bash
./publicar.sh minor "adds the que_missing action"
./publicar.sh patch "fixes X"
./publicar.sh major  "breaking change"
./publicar.sh --dry-run minor "just to see"   # shows what it would do
```

Or, via the npm scripts:

```bash
npm run release:minor -- "message"
npm run release:patch -- "message"
```

**What it does, in order:**

1. checks clean repo, `main` branch, `node`/`npm`/`gh` present, and credentials
2. bumps the **agent** version (`package.json` + `agente/agent.js` +
   `agente/teste-trava.cjs` + README badge) and computes the **repo tag**
3. runs `node agente/teste-trava.cjs` — if it fails, everything stops
4. `git commit` + `git tag` + `git push`
5. `npm publish` — `npx` starts serving the new version on its own
6. `gh release create` with the body following the previous ones' template and `agent.js`
   attached

**Version rule:**

| | Where | Example |
|---|---|---|
| Agent / npm | `package.json` + `agente/agent.js` | `1.14.0` → `1.15.0` |
| Repo (tag) | GitHub | `v2.9.0` → `v2.10.0` |

Bump `patch` on the agent → bump `patch` on the repo tag. Bump `minor`/`major` on
the agent → bump `minor` on the repo tag.

**Custom release notes:** copy
[`RELEASE_NOTES.exemplo.md`](RELEASE_NOTES.exemplo.md) to
`RELEASE_NOTES.md` (at the root) and write whatever you want. The first line becomes
the release title summary. The file is local (it is in `.gitignore`) — it does not
go to the repo. Without it, the script builds the automatic body from the commits
since the last tag.

**Credentials:** `npm` uses `~/.npmrc`; `gh` uses `gh auth login` (or
`GH_TOKEN` in the environment).

> ATTENTION: npm propagates in ~5-20 min. Right after publishing, `npm view
> ponte-local versions` may still show only the old version — that is normal.

## Security

Found a vulnerability? **Do not open a public issue.** Follow the
[security policy](SECURITY.md) and report it privately.

## License

[MIT](LICENSE) © micsxnn
