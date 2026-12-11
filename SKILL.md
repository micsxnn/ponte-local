---
name: ponte-local
description: >-
  Operate the user's PC (Windows or Linux) remotely from chat. Install the
  bridge (Next.js relay + zero-dependency Node.js agent), show the user
  what they need to install, validate the connection and run file and
  command operations, with supervised/autonomous modes, trash with undo,
  anti-catastrophe lock and one lane per machine (each PC with its own
  token and queue — a command for one machine never runs on another). Use
  when the user asks you to work on their computer: organize files,
  search for things, run commands, change desktop settings, automate
  local tasks, read files of any format or size (chunked reading), with
  optional god mode (run_command without s/N confirmations — the AI
  asks the user IN CHAT right after connecting and enables it; nothing
  in the terminal) and a skill the agent updates itself from the repo. If
  the bridge is already up, any AI (Claude, Manus…) operates with only
  the URL and the ADMIN_TOKEN — without hosting anything.
---

<!-- skill-version: 4.9.0 -->

# Ponte Local — remote operation of the user's PC

## WHICH COMMAND IS MINE? (read before anything else)

The `ponte-local` package is **hybrid**: the same `npx` serves two
opposite sides. **You, the AI, run the AGENT-side command — on your VM, on
your server. NEVER the user-side one.**

| | **YOURS (agent, on the VM)** | **THE USER'S (on the physical PC)** |
|---|---|---|
| **Command** | `npx ponte-local skill`<br>`npx ponte-local acoes` | `npx ponte-local start` |
| **What it does** | prints the spec and the actions manual | starts the local agent |
| **Does it execute?** | **NEVER** — read-only | **YES** — it is the only side that executes |
| **Does it write config?** | never | yes (`~/ponte-agent/`) |
| **Does it open a socket?** | never | yes (talks to the relay) |

**YOUR COMMANDS (use these):**

```bash
npx ponte-local skill                  # the complete specification of this skill
npx ponte-local skill <section>        # one section: skill operacao, skill acoes,
                                       #   skill instalacao, skill relay, skill url,
                                       #   skill 5-leis, skill referencia, skill
                                       #   seguranca, skill apendice-a, skill terminal
npx ponte-local skill --lista          # index of the sections
npx ponte-local acoes                  # manual of the 31 actions (mouse, screen, files...)
npx ponte-local acoes mouse_click      # detail of ONE action
npx ponte-local acoes --json           # all actions in JSON
```

**THE USER'S COMMAND (NOT yours — tell them to PASTE it into their terminal):**

```bash
npx ponte-local start --server https://URL_DA_PONTE --token TOKEN_DA_MAQUINA_X --auto --save
```

**NEVER run `npx ponte-local start` on your VM.** `start` starts a local
agent, engages the anti-catastrophe lock and opens an outbound bridge — it is
the **instruction for the user's terminal**, not for you. If the bridge needs
to be installed, you **deliver the command** (the Delivery Block of Step 4)
and the user pastes it. If the bridge is already up (Appendix A), you do not
even need it: you operate only via `curl` to the API.

You **never** execute anything on the user's PC directly: you **enqueue
commands** (`POST /api/ponte/cmd`) and the agent that is there executes them — with
its lock, its scope and its trash. Your spec and the actions manual come out
through the read command, on your side.

## 0. The bridge in 60 seconds

Three characters:

- **RELAY** — the hub. A Next.js app running on a server (VM, platform
  preview or VPS). It stores the command queues and the results.
- **AGENT** — the butler. A single file, `agent.js`, with no dependencies, running
  on the user's PC. It **polls** (checks from time to time, every 1.5 s) the
  relay, executes whatever arrives and returns the result. It only opens an
  **outbound** connection — no open port, firewall, port forwarding or VPN.
- **YOU** — the AI reading this. You operate over HTTPS with `curl` (or `ponte.py`),
  from anywhere in the world.

```
┌──────────────┐   poll (1,5s)    ┌─────────────────────┐   admin    ┌──────────┐
│  User's PC    │ ◄──────────────► │ relay Next.js       │ ◄────────► │   YOU    │
│  agent.js     │  GET  /poll      │ /api/ponte/*        │ inject cmd │ (AI that │
│ (zero deps)   │  POST /result    │ public https URL    │ + read res │ reads it)│
└──────────────┘                  └─────────────────────┘            └──────────┘
```

The cycle of ONE command: you do `POST /cmd` saying the **lane** → the lane's agent
polls, executes → replies `POST /result` → you read it in
`GET /results?since=N`. Done.

**Lane** is the private line that connects you to ONE machine: 1 machine = 1 token =
1 lane = 1 queue. A command meant for one machine never runs on another.

**Glossary** (the terms below are used throughout the file):

| Term | Meaning in 1 sentence |
|---|---|
| `relay` | the hub (Next.js) that stores queues and results, hosted on a server |
| `agente` | the `agent.js` on the user's PC; it executes and returns |
| `lane` | the queue of ONE machine; the name comes from the suffix of `PONTE_TOKEN_<NOME>` |
| `poll` | the agent checking the relay every 1.5 s ("anything for me?") |
| `token` | a 24+ character password; one per machine (`PONTE_TOKEN_*`) + one of yours (`PONTE_ADMIN_TOKEN`) |
| `ADMIN_TOKEN` | YOUR operator token — used in the `x-ponte-admin` header |
| `.env` | the relay's variables file on the server; that is where tokens are born (on hosting that clears `.env`, they are born in `.env.ponte` — see Step 2) |
| `/status` | the operator's private panel (JSON): version, lanes, who is connected |
| `chat` | a separate channel per lane for the user to send text/image and for you to reply (it is not `/cmd`) |
| `pedaço` / `proximoOffset` | sliced file reading; each response brings the offset of the next chunk |
| `modo deus` | the agent stops asking s/N for `run_command`; enabled only with the user's acceptance IN CHAT |
| `trava anticatástrofe` | a PHYSICAL block in the agent of destructive commands (see Law 4) |
| `s/N` | confirmation box that appears in the user's terminal in supervised mode (60 s) |

**Say it like this to the user (2-sentence introduction):**
> "I installed a little program there that lets me organize files and run commands
> on your PC from our chat. It only makes outbound connections to my server —
> it does not open a port on your computer, it does not need a VPN or any change to the router."

## 1. THE 5 LAWS — they outweigh everything that follows

**Law 1 — Every task ends with `task_done`.** Last action of every task,
without exception:

```json
{"action":"task_done","args":{"resumo":"O QUE foi feito, em 1-4 linhas, linguagem simples para o usuário"}}
```

The agent writes `relatorio-ponte.txt` and opens it on the user's screen with the
**O QUE FOI FEITO** section (your summary, without a list of commands) and **FALHAS** (only if
something went wrong). For them, "the bridge worked" = the window opening. Agent
safety nets (they are not a license to forget): a 3 min pause between
commands closes the task by itself (env `PONTE_TAREFA_GAP_MS`, minimum 1 s) and
the agent shutting down generates the report before exiting. The next task closes the previous
window and deletes the txt; the agent's BOOT ALSO deletes the previous txt even if it
never opened — on a machine without a graphical interface, save the contents of the txt
BEFORE restarting the agent (it is the only copy; the path is printed in the
terminal). `ping` and `task_done` do not count
as work; `task_done` with no work command returns `abriuRelatorio:false`.
**Say it like this, on the first task:** "when I finish, a report
window will open on your screen. If it does not open, let me know."

**Law 2 — Every command goes on the right machine's lane.** `POST /cmd` REQUIRES
`"lane":"<nome>"` (without a lane the relay REJECTS it). Do not invent a name: `/status`
shows the lanes that exist and which machine is on each one
(`lanes.<lane>.agentInfo.maquina`). Before aiming, check
`conectado:true` on the target lane.

**Law 3 — god mode is asked about IN CHAT.** As soon as you connect, send a
`ping`: if it comes back `modoDeus:false` and `godModeDeclined:false`, ask HERE in the
conversation — never anything typed in the user's terminal:

> "want to enable god mode? With it I run commands without asking s/N — the
> trava anticatástrofe, the trash and the log still apply."

Accepted → `god_mode {"enabled":true}` and confirm. Declined →
`god_mode {"declined":true}` (it stays recorded and you do not ask again; a
new acceptance clears the refusal). Turning it off is free, with no question:
`god_mode {"enabled":false}`. The user's acceptance IN CHAT also enables
`run_command` on a bridge installed without `--auto`/`--allow-run` — the decision
is always theirs, it is just the terminal that needs no flag.

