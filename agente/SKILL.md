---
name: ponte-local
description: >-
  Operar o PC do usuário (Windows ou Linux) remotamente pelo chat. Instalar a
  ponte (relay Next.js + agente Node.js zero-dependências), mostrar ao usuário
  o que ele precisa instalar, validar a conexão e executar operações de
  arquivos e comandos, com modos supervisionado/autônomo, lixeira com undo,
  trava anticatástrofe e uma lane por máquina (cada PC com token e fila
  próprios — comando de uma máquina nunca executa na outra). Use quando o usuário pedir para você mexer no
  computador dele: organizar arquivos, procurar coisas, rodar comandos,
  trocar configurações do desktop, automatizar tarefas locais, ler arquivos
  de qualquer formato ou tamanho (leitura por pedaços com file_info/offset),
  com modo deus opcional (run_command sem confirmações s/N — a IA pergunta
  ao usuário NO CHAT logo após conectar e ativa; nada no terminal) e skill
  que o agente atualiza sozinho do repo. Se a
  ponte já está no ar, qualquer IA (Claude, Manus…) opera só com a URL e
  o ADMIN_TOKEN — sem hospedar nada.
---

<!-- skill-version: 3.6.4 -->

> ATENCAO: **VARIANTE CONGELADA (3.6.4) — LEIA ISTO ANTES DE QUALQUER COISA.**
> Este arquivo é o manual ANTIGO, para uma IA que já está DENTRO da pasta do
> agente na máquina do usuário. A skill VIVA — a que o agente baixa do repo
> (boot + a cada 60 s) e a que ensina a instalar/operar hoje — é a **SKILL.md
> da RAIZ do repo** (`skill-version` 4.x). NÃO siga daqui: (a) os blocos de
> instalação sem `--auto` (a raiz entrega com `--auto --save`); (b) os tokens
> exportados no shell (`PONTE_TOKEN_*` de terminal — hoje nascem no `.env` do
> relay, com restart); (c) as "4 Leis + 13 regras" (a raiz tem 5 Leis, com
> numeração própria); (d) os limites antigos. Se você é uma IA escolhendo qual
> dos dois ler: **leia a da raiz e descarte este.**

# Ponte Local — skill de operação remota do PC do usuário

Você (a IA) comanda um relay que fala com um agente instalado no PC do usuário.
O agente faz **poll** a cada 1,5 s, executa e devolve o resultado. Ele só abre
conexões de **saída** — nada de portas abertas, firewall, port forwarding ou VPN.
O relay tem uma **lane por máquina** (v1.3.0): cada agente autentica com o token
da SUA máquina e as filas são independentes — comando destinado a uma máquina
nunca executa na outra. Tokens via ambiente do relay — cada `PONTE_TOKEN_<NOME>`
cria a lane `<nome>` (v1.5.0; ex.: `PONTE_TOKEN_MAQUINA_1` → lane `maquina_1` —
env não aceita hífen, então o sufixo vira minúsculas com `_`),
um por máquina, entregues no chat privado.

```
┌──────────────┐   poll (1,5s)    ┌─────────────────────┐   admin    ┌──────────┐
│ PC do usuário │ ◄──────────────► │ relay Next.js       │ ◄────────► │   VOCÊ   │
│  agent.js     │  GET  /poll      │ /api/ponte/*        │ injeta cmd │ (IA que  │
│ (zero deps)   │  POST /result    │ URL pública https   │ + lê res.  │ lê isto) │
└──────────────┘                  └─────────────────────┘            └──────────┘
```

## ATENCAO: AS 4 LEIS — valem mais que tudo que vem depois

1. **TODA tarefa termina com `task_done`. Sempre. Em qualquer tarefa, sem
   exceção, como ÚLTIMA ação:**
   `{"action":"task_done","args":{"resumo":"O QUE foi feito, em 1-4 linhas, linguagem simples para o usuário"}}`
   Para o usuário, "a ponte funcionou" = a janela de relatório abrindo na tela
   dele. Tarefa sem `task_done` fecha com resumo genérico e o aviso "a IA não
   fechou esta tarefa" — para ele, você falhou. (Rede de segurança: o agente
   fecha sozinho após ~3 min de silêncio, MESMO sem comando novo chegar —
   mas isso é para-NUNCA-ficar-sem-relatório, não licença para esquecer.)
2. **Todo comando vai na lane da máquina certa:**
   `"lane":"<nome da lane>"` (ex.: `"maquina_1"` — o `/status` do relay mostra as lanes) — fila é por máquina.
3. **modo deus se pergunta no CHAT** (ping → pergunta aqui na conversa →
   `god_mode {"enabled":true}`) — nunca nada digitado no terminal do usuário.
4. **A trava anticatástrofe é intransponível** — nunca contorne, nem com
   aprovação do usuário, nem em modo deus. Escopo honesto dela (v1.12.0):
   bloqueia os vetores destrutivos conhecidos — alvos catastróficos inclusive
   a HOME LITERAL, encadeamento com `&`, `$()`/backticks, pipes para
   interpretadores, xargs de destruição, aliases PowerShell. É uma lista de
   padrões, não uma jaula: destruição em massa não é trabalho para
   `run_command`, e dado insubstituível pede backup antes de operação em lote.

## Regras de ouro — leia antes de operar

0. **Windows ou Linux? Pergunte antes.** Antes de gerar QUALQUER comando de
   instalação, pergunte ao usuário: *"seu PC é Windows ou Linux (qual distro)?"*
   Os comandos mudam completamente entre eles — nunca assuma, nunca misture.
1. **Destrutivo = confirmado.** Antes de qualquer operação em massa
   (`apply_plan`, muitos `move`/`write_text`), mostre o plano ao usuário e espere
   o OK. Exclusão via `apply_plan`/`delete` vai para a **lixeira** (tem
   `undo_last`), mas mesmo assim confirme.
2. **A trava anticatástrofe é intransponível.** O agente recusa localmente
   fork bomb, `mkfs`, `wipefs`, `dd of=/dev/*`, `shred` em dispositivo, escrita
   em `/dev/sd*` e `rm -r` em alvo de sistema (`/`, `/*`, `/home`, `~`,
   `/boot`, `/etc`, `/usr`, `/var`, `/lib`, `/opt`, `/mnt`, `/media`).
   **Nunca tente contornar** (nem em modo supervisionado com aprovação).
3. **Escopo: a home do usuário.** Pastas sensíveis são bloqueadas no agente:
   `.ssh`, `.gnupg`, `.config`, `.password-store`, `.aws`, `.kube`, `ponte-agent`.
4. **Tokens e senhas nunca aparecem em log.** Token do agente via flag
   `--token` (salva em `ponte.config.json` local). Senha de sudo: só pelo
   padrão seguro da seção "Sudo sem expor senha" (Linux).
5. **Caminhos absolutos.** Caminhos relativos resolvem contra o CWD do agente
   (a pasta onde ele foi iniciado, tipicamente `~/ponte-agent` ou
   `%USERPROFILE%\ponte-agent`) — use sempre `/home/usuario/...` no Linux ou
   `C:\Users\usuario\...` no Windows.
6. **Um comando por vez de qualidade.** Prefira comandos pequenos e legíveis.
   Combine com `&&`/`;` quando fizer sentido (no Windows PowerShell, use `;`).
7. **Instalação sem interface, sem etapa manual.** A configuração do agente são
   dois valores — a URL pública e o `PONTE_AGENT_TOKEN` — e é VOCÊ quem os
   embute no bloco de comandos que entrega ao usuário (Fase 2). Ele só copia,
   cola e roda: não digita token, não abre página, não preenche placeholder.
   O painel do relay é só um visor mínimo (specs da máquina + luz de conexão) —
   nada da instalação ou da operação depende dele.
8. **modo deus: a pergunta é SUA, no CHAT, logo após conectar.** Assim que a
   conexão estiver de pé (`connected:true`), envie um `ping`. Se vier
   `modoDeus:false` e `godModeDeclined` não for `true`, pergunte ao usuário
   AQUI NA CONVERSA — nunca peça para ele digitar nada no terminal:
   *"quer ativar o modo deus? Com ele eu executo comandos sem pedir s/N — a
   trava anticatástrofe, a lixeira e o log continuam valendo."* Ele aceitou →
   envie `god_mode {"enabled":true}` e confirme o resultado. Ele recusou →
   envie `god_mode {"declined":true}` (fica registrado e você NÃO pergunta
   de novo nas próximas sessões; basta ele pedir quando quiser). Se
   `modoDeus` já vier `true`, apenas informe que o modo deus segue ativo.
