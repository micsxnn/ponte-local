# Ponte Local — Agent

This agent connects your computer to the "Bridge": a channel through which I (the AI in
our conversation) can see and organize your files **from inside my VM**, without you
having to copy anything manually.

## How it works

1. The agent runs on your PC and asks the relay (once every 1.5 s):
   "any new command?"
2. When I send a command, the agent executes it **locally on your disk**.
3. The result (listings, paths, confirmations) comes back through the bridge.
   **Nothing leaves your PC on its own** — the CONTENT of a file only
   travels (in base64) when YOU ask for it (`pegar`/read_binary), on demand.

## Requirements

- **Windows 10/11** or **Linux** with Node.js 18+:
  - Linux (Arch/CachyOS): `sudo pacman -S --needed nodejs`
  - Windows: `winget install OpenJS.NodeJS.LTS` (or the installer from nodejs.org)
  - Windows: just installed Node? **Close and reopen PowerShell** before running the agent — only new windows see `node` in the PATH
- **Only if you want a screenshot** (`screenshot` / `screenshot_window`): the rest
  of the agent needs nothing beyond Node, but capturing uses a
  tool that the distro already ships.
  - **Windows:** nothing to install (PowerShell + System.Drawing are native)
  - **Linux X11:** `sudo pacman -S --needed imagemagick xdotool`
    (or `scrot`, or `maim`)
  - **Linux Wayland/KDE:** `sudo pacman -S --needed spectacle`
    (Hyprland: `hyprshot` · GNOME: `gnome-screenshot`)
  - **Termux:** `pkg install termux-api`
  - On Wayland the focused window is captured (the compositor does not expose
    windows generically) — on X11 and Windows the requested window comes out exactly
- **Only if you want the AI to type on your keyboard** (`keyboard_type`,
  `keyboard_key`): it also needs a system tool.
  - **Windows:** nothing to install (PowerShell + SendInput are native)
  - **Linux Wayland:** `sudo pacman -S --needed ydotool`, then
    `sudo usermod -aG input $USER` (log back in)
  - **Linux X11:** `sudo pacman -S --needed xdotool`
  - **macOS:** `brew install cliclick`
  - Typed text goes through the same anti-catastrophe lock: `rm -rf /`
    typed into a terminal is refused just like when executed.
- **Only if you want the AI to move your mouse** (`mouse_move`, `mouse_click`,
  `mouse_scroll`, `mouse_drag`): it also needs a system tool.
  - **Windows:** nothing to install (PowerShell + user32 are native)
  - **Linux X11:** `sudo pacman -S --needed xdotool`
  - **Linux Wayland:** `sudo pacman -S --needed ydotool`, then
    `sudo usermod -aG input $USER` (log back in) and
    `systemctl --user enable --now ydotool`
    (`xdotool` on Wayland only moves the XWayland cursor — it does not work)
  - **Termux:** `pkg install termux-api`
  - **macOS:** `brew install cliclick`
  - A click can press destructive buttons on screen — the AI reads the screen
    before clicking and asks you when the target is serious.

## How to run (first time)

### Option A — `npx` (recommended, installs nothing)