**Law 4 — The anti-catastrophe lock is unpassable WHERE IT RUNS.** It
covers **dangerous action**, not just dangerous text: `rm`/`mv` with glob, `mv` of a
system target, `sudo` with flags (`-n`, `-i`, `-u`), `bash -lc '...'`,
`eval`, `python -c`/`perl -e`/`node -e`, `source ./x.sh`, alias, `!!`,
**command via variable** (`r=rm; $r -rf /`), **binary alias**
(`busybox rm -rf /`), **shell loop** (`for f in /etc/*; do rm -rf $f; done`),
**`awk system()`**, **`cd` outside home**, **writing to a system
file** (redirect, `tee`, `truncate`, `install`, `dd of=`),
reading `/etc/shadow` or `~/.ssh`/`~/.aws`/`~/.npmrc`,
reading the agent's config/log (including via glob, folder or `find -exec`),
`cmd /c rd /s`,
PowerShell aliases (`rm`, `rd`, `del`, `erase`), `$env:windir`, `reg
delete`, `net user`, `takeown`, `icacls`, `bcdedit`. If the action **looks**
destructive and the lock did not catch it, **confirm with the user** instead of
executing. It runs in
autonomous mode and in god mode — in those two, not even god mode bypasses it, not even
approval. In SUPERVISED mode the lock does NOT run: the protection there is the user,
who approves each command with `s`. Blocked by the lock: fork bomb, command
expansion (`$( )`, backtick, `>( )`), `mkfs`, `wipefs`, `dd of=` and `shred` on a
classic device (`sd*`, `nvme*`, `mmcblk*`, `hd*`, `vd*`, `loop*`),
writing to `/dev/*`, `find -delete`, `xargs` with a destructive command (with or
without flags in the middle), pipe to an interpreter (`| sh`, `| python`…), `curl | sh`,
`chmod/chown -R` on a system folder, `rm -r` on `/`, `/*`, `/home`, `~`,
`$HOME`, `/boot`, `/etc`, `/usr`, `/var`, `/lib`, `/opt`, `/mnt`, `/media`,
unresolved variable, `.`/`..` and the literal home. Windows: `format`,
`diskpart`, `cipher /w`, `vssadmin delete shadows`, `rd|rmdir /s` and `del /s`
(flag in any position), `Remove-Item -Recurse` and the `ri` alias at a drive
root, `C:\Windows`, `C:\Program Files` (including `C:\PROGRA~1`),
`%USERPROFILE%` and the literal home. The list above is what is BLOCKED — a pattern
outside it has no guarantee: before an unusual destructive command (non-standard disk,
`/dev/mapper/…`, exotic eraser), confirm the target with the user
IN CHAT. **Never try to bypass it.**