9. **Relatório é OBRIGATÓRIO — e o agente garante isso sozinho.** Quando o trabalho termina, envie `{"action":"task_done","args":{"resumo":"O QUE foi feito, em 1-4 linhas, linguagem simples para o usuário"}}` como ÚLTIMO comando: o relatório abre na tela dele mostrando esse resumo (NÃO mostra a lista de comandos — seção chama "O QUE FOI FEITO"). Se vier `abriuRelatorio:false`, não houve comandos de trabalho; siga. E se você ESQUECER o `task_done`, nada se perde: o agente fecha a tarefa sozinho — a pausa longa entre comandos é vigiada pelo próprio loop dele a cada 1,5 s (padrão 3 min; desde a v1.10.5 o relatório abre MESMO sem comando novo chegar, e no encerramento também) — e abre o relatório do mesmo jeito, com resumo factual das operações. O relatório é inegociável; o seu `task_done` continua sendo o caminho bom, porque é ele que coloca a SUA descrição no lugar do resumo automático. Quando a PRÓXIMA tarefa começa, o agente sozinho fecha a janela do relatório anterior e apaga o txt.
10. **Comando enfileirado não se perde mais — e não reenvie às cegas.** O relay entrega os pendentes com menos de 24h no reconnect (poll sem cursor) e persiste o estado em `.ponte-estado.json`: queda de rede, agente reiniciado ou Next reiniciado não gera mais comandos órfãos. Antes de reenviar um comando sem resposta, confira `results`/`pending` no `/status` — reenvio duplicado é execução dupla.
11. **Mande o comando para a lane certa.** `POST /cmd` exige `"lane":"<nome da lane>"` — a fila é POR MÁQUINA e a lane é OBRIGATÓRIA (relay 1.5.0: lane inexistente ou sem token é recusada com erro que ensina). Não sabe qual máquina está em cada lane? `/status` mostra (`lanes.<lane>.agentInfo.maquina`). Máquina nova na ponte = token novo para ela (Fase 2) = lane própria nasce junto.
12. **Atualização da skill: desinstalação TOTAL antes de instalar.** Ao instalar QUALQUER versão nova da skill Ponte Local, você PRIMEIRO desinstala por completo a versão atual — apague a pasta inteira da skill (o `SKILL.md` e TODO arquivo auxiliar que exista lá) e só DEPOIS instale a versão nova do zero, direto deste repo. Nunca sobrescreva por cima, nunca deixe arquivo antigo "só por precaução": sobra de versão anterior mistura instruções contraditórias e produz comportamento errado no PC do usuário. Conferência final obrigatória: a pasta da skill deve conter EXATAMENTE os arquivos da versão nova — nada a mais, nada a menos — e o marcador `skill-version` no topo deve ser a versão que você acabou de instalar.

## A ponte já existe? Opere sem hospedar (Claude, Manus, qualquer IA)

As Fases 1 e 2 (relay, túnel, busca de URL, instalação do agente) servem para
quem vai **hospedar** a ponte. Se ela já está no ar — instalada por outra
sessão, outra IA ou outra plataforma — você não cria URL nem token nenhum e
não precisa de interface nem de Python: a ponte é **API HTTP pura**, e qualquer
IA com `curl` opera de qualquer lugar do mundo.

1. Peça ao usuário os dois valores (quem instalou a ponte os entregou prontos
   no bloco de comandos): a **URL pública** e o **ADMIN_TOKEN**.
2. Valide e opere com curl puro — exemplo real, ponta a ponta:

```bash
export PONTE_URL=https://A-URL
export PONTE_ADMIN_TOKEN=o-token-de-admin

# o PC está conectado? (rota PRIVADA do operador — sempre com o header de admin)
curl -s $PONTE_URL/api/ponte/status -H "x-ponte-admin: $PONTE_ADMIN_TOKEN"

# enfileira um comando — diga A QUAL MÁQUINA (lane);
# resposta: {"ok":true,"id":77,"lane":"maquina_1"}
curl -s -X POST $PONTE_URL/api/ponte/cmd \
  -H "x-ponte-admin: $PONTE_ADMIN_TOKEN" -H "Content-Type: application/json" \
  -d '{"lane":"maquina_1","action":"ping","args":{}}'

# alguns segundos depois (o agente polla a cada 1,5 s), leia desde id-1
curl -s "$PONTE_URL/api/ponte/results?since=76" \
  -H "x-ponte-admin: $PONTE_ADMIN_TOKEN"
```

3. `results?since=X` devolve `{"ok":true,"results":[...],"lastId":M}` — o
   `lastId` é o seu próximo cursor `since`; com `&lane=maquina_1`
   filtra a máquina; sem `lane`, devolve todas. Resultado vazio: ou o agente ainda
   não pollou (releia em 3–5 s) ou está offline (`status` mostra
   `connected:false` — peça ao usuário para religar o agente). Ponte com mais de uma máquina? Confira
   no `/status` qual lane está `conectado:true` antes de mirar.
4. Daí em diante, a tabela da **Fase 4** vale igual — mesmas ações, mesmos
   limites. Texto, JSON e base64 cabem no curl; para arquivos grandes use
   `read_binary`/`read_text` por pedaços (funciona no curl) ou o `ponte.py
   enviar/pegar` na SUA máquina, se tiver Python.

**Sobre a URL de quem hospeda:** a ponte pode rodar num preview de plataforma
(ex.: z.ai) e mesmo assim ser operada por Claude, Manus ou um terminal
qualquer — o relay não sabe nem importa de onde vem o `curl`. Mas a URL é da
plataforma que hospeda: se ela mudar ou sair do ar, só a sessão hospedeira
reemite o bloco com a URL nova. Para uso permanente e independente de
plataforma, hospede o relay num serviço com domínio fixo (VPS, Render,
Railway, Fly.io) — o repo tem tudo em `relay/RESTAURAR.md` — e a URL nunca
mais muda.

## Pré-requisitos — mostre isto ao usuário

No **PC do usuário**, ele precisa de Node.js **18+**, `curl` (Linux) ou
`curl.exe` (Windows já traz nativo) e um terminal. Confira/instale conforme o SO:

| SO/Distro     | Comando para instalar |
|---------------|-----------------------|
| Windows 10/11 | `winget install OpenJS.NodeJS.LTS` (ou baixe do nodejs.org) — `curl.exe` já vem no sistema |
| Arch/CachyOS  | `sudo pacman -S --needed nodejs curl` |
| Debian/Ubuntu | `sudo apt install -y curl && curl -fsSL https://deb.nodesource.com/setup_20.x \| sudo -E bash - && sudo apt install -y nodejs` |
| Fedora        | `sudo dnf install -y nodejs curl` |
| openSUSE      | `sudo zypper install -y nodejs20 curl` |

Verificação: `node --version` (≥ 18) e `curl --version` (Linux) ou
`curl.exe --version` (Windows, no PowerShell use **sempre** `curl.exe` com a
extensão — `curl` sem `.exe` pode ser um alias do `Invoke-WebRequest`).

**Windows: Node instalado agora? Feche e reabra o PowerShell antes de seguir.** `winget` e o instalador do nodejs.org atualizam o PATH do sistema, mas janelas de terminal já abertas continuam sem enxergar o `node` — o comando só passa a existir para janelas NOVAS. Peça ao usuário para fechar TODAS as janelas do PowerShell e abrir uma nova antes de qualquer passo seguinte.

### Tirar print da tela — o agente PRECISA ENSINAR o usuário a instalar

As ações `screenshot` e `screenshot_window` **não funcionam sozinhas**: elas
usam uma ferramenta de captura que a distro do usuário precisa ter. O resto
do agente é zero-dependências, mas a captura não é.