> **This `npx` is yours (the user's).** The AI operating in the VM uses
> `npx ponte-local skill` (or `npx ponte-local acoes`) — a read-only
> command, which starts nothing on your PC. Yours is `start`, which starts
> the agent with the anti-catastrophe lock active.

Open the terminal (Linux) or PowerShell (Windows) and paste the command you were
given in the chat — it already comes with the URL and token filled in:

```bash
npx ponte-local start --server https://SEU-LINK-DE-PREVIEW --token SEU_TOKEN --save
```

The first time, `npx` downloads the package and runs it. `--save` records the config, and
from then on it is just:

```bash
npx ponte-local start
```

The config lives in `~/ponte-agent/ponte.config.json` (permission 0600 — only you
can read it). Set `PONTE_HOME` if you want to change that folder.

> `npx` needs internet the first time (it downloads the package) and Node 18+.

### Option B — manual (without `npx`)

1. Open the terminal in the folder where this file is (on Windows, PowerShell).
2. Run the command I gave you in the chat:

   **Linux:**

   ```bash
   node agent.js --server https://SEU-LINK-DE-PREVIEW --token SEU_TOKEN --save
   ```

   **Windows (PowerShell):**

   ```powershell
   node agent.js --server https://SEU-LINK-DE-PREVIEW --token SEU_TOKEN --save
   ```

   `--save` records the configuration, so from then on it is just:

   ```bash
   node agent.js
   ```

3. Leave the window open. When the agent connects, its banner shows mode,
   scope, and protections — and on the AI's side the status already answers `connected:true`.
   (The relay panel, when it exists, is just a minimal viewer — machine specs
   and connection light; nothing about the installation depends on it.)

To stop: `Ctrl+C` (if a task is in progress, the report is generated
before exiting — nothing is lost). To start again: `npx ponte-local start`.

**On Windows**, after the first setup, prefer `rodar.bat` (double
click) — see the section below. It fixes a classic Windows console
problem that used to freeze the agent.

## One bridge, several machines — each with its own token

If more than one of your computers connects to the same bridge (e.g. a Linux notebook and
a Windows PC), **each machine gets ITS OWN token** — the AI delivers a
different one in the private chat when installing each one. The token defines the "lane"
of the relay: your machine's command queue is independent of the
others' queues, and a command intended for one machine **never runs on another**.

Need to change a machine's token (migration, rotation)? Two ways,
both with the agent restarting on its own right after:

- restart with the new token: `npx ponte-local start --token NOVO_TOKEN --save`
- or edit `ponte.config.json` (the `"token"` field) and restart the agent.

On Windows, day-to-day use is still through `rodar.bat` — changing the token is
a command in PowerShell, once only.

## Windows without freezing (rodar.bat + watchdog.bat)

**The problem:** the Windows console has "QuickEdit Mode". A click
inside the window enters selection mode and **freezes node's output — the agent stops responding while the window looks normal** until you
press Enter or click again. It was the likely cause of freezes with
the window open.

**The ready-made solution (two files in the agent folder):**

- **`rodar.bat`** (double click) — the right way to run on Windows:
  - turns off QuickEdit for new consoles (`reg add HKCU\Console ... QuickEdit = 0`);
  - sends ALL agent output to `ponte-agent.log` instead of the console —
    with node not writing to the console, no click has any effect on it;
  - the window can stay minimized; to stop, close it.
  - The first time it warns you: the configuration (`--server`/`--token`/`--save`)
    is still a command in PowerShell, once only.
- **`watchdog.bat`** (leave it open, you can minimize it) — every 30 s it checks whether
  a `node agent.js` is running; if there is none, it restarts `rodar.bat` on its own.
  Against a dead agent. (Against freezing, the protection is the file log
  from `rodar.bat` — the watchdog does not need to detect a hang.)

If you prefer plain PowerShell: without `rodar.bat`, turn off QuickEdit by hand
(console Properties → uncheck "QuickEdit Mode"), or run
`reg add HKCU\Console /v QuickEdit /t REG_DWORD /d 0 /f` and reopen the console.
In Windows Terminal the problem does not exist (there is no QuickEdit).

## What the agent CAN do (fixed list — nothing beyond this)

| Action             | What it does                                                       |
| ---------------- | ------------------------------------------------------------------ |
| `ping`           | Identifies the machine (user, CPU, RAM, home, active mode)          |
| `list`           | Lists the contents of a folder                                      |
| `tree`           | Tree view of folders (up to 4 levels)                               |
| `file_info`      | Tells the REAL type of a file (png, pdf, exe, mp4, zip…) from its content + encoding if it is text |
| `read_text`      | Reads text from files of ANY size, in chunks (follow `proximoOffset`); detects utf-8, cp1252, utf-16 and latin1 |
| `write_text`     | Creates/overwrites text files (the old one goes to the trash)       |
| `read_binary`    | Reads binary in base64 in chunks — a file of any size               |
| `write_binary`   | Receives a binary file (up to 8 MB) from the bridge                 |
| `search`         | Searches by name or by content across the whole home                |
| `mkdir`          | Creates folders                                                     |
| `move`/`rename`  | Moves/renames files and folders                                     |
| `delete`         | Sends to the **agent's trash** (never really deletes)               |
| `restore`        | Restores an item from the trash                                     |
| `organize_plan`  | Generates an organization plan by file type                         |
| `apply_plan`     | Executes the plan (with undo)                                       |
| `duplicates`     | Finds duplicate files by size + hash                                |
| `disk_usage`     | Shows the folders that take up the most space                       |
| `undo_last`      | Undoes the last reversible action                                   |
| `free_space`     | Shows free disk space                                               |
| `mouse_position` | Where the cursor is now (x, y) and the screen size |
| `mouse_move`     | Moves the cursor to a position (without clicking) |
| `mouse_click`    | Clicks at a position — left, right, or middle button, single or double |
| `mouse_scroll`   | Scrolls the page up, down, left, or right |
| `mouse_drag`     | Drags from one position to another |
| `keyboard_type`  | Types text on your keyboard (the text goes through the anti-catastrophe lock) |
| `keyboard_key`   | Fires a key or shortcut (enter, backspace, ctrl+c...). Paste and TAB are blocked |
| `screenshot`     | Takes a screenshot of the whole screen and returns the image in base64 (`format:"jpg"` makes it much smaller) |
| `screenshot_window` | Takes a screenshot of ONE window (the one in focus, or the one matching `window_title`/`window_class`/`window_id`) |
| `run_command`    | Executes a shell command. Depends on the mode (see below): **supervised** asks for `s/N` in the terminal; **autonomous** executes directly, except catastrophic patterns |
| `god_mode`       | Turns god mode on/off (the AI asks here in the chat and you accept). Turning it off returns the agent to the previous mode |
| `skill_update`   | Forces an update of the skill package (spec, machine variant, manual, and new resources). The agent already does this on its own, at boot and every 60 s |
| `task_done`      | Closes the task: the agent writes `relatorio-ponte.txt` with what was done (the summary the AI sends) and opens it on your screen (the AI sends it when it finishes) |

## The 3 run_command modes

| Mode | How to enable | What happens |
| ---- | ----------- | -------------- |
| **Off** (default) | — | No shell command runs. File operations only. |
| **Supervised** | `npx ponte-local start --allow-run --save` | Each command appears in a box in the terminal and only runs with `s` + Enter (60s to answer). |
| **Autonomous** | `npx ponte-local start --auto --save` | The AI executes commands ON ITS OWN, without asking. The terminal only records `[AUTO] $ command`. An anti-catastrophe lock always refuses: `rm -rf` on root/home/system, `mkfs`, `dd` on a disk, fork bomb, `wipefs`, `shred` on a device. |

Permission escalation is always PHYSICAL: it is you who types `--allow-run`
or `--auto` in YOUR terminal — the AI cannot enable modes on its own.

## Supervised mode — detail

1. You restart the agent with `--allow-run --save` (once only; it stays saved)
2. When the AI proposes a command, it appears in a box in the agent's terminal
3. You read the command and type `s` (execute) or `n`/Enter (refuse)
4. No answer in 60s = automatically refused
5. The command's output comes back through the bridge for the AI to analyze

The lock is physical: the command only runs if YOU press Enter on YOUR keyboard.
If the agent runs in the background (without a terminal), nothing is executed.

## god mode (optional — the decision is yours, in the chat)

**god mode** turns off the `s/N` confirmations for `run_command`: the AI starts
executing commands without you pressing anything. What stays exactly the same, no
matter what: the anti-catastrophe lock (refuses `rm -rf` on root/home/system, `mkfs`,
`dd` on a disk, etc.), sensitive folders blocked, deletion only via the trash
with `undo_last`, and everything recorded in `ponte-log.jsonl`.

- **The AI asks you IN THE CHAT**, right after the bridge connects — nothing about
  typing s/N in the terminal. You accept in the conversation, the AI sends the command and
  done: it stays saved in `ponte.config.json` (`"godMode": true`).
- If you refuse, the AI records the refusal and does not ask again — but
  just ask ("turn on god mode") and it turns it on right away.
- **Turning it off is free and immediate**: the AI sends `god_mode {"enabled": false}`
  or you edit `ponte.config.json`. Turned off, `run_command` goes back to
  the previous mode (supervised asks for `s/N` again).

## The agent and the skill update themselves

**agent.js** also updates itself: every 30 min the agent checks whether there is a new
version in the repo, downloads it, validates it with `node --check`, and leaves it ready. On the **next
boot** it takes effect (the previous one stays as `agent.js.bak`).

```
  ┌──────────────────────────────────────────────┐
  │  Nova versao do agente: v1.20.3              │
  └──────────────────────────────────────────────┘
    Baixada e validada. Reinicie o agente para usar.
```

It is pure Node — it works the same on Linux, Windows, macOS, and Termux. If you
installed with `npx`, `npx` itself already grabs the new version from npm.

### The skill updates itself (and it is a whole package)

The skill is a **package** of files, not a loose `.md`: the main spec, the
"inside the machine" variant, the manual, and new resources. The repo publishes
a manifest listing everything — and the agent downloads the whole package on its own (at
boot and every 60 s).

When it changes, you see it in the terminal:

```
  ┌──────────────────────────────────────────────┐
  │  Skill atualizada: v4.3.0 -> v4.4.0          │
  └──────────────────────────────────────────────┘
    4 arquivo(s) atualizado(s) (incluindo 2 novo(s))
    A IA ja usa a versao nova. Nada a fazer.
```

To force it right away, or to also update `agent.js`:

```bash
npx ponte-local update
```

Or ask the AI to send `{"action":"skill_update","args":{}}`.

The agent downloads the latest package from the repo at boot and every 60 s and saves
it here in its folder (`SKILL.md`, `LEIA-ME.md`, and the
`skill/` folder with the resources). It is the current version of the instructions for any AI
operating the bridge — no copying by hand. To force it right away, the AI sends
`{"action":"skill_update","args":{}}` and gets back the old version, the
new one, and the file list. `ping` also shows the package version.

## Task report (the AI closes with `task_done`)

Who decides the task is finished is the AI — but since v1.10.0 there is a safety
timer: a task stopped for more than 3 minutes (env `PONTE_TAREFA_GAP_MS`)
closes on its own and the report opens even without `task_done` (the agent as a service
never "forgets" the report again). When it finishes
the work, it sends the `task_done` command with a `resumo` in text of what was
done, and the agent, right away, writes `relatorio-ponte.txt` in its folder and opens
it on your screen: duration, active mode, how many commands ran, and, in plain
language, **WHAT WAS DONE** — no command list. If something went wrong,
a "FALHAS" section appears at the end. When the NEXT TASK starts, the agent
closes the previous report window on its own and deletes the txt (also at agent
boot); stopping with `Ctrl+C` while a task is open generates the report before
exiting. If `abriuRelatorio:false` appears, there was no work command.

Exact commands it uses to open it, by platform:

- **Windows:** `start "" "relatorio-ponte.txt"` (fallback: `explorer.exe`)
- **Linux:** `xdg-open relatorio-ponte.txt` (fallbacks: `gio open`, `kde-open5`, `kde-open`)
- **macOS:** `open relatorio-ponte.txt`

Without a graphical environment (SSH, server), it just saves the file and warns in the terminal.

## Updating the agent by hand (exact commands)

**The easiest way is `npx ponte-local update`** — it downloads the new `agent.js` AND the
whole skill package and applies both:

```bash
npx ponte-local update
```

`agent.js` can also be swapped by hand:

- **Linux:** `cd ~/ponte-agent && bash atualizar.sh` — or directly:
  `curl -fso agent.js https://raw.githubusercontent.com/micsxnn/ponte-local/main/agente/agent.js`
- **Windows (PowerShell):**
  `curl.exe -fso agent.js https://raw.githubusercontent.com/micsxnn/ponte-local/main/agente/agent.js`

Then just stop (`Ctrl+C`) and restart (`npx ponte-local start`).

## What the agent NEVER does

- **With run_command off** (default): it executes no shell command
- **In supervised mode**: no command runs without you typing "s" in the terminal — and each command appears in full beforehand
- **In autonomous mode**: commands run without confirmation, BUT the anti-catastrophe lock refuses the ones that destroy the system at once (on Windows: `format`, `diskpart`, `rd /s` on a drive root, etc.), and EVERYTHING stays recorded in `ponte-log.jsonl`
- **In god mode**: same as autonomous — no `s/N`, but the anti-catastrophe lock keeps refusing destruction patterns, and activation only happened because you accepted in the chat
- It accesses nothing outside your home (file actions)
- It does not touch sensitive folders: `.ssh`, `.gnupg`, `.config`, `.password-store`,
  `.aws`, `.kube`
- It does not delete files permanently (always trash, always recoverable)

## Files generated here

- `ponte.config.json` — server, token, scope, and god mode (created with `--save` / questions)
- `ponte-log.jsonl` — local record of everything that happened, with undo
  information
- `SKILL.md` — the bridge's latest instructions, downloaded on their own from the repo
- `ponte-agent.log` (only on Windows, via `rodar.bat`) — the agent output that
  would go to the console; that is where you look if something seems odd

You can read both with any editor. The agent's code is a single file
and is open — it is worth checking.