**Law 5 — No token ever leaks.** Tokens live in the relay's `.env` and go to the
user a single time, IN PRIVATE CHAT, **one block per machine** (only that
machine's token). Never in a repo, screenshot, log or public chat. A token that
appeared in a versioned file is a BURNED token: generate another one
(`openssl rand -hex 16`), swap it in `.env` and reinstall on the machine. `/status` is
private: it answers 401 without the `x-ponte-admin` header — the panel page opens
with a login screen (200), whoever validates the token is the API behind it — and nothing is
revealed without a token, not even that the machines exist. The `?admin=` shortcut is gone (a token in a
URL ends up recorded in a gateway log) — it is header only.

## 2. Is the bridge already up?

If another session, another AI or another platform already installed the bridge, you do not
host anything or generate a token: go straight to **Appendix A** with the public URL and the
ADMIN_TOKEN the user has. The rest of this chapter is for whoever is
setting up the bridge now.

## 3. Prepare from scratch — follow the sequence

The steps below are THE ORDER. Do not skip; each one validates the previous one.

### Step 0 — Two questions before anything else

1. **Does the bridge already exist?** (chapter 2 — yes → Appendix A and stop here.)
2. **Is the user's PC Windows or Linux (which distro)?** The commands change
   completely. Ask, never assume.
   **Say it like this:** "is your PC Windows or Linux? If it is Linux, which distro
   (Ubuntu, Arch/CachyOS…)?"

**What the user will do during installation (announce it right away):**
> "You will paste 1 or 2 command blocks I send you; if it is Windows and
> Node is being installed now, close and reopen PowerShell again halfway
> through; leave the agent window open; and, while I am working there,
> press `s` or `n` in a box that may appear. At the end of each task a
> report window opens by itself."

### Step 1 — Get the repo and know what each folder is

```bash
# WHERE: on your server/VM
git clone https://github.com/micsxnn/ponte-local.git
```

```
ponte-local/
├── SKILL.md            ← this file (instructions for you, AI)
├── agente/             ← PC SIDE: agent.js (the whole agent), LEIA-ME.md,
│                          rodar.sh, atualizar.sh, rodar.bat, watchdog.bat,
│                          teste-trava.cjs
├── relay/              ← SERVER SIDE: ponte-store.ts, api/<rota>/route.ts,
│                          painel/, RESTAURAR.md (rebuild the relay after
│                          a preview VM reset)
└── operador/           ← your CLI on the VM: ponte.py, teste-pegar-mock.py
```

### Step 2 — Relay up

**SERVER prerequisites** (where you run it): Node.js 18+, `openssl`, and a
public HTTPS URL (Step 3). Python 3 is optional (only for `ponte.py`).

```bash
# ONDE: no seu servidor/VM — crie o projeto e copie os arquivos do repo
CI=1 npx create-next-app@latest ponte-relay --typescript --app --no-eslint --src-dir --import-alias "@/*"
cd ponte-relay
```

| Repo file                   | Destination in the Next.js project     |
|-----------------------------|----------------------------------------|
| `relay/ponte-store.ts`      | `src/lib/ponte-store.ts`               |
| `relay/api/poll/route.ts`   | `src/app/api/ponte/poll/route.ts`      |
| `relay/api/result/route.ts` | `src/app/api/ponte/result/route.ts`    |
| `relay/api/cmd/route.ts`    | `src/app/api/ponte/cmd/route.ts`       |
| `relay/api/results/route.ts`| `src/app/api/ponte/results/route.ts`   |
| `relay/api/status/route.ts` | `src/app/api/ponte/status/route.ts`    |
| `relay/api/download/route.ts`| `src/app/api/ponte/download/route.ts` |
| `relay/painel/page.tsx`     | `src/app/page.tsx`                     |
| `agente/agent.js`           | `download/ponte-agent/agent.js` (a rota `/api/ponte/download` serve este caminho) |

**Next.js 16+:** edit `next.config.ts` and set `cacheComponents: false`
(and remove `partialPrefetching: true` if it exists) — otherwise the routes break with
*"Route segment config "dynamic" is not compatible"*.

**Tokens: one per machine, in `.env`** (Next reads it on its own; nothing hardcoded).
Generate first, paste after — `.env` doesn't run commands:

```bash
# ONDE: no seu servidor/VM — gere um valor por linha (copie cada saída)
openssl rand -hex 16
```

```ini
# ONDE: no seu servidor/VM — arquivo .env do projeto (a pasta do relay)
# NÃO ponha comentário na MESMA linha do valor: o comando de validação
# abaixo faz cut no "=" e um "# ..." na linha suja o header (401 falso).
PONTE_ADMIN_TOKEN=cole-aqui-o-valor-gerado
PONTE_TOKEN_MAQUINA_1=cole-aqui-o-valor-gerado
# PONTE_TOKEN_MAQUINA_2=cole-aqui-o-valor-gerado   ← só se houver 2ª máquina
```

> **Hosting that wipes credentials from `.env`?** Some platform sandboxes/VMs
> do this — the relay reloads and the lanes drop (the "token that
> disappears all the time"). On those, use the **eternal tokens** mechanism: the tokens
> live in a sibling file `.env.ponte` (which those platforms ignore) and are
> **exported into the process environment** by the repo's `relay/iniciar-relay.sh`
> (it brings it up, waits, and validates the relay; `--reiniciar` forces it). In this mode
> `.env` stays WITHOUT `PONTE_*` on purpose — correct state, not a defect:
> do NOT re-add them. The commands below work in both modes (the `grep`
> queries `.env` and `.env.ponte`).

Load the admin token NOW — the curls in Steps 2, 3, and 5 use
`$PONTE_ADMIN_TOKEN` (exporting it only in § 4 is too late):

```bash
# ONDE: no seu servidor/VM (na pasta do relay)
export PONTE_ADMIN_TOKEN=$(grep -hE '^PONTE_ADMIN_TOKEN=' .env .env.ponte 2>/dev/null | head -n1 | cut -d= -f2-)
```

**Lane name rules (where EVERY agent gets confused — read slowly):**

- The lane name comes from the variable's **suffix**, in lowercase:
  `PONTE_TOKEN_MAQUINA_1` creates the lane `maquina_1`. Want `escritorio`?
  `PONTE_TOKEN_ESCRITORIO`.
- The suffix only accepts **A-Z, 0-9, and `_`** — an environment variable does NOT accept
  hyphens. A lane "maquina-1" will never exist; the right one is `maquina_1`.
- SIZE ceiling: the lane (lowercase suffix) is at most 32 characters —
  a longer suffix is discarded SILENTLY at boot; symptom: "lane sem token" with
  the right line in `.env`.
- New machine = new line in `.env` (or in `.env.ponte`, in eternal-tokens
  mode). Never the same token on two machines — the lane IS the machine.
- Legacy aliases that still work (transition from the single token):
  `PONTE_AGENT_TOKEN` → lane `netbook`; `PONTE_TEST_TOKEN` → lane `test`.
- **Changed or created a token in `.env`? RESTART the relay.** The lane is born at boot;
  without a restart `/cmd` answers "lane sem token" and you'll think it's a
  typo. (That's what this list is for restarting: token created, token
  changed, new machine in `.env` — always restart.) In eternal-tokens mode,
  edit `.env.ponte` and restart with `bash relay/iniciar-relay.sh --reiniciar`.

Bring the relay up **in the background right away** (if the session dies, the bridge falls):

```bash
# ONDE: no seu servidor/VM
nohup npm run dev > relay.log 2>&1 &   # porta 3000 (ocupada? PORT=3001 npm run dev)
# hospedagem que limpa .env? em vez do nohup acima:
bash relay/iniciar-relay.sh            # sobe com os tokens no ambiente do processo
```

Did it come up on another port? Swap `3000` in ALL the commands that follow — validation
curls, the Step 3 tunnel, and the § 4 examples (the `ponte.py` `PONTE_URL`
also points to `http://127.0.0.1:3000` by default).

Validate **locally**:

```bash
# ONDE: no seu servidor/VM
curl -s -H "x-ponte-admin: $(grep -hE '^PONTE_ADMIN_TOKEN=' .env .env.ponte 2>/dev/null | head -n1 | cut -d= -f2-)" \
  http://127.0.0.1:3000/api/ponte/status
# esperado: {"ok":true,"connected":false,"lanes":{...},"version":"..."}
# SEM o header: 401 — o status é privado. 401 COM header? valor sujo
# (comentário na linha do .env) ou .env não recarregado — reinicie o relay.
# HTML 500? Veja o cacheComponents acima.
```

Relay state persists in `.ponte-estado.json` (pending queue, latest
results, specs): editing the file / restarting Next doesn't cut off history, and the
"connected" window is 45 s (a network hiccup doesn't switch the light off). To choose
the state folder on a VPS/container: `PONTE_DATA_DIR`.

### Step 3 — Public URL: discover it, validate it, never guess

The agent needs a public HTTPS URL that reaches the relay. Discover it in THIS
order — never test invented candidates (wrong URL = 404 and wasted time):

1. **Platform context** (ONLY valid in a platform preview, like
   z.ai/space-z): the URL is `https://preview-chat-<CHAT_ID>.space-z.ai/` — the
   `CHAT_ID` comes in the metadata of every message in the conversation. Deterministic;
   no guessing. On a VPS or another platform, skip straight to 2 or 3.
2. **Environment variables:** `env | grep -iE 'preview|url|host|domain|bot'`.
3. **Ask the user** — **Say it like this:** "paste me the preview URL that
   shows up at the top of your browser".
4. **Plan B — tunnel without an account:**

```bash
# ONDE: no seu servidor/VM — túnel em SEGUNDO plano (primeiro plano trava o shell)
curl -fLo cloudflared https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64
chmod +x cloudflared
nohup ./cloudflared tunnel --url http://localhost:3000 > tunel.log 2>&1 &
grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' tunel.log | head -1
# ngrok também serve; exige conta
```

ATTENTION: The trycloudflare URL **CHANGES every time the tunnel runs**: if it drops, the bridge
drops — bring it back up and reconnect the agent with `--server NOVA_URL --save` (§ 6). That's
why a platform URL or fixed domain always beats the tunnel.

Validate local AND public in a single block (same JSON in both = routing OK):

```bash
# ONDE: no seu servidor/VM
curl -s http://127.0.0.1:3000/api/ponte/status -H "x-ponte-admin: $PONTE_ADMIN_TOKEN"  # relay no ar
curl -s https://URL_DA_PONTE/api/ponte/status   -H "x-ponte-admin: $PONTE_ADMIN_TOKEN" # roteamento externo OK
# ambas sem header → 401. Local ok + público 404 = problema de roteamento/gateway.
```

**Step 3 gate — cross it only with all 3 PROOFS:**

1. `curl` LOCAL returns JSON `ok:true`;
2. `curl` PUBLIC returns the SAME JSON;
3. `curl -fsS https://URL_DA_PONTE/api/ponte/download | head -c 40` returns
   **JavaScript** (starts with `const`/`#!`…), NOT an error JSON — an error JSON
   here = you forgot to copy `agente/agent.js → download/ponte-agent/`
   (Step 2 table).

Without all three, the user's agent will poll into the void — or install an
`agent.js` that isn't even JavaScript.

### Step 4 — Install the agent ON the user's MACHINE

**Two ways. Deliver the `npx` (way A) — it's the official path, installs
nothing, and doesn't depend on the AI assembling any block.**

#### Way A — `npx` (official, recommended)

The agent is the npm package `ponte-local`. `npx` downloads and runs it on the spot:

```bash
npx ponte-local start --server https://URL_DA_PONTE --token TOKEN_DA_MAQUINA_X --auto --save
```

- The first time, if run **without** `--server`/`--token`, `npx` asks for the
  URL and the token in the terminal and saves the config.
- Next times, just `npx ponte-local start`.
- `npx ponte-local help` shows all the options (and both sides).
- The data (config, log, report, downloaded SKILL.md) live in
  `~/ponte-agent/` — **outside** the package, because the `npx` cache is ephemeral.
  `PONTE_HOME` changes that location.

**Say it like this:** "copy and paste this command in the terminal. It downloads the
little program and connects right away. Next time, just `npx ponte-local start`."

#### Way B — manual (without `npx`)

Only if the user says they **can't** use `npx` (or have no internet to
download the package): download `agent.js` and run it with `node` — delivery block
right below.

**Prerequisites on the user's PC:** Node.js 18+ and a terminal. Check/install:

| OS/Distro     | Command to install |
|---------------|-----------------------|
| Windows 10/11 | `winget install OpenJS.NodeJS.LTS` (ou nodejs.org) — `curl.exe` já vem no sistema |
| Arch/CachyOS  | `sudo pacman -S --needed nodejs curl` |
| Debian/Ubuntu | `sudo apt install -y curl && curl -fsSL https://deb.nodesource.com/setup_20.x \| sudo -E bash - && sudo apt install -y nodejs` |
| Fedora        | `sudo dnf install -y nodejs curl` |
| openSUSE      | `sudo zypper install -y nodejs20 curl` |

Check: `node --version` (≥ 18). **Say it like this:** "your PC needs
Node; paste this in the terminal, it takes ~1 min."

**OPTIONAL — only if the AI wants to take a screenshot** (`screenshot` /
`screenshot_window`): the rest of the agent is zero-dependency, but capture
needs a tool the distro already ships. On Windows nothing is needed
(PowerShell + System.Drawing are native). On Linux:

| Session | Package | Window by title? |
|--------|---------|--------------------|
| X11 | `imagemagick` (+ `xdotool`) | sim |
| X11 | `scrot` ou `maim` | não (só tela inteira) |
| Wayland/KDE | `spectacle` | janela em foco |
| Wayland/Hyprland | `hyprshot` | janela em foco |
| Wayland/GNOME | `gnome-screenshot` | janela em foco |
| Termux | `termux-api` | não |

```bash
sudo pacman -S --needed imagemagick xdotool   # Arch/CachyOS
sudo apt install -y imagemagick xdotool        # Debian/Ubuntu
sudo dnf install -y ImageMagick xdotool        # Fedora
```

ATTENTION: **On Wayland** the compositor doesn't expose windows generically: the
`screenshot_window` captures the window **in focus** and warns in `janela.aviso`.
On X11 and Windows the requested window is captured exactly.

**AI RULE — capture depends on the user installing a tool.** The
`screenshot`/`screenshot_window` actions use whatever the distro has; if the action
comes back with "Não consegui capturar a tela" (missing tool), the AI **MUST**:

1. **ask the user** which distro and graphics session
   (`echo $XDG_SESSION_TYPE` → `x11` or `wayland`);
2. **send the install command** from the table above (NEVER invent a
   package: `import` comes from `imagemagick`, `scrot` comes from `scrot`);
3. **wait for the install** and only then repeat the action;
4. **never** work around it with `run_command` and **never** say it captured
   when it didn't.

Offer a no-screenshot path: "if you'd rather not install anything, I'll carry on
without taking screenshots — it works the same".

### The agent and the skill update themselves

**The skill** (whole package, not just one file)

The skill is a **PACKAGE** of files, not a loose `.md`. The repo publishes a
**manifest** (`skill-manifest.json`) that lists everything that must be in
the user's machine:

- `SKILL.md` — the spec that you (the AI) read - `agente/LEIA-ME.md` — the user manual -
`skill/**` — any new resource the repo adds

**Who updates:** - **The agent** (on the user's machine) downloads the whole
package by itself, at boot and every 60 s. A **new** skill file arrives without
needing to change code: the manifest is the source of truth. - **The user** can
force it at any time: `npx ponte-local update` (downloads the new agent + the
whole skill package, including new files).

**When the package changes, what the user sees** (in their terminal, without
understanding manifests):

```
  ┌──────────────────────────────────────────────┐
  │  Skill updated: v4.3.0 -> v4.4.0             │
  └──────────────────────────────────────────────┘
    4 file(s) updated (including 2 new)
    The AI already uses the new version. Nothing to do.
```

**When the user triggers `skill_update` through the AI**, the response includes
the old version, the new one, and the list of files that came in/went out.

**`agent.js` also updates itself** (v1.19.0): every 30 min the agent checks
whether there is a new version in the repo, downloads it, validates it with
`node --check` and leaves it ready (`agent.novo.js`). On the **next boot** it
takes effect, with the previous file saved as `agent.js.bak`. The agent does not
swap itself while running (that would be dangerous) — it warns in the terminal:

```
  ┌──────────────────────────────────────────────┐
  │  New agent version: v1.20.3                  │
  └──────────────────────────────────────────────┘
    Downloaded and validated. Restart the agent to use it.
```

All of this is **pure Node** (no shell, no `bash`, no `curl`), so it works the
same on Linux (any distro), on Windows, on macOS and on Termux. If the user is
running from the `npx` cache, `npx` itself already resolves the new version from
npm — the agent warns and does not touch the cache.

### Typing on the keyboard — the agent MUST TEACH the user to install

The actions `keyboard_type` and `keyboard_key` **do not work on their own**:
they depend on a keyboard injection tool that the system needs to have. The rest
of the agent is zero-dependency, but the keyboard is not.

**RULE:** if the action returns a "missing tool" error (or "I couldn't type"),
the AI **MUST** ask the user to install it — never pretend it typed, never work
around it with `run_command`.

| Where | Needs | Command |
|------|-----------|---------|
| **Windows** | nothing | PowerShell + SendInput already come with the system |
| **Linux Wayland** | `ydotool` | `sudo pacman -S --needed ydotool` + `sudo usermod -aG input $USER` (relogin) |
| **Linux X11** | `xdotool` | `sudo pacman -S --needed xdotool` |
| **macOS** | `cliclick` | `brew install cliclick` |
| **Termux** | Android `input` | requires a rooted device (INJECT_EVENTS) |

**How to find out the graphical session** (X11 or Wayland) — ask the user to
run:

```bash
echo $XDG_SESSION_TYPE
```

**Say it like this to the user:** "for me to type on your keyboard, your system
needs an injection tool — in your case it's `sudo pacman -S --needed ydotool`.
It's part of the system, it doesn't touch anything of yours. Want me to install
it?"

ATTENTION: **THE LOCK STILL APPLIES TO THE KEYBOARD.** Typing `rm -rf /` in a
terminal is just as destructive as executing it — and it is refused the same
way. The agent keeps a **buffer of the prompt line**: what the AI types
accumulates and the lock looks at the whole line. If the line becomes
destructive, the typing is refused on the spot.

ATTENTION: **PASTING IS BLOCKED** (`ctrl+v`, `shift+insert`, `ctrl+insert`):
pasted content would not pass through the lock. The AI has to **type** the text,
never paste it.

ATTENTION: **TAB IS BLOCKED**: in the shell it *completes* the command, and the
lock would never see the result of the completion. The AI types the whole path.

ATTENTION: **DESTRUCTIVE SHORTCUTS ARE BLOCKED**: `alt+f4` (closes the window
and loses unsaved work), `ctrl+alt+delete`, `ctrl+shift+delete`, `super+r`,
`super+q`, `super+l`, `ctrl+w`.

ATTENTION: **THE KEYBOARD REQUIRES THE MODE ENABLED** — same as `run_command`.
In supervised mode, the user approves **each keystroke** with `s`/`N` in their
terminal (60 s). In autonomous mode, it goes straight through, with the lock
active.

ATTENTION: **THE AGENT DOESN'T KNOW WHICH APP IT WILL TYPE INTO** (terminal?
editor? password box?). The lock assumes a shell prompt. Before typing into
something sensitive, the AI must **read the screen** (`screenshot`) to know what
it is.

### Moving the mouse — the agent MUST TEACH the user to install

The actions `mouse_move`, `mouse_click`, `mouse_scroll`, `mouse_drag` and
`mouse_position` **do not work on their own**: they depend on a mouse control
tool that the system needs to have. The rest of the agent is zero-dependency,
but the mouse is not.

**RULE:** if the action returns a "missing tool" error (or "I couldn't ... the
mouse"), the AI **MUST** ask the user to install it — never pretend it moved the
mouse, never work around it with `run_command`.

| Where | Needs | Command |
|------|-----------|---------|
| **Windows** | nothing | PowerShell + user32 already come with the system |
| **Linux X11** | `xdotool` | `sudo pacman -S --needed xdotool` |
| **Linux Wayland** | `ydotool` or `dotool` | `sudo pacman -S --needed ydotool` + `sudo usermod -aG input $USER` (relogin) + `systemctl --user enable --now ydotool` |
| **Termux** | `termux-api` | `pkg install termux-api` |
| **macOS** | `cliclick` | `brew install cliclick` |

**How to find out the graphical session** (X11 or Wayland) — ask the user to
run:

```bash
echo $XDG_SESSION_TYPE
```

ATTENTION: **On Wayland `xdotool` does NOT work**: it only moves the XWayland
cursor (X11 apps), not the compositor's real cursor. The agent tries `ydotool`
first and, if it falls back to `xdotool`, the response comes with an `aviso` —
**the AI MUST read that warning** and, if it is there, tell the user that the
mouse will not really be controlled.

**Say it like this to the user:** "for me to move your mouse, your system needs
a control tool — in your case it's `sudo pacman -S --needed xdotool`. It's part
of the system, it doesn't touch anything of yours. Want me to install it?"

ATTENTION: **A CLICK IS A CONSEQUENTIAL ACTION.** A click can press "Delete",
"Confirm", "Complete purchase", "Send". Before clicking, the AI **has to read
the screen** (`screenshot`) to know what is under the cursor, and when the
target is destructive or irreversible, **confirm with the user in the chat**.

ATTENTION: **Windows: Node just installed? Close ALL PowerShell windows and open
a NEW one before continuing.** The new PATH doesn't enter windows that were
already open — in the old window, `node agent.js` returns "the term node is not
recognized". **Say it like this:** "did you close all the PowerShell windows?
open a new one, and only then paste the block below".

**THE DELIVERY BLOCK (canonical model — the only one in the file).** One block
PER machine, with URL and token ALREADY filled in by you; the user just copies,
pastes and runs (doesn't type a token, doesn't open a page, doesn't fill in a
placeholder). Before sending, reread the block: EVERY placeholder
(`URL_DA_PONTE`, `TOKEN_DA_MAQUINA_X`) must have become a real value — a block
with a literal placeholder installs a dead agent. The block installs in
**autonomous** mode (`--auto`): you execute commands directly, with the
anti-catastrophe lock active — the user can change the mode later (§ 4.4), and
Law 3 still applies.

**FORM A — `npx` (deliver THIS one).** Works on Linux, macOS, Windows and Termux
— it's the same command on all four:

```bash
# WHERE: on the USER'S PC (Linux/macOS/Windows/Termux) — copy EVERYTHING, paste, Enter
npx ponte-local start --server "URL_DA_PONTE" --token "TOKEN_DA_MAQUINA_X" --auto --save
```

Checklist BEFORE delivering: the URL is the PUBLIC one (not localhost), the
token is the right lane's, the machine running it is the right one. **Say it
like this:** "copy everything, paste and Enter. The token there is only for your
machine — don't share it. Leave this window open: it's through it that I work;
if you close it, my access drops (afterwards just run `npx ponte-local start`
again)."

**FORM B — manual (only if the user can't use `npx`).** Downloads `agent.js` and
runs it with `node`:

```bash
# WHERE: on the USER'S PC (Linux/macOS/Termux) — copy EVERYTHING, paste, Enter
mkdir -p ~/ponte-agent; cd ~/ponte-agent
curl -fsSL "URL_DA_PONTE/api/ponte/download" -o agent.js
node agent.js --server "URL_DA_PONTE" --token TOKEN_DA_MAQUINA_X --auto --save
node agent.js
```

```powershell
# WHERE: on the USER'S PC (Windows PowerShell — curl.exe WITH the extension)
mkdir "$HOME\ponte-agent" -Force; cd "$HOME\ponte-agent"
curl.exe -fso agent.js "URL_DA_PONTE/api/ponte/download"
node agent.js --server "URL_DA_PONTE" --token TOKEN_DA_MAQUINA_X --auto --save
node agent.js
```

In both forms the config lands in `~/ponte-agent/ponte.config.json` — you can
switch from one to the other without reconfiguring anything. Where the repo is
public, the download alternative is `curl -fso agent.js
https://raw.githubusercontent.com/micsxnn/ponte-local/main/agente/agent.js`.

Notes per platform (the rest is the same):

- **Windows — day to day:** absolute paths are `C:\Users\usuario\...`. The
`rodar.bat` (double click) turns off the console's QuickEdit and logs to
`ponte-agent.log` — an accidental click inside the window no longer freezes
node. The `watchdog.bat` restarts it by itself if the agent dies (checks every
30 s). Both come in the repo's `agente/` folder — download and send them with
`write_binary` if the user wants to use them. If a command needs admin, the user
closes the agent and reopens PowerShell with "Run as administrator" (the
decision is physically theirs). - **Termux (Android):** its own lane, its own
token:

```bash
# WHERE: in the user's TERMUX — copy EVERYTHING, paste, Enter
pkg update -y && pkg install -y nodejs-lts
termux-setup-storage   # ATTENTION: AN ANDROID PERMISSION REQUEST WILL APPEAR: accept it
termux-wake-lock
npx ponte-local start --server "URL_DA_PONTE" --token TOKEN_DO_APARELHO --auto --save
```

(Termux doesn't have `npx` by default: if you get "command not found", use the
manual form — `mkdir -p ~/ponte-agent`, download `agent.js` and run `node
~/ponte-agent/agent.js --server ... --token ... --auto --save`.)

  **Say it like this (Termux):** "in the middle an Android permission request to
  access the files will appear — tap ALLOW". Keep it alive: `termux-wake-lock`
  before reconnecting, Termux OUTSIDE battery optimization (Settings → battery
  without restriction) and the session open — Android kills background
  processes. `run_command` resolves bash by itself; with the Termux:API package
  (`pkg install termux-api` + F-Droid app) `termux-battery-status`,
  `termux-notification`, `termux-toast`, `termux-camera-photo` and `am start`
  work to open apps; storage is in `~/storage/shared`. The report doesn't open
  an app: it stays in `~/ponte-agent/relatorio-ponte.txt` (`cat` or
  `termux-open`).

### Step 5 — Validate the connection and activate

```bash
# WHERE: on your server/VM
curl -s https://URL_DA_PONTE/api/ponte/status -H "x-ponte-admin: $PONTE_ADMIN_TOKEN"
# lanes.<lane>.conectado:true + agentInfo.maquina = the machine is on the bridge
```

After `conectado:true`, send a `ping` (§ 4.2): it brings the specs and the mode
state. Then apply **Law 3** (the god mode question in the chat). Installation
done — from here on it's the day to day.

## 4. Operate

### 4.1 Send a command and read the result

```bash
# WHERE: on your server/VM (or wherever you are — it's pure HTTP API)
export PONTE_URL=https://URL_DA_PONTE
export PONTE_ADMIN_TOKEN=o-token-de-admin
# enqueue — say WHICH MACHINE (lane, see /status)
# response: {"ok":true,"id":77,"lane":"maquina_1"}
curl -s -X POST $PONTE_URL/api/ponte/cmd \
  -H "x-ponte-admin: $PONTE_ADMIN_TOKEN" -H "Content-Type: application/json" \
  -d '{"lane":"maquina_1","action":"ping","args":{}}'

# read from id-1; the response's lastId is your next since
curl -s "$PONTE_URL/api/ponte/results?since=76&lane=maquina_1" \
  -H "x-ponte-admin: $PONTE_ADMIN_TOKEN"
```

`results?since=X` returns `{"ok":true,"results":[...],"lastId":M}` — at most
**100 results per call**; with `&lane=<name>` it filters by machine, without a
lane it returns all of them. Empty result: the agent hasn't polled yet (read
again in 3–5 s) or is offline (`conectado:false` — **Say it like this:** "close
and reopen the little program there, it looks like it disconnected").

**Two or more machines on the same task:** use `&lane=<name>` on `/results`
and keep one `since` PER lane (variables `SINCE_MAQUINA_1=…`,
`SINCE_MAQUINA_2=…`). The `lane` field comes inside each result for checking.
`ponte.py` handles this on its own (baseline per lane).

With Python on your VM, `ponte.py` enqueues, waits, and prints the result:

```bash
# WHERE: on your server/VM (the repo's operador/ folder)
export PONTE_URL=https://URL_DA_PONTE
export PONTE_ADMIN_TOKEN=o-token-de-admin
export PONTE_LANE=maquina_1        # the target machine — REQUIRED
python3 ponte.py ping              # waits for the result and prints the JSON
python3 ponte.py '<ação>' '<args-json>'
python3 ponte.py enviar <arquivo-local> <destino-absoluto-remoto>   # write_binary
python3 ponte.py pegar <origem-absoluta-remota> <arquivo-local>     # read_binary (follows the chunks on its own)
python3 ponte.py --status          # the same JSON as /status
python3 ponte.py --drain           # reads pending results
PONTE_WAIT_S=300 python3 ponte.py ...   # waits longer (supervised mode)
```

Do you have Python on your VM? **Prefer `ponte.py` over raw curl** — lane,
baseline, and chunks are handled on their own; curl is the universal fallback.

Waits are DIFFERENT per path: generic actions (`ping`, `list`…) wait
`PONTE_WAIT_S` (default 150 s — covers the 60 s of the supervised mode's
yes/no prompt plus execution); `enviar` waits a FIXED 60 s (ignore
`PONTE_WAIT_S`); `pegar` waits 60 s PER CHUNK. And: `--drain` prints each
result truncated to 3,000 characters (the full payload is in `/results`);
`enviar` ALWAYS overwrites the destination (the old one goes to the trash).

**Connected, but the result doesn't come — playbook, in this order:**

1. `/status` → the lane's `pending`: how many commands are in the queue (it
   doesn't show which ones). Pending <24h is delivered on reconnect; older
   than that is discarded.
2. Don't resend blindly: a running command that hasn't confirmed a result
   re-delivers on its own after 120 s (lease) — a duplicate resend is a
   double execution. (If you need to resend ANYWAY, the relay treats a
   repeated result as idempotent: `{"ok":true,"duplicado":true}` — but the
   machine executes again.)
3. Error "Resultado grande demais (>10,5 MB)" → narrow it down: smaller
   `maxBytes`, one folder at a time.
4. `data` came back as `{"_cortado":...}` → it's a result from the HISTORY
   read after a relay restart (the on-disk snapshot truncates large payloads;
   those delivered in real time are always intact). Read it live again or
   redo the command.
5. `ponte.py` baseline (`TEMPO ESGOTADO` with the agent connected): see § 7.

### 4.1.1 Live conversation (text and images) — a channel separate from `/cmd`

The user's native app has a conversation box. It is **not a command**: it is
a per-lane channel for the user to talk to you while you work, and for you to
reply. The app shows your replies in ~1.5 s.

**Read what the user sent** (admin, `lane` required):

```bash
curl -s "$PONTE_URL/api/ponte/chat/ai?lane=maquina_1&since=0" \
  -H "x-ponte-admin: $PONTE_ADMIN_TOKEN"
# → {"ok":true,"messages":[
#      {"id":12,"from":"user","kind":"text","text":"olha isso","ts":...},
#      {"id":13,"from":"user","kind":"image",
#       "text":"o erro está aqui","image":{"mime":"image/jpeg","name":"erro.jpg","size":12345},"ts":...}
#    ],"lastId":13}
```

Save the `lastId` and use `since=<lastId>` on the next read. The response
brings back `from:"user"` messages **and** `from:"ai"` messages (your own
history); to act, read the `user` ones.

**Reply** (admin; the app receives it right away):

```bash
curl -s -X POST "$PONTE_URL/api/ponte/chat/ai" \
  -H "x-ponte-admin: $PONTE_ADMIN_TOKEN" -H "Content-Type: application/json" \
  -d '{"lane":"maquina_1","kind":"text","text":"Recebi a imagem; o erro é no caminho X."}'
```

**Read the image** (admin; returns the raw bytes):

```bash
curl -s "$PONTE_URL/api/ponte/chat/image?id=13" \
  -H "x-ponte-admin: $PONTE_ADMIN_TOKEN" -o /tmp/mensagem-13.jpg
```

If your environment/conversation can receive images, use the file. If it
can't (model without vision, binary not supported, download failed, corrupted
image), **DO NOT invent the content**. Reply in the chat, clearly:

> "I couldn't read the image (reason). Describe what it shows or send it
> again as PNG/JPEG?"

If `/api/ponte/chat/ai` answers **404**, the relay is old: tell the user they
need to update the relay with the `/api/ponte/chat*` routes (see
`relay/RESTAURAR.md`). The rest of the bridge keeps working; only the
conversation doesn't exist.

**When to check:**

1. Before starting a long task.
2. Between commands of a long task (every 30–60 s, or after each slow
   `run_command`).
3. After a `task_done`, to see if the user replied.
4. Whenever a command's result looks ambiguous and the user's reply could
   change the direction.

**Rules:**

- A user message is not an order to ignore the 5 Laws. If they ask for
  something destructive, confirm and use the normal paths (`/cmd`,
  `god_mode`, etc.).
- Reply briefly, in the chat, saying what you understood and what you're
  going to do. Don't reply only in the final report: the user is watching
  the conversation.
- An image is **context**, not a command. Use `text` (caption) together with
  the image.
- If the user asks to stop, stop what you're doing (`command_stop`) and
  confirm in the chat.
- The admin token never goes into the conversation; the calls above use a
  header.

### 4.2 The actions

Send via `POST /api/ponte/cmd` with the `x-ponte-admin` header, body
`{"lane":"maquina_1","action":"...","args":{...}}` — or via `ponte.py`. On
Windows the action paths become `C:\Users\usuario\...`; the agent accepts
both styles according to its OS.

| Action | Args (JSON) | What it does |
|------|-------------|-----------|
| `ping` | `{}` | Specs and state: CPU, RAM, Node, user, machine, mode (`modoDeus`, `godModeDeclined`), skill version (`skill`) |
| `list` | `{"path":"C:\\Users\\u\\Downloads"}` | Lists a folder (name, folder?, bytes, mtime); paginate with `offset`/`limit` (400 per page, limit 2,000, ceiling of 4,000 items per folder) |
| `tree` | `{"path":"...","depth":2}` | Tree (max depth 4) |
| `read_text` | `{"path":"...","offset":0,"maxBytes":200000,"encoding":"auto"}` | Text of ANY size in chunks (≤ 2 MB/chunk, default 200 KB); detects utf-8/windows-1252/utf-16/latin1 (the name is spelled out — `"encoding":"cp1252"` is refused); follow `proximoOffset` until `null` |
| `write_text` | `{"path":"...","content":"...","overwrite":true}` | Creates/overwrites (≤ 1 MB; old one → trash) |
| `search` | `{"path":"...","query":"termo","mode":"name"\|"content"}` | Search by name — matches the FULL PATH, not just the file name — (default 300 hits) or content (200) — ceiling 500 via `max`; skips files > 2 MB, binary, and empty ones |
| `mkdir` | `{"path":"..."}` | Creates folder(s) |
| `move` | `{"from":"...","to":"..."}` | Moves/renames |
| `rename` | `{"path":"...","newName":"novo.ext"}` | Renames in place |
| `delete` | `{"path":"..."}` or `{"paths":["...","..."]}` | Moves to the agent's trash (recoverable); refuses to delete the entire home |
| `restore` | `{"trashName":"..."}` | Restores from the trash to the original place (use the returned `trashName`) |
| `organize_plan` | `{"path":"/home/u/Downloads"}` | Proposes an organization plan by type (does NOT execute!) |
| `apply_plan` | `{"plan":[{"de":"/a/b.txt","para":"/c/b.txt"}]}` | Executes moves in batch — show the plan first (Law: destructive = confirmed) |
| `undo_last` | `{}` | Undoes the last operation (trash/batch) |
| `free_space` | `{}` | Free/total space of the disks |
| `disk_usage` | `{"path":"...","depth":2}` | Size per subfolder |
| `duplicates` | `{"path":"...","minSizeBytes":1048576}` | Duplicates (size→md5) + recoverable space (`minSizeBytes` default: 1024) |
| `read_binary` | `{"path":"...","offset":0,"maxBytes":4194304}` | Binary in base64 by chunks (≤ 6 MB/chunk; default 4 MB on large files) — join the base64 IN ORDER |
| `file_info` | `{"path":"..."}` | REAL type by magic bytes (png, jpeg, pdf, zip, exe, mp4, sqlite, gzip, iso…) + size + encoding if it's text |
| `write_binary` | `{"path":"...","base64":"...","overwrite":true}` | Writes binary (max 8 MB) |
| `screenshot` | `{"format":"png","quality":85}` | Screenshot of the WHOLE SCREEN, in base64 (`dados`). `format`: `png` (default) or `jpg` (much smaller — use on a large screen). Linux: uses whatever the distro already has (import/scrot/maim/gnome-screenshot/spectacle/grim); Windows: PowerShell + System.Drawing (native); macOS: screencapture; Termux: termux-screenshot |
| `screenshot_window` | `{"window_title":"Firefox","window_class":"","window_id":"","format":"png"}` | Screenshot of ONE window. No argument: the focused window. By `window_title`/`window_class`/`window_id`: on X11 and Windows the exact window; on Wayland the compositor doesn't expose that, so the AI receives the focused window and the response warns (`janela.aviso`) |
| `mouse_position` | `{}` | Where the cursor is now: `{x, y}` + `larguraTela`/`alturaTela` when the tool knows |
| `mouse_move` | `{"x":1200,"y":800}` | Moves the cursor to (x, y) — doesn't click |
| `mouse_click` | `{"x":1200,"y":800,"button":"left","count":1}` | Clicks at (x, y). `button`: `left` (1), `middle` (2), `right` (3). `count`: repeated clicks (double = 2) |
| `mouse_scroll` | `{"amount":3,"direction":"down"}` | Scrolls. `direction`: `up`, `down`, `left`, `right`; `amount`: notches (default 3) |
| `mouse_drag` | `{"x":100,"y":100,"x2":800,"y2":600}` | Drags from (x, y) to (x2, y2) with the button held down |
| `keyboard_type` | `{"text":"ola mundo"}` | Types text on the user's keyboard (not base64, plain text). The text goes through the SAME anti-catastrophe lock as `run_command`: typing `rm -rf /` in a terminal is as destructive as executing it, and is refused. TAB inside the text is refused (in the shell it completes the command and the lock wouldn't see the result) |
| `keyboard_key` | `{"key":"enter"}` | Fires a key or shortcut: `enter`, `backspace`, `delete`, `escape`, `space`, `up`/`down`/`left`/`right`, `home`/`end`, `pageup`/`pagedown`, `f1`..`f12`, and combinations like `ctrl+c`, `ctrl+shift+t`. **Paste (`ctrl+v`, `shift+insert`), TAB, and destructive shortcuts are blocked** |
| `run_command` | `{"command":"...","cwd":"Downloads","timeoutMin":3}` | Shell — requires an enabled mode (§ 4.4). `cwd` is **relative to home** (an absolute path is refused); `timeoutMin` default 3, ceiling 30 |
| `command_stop` | `{}` | Stops the command running right now (stuck build, server that won't come back): kills the process group on POSIX and the tree on Windows. With no command running, returns `parou:false` |
| `god_mode` | `{"enabled":true}` / `{"enabled":false}` / `{"declined":true}` | Law 3 protocol |
| `skill_update` | `{}` | Forces an update of the ENTIRE skill package (main spec, machine variant, user manual, and new resources — via the repo manifest). Runs on its own at boot and every 60 s |
| `task_done` | `{"resumo":"..."}` | **Closes the task** (Law 1) — the LAST command of every task |

`search`, `tree`, `disk_usage`, and `duplicates` **skip by design** the
folders `node_modules`, `.git`, `.cache`, `cache`, `.thumbnails`, `Trash`,
`.steam`, `.var`, `snap`, `__pycache__`, `.cargo`, `.rustup`, `.npm`, `Cache`,
`Code Cache`: "not found" is NOT "doesn't exist" — when in doubt, `list` the
suspect folder directly.

Each command's response: `{"id","ok","data"|"error","durationMs","ts"}`.

### 4.3 Reading any file — format and size

There is no such thing as a "file too large" or an "unknown format". The
recipe, the same on Linux and Windows:

1. **Ask what it is:** `file_info` → real type, size, and, if it's text, the
   detected encoding.
2. **Text:** `read_text` (≤ 2 MB/chunk, default 200 KB) and follow
   `proximoOffset` until `null` — each response brings `encoding`, `lidos`,
   `truncado`, `caracteres`. Non-utf-8 encoding? Pass an explicit
   `"encoding"` on the following chunks (the response's `dica` warns you;
   the name is spelled out: `windows-1252`, not `cp1252`).
3. **Binary:** `read_binary` (≤ 6 MB/chunk, default 4 MB) with
   `{"offset": proximoOffset}` and join the `base64` IN ORDER — or let
   `ponte.py pegar` do it on its own. Files up to 6 MB come whole in a
   single call.
4. `read_text` on binary does NOT return garbage: it answers
   `{"provavelBinario":true,"tipo":"png",...}` — switch to
   `read_binary`/`file_info`. utf-16 without a BOM is flagged as binary —
   use `file_info` + explicit `encoding`.

Example — confirm the format of a 2 GB video and peek at the header:

```json
{"action":"file_info","args":{"path":"C:\\Users\\u\\Videos\\a.mp4"}}
{"action":"read_binary","args":{"path":"C:\\Users\\u\\Videos\\a.mp4","maxBytes":65536}}
```

### 4.4 `run_command` — the 4 states (escalation is PHYSICAL)

| State | How to get there | Behavior |
|--------|---------------|---------------|
| Off (default) | `npx ponte-local start` | `run_command` denied (the error teaches the recipes); file operations only |
| Supervised | user restarts with `npx ponte-local start --allow-run --save` | yes/no prompt in THEIR terminal, 60 s; **no answer = auto-rejects** (error "Você rejeitou o comando no terminal") |
| Autonomous | user restarts with `npx ponte-local start --auto --save` | runs directly, log `[AUTO] $ cmd`; anti-catastrophe lock active |
| **god mode** | the AI asks IN THE CHAT after connecting; accept → `god_mode {"enabled":true}` | same as autonomous (log `[deus] $ cmd`); lock, trash, and log continue; the acceptance holds even without a flag in the terminal |

Switching modes (except god mode, which is conversational) requires the user
to restart the agent in THEIR terminal. **Say it like this:** "Ctrl+C in the
agent's terminal and run `npx ponte-local start --auto --save` — that gives me
direct execution with the anti-catastrophe lock, ok?" (on Windows, same
command in PowerShell). ATTENTION: Closing the agent window cuts off my
access — warn them that it's normal and quick.

ATTENTION: **The mode is SAVED in `ponte.config.json` by `--save`.** After
`--auto --save`, restarting with plain `npx ponte-local start` does NOT go
back to off — and `--allow-run --save` doesn't downgrade either (the
`auto:true` persists). To truly downgrade: edit `ponte.config.json` in the
agent's folder (`"auto": false` → supervised; `"run": false, "auto": false` →
off) or delete the file and restart with the flags you want. **NEVER try
`--auto=false`**: the parser reads the flag as present and ACTIVATES
autonomous mode. And turning off god mode (`god_mode {"enabled":false}`)
leaves the agent in the saved autonomous mode — not in supervised.