**REGRA:** se a IA for usar `screenshot`/`screenshot_window` e a ação
voltar com erro de "ferramenta ausente" (ou `Não consegui capturar a tela`),
a IA **DEVE** pedir ao usuário para instalar a ferramenta — nunca fingir que
capturou, nunca tentar `run_command` para contornar.

No **Windows** não é preciso instalar nada: PowerShell + System.Drawing são
nativos. No **Linux** escolha conforme a sessão gráfica:

| Sessão | Pacote | Comando | Janela por título? |
|--------|--------|---------|--------------------|
| X11 (qualquer distro) | `imagemagick` | `import` | sim (com `xdotool`) |
| X11 | `scrot` | `scrot` | não (só tela inteira) |
| X11 | `maim` | `maim` | não (só tela inteira) |
| Wayland/KDE | `spectacle` | `spectacle` | janela em foco |
| Wayland/Hyprland | `hyprshot` | `hyprshot` | janela em foco |
| Wayland/GNOME | `gnome-screenshot` | `gnome-screenshot` | janela em foco |
| Termux/Android | `termux-api` | `termux-screenshot` | não |

**Comandos para o usuário colar** (escolha UM conforme a distro):

```bash
# Arch/CachyOS
sudo pacman -S --needed imagemagick xdotool

# Debian/Ubuntu
sudo apt install -y imagemagick xdotool

# Fedora
sudo dnf install -y ImageMagick xdotool

# openSUSE
sudo zypper install -y imagemagick xdotool
```

**Como descobrir a sessão gráfica do usuário** (X11 ou Wayland) — peça para
ele rodar:

```bash
echo $XDG_SESSION_TYPE
```

Se voltar `wayland`, use a linha do Wayland da tabela; se voltar `x11`, use
a do X11.

**Diga assim ao usuário:** "para eu tirar print da tela, seu sistema precisa
de uma ferramenta de captura — no seu caso é `sudo pacman -S --needed
imagemagick xdotool`. É do sistema, não muda nada no seu projeto. Quer que
eu pule essa parte e siga sem print?"

ATENCAO: **No Wayland** o compositor não expõe as janelas de forma genérica: a
`screenshot_window` captura a janela **em foco** e avisa em `janela.aviso`.
No X11 e no Windows a janela pedida (`window_title`/`window_class`/
`window_id`) sai exata. Se o usuário pedir "print da janela do Firefox" e
estiver no Wayland, diga isso ANTES de mandar a ação.

ATENCAO: **Tela grande**: 4K em PNG passa de 9 MB e a ponte recusa. Use
`{"format":"jpg","quality":60}` — fica ~10× menor.

### Digitar no teclado — o agente PRECISA ENSINAR o usuário a instalar

As ações `keyboard_type` e `keyboard_key` dependem de uma ferramenta de
injeção de teclado que o sistema precisa ter.

| Onde | Precisa de | Comando |
|------|-----------|---------|
| **Windows** | nada | PowerShell + SendInput já vêm no sistema |
| **Linux Wayland** | `ydotool` | `sudo pacman -S --needed ydotool` + `sudo usermod -aG input $USER` (relogin) |
| **Linux X11** | `xdotool` | `sudo pacman -S --needed xdotool` |
| **macOS** | `cliclick` | `brew install cliclick` |

**REGRA:** se a ação falhar por ferramenta ausente, a IA **DEVE** pedir ao
usuário para instalar — nunca fingir que digitou.

A trava continua valendo: digitar `rm -rf /` é tão destrutivo quanto
executar, e é recusado. Colar (ctrl+v) e atalhos destrutivos (`alt+f4`,
`ctrl+alt+delete`, `super+r`) são bloqueados. O teclado exige o modo
habilitado — no supervisionado, o usuário aprova cada digitação.

### Mexer no mouse — o agente PRECISA ENSINAR o usuário a instalar

As ações `mouse_move`, `mouse_click`, `mouse_scroll`, `mouse_drag` e
`mouse_position` **não funcionam sozinhas**: elas dependem de uma ferramenta
de controle do mouse que o sistema precisa ter. O resto do agente é
zero-dependências, mas o mouse não é.

