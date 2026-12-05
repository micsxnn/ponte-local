# Ponte Local — app desktop

Janela nativa (Electron) para o lado **usuário** do Ponte Local: conectar e
desconectar o agente, alternar os modos, aprovar comandos do modo
supervisionado e receber atualizações automáticas.

O relay continua sendo hospedado por você num servidor. O app **não** hospeda
o relay; ele guia a criação (tokens + checklist) e depois conecta na URL
pública.

## Rodar em desenvolvimento

```bash
cd app
npm install
npm start
```

Se o `electron` não baixar o binário (alguns ambientes bloqueiam install
scripts), rode uma vez:

```bash
node node_modules/electron/install.js
```

## Testes

```bash
npm test          # config, versões e ciclo de vida do agente (fake)
npm run build     # gera dist/Ponte-Local-<versao>.AppImage
npm run screenshot -- /tmp/ponte.png   # print da interface em modo demo
```

## O que o app faz

| Controle | Ação |
|---|---|
| **Conectar** | grava a config e sobe o `agent.js` (mesmo arquivo do CLI) |
| **Desconectar** | encerra o agente com SIGTERM e espera o relatório |
| **Desligado** | `run=false` — só ações de arquivo |
| **Supervisionado** | `run=true, auto=false` — cada comando abre uma janela de aprovação |
| **Autônomo** | `run=true, auto=true` — executa direto, com a trava anticatástrofe |
| **Deus** | `godMode=true` — como autônomo, sem confirmação (com aviso) |
| **Atualizar** | `electron-updater` baixa a release do GitHub e aplica ao reiniciar |

O app e o CLI compartilham a mesma pasta de dados:

```
~/ponte-agent/
  ponte.config.json   # servidor, token, modo (0600)
  ponte-log.jsonl     # auditoria (0600)
  agent.js            # cópia local, pode se auto-atualizar
```

O `agent.js` que vem dentro do AppImage é copiado para essa pasta na primeira
execução (ou quando o do app é mais novo). Se o agente já se auto-atualizou
para uma versão maior, o app não faz downgrade.

## Primeiro uso

1. Abra o app → **Criar uma ponte**.
2. Gere os tokens: um **admin** (para a IA) e um **da máquina** (para o app).
3. Publique o relay num servidor seu e cole o bloco `.env` lá.
4. Volte com a URL pública e o token da máquina → **Conectar**.

Quem já tem a ponte usa a aba **Já tenho uma ponte**.

## Estrutura

```
src/
  main.js            janela, bandeja, IPC, updater, print de teste
  preload.js         ponte estreita entre renderer e main
  agent-manager.js   spawn/stop, modos, parsing do log e aprovação s/N
  config.js          ponte.config.json (0600), merge sem apagar token
  versions.js        comparação de versões do agent.js
  updater.js         electron-updater (GitHub Releases)
  renderer/          HTML/CSS/JS puro, sem framework
build/               ícone (SVG/PNG) e recursos do electron-builder
```

## Release

O AppImage é gerado por `electron-builder` e publicado como asset da release
do GitHub junto de `latest-linux.yml`. O `electron-updater` usa esse arquivo
como feed. O auto-update só funciona no app empacotado (em dev ele fica
desligado).

Windows (NSIS) é o próximo alvo: a mesma base Electron, trocando o target no
`package.json`.