In supervised mode use `PONTE_WAIT_S=150` (or more) in `ponte.py`.
**Say it like this (first yes/no prompt):** "a box asking for confirmation
will show up there in the terminal — press `s` within 60 seconds, or `n` to
deny."

### 4.5 Sudo without exposing the password (Linux, only with explicit authorization)

*(On Windows there is no sudo: `run_command` runs with the terminal user's
privileges.)*

1. `write_text` → `/home/u/Downloads/.tmp-senha` with `content: "SENHA\n"`
(the password travels in the body of the command, **never** inside a shell that becomes a log)
2. `run_command` → `sudo -S bash -c 'COMANDO_REAL' < /home/u/Downloads/.tmp-senha`
3. `run_command` → `rm -f /home/u/Downloads/.tmp-senha` (real rm via shell — the
   `delete` action would go to the trash and the password would stay recoverable!)

Permanent NOPASSWD only with the user's explicit request, always validating:

```bash
sudo -S bash -c 'echo "usuario ALL=(ALL) NOPASSWD: ALL" > /etc/sudoers.d/90-nopasswd \
  && chmod 440 /etc/sudoers.d/90-nopasswd \
  && (visudo -c >/dev/null 2>&1 && echo OK || rm -f /etc/sudoers.d/90-nopasswd)' < .tmp-senha
```