**REGRA:** se a ação voltar com erro de "ferramenta ausente" (ou "Não consegui
... no mouse"), a IA **DEVE** pedir ao usuário para instalar — nunca fingir
que mexeu no mouse, nunca contornar com `run_command`.

| Onde | Precisa de | Comando |
|------|-----------|---------|
| **Windows** | nada | PowerShell + user32 já vêm no sistema |
| **Linux X11** | `xdotool` | `sudo pacman -S --needed xdotool` |
| **Linux Wayland** | `ydotool` ou `dotool` | `sudo pacman -S --needed ydotool` + `sudo usermod -aG input $USER` (relogin) + `systemctl --user enable --now ydotool` |
| **Termux** | `termux-api` | `pkg install termux-api` |
| **macOS** | `cliclick` | `brew install cliclick` |

**Como descobrir a sessão gráfica** (X11 ou Wayland) — peça para o usuário
rodar:

```bash
echo $XDG_SESSION_TYPE
```

ATENCAO: **No Wayland o `xdotool` NÃO serve**: ele mexe só no cursor do XWayland
(aplicativos X11), não no cursor real do compositor. O agente tenta o
`ydotool` primeiro e, se cair no `xdotool`, a resposta vem com `aviso` —
**a IA DEVE ler esse aviso** e, se ele estiver lá, avisar o usuário de que o
mouse não vai ser controlado de verdade.

**Diga assim ao usuário:** "para eu mexer no seu mouse, seu sistema precisa
de uma ferramenta de controle — no seu caso é `sudo pacman -S --needed
xdotool`. É do sistema, não mexe em nada seu. Quer que eu instale?"

ATENCAO: **CLIQUE É AÇÃO DE CONSEQUÊNCIA.** Um clique pode apertar "Apagar",
"Confirmar", "Finalizar compra", "Enviar". Antes de clicar, a IA **tem que
ler a tela** (`screenshot`) para saber o que está sob o cursor, e quando o
alvo for destrutivo ou irreversível, **confirmar com o usuário no chat**.

No **servidor onde VOCÊ roda** (VM, container, seu próprio servidor):

- Node.js 18+ (para o relay Next.js) e Python 3 (opcional, para o operador CLI)
- Uma **URL pública HTTPS** apontando para o relay (preview da plataforma,
  túnel como `ngrok`/`cloudflared`, ou servidor próprio) — como descobrir na
  seção **"A URL pública — descubra, nunca adivinhe"** abaixo. O PC do usuário
  só precisa alcançar essa URL.
- `openssl` para gerar os tokens.

## Fase 1 — Subir o relay

```bash
CI=1 npx create-next-app@latest ponte-relay --typescript --app --no-eslint --src-dir --import-alias "@/*"
cd ponte-relay
# copie os arquivos do repo (tabela abaixo), depois:
export PONTE_TOKEN_NETBOOK=$(openssl rand -hex 12)  # agente da máquina 1 (entregue no chat privado)
export PONTE_TOKEN_WINDOWS=$(openssl rand -hex 16)  # agente da máquina 2, se houver
export PONTE_TOKEN_TEST=$(openssl rand -hex 12)     # opcional: agentes de teste na VM
export PONTE_ADMIN_TOKEN=$(openssl rand -hex 16)    # só você usa
npm run dev                                        # porta 3000
```

Tokens um POR MÁQUINA (lane própria) e sempre via ambiente — de preferência no
`.env` do projeto (o Next lê sozinho); nada hardcoded no código, nada
versionado no repo.

**Regra de ouro (houve incidente real de vazamento — não repita):** token
nenhum vai para o repo, para a SKILL.md, para screenshot ou para chat além da
entrega privada inicial ao usuário. `.env`, `.ponte-estado.json`,
`.ponte-seq`, `worklog.md`, logs e o `db/` ficam FORA do git — confira o
`.gitignore` ANTES do primeiro push. Token que apareceu em arquivo versionado
é token QUEIMADO: gere outro (`openssl rand -hex 16`), troque no `.env` da VM
e reinstale na máquina afetada. O `/status` e o painel são PRIVADOS desde o
relay 1.3.1 (SÓ o header `x-ponte-admin` — o `?admin=` foi removido no relay
1.4.0: token em URL vira log de gateway): sem token válido respondem
401 e não revelam nem que as máquinas existem.

Na sua VM, rode o dev server **em background e deixe no ar** (`nohup npm run dev &`,
`setsid` ou `tmux`) — se a sessão morrer, a ponte cai e o agente fica esperando.
Se a porta 3000 estiver ocupada, use `PORT=3001 npm run dev` e espalhe a nova URL
para agente e operador.

| Arquivo deste repo          | Destino no projeto Next.js           |
|-----------------------------|--------------------------------------|
| `relay/ponte-store.ts`      | `src/lib/ponte-store.ts`             |
| `relay/api/poll/route.ts`   | `src/app/api/ponte/poll/route.ts`    |
| `relay/api/result/route.ts` | `src/app/api/ponte/result/route.ts`  |
| `relay/api/cmd/route.ts`    | `src/app/api/ponte/cmd/route.ts`     |
| `relay/api/results/route.ts`| `src/app/api/ponte/results/route.ts` |
| `relay/api/status/route.ts` | `src/app/api/ponte/status/route.ts`  |
| `relay/api/download/route.ts`| `src/app/api/ponte/download/route.ts`|
| `relay/painel/page.tsx`     | `src/app/page.tsx` (painel mínimo de status) |
| `agente/agent.js`           | `download/ponte-agent/agent.js` (a rota `/api/ponte/download` serve este caminho) |

**Next.js 16+ (obrigatório):** versões novas do `create-next-app` vêm com
`cacheComponents: true` no `next.config.ts`, e isso é **incompatível** com o
`export const dynamic = "force-dynamic"` das routes (erro: *Route segment
config "dynamic" is not compatible with nextConfig.cacheComponents*).
Edite `next.config.ts` e deixe apenas `cacheComponents: false`; se existir a
linha `partialPrefetching: true`, **remova-a também** (depende de
`cacheComponents`). Depois reinicie o `npm run dev`.

Valide **local** primeiro: `curl -s -H "x-ponte-admin: $PONTE_ADMIN_TOKEN"
http://127.0.0.1:3000/api/ponte/status` → deve responder
`{"ok":true,"connected":false,...}`; SEM o header deve responder **401** (rota
privada). Se vier HTML de erro 500, releia o log do dev — quase sempre é o
`cacheComponents` do tópico acima.
A validação **pública** (URL que o agente vai usar) vem na seção abaixo — faça
antes da Fase 2.

**Importante:** o dev server precisa **herdar** os tokens exportados. Se
reiniciar o server, reexporte antes. A URL pública do preview pode mudar a
cada rebuild — confira e, se mudar, o agente precisa ser religado com a URL
nova (`--server NOVA_URL --save`).

**Resiliência (relay v1.2.0):** o estado do relay (fila pendente, últimos
resultados, specs do agente, lastSeen) persiste em `.ponte-estado.json` —
editar arquivo/reiniciar o Next não amputa mais histórico nem deixa comandos
órfãos, e a janela de "conectado" é de 45 s (soluço de rede não apaga a luz).

## A URL pública — descubra, nunca adivinhe

> **Você é só o operador (a ponte já existe)?** Esta seção — e a Fase 1 — são
> para quem hospeda o relay. Vá direto para **"A ponte já existe? Opere sem
> hospedar"**: você não precisa de URL nova nem de token novo.

O agente precisa de uma URL pública HTTPS que chegue ao relay. Descubra nesta
ordem — e **nunca teste candidatos inventados** (wildcard, id chutado, grep em
processos): URL errada devolve 404 e só queima tempo e chamadas de ferramenta.

1. **Contexto da plataforma.** Em previews por sessão (ex.: z.ai/space-z), a
   URL é `https://preview-chat-<CHAT_ID>.space-z.ai/` — o `CHAT_ID` é o campo
   `chat_id` do metadata da conversa, que vem anexado ao contexto de CADA
   mensagem. Montar a URL é determinístico — nada de "criar" ou adivinhar: em
   chat da plataforma você sempre o tem. Se a URL mudar (rebuild, nova
   sessão), reenvie o bloco da Fase 2 com a URL nova; o `--save` regrava a
   config do agente sozinho.
2. **Variáveis de ambiente:** `env | grep -iE 'preview|url|host|domain|bot'` —
   muitas plataformas exportam o domínio público ou o id dele.
3. **Pergunte ao usuário** — ele vê a URL na própria janela: *"me cola a URL
   de preview que aparece aí no navegador"*.
4. **Plano B — túnel rápido, sem conta** (se nada acima existir):

   ```bash
   curl -fLo cloudflared https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64
   chmod +x cloudflared && ./cloudflared tunnel --url http://localhost:3000
   ```

   Anote a `https://...trycloudflare.com` impressa no log. (ngrok também
   serve, mas exige conta/authtoken.) Se o túnel cair, reexecute — a URL muda
   a cada execução e o agente precisa ser religado com a nova.

Valide a URL escolhida **antes da Fase 2** — local e público devem responder
o mesmo JSON:

```bash
curl -s http://127.0.0.1:3000/api/ponte/status -H "x-ponte-admin: $PONTE_ADMIN_TOKEN"  # relay no ar
curl -s https://A-URL/api/ponte/status -H "x-ponte-admin: $PONTE_ADMIN_TOKEN"          # roteamento externo OK
# sem o header, ambas devem responder 401 — o status é privado (relay 1.3.1+)
```

Local ok + público 404 = o relay está bem; o problema é roteamento/gateway.
Volte aos passos 1–3 ou use o túnel (4). **Só siga para a Fase 2 com o público
respondendo** — senão o agente do usuário vai pollar para o nada.

## Entrega da configuração — URL e token junto com os comandos

A configuração inteira do agente são dois valores: a URL pública validada
acima e o token DA MÁQUINA (`PONTE_TOKEN_NETBOOK` ou `PONTE_TOKEN_WINDOWS` —
uma lane por máquina; instale cada máquina com o token dela, nunca o mesmo
para as duas). **Não existe etapa de configurar por interface**:
é você quem os embute no bloco de comandos da Fase 2 e entrega pronto ao
usuário. Ele copia, cola e roda — não digita token, não abre página, não
preenche placeholder. O mesmo bloco funciona em bash e no PowerShell e segue
funcionando depois: se a URL de preview mudar, você reenvia o bloco atualizado
e o `--save` regrava a config sozinho.

O painel do relay (`/`) é só um visor: specs da máquina e luz de conexão.
Não existe página de configuração — nenhuma etapa de instalação ou operação
depende de interface — nunca mande ninguém "pegar o token numa página": quem
preenche é você.

## O agente se atualiza sozinho

A cada 30 min o agente checa se há versão nova do `agent.js` no repo, baixa,
valida com `node --check` e deixa pronta (`agent.novo.js`). No **próximo
boot** ela entra em vigor, com o anterior guardado como `agent.js.bak`. O
agente não se troca em execução — avisa para reiniciar:

```
  ┌──────────────────────────────────────────────┐
  │  Nova versao do agente: v1.20.3              │
  └──────────────────────────────────────────────┘
    Baixada e validada. Reinicie o agente para usar.
```

Node puro: igual no Linux (qualquer distro), Windows, macOS e Termux. Do
cache do `npx`, o próprio `npx` já resolve a versão nova do npm.

## Qual comando é o seu (a variante dentro da máquina)

O pacote `ponte-local` é híbrido e tem **dois comandos**. Dentro da pasta do
agente, na máquina do usuário, você (a IA) só **lê**:

| | **O SEU (leitura)** | **DO USUÁRIO (na máquina)** |
|---|---|---|
| **Comando** | `npx ponte-local skill`<br>`npx ponte-local acoes` | `npx ponte-local start` |
| **Executa?** | não — só leitura | sim — sobe o agente |
| **Grava config?** | nunca | sim |

```bash
npx ponte-local skill                 # a spec completa
npx ponte-local acoes                 # as 31 ações
npx ponte-local acoes mouse_click     # detalhe de uma ação
```

O `npx ponte-local start` é o que o **usuário** roda no terminal dele (com
a trava anticatástrofe ativa). Você nunca roda `start` — você manda o
usuário colar.

## Fase 2 — Instalar o agente no PC do usuário

### Forma A — `npx` (entregue ESTA; é o caminho oficial)

O agente é o pacote npm `ponte-local`. Entregue ao usuário **este bloco com
URL e token JÁ preenchidos por você** (a URL pública validada + o
`PONTE_AGENT_TOKEN`) — ele só copia e cola:

```bash
npx ponte-local start --server https://SEU-RELAY --token PONTE_AGENT_TOKEN --save
```

- Funciona igual em Linux, macOS, Windows e Termux.
- Na primeira vez, sem `--server`/`--token`, o `npx` pergunta no terminal.
- Para religar depois: `npx ponte-local start`.
- A config cai em `~/ponte-agent/ponte.config.json` (0600) — **fora** do
  pacote, porque o cache do `npx` é efêmero. `PONTE_HOME` muda o lugar.

**Diga assim:** "copia e cola esse comando no terminal. Ele baixa o
programinha e já conecta."

### Forma B — manual (só se o usuário não puder usar `npx`)

### Linux

```bash
mkdir -p ~/ponte-agent && cd ~/ponte-agent
curl -fso agent.js https://SEU-RELAY/api/ponte/download
node agent.js --server https://SEU-RELAY --token PONTE_AGENT_TOKEN --save
```

### Windows (PowerShell)

```powershell
mkdir "$HOME\ponte-agent" -Force; cd "$HOME\ponte-agent"
curl.exe -fso agent.js https://SEU-RELAY/api/ponte/download
node agent.js --server https://SEU-RELAY --token PONTE_AGENT_TOKEN --save
```

Nas duas formas a config cai no mesmo lugar (`~/ponte-agent/ponte.config.json`)
— dá para trocar de uma para a outra sem reconfigurar nada.

No Windows, caminhos absolutos são `C:\Users\usuario\...`; para religar depois:
`npx ponte-local start` (ou, na forma manual, `cd $HOME\ponte-agent; node agent.js`).
**Nunca** digite `curl` sem `.exe` no
PowerShell antigo — é outro programa. Se o usuário não tem `winget`, o Node vem
do instalador do nodejs.org (marcar "Add to PATH"). Instalou o Node agora? **Feche e reabra o PowerShell** — o PATH novo só entra em janelas abertas depois da instalação; na antiga, `node` devolve "o termo node não é reconhecido".

No Windows, o dia a dia é pelo **`rodar.bat`** (duplo clique): ele desliga o
QuickEdit do console e manda a saída para `ponte-agent.log` — clique acidental
dentro da janela NÃO congela mais o node (causa provável de agente "travado
com a janela normal"). Para o agente religar sozinho se morrer, deixe o
**`watchdog.bat`** aberto (confere a cada 30 s e religa). Os dois vêm no
repo (`agente/`) e no pacote — a primeira configuração continua sendo o
comando com `--server`/`--token`/`--save` no PowerShell, uma vez só.

A partir do agente **v1.3.0**, o `run_command` funciona nos dois sistemas: no
Linux via `/bin/bash`, no Windows via `cmd.exe` (o shell que o Node usa
nativamente — comandos ensinados ao usuário no Windows devem ser cmd/PowerShell).
A lixeira do agente no Windows é uma **pasta interna**
(`%USERPROFILE%\.local\share\Trash`) com `undo_last` — **não** é a Lixeira do
Windows; diga isso ao usuário se ele perguntar. A trava anticatástrofe também
cobre Windows: bloqueia `format`, `diskpart`, `cipher /w`, `vssadmin delete
shadows` e `rd /s`/`del /s`/`Remove-Item -Recurse` apontando para raiz de
drive, `C:\Windows`, `C:\Program Files` ou `$HOME`.

### Termux (Android) — lane do telefone (agente v1.10.1+)

O agente roda no Termux como qualquer máquina da ponte: lane própria, token
próprio, fila independente. O `run_command` resolve o bash sozinho
(`$PREFIX/bin/bash` — o Android não tem `/bin`), a lixeira XDG com `undo_last`
funciona dentro da home do Termux, o logo/spinner/caixa aparecem no terminal
e o relatório fica em `~/ponte-agent/relatorio-ponte.txt` — não há app de
texto para abrir sozinho, então leia com `cat` ou `termux-open`. Instalação
(URL e token JÁ preenchidos por você):

```bash
pkg update -y && pkg install -y nodejs-lts
termux-setup-storage   # ACEITA a permissão do Android na tela
mkdir -p ~/ponte-agent
curl -fso ~/ponte-agent/agent.js https://raw.githubusercontent.com/micsxnn/ponte-local/main/agente/agent.js
termux-wake-lock
node ~/ponte-agent/agent.js --server https://URL --token TOKEN --save
```

**Mantenha vivo**: `termux-wake-lock` antes de religar, Termux FORA da
otimização de bateria (Ajustes do Android: bateria sem restrição) e a sessão
aberta — o Android mata processo em segundo plano agressivamente. No
`run_command` funcionam os utilitários do Termux e, com o pacote Termux:API
(`pkg install termux-api` + app Termux:API do F-Droid), os comandos do
aparelho: `termux-battery-status`, `termux-notification`, `termux-toast`,
`termux-tts-speak`, `termux-camera-photo`, `termux-volume`, `termux-wifi-connectioninfo`
e `am start` para abrir apps. O armazenamento do Android fica em
`~/storage/shared` (após `termux-setup-storage`).

### Nos dois casos

- Alternativa quando este repo é público:
  `curl -fso agent.js https://raw.githubusercontent.com/micsxnn/ponte-local/main/agente/agent.js`
- Peça para ele **manter o terminal aberto** (o agente roda em primeiro plano;
  o banner mostra modo, escopo e proteções).
- Próximas vezes: `~/ponte-agent/rodar.sh` (Linux, relê `ponte.config.json`) ou
  `cd $HOME\ponte-agent; node agent.js` (Windows).
- URL e token vão **juntos, no mesmo bloco**, preenchidos por você no canal
  privado onde o usuário roda os comandos. Nunca versionados — e nunca
  "pegue numa página": quem preenche é você.

## Fase 3 — Validar a conexão

```bash
python3 operador/ponte.py --status      # connected:true + info da máquina
python3 operador/ponte.py ping          # latência + CPU/RAM/Node
```

O operador `ponte.py` enfileira um comando, espera o resultado (150 s padrão)
e imprime o JSON. Configure antes:

```bash
export PONTE_URL=https://SEU-RELAY
export PONTE_ADMIN_TOKEN=<o mesmo do relay>
export PONTE_LANE=maquina_1   # a máquina alvo (o /status do relay mostra as lanes)
```

Detalhe: o primeiro poll do agente (reconexão) **não pula mais a fila**: o
relay entrega os pendentes com menos de 24h do canal dele — o que foi
enfileirado durante a queda chega no reconnect em vez de virar órfão.
Comando com mais de 24h é considerado morto e descartado (nada de lixo de
sessão antiga executando). O `nextCursor` salta para o último id conhecido e
o poll segue normal pelo cursor.

## Fase 4 — Operar (referência das ações)

Envie comandos por `POST /api/ponte/cmd` com header `x-ponte-admin: ADMIN_TOKEN`,
corpo `{"lane":"maquina_1","action":"...","args":{...}}` (a lane é a máquina alvo;
obrigatória desde o relay 1.5.0) — ou via `ponte.py`:

```bash
python3 ponte.py <ação> '<args-json>'
python3 ponte.py enviar <arquivo-local> <destino-absoluto-remoto>   # write_binary
python3 ponte.py pegar <origem-absoluta-remota> <arquivo-local>     # read_binary
python3 ponte.py --drain      # lê resultados pendentes
PONTE_WAIT_S=300 python3 ponte.py ...   # espera mais (modo supervisionado)
```

No Windows, os caminhos das ações viram `C:\Users\usuario\...` — o agente
aceita ambos os estilos conforme o SO dele.

| Ação | Args (JSON) | O que faz |
|------|-------------|-----------|
| `ping` | `{}` | Latência, CPU, RAM, Node, modo do agente |
| `list` | `{"path":"C:\\Users\\u\\Downloads"}` | Lista pasta (nome, pasta?, bytes, mtime) |
| `tree` | `{"path":"...","depth":2}` | Árvore (profundidade máx. 4) |
| `read_text` | `{"path":"...","offset":0,"maxBytes":200000,"encoding":"auto"}` | Lê texto de QUALQUER tamanho em pedaços (siga `proximoOffset`); detecta utf-8/cp1252/utf-16/latin1; se for binário, responde com o TIPO em vez de cuspir lixo |
| `write_text` | `{"path":"...","content":"...","overwrite":true}` | Cria/sobrescreve (antigo → lixeira) |
| `search` | `{"path":"...","query":"termo","mode":"name"\|"content"}` | Busca por nome ou conteúdo |
| `mkdir` | `{"path":"..."}` | Cria pasta(s) |
| `move` | `{"from":"...","to":"..."}` | Move/renomeia |
| `rename` | `{"path":"...","newName":"novo.ext"}` | Renomeia no mesmo lugar |
| `delete` | `{"path":"..."}` ou `{"paths":["...","..."]}` | Move para a lixeira do agente (recuperável); recusa apagar a home inteira |
| `restore` | `{"trashName":"..."}` | Restaura item da lixeira no lugar original (use o `trashName` devolvido pelo delete) |
| `organize_plan` | `{"path":"/home/u/Downloads"}` | Propõe plano de organização por tipo (não executa!) |
| `apply_plan` | `{"plan":[{"de":"/a/b.txt","para":"/c/b.txt"}]}` | Executa movimentos em lote (mostre o plano antes) |
| `undo_last` | `{}` | Desfaz a última operação (lixeira/lote) |
| `free_space` | `{}` | Espaço livre/total dos discos |
| `disk_usage` | `{"path":"...","depth":2}` | Tamanho por subpasta |
| `duplicates` | `{"path":"...","minSizeBytes":1048576}` | Duplicados (tamanho→md5) + espaço recuperável |
| `read_binary` | `{"path":"...","offset":0,"maxBytes":4194304}` | Binário em base64 por pedaços (≤ 6 MB/chamada) — junte os base64 NA ORDEM; o arquivo pode ter qualquer tamanho |
| `file_info` | `{"path":"..."}` | Tipo REAL do arquivo (magic bytes: png, jpeg, pdf, zip, exe, mp4, sqlite, gzip, iso…) + tamanho + encoding se for texto + dica de como ler |
| `write_binary` | `{"path":"...","base64":"...","overwrite":true}` | Grava binário (máx 8 MB) |
| `screenshot` | `{"format":"png","quality":85}` | Print da TELA INTEIRA, em base64 (`dados`). `format`: `png` (padrão) ou `jpg` (bem menor — use em tela grande). Linux: usa o que a distro já tem (import/scrot/maim/gnome-screenshot/spectacle/grim); Windows: PowerShell + System.Drawing (nativo); macOS: screencapture; Termux: termux-screenshot |
| `screenshot_window` | `{"window_title":"Firefox","window_class":"","window_id":"","format":"png"}` | Print de UMA janela. Sem argumento: a janela em foco. Por `window_title`/`window_class`/`window_id`: no X11 e no Windows a janela exata; no Wayland o compositor não expõe isso, então a IA recebe a janela em foco e a resposta avisa (`janela.aviso`) |
| `mouse_position` | `{}` | Onde está o cursor agora: `{x, y}` + `larguraTela`/`alturaTela` quando a ferramenta sabe |
| `mouse_move` | `{"x":1200,"y":800}` | Move o cursor para (x, y) — não clica |
| `mouse_click` | `{"x":1200,"y":800,"button":"left","count":1}` | Clica em (x, y). `button`: `left` (1), `middle` (2), `right` (3). `count`: cliques repetidos (duplo = 2) |
| `mouse_scroll` | `{"amount":3,"direction":"down"}` | Rola. `direction`: `up`, `down`, `left`, `right`; `amount`: notches (padrão 3) |
| `mouse_drag` | `{"x":100,"y":100,"x2":800,"y2":600}` | Arrasta de (x, y) até (x2, y2) com o botão pressionado |
| `keyboard_type` | `{"text":"ola mundo"}` | Digita texto no teclado do usuário. O texto passa pela MESMA trava anticatástrofe do `run_command`. TAB dentro do texto é recusado |
| `keyboard_key` | `{"key":"enter"}` | Dispara tecla ou atalho (`enter`, `backspace`, `ctrl+c`...). Colar (`ctrl+v`, `shift+insert`), TAB e atalhos destrutivos são bloqueados |
| `run_command` | `{"command":"...","cwd":"Downloads","timeoutMin":3}` | Shell — exige modo habilitado (abaixo). `cwd` é **relativo à home** (absoluto é recusado); `timeoutMin` padrão 3, teto 30 |
| `command_stop` | `{}` | Para o comando em execução (build travado, servidor que não volta): mata o grupo de processos no POSIX, a árvore no Windows. Sem comando rodando, devolve `parou:false` |
| `god_mode` | `{"enabled":true}` / `{"enabled":false}` / `{"declined":true}` | modo deus: liga (APENAS após o usuário aceitar NO CHAT — a IA pergunta, zero prompt no terminal) / desliga (direto) / registra recusa — seção própria abaixo |
| `skill_update` | `{}` | Força a atualização do PACOTE INTEIRO da skill (spec, variante da máquina, manual e recursos novos — via o manifesto do repo); devolve `atualizou`, `de`, `para`, `versaoLocal`, `arquivos` e `removidos` (o agente atualiza sozinho no boot e a cada 60 s) |
| `task_done` | `{"resumo":"..."}` | **Fecha a tarefa** — grava `relatorio-ponte.txt` mostrando O QUE FOI FEITO (o seu `resumo` em texto; sem lista de comandos; seção `FALHAS` só se algo errou) e abre no editor do usuário (Windows `start`, Linux `xdg-open`, macOS `open`); ÚLTIMO comando de toda tarefa; devolve `abriuRelatorio`; a tarefa seguinte fecha a janela anterior e apaga o txt |

Resposta de cada comando: `{"id","ok","data"|"error","durationMs","ts"}`.

### Conversa ao vivo (texto e imagens)

O app do usuário tem uma conversa separada do `/cmd`. Leia o que ele mandou
com `GET /api/ponte/chat/ai?lane=<lane>&since=<N>` (header `x-ponte-admin`).
O retorno traz mensagens `from:"user"` e `from:"ai"`; guarde o `lastId`.
Responda com `POST /api/ponte/chat/ai` e
`{"lane":"...","kind":"text","text":"..."}`. Para uma imagem, baixe
`GET /api/ponte/chat/image?id=<id>` (mesmo header admin) e use o arquivo se
seu ambiente conseguir ver imagens.

Se não conseguir ler a imagem (modelo sem visão, formato inválido, download
falhou), **avise o usuário no chat** e peça descrição ou outro formato; não
invente o conteúdo. Se `/api/ponte/chat/ai` responder 404, o relay é antigo:
avise que é preciso atualizar o relay com as rotas `/api/ponte/chat*`. Cheque o chat antes de tarefas longas, entre comandos
demorados e depois do `task_done` — o usuário pode mudar o rumo no meio.

## Lendo qualquer arquivo — formato e tamanho (agente v1.4.0)

Não existe mais "arquivo grande demais" nem "formato desconhecido". A receita,
igual no Linux e no Windows:

1. **Pergunte o que é**: `file_info` → tipo real por magic bytes (png, jpeg,
   pdf, zip, exe, mp4, sqlite, ole/doc-antigo, gzip, iso…), tamanho e, se for
   texto, o encoding detectado (utf-8, windows-1252, utf-16le/be, latin1).
2. **Texto**: `read_text` e siga `proximoOffset` até vir `null` — cada resposta
   traz `encoding`, `lidos`, `truncado` e `caracteres`. Se o encoding não for
   `utf-8`, passe `"encoding"` explícito nos pedaços seguintes (a própria
   `dica` da resposta avisa — importante para cp1252/utf-16 byte-exato).
3. **Binário**: `read_binary` com `{"offset": proximoOffset}` e junte os
   `base64` NA ORDEM. Pedaço máximo 6 MB (padrão 4 MB em arquivos grandes);
   arquivos até 6 MB continuam vindo inteiros numa chamada só, como antes.
4. `read_text` em binário NÃO devolve lixo: responde `{"provavelBinario":
   true, "tipo": "png", ...}` — mude para `read_binary`/`file_info`.
5. Texto utf-16 sem BOM é marcado como binário pela amostra — use
   `file_info` + `encoding` explícito; com BOM, o `auto` decodifica direto.

Exemplo — confirmar o formato de um vídeo de 2 GB e espiar o header, sem
nunca carregar o arquivo inteiro:

```json
{"action":"file_info","args":{"path":"C:\\Users\\u\\Videos\\a.mp4"}}
{"action":"read_binary","args":{"path":"C:\\Users\\u\\Videos\\a.mp4","maxBytes":65536}}
```

`file_info` responde `{"tipo":"mp4","bytes":2147483648,...}` e o primeiro
pedaço traz os bytes do cabeçalho em base64. O mesmo funciona para log de
1 GB (`read_text` em pedaços de 200 KB) e para ISO/imagem de disco.

## `run_command` — os 3 modos (escalada é FÍSICA)

| Modo | O usuário religa com | Comportamento |
|------|----------------------|---------------|
| Desligado (padrão) | `npx ponte-local start` | `run_command` negado; só operações de arquivo |
| Supervisionado | `npx ponte-local start --allow-run --save` | Caixa no terminal dele, `s`/`N` em 60 s; sem resposta = rejeita |
| Autônomo | `npx ponte-local start --auto --save` | Executa direto, loga `[AUTO] $ cmd`, trava anticatástrofe ativa |
| **modo deus** | a IA pergunta NO CHAT após conectar e, com o aceite do usuário, envia `god_mode {"enabled":true}` | Igual ao autônomo: sem `s/N` (log `[deus] $ cmd`); trava anticatástrofe, lixeira e log continuam; desliga com `god_mode {"enabled":false}` — nada é digitado no terminal |

Só o usuário pode trocar de modo (digitar o flag no terminal DELE). Peça com
clareza, ex.: *"Ctrl+C no terminal do agente e rode `npx ponte-local start --auto --save`
— isso me dá execução direta com a trava anticatástrofe, ok?"* (no Windows,
`Ctrl+C` e o mesmo comando no PowerShell).

Ao comandar em modo supervisionado, use `PONTE_WAIT_S=150` (ou mais) — a
espera padrão do operador precisa cobrir os 60 s do prompt + execução.

## modo deus + skill que se atualiza sozinha (agente v1.5.1)

**modo deus** = o agente para de pedir confirmação `s/N` para `run_command`.
O que NÃO muda de jeito nenhum: trava anticatástrofe (bloqueio físico de
`rm -rf` em raiz/home/sistema, `mkfs`, `dd` em disco, fork bomb…), pastas
sensíveis bloqueadas, exclusões via lixeira com `undo_last` e o log
`ponte-log.jsonl`.

- **Ativação — conversacional, e a pergunta é OBRIGATÓRIA.** Nada de caixa
  s/N no terminal: a decisão acontece AQUI na conversa. Assim que a ponte
  estiver conectada (`connected:true`), mande um `ping` — se vier
  `modoDeus:false` e `godModeDeclined` não for `true`, pergunte ao usuário
  no chat (explique: comandos sem s/N; trava anticatástrofe, lixeira e log
  continuam). Com o aceite, envie
  `{"action":"god_mode","args":{"enabled":true}}` — o agente aplica na hora
  e devolve `godMode:true`. Confirme para o usuário.
- **Recusa também é conversacional.** Usuário disse não? Envie
  `{"action":"god_mode","args":{"declined":true}}` — fica registrado e você
  NÃO pergunta de novo nas sessões seguintes (basta ele pedir quando
  quiser). Um aceite novo limpa a recusa sozinho.
- **Desativação — livre.** `{"action":"god_mode","args":{"enabled":false}}`
  desliga na hora (tornar mais seguro nunca pede confirmação); ao desligar,
  o `run_command` volta ao modo anterior (supervisionado volta a pedir
  `s/N`). O estado atual aparece no `ping` (`modoDeus`, `godModeDeclined`)
  e no banner do agente.

**Skill auto-atualizada.** O agente baixa a `SKILL.md` mais recente deste
repo (raw.githubusercontent) no boot e a cada 60 s, salvando em
`~/ponte-agent/SKILL.md` (Windows: `%USERPROFILE%\ponte-agent\SKILL.md`).
A IA que opera DENTRO do PC do usuário deve preferir esse arquivo local —
é sempre a versão vigente. A versão da skill vai no marcador
`<!-- skill-version: X.Y.Z -->` no topo do arquivo. Verifique/force com
`{"action":"skill_update","args":{}}` (devolve `atualizou`, `de`, `para`,
`versaoLocal`, `notModified`); o `ping` também traz `skill`, `modoDeus` e
`godModeDeclined`. Detalhe de
operador: logo após um commit novo, o cache do raw.githubusercontent pode
levar ~5 min para expirar — o `skill_update` devolve erro elegante ("sem
marcador") e basta tentar de novo minutos depois. Desde o agente v1.9.1 a
checagem manda o ETag da resposta anterior: nada mudou no repo = HTTP 304
com zero bytes baixados (campo `notModified:true`), sem reescrita de arquivo
nem log; se a rede falha, o intervalo entra em backoff progressivo (dobra
de 60 s até um teto de 15 min) e volta ao normal sozinho — um aviso único é
impresso quando a checagem começa a falhar e outro quando recupera.

**Troca de versão da skill = desinstalação TOTAL primeiro (regra 12).** Se
você mantém a skill instalada na SUA pasta de skills (Claude, Manus, etc.),
ao ver que existe versão nova (marcador `skill-version` maior no topo deste
arquivo), NÃO sobrescreva: apague a instalação antiga INTEIRA — pasta da
skill, `SKILL.md` e todo arquivo auxiliar — e instale a versão nova do repo
do zero. Sobrescrever por cima pode deixar arquivo de versão anterior para
trás, e instruções velhas misturadas com as novas são piores do que uma
versão velha inteira. Ao fim, confira: só existem lá os arquivos da versão
nova e o `skill-version` confere.

**Relatório da tarefa (agente v1.8.0; OBRIGATÓRIO desde a v1.10.0, à prova de esquecimento desde a v1.10.5) — sem lista de comandos.** Quem decide que a tarefa acabou é VOCÊ: feche com `task_done` e um `resumo` em texto (o QUE foi feito, linguagem para o usuário) e o agente, na hora, grava `relatorio-ponte.txt` na pasta dele — cabeçalho (máquina, início/fim, duração, modo, fechamento), seção **O QUE FOI FEITO** com o seu resumo numerado, seção **FALHAS** só se algum comando errou — e abre no editor de texto padrão do usuário: Windows via `start` (fallbacks `explorer.exe` e `notepad.exe`), Linux via `xdg-open` (fallbacks `gio open`, `kde-open5`/`kde-open`), macOS via `open`. **Garantia do agente (inegociável):** mesmo sem `task_done`, a tarefa é fechada e o relatório abre — (a) o loop do agente vigia a pausa a cada 1,5 s: passou do limite (padrão 3 min; env `PONTE_TAREFA_GAP_MS`, mínimo 1 s), ele fecha a tarefa e abre o relatório SOZINHO, mesmo que NENHUM comando novo chegue depois (v1.10.5 — antes, agente rodando como serviço podia nunca fechar); (b) quando o agente é encerrado (Ctrl+C/SIGTERM) com tarefa pendente, o relatório é gerado ANTES de sair. Quando a PRÓXIMA tarefa começa (primeira ação de trabalho), o agente FECHA a janela do relatório anterior na tela e apaga o txt (inclusive sobras `relatorio-ponte-*.txt`); no boot do agente, idem. Se o relatório não conseguiu abrir (máquina sem GUI), o agente NÃO apaga o txt na tarefa seguinte — é a única cópia, e o caminho fica impresso no terminal. `ping` e `task_done` não entram na contagem; `task_done` sem comandos de trabalho devolve `abriuRelatorio:false`, não abre nada e não mexe no relatório anterior. Para a IA: o usuário verá o relatório abrir sozinho na tela dele — confirme o resultado no chat em uma frase, sem repetir o resumo inteiro.

## Sudo sem expor senha (padrão seguro) — Linux, só com autorização explícita

*(No Windows não há sudo: `run_command` roda com os privilégios do usuário do
terminal. Se um comando precisar de admin, peça para o usuário fechar o agente
e reabrir o PowerShell com "Executar como administrador" antes de religar — a
decisão continua sendo fisicamente dele.)*

Quando um comando precisa de sudo e o usuário autorizou (idealmente forneceu a
senha ou já configurou NOPASSWD):

1. `write_text` → `/home/u/Downloads/.tmp-senha` com `content: "SENHA\n"`
   (a senha viaja no corpo do comando, **nunca** dentro de um shell em log)
2. `run_command` → `sudo -S bash -c 'COMANDO_REAL' < /home/u/Downloads/.tmp-senha`
3. `run_command` → `rm -f /home/u/Downloads/.tmp-senha` (rm real via shell —
   a ação `delete` iria para a lixeira e a senha ficaria recuperável!)

Se o usuário quiser NOPASSWD permanente, só com pedido explícito dele:

```bash
sudo -S bash -c 'echo "usuario ALL=(ALL) NOPASSWD: ALL" > /etc/sudoers.d/90-nopasswd \
  && chmod 440 /etc/sudoers.d/90-nopasswd \
  && (visudo -c >/dev/null 2>&1 && echo OK || rm -f /etc/sudoers.d/90-nopasswd)' < .tmp-senha
```

`visudo -c` valida e o rollback remove o arquivo se a sintaxe estiver errada —
**nunca deixe um sudoers inválido no disco** (quebra o sudo da máquina).

## Troubleshooting

| Sintoma | Causa | Correção |
|---------|-------|----------|
| `Comando vazio` no `run_command` | chave errada no args | a chave é **`command`**, não `comando` |
| `Pasta protegida no caminho: ponte-agent` | caminho relativo resolveu contra o CWD do agente (a pasta dele é bloqueada) | use **caminho absoluto** (`/home/u/...` ou `C:\Users\u\...`) |
| `Pasta protegida: .ssh/.config/...` | pasta sensível bloqueada | respeite; peça ao usuário, se preciso, por outro caminho |
| PowerShell: "o termo curl não é reconhecido" ou resposta HTML | `curl` sem `.exe` virou `Invoke-WebRequest` | use **`curl.exe`** (com a extensão) |
| PowerShell: "o termo node não é reconhecido" logo após instalar o Node | o PATH novo não entra em janelas de terminal já abertas | feche TODAS as janelas do PowerShell, abra uma nova e repita o comando |
| Relatório da tarefa não abriu | Linux sem ambiente gráfico (SSH/servidor) | o arquivo está em `~/ponte-agent/relatorio-ponte.txt` — o agente avisa no terminal; abra no editor do usuário |
| Agente não conecta (`connected:false`) | URL/token errados ou server reiniciou sem tokens | confira `--server`, reexporte tokens, religue o agente |
| `TEMPO ESGOTADO` com agente conectado | baseline do operador maior que os ids da instância nova | apague `.ponte_since_<nome-da-lane>` na pasta do `ponte.py` (ou em `PONTE_STATE_DIR`, se definido) |
| `TEMPO ESGOTADO` em modo supervisionado | ninguém apertou `s` | reenvie; use `PONTE_WAIT_S=150+` |
| `Fila de comandos cheia` | agente offline/travado acumulando além de 100 | verifique `--status`; religue o agente — pendentes <24h drenam sozinhos no reconnect |
| Agente Windows "congela" com a janela parecendo normal | QuickEdit do console: um clique dentro da janela congela o stdout do node | rode pelo `rodar.bat` (log em arquivo + QuickEdit off); opcional: `watchdog.bat` religa sozinho |
| Relay reiniciou e perdeu fila/histórico | relay < v1.2.0 (estado só em RAM) | atualize `relay/` do repo: snapshot em `.ponte-estado.json` sobrevive a restart |
| "Lane obrigatória" / "Lane inválida" / `Lane "x" sem token` (400 no /cmd) | lane ausente, inexistente ou sem token no relay (ou nome digitado errado) | confira o nome exato no `/status`; criou token novo no `.env` do relay? **REINICIE o relay** — a lane nasce no boot |
| `Fora do escopo` | caminho fora da home | só a home do usuário é permitida (Linux: `/home/u/**`; Windows: `C:\Users\u\**`) |
| Pedaço de leitura falha | pedaço > 6 MB (`read_binary`) ou > 2 MB (`read_text`) | o ARQUIVO pode ter qualquer tamanho — reduza só o `maxBytes` do pedaço e siga o `proximoOffset` |
| Comando some após rebuild do relay | URL de preview mudou | religue agente com `--server NOVA_URL --save` |

## Limites técnicos

| Limite | Valor |
|--------|-------|
| Corpo de requisição na ponte | 12 MB |
| Pedaço de `read_text` | 2 MB por chamada (padrão 200 KB) |
| Pedaço de `read_binary` | 6 MB por chamada (padrão 4 MB em arquivos grandes) |
| Tamanho do ARQUIVO lido | ilimitado — leitura por pedaços (`offset` → `proximoOffset`) |
| Binário gravado (`write_binary`) | 8 MB |
| Timeout por `run_command` | padrão 3 min; teto 30 min (`timeoutMin`) |
| Resposta do comando | 150.000 caracteres |
| Tamanho do comando | 4.000 caracteres |
| Fila de comandos pendentes | 100 |
| Histórico de resultados | 400 |
| Janela "conectado" | 45 s sem poll |
| Pendente na fila | entregue no reconnect se <24h; mais velho que isso é descartado |
| Snapshot do relay | `.ponte-estado.json` (fila pendente + últimos 400 resultados; sobrevive a restart) |
| Lanes | quantas você precisar — cada `PONTE_TOKEN_<NOME>` no relay cria a lane `<nome>` (v1.5.0); uma fila independente por máquina |

## O que o usuário vê no terminal (agente v1.9.0+)

No boot o terminal exibe a arte **PONTE AGENTE** em blocos — em terminal
Linux UTF-8 e no cmd/PowerShell do Windows 10+ (fonte Consolas tem os
glifos); em console antigo (Win7/8), locale sem UTF-8, terminal com menos
de 65 colunas ou na janela de log do app desktop, o banner sai em ASCII
puro. Toda ação em andamento mostra um spinner `⠏ rodando: <rótulo> (Ns)` no
terminal do usuário (no cmd do Windows o spinner é ASCII `|/-\`); ao fim de
cada `run_command` o agente imprime uma caixa `output` com stdout, stderr e
código de saída (truncada em 60 linhas de stdout e 30 de stderr — a IA
continua recebendo o JSON completo em `result`). Nada muda no protocolo nem
nos payloads: é feedback visual apenas. O agente ativa sozinho o ANSI do
console do Windows (PowerShell + P/Invoke, lendo o bit de volta para não se
enganar); se não conseguir (console antigo), usa caixa ASCII — e sem TTY
(saída redirecionada / app desktop) o spinner fica desligado.

## Atualizar o agente no PC do usuário

```bash
# nova versão deste repo: baixe e envie via write_binary para ~/Downloads/ (ou C:\Users\u\Downloads)
# no PC do usuário (Linux):
cp ~/Downloads/agent-vNOVA.js ~/ponte-agent/agent.js
# no PC do usuário (Windows/PowerShell):
copy "$HOME\Downloads\agent-vNOVA.js" "$HOME\ponte-agent\agent.js"
# Ctrl+C no agente e religue no modo escolhido (--auto --save / --allow-run --save)
# ao religar, entregue URL e token JÁ preenchidos no mesmo comando:
#   node agent.js --server https://URL-ATUAL --token AGENT_TOKEN --save
```

## Estrutura deste repo

```
SKILL.md       ← este arquivo (instruções para você, IA)
agente/        agent.js + LEIA-ME.md + rodar.sh + atualizar.sh + rodar.bat + watchdog.bat  (lado do PC)
relay/         ponte-store.ts + api/<rota>/route.ts + painel/ + RESTAURAR.md (lado do servidor)
operador/      ponte.py + teste-ponte*.sh  (CLI da IA na VM)
```