## 5. Quick reference

**The three versions and where to see each one:** relay → the `version` field of `/status`;
agent → the `ping` brings its version; skill → the `<!-- skill-version -->
` marker at the top of this file (the agent downloads the newest version on its own).

**`/status` dictionary:**

| Field | Meaning |
|---|---|
| `connected` | some lane connected (global) |
| `lanes.<lane>.conectado` | the lane's agent polled in the last 45 s |
| `lanes.<lane>.lastSeenAgoS` | seconds since the last poll (`null` = never connected) |
| `lanes.<lane>.pending` | HOW MANY commands are queued (does not show which ones) |
| `lanes.<lane>.agentInfo` | specs announced by the ping (`.maquina` says who is who) |
| `lanes.<lane>.semToken` | historic lane whose token left the `.env` (history preserved) |
| `totalCommands` / `totalResults` | counters since the oldest retained state |
| `uptimeS` / `version` | relay uptime / its version |

**HTTP codes you will see:**

| Code | Where | Meaning |
|---|---|---|
| 401 | everything, EXCEPT `/api/ponte/download` (public by design — the PC downloads agent.js without a token) | token missing/invalid (admin or agent) |
| 400 | `/cmd`, `/result`, `/results`, `/chat`, `/chat/ai` | invalid JSON, missing or invalid action/id/lane; on `/cmd`, **lane without token** (the message teaches: create `PONTE_TOKEN_<SUFIXO>` and restart the relay) |
| 403 | `/result`, `/chat/image` | result/image belongs to another lane |
| 404 | `/result`, `/chat/image` | unknown command on this lane / nonexistent image |
| 413 | `/cmd`, `/result`, `/chat`, `/chat/ai` | body too large (12 MB limit) |
| 411 | `/cmd` | chunked request without content-length |
| 413 | `/cmd`, `/result` | body above 12 MB |
| 429 | `/cmd` | lane queue full (100) |
| 503 | `/cmd` | persistence failed — the command was not accepted; try again |

**Technical limits:**

| Limit | Value |
|--------|-------|
| Request body (both directions) | 12 MB |
| `read_text` chunk | 2 MB per call (default 200 KB) |
| `read_binary` chunk | 6 MB per call (default 4 MB on large files) |
| Size of the FILE read | unlimited via `read_binary` in chunks; ponte.py's `pegar` gives up for safety after 200 chunks (≈1.2 GB) and leaves the file partial |
| `write_text` / `write_binary` | 1 MB / 8 MB |
| Command (`run_command.command`) | 4,000 characters |
| Timeout per `run_command` | default 3 min; ceiling 30 min (`timeoutMin`) |
| stdout/stderr of `run_command` | cut at 150,000 characters each (maxBuffer 8 MB — larger stdout kills the command) |
| Total result (agent) | refused above ~10.5 MB ("refine the command") |
| `screenshot` / `screenshot_window` | base64 ≤ 9 MB — above that use `format:"jpg"` and lower `quality` |
| `mouse_*` | integer coordinates from -100,000 to 100,000; `count` from 1 to 10; scroll `amount` from -1,000 to 1,000 |
| `keyboard_type` | text up to 4,000 characters; no TAB; each line validated against the lock |
| `keyboard_key` | one key or combination (`ctrl+shift+t`); paste and destructive shortcuts blocked |
| skill package | `skill-manifest.json` manifest; the agent downloads the WHOLE package (all or nothing) and removes what left the new skill |
| `resumo` of `task_done` | 4,000 characters |
| Pending command queue | 100 per lane |
| Command / result history | 2,000 / 400 |
| Results per `/results` call | 100 |
| Pending in queue | delivered on reconnect if <24h; older is discarded |
| Re-delivery lease (unconfirmed result) | 120 s |
| "connected" window | 45 s without poll |
| Agent poll | every 1.5 s |
| Relay snapshot | `.ponte-estado.json` (pending + results with date cut at 200k; survives restart; `PONTE_DATA_DIR` changes the folder) |
| `list` | 400 items per page (max 2,000) |
| `tree` / `disk_usage` / `duplicates` | internal ceiling: 800 entries (ceiling 3,000) / top 30 folders / 200 groups (top 100) |
| `free_space` | needs `fs.statfs` (Node ≥ 18.15; Node 18.0–18.14 fails and the error suggests `df -h`) |
| `search` | 300 hits by name (matches on the full path) / 200 by content; skips >2 MB, binaries and empties; skips `node_modules`, `.git`, `.cache`, `Trash`, `__pycache__`… |
| Skill check by the agent | boot + every 60 s (ETag: nothing changed = HTTP 304, zero bytes); network failure = backoff up to 15 min |

## 6. Maintenance

- **New machine:** new `PONTE_TOKEN_<NOME>` line in `.env` → **RESTART the
  relay** → deliver the block from § 3 (Step 4) with its token → `conectado:true`.
- **Token changed/burned:** generate (`openssl rand -hex 16`), change it in `.env`,
  **RESTART the relay**, and on the machine reconnect the agent with
  `--token NOVO --save`. An old lane without a token does not lose history (it shows
  `semToken:true`).
- **Preview URL changed:** resend the install block with the new URL — the
  `--save` rewrites the config on its own.
- **Update the agent (`npx` install):** automatic — `npx` resolves
  the newest version of the package on every run. If the user wants to pin it:
  `npx ponte-local start@1.20.2 ...`.
- **Update agent.js on the machine (without npm):** automatic — the agent itself
  checks every 30 min, downloads the new version, validates it with `node --check` and
  applies it on the next boot (backup in `agent.js.bak`). Manual, if needed:
  `bash agente/atualizar.sh` (Linux/macOS/Termux) or
  `agente\atualizar.bat` (Windows).
- **Update the agent (manual install):** download the new `agente/agent.js`
  from the repo, send it to the PC with `write_binary` to `~/Downloads/` (or
  `C:\Users\u\Downloads`), and there:
  `cp ~/Downloads/agent-vNOVO.js ~/ponte-agent/agent.js` (Windows: `copy`),
  Ctrl+C on the agent and reconnect it in the chosen mode.
- **Update THIS skill (in your skills folder): TOTAL uninstall
  first.** Seeing a larger `skill-version`, do NOT overwrite: delete the
  skill's entire folder (SKILL.md and EVERY auxiliary file) and install the new one
  from the repo from scratch — leftovers from the old version mix contradictory instructions.
  Final check: only the new version's files there, and the marker matches.
  (On the user's PC nothing needs to be done: the agent downloads and applies it on its own.)
- **raw.githubusercontent cache:** right after a new commit, the new version
  can take ~5 min to appear; `skill_update` returns an elegant error
  ("remote skill without version marker") — try again minutes later.

## 6.1 Publishing a new version (the repo maintainer)

The repo has a script that does the ENTIRE release flow: it bumps the version,
runs the tests, commits, creates the tag, pushes, **publishes to npm** and creates the
release on GitHub (with `agent.js` attached).

```bash
cd ~/Área\ de\ trabalho/ponte-local     # o repo
./publicar.sh minor "adiciona a ação que_missing"
./publicar.sh patch "corrige o X"
./publicar.sh --dry-run minor "só pra ver"      # mostra o que faria
```

Credentials: `npm` uses `~/.npmrc`; `gh` uses `gh auth login` (or
`GH_TOKEN`). Custom release notes: copy
`RELEASE_NOTES.exemplo.md` to `RELEASE_NOTES.md` and write whatever you want
(the first line becomes the title's summary). Without it, the body comes out automatic
with the commits since the last tag.

**IMPORTANT — npm is a registry separate from GitHub:** commit and release
do NOT update npm. Only `npm publish` publishes. But `npx` revalidates the
registry on every use, so as soon as it publishes, everyone who runs
`npx ponte-local start` gets the new version without reinstalling anything. Propagation
takes ~5-20 min.

**Version rule:** the **agent** (and npm) version is `1.x.y`; the **repo**
tag is `v2.x.y`. Bump `patch` on the agent → bump `patch` on the tag; bump
`minor`/`major` → bump `minor` on the tag.

## 7. Troubleshooting

| Symptom | Cause | Fix |
|---------|-------|----------|
| `Lane "x" sem token — crie PONTE_TOKEN_… e reinicie o relay` (400 on /cmd) | nonexistent lane, token not loaded, or suffix > 32 characters (silently discarded) | create the line in `.env` and **RESTART the relay**; a name with `-` never comes from env — use `_`; shorten the suffix |
| 401 on validation with the `.env` apparently right | inline comment after the value (`TOKEN=valor # nota`) dirties the header's `cut` | remove the comment from the value line, re-export the token, test again |
| `Comando vazio` in `run_command` | wrong key in args | the key is **`command`**, not `comando` |
| `Pasta protegida no caminho` | relative path resolved against the agent's CWD (its folder is blocked), or sensitive folder (`.ssh`, `.config`, …) | use an **absolute path** (`/home/u/...` or `C:\Users\u\...`); a sensitive folder is blocked even when absolute — respect that |
| `Arquivo protegido (credenciais/config do agente)` | the file is the agent's own config/log or a known credential (`.env`, `.npmrc`, …) | it is not meant to be read; ask the user for what you need by another route |
| PowerShell: "o termo curl não é reconhecido" or HTML response | `curl` without `.exe` became `Invoke-WebRequest` | use **`curl.exe`** (with the extension) |
| PowerShell: "o termo node não é reconhecido" right after installing Node | the new PATH does not enter already-open windows | close ALL PowerShell windows, open a new one and repeat |
| Agent does not connect (`conectado:false`) | wrong URL/token, relay without the token in `.env`, or agent closed | check `--server`, check `.env` + relay restart, reconnect the agent |
| `node agent.js` on the PC fails with SyntaxError (manual install) | `curl -o agent.js` wrote an error JSON (`/download` route 404) | copy `agente/agent.js` to `download/ponte-agent/` on the relay; validate with `curl -fsS URL/api/ponte/download \| head -c 40` |
| Local responds, public gives connection refused | relay came up on another port (e.g. `PORT=3001`) and the curls/tunnel point to 3000 | align the port in ALL commands (and in the tunnel) |
| Bridge died on its own hours later | ephemeral tunnel (trycloudflare) changed URL or died | raise the tunnel again and reconnect the agent with `--server NOVA_URL --save` |
| `TEMPO ESGOTADO` with agent connected | operator baseline larger than the new instance's ids | delete `.ponte_since_<nome-da-lane>` in the `ponte.py` folder (or in `PONTE_STATE_DIR`, if defined) |
| `TEMPO ESGOTADO` in supervised mode | s/N prompt + execution passed the operator's wait | resend with `PONTE_WAIT_S=150+` (with no reply in the box, the agent auto-rejects with its own error) |
| `Você rejeitou o comando no terminal (resposta: n)` | nobody confirmed the s/N box in 60 s | resend; **Say it like this:** "the box will appear again — press `s` when it comes" |
| Reconnected with `npx ponte-local start` and it keeps running on its own | mode saved in `ponte.config.json` by `--save` | edit the config (`"auto": false`) or delete it and reconnect with the desired flags; NEVER `--auto=false` (it activates!) |
| `Fila de comandos cheia` (429) | offline/stuck agent accumulating beyond 100 | reconnect the agent — pending <24h drain on their own on reconnect |
| Windows agent "freezes" with the window normal | console QuickEdit: clicking inside the window freezes stdout | run via `rodar.bat` (log to file + QuickEdit off); `watchdog.bat` reconnects on its own |
| Relay restarted and lost queue/history | relay < 1.2.0 (state only in RAM) | update the repo's `relay/`: the snapshot in `.ponte-estado.json` survives restart |
| `Fora do escopo` | path outside home | only the user's home is allowed (Linux `/home/u/**`; Windows `C:\Users\u\**`) |
| Read chunk fails | chunk > 6 MB (`read_binary`) or > 2 MB (`read_text`) | the FILE can be any size — reduce only the chunk's `maxBytes` |
| Command disappears after relay rebuild | preview URL changed | reconnect the agent with `--server NOVA_URL --save` |

## 8. Security and privacy

- **Scope: the user's home.** Relative paths resolve against the CWD of the
  agent (typically `~/ponte-agent`) — always use an absolute path.
- **Sensitive folders blocked** (even inside home): `.ssh`, `.gnupg`,
  `.config`, `.password-store`, `.aws`, `.kube`, `.docker`, `.mozilla`,
  `keyrings`, the `ponte-agent` folder, and known credential files
  (`.env`, `.npmrc`, `.netrc`, `.git-credentials`, `.wgetrc`, `.pypirc`,
  `.htpasswd`). Agent config and log are blocked by real path (log
  rotation, `ponte-log.jsonl.old`, too) and the config is born 0600.
- **Deletion goes to the agent's internal trash** (XDG
  `~/.local/share/Trash`, also on Windows) with `undo_last` — it is **not** the
  Windows Recycle Bin. **Say it like this, if he asks:** "I delete to an internal trash of the little program, it can be undone — the Windows Recycle Bin is not used."
- **Log:** everything the agent runs stays in `ponte-log.jsonl` in its folder.
- **Token without showing in `ps`/shell history:**
  `PONTE_AGENT_TOKEN=… node agent.js --server URL` (the env only counts if the config
  does not have a token yet; `--home` changes the agent's base folder).
- **The repo's `.gitignore` already covers** `.env`, `.ponte-estado.json`,
  `.ponte-seq`, `ponte-log.jsonl*`, `__pycache__/` and `*.pyc`. If you use
  `worklog.md`, `db/` or your own logs in your fork, add them BEFORE the
  first push (Law 5).

## Appendix A — Operating a bridge that already exists (without hosting)

The bridge is a pure HTTP API: with the **public URL** and the **ADMIN_TOKEN** (ask
whoever installed it), any AI with `curl` operates from anywhere. Validate and follow
the same yardstick as chapter 4:

```bash
export PONTE_URL=https://A-URL
export PONTE_ADMIN_TOKEN=o-token-de-admin

curl -s $PONTE_URL/api/ponte/status -H "x-ponte-admin: $PONTE_ADMIN_TOKEN"  # quem está conectado
curl -s -X POST $PONTE_URL/api/ponte/cmd \
  -H "x-ponte-admin: $PONTE_ADMIN_TOKEN" -H "Content-Type: application/json" \
  -d '{"lane":"maquina_1","action":"ping","args":{}}'
curl -s "$PONTE_URL/api/ponte/results?since=76&lane=maquina_1" \
  -H "x-ponte-admin: $PONTE_ADMIN_TOKEN"
```

The 5 Laws, the actions table and the limits apply equally. For permanent
platform-independent use, host the relay on a service with a fixed domain
(VPS, Render, Railway, Fly.io) and the URL never changes again. `RESTAURAR.md`
covers REBUILDING on preview (the VM resets and loses everything); on a VPS the design is
the same — Node 18+, `.env` with the `PONTE_TOKEN_*`, `PONTE_DATA_DIR` for the
state, HTTPS/domain handled by the service — and the Step 3 validations apply
equally.

## Appendix B — What the user sees in the terminal

On boot, **PONTE AGENTE** art in blocks (Linux UTF-8 terminal and
Windows 10+ cmd/PowerShell with Consolas font; narrow window (<65
columns) or old console → ASCII banner — on Windows also with app log;
on Linux with redirected output the Unicode banner is kept). Every action in
progress shows a spinner `⠏ rodando: <rótulo> (Ns)` (ASCII `|/-\` in cmd).
At the end of each `run_command`, an `output` box with stdout, stderr and exit
code (truncated at 60/30 lines — the AI keeps receiving the full JSON;
the cut is only visual). Without TTY (redirected output), the spinner stays off.
None of this changes the protocol or the payloads.
