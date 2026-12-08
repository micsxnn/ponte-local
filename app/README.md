# Ponte Local — app desktop nativo

Janela **GTK4 + libadwaita** para o lado usuário do Ponte Local. Usa os
widgets nativos do sistema (sem HTML/Electron), ícones SF Symbols e o mesmo
`agent.js` do CLI.

O relay continua sendo hospedado por você num servidor. O app **não** hospeda
o relay; ele guia a criação (tokens + checklist) e depois conecta na URL
pública.

## Requisitos (desenvolvimento)

- Python 3
- PyGObject (`python3-gobject`)
- GTK 4 e libadwaita (`gtk4`, `libadwaita`)
- Node.js (ou use o Node empacotado pelo build)

No CachyOS/Arch:

```bash
sudo pacman -S python-gobject gtk4 libadwaita nodejs
```

## Rodar

```bash
cd app
python3 app.py
```

O app compartilha `~/ponte-agent/` com o CLI. Para testar em uma pasta
isolada:

```bash
PONTE_HOME=/tmp/ponte-teste python3 app.py
```

## Testes

```bash
python3 -m unittest discover -s tests -v
```

Os testes cobrem a config (modo, token, versões), o parser do agente
(inclusive a aprovação s/N do modo supervisionado) e o cliente de conversa
(texto, imagem e polling).

## Build do AppImage

```bash
cd app
./build-appimage.sh
```

O script:

1. copia o `agent.js` do repositório para os recursos;
2. baixa um Node portátil (v24) para o app não depender de Node no PC;
3. roda o PyInstaller (venv de build com `--system-site-packages`);
4. remove temas/locales/GTK3 desnecessários para enxugar o pacote;
5. monta o AppDir com AppRun/desktop/ícone;
6. gera `dist/Ponte-Local-<versao>.AppImage` e `dist/latest-linux.yml`.

O PyInstaller precisa do `pyinstaller` no venv de build; o script cria
`.build-venv` automaticamente. Para usar um já instalado:

```bash
PYINSTALLER=/caminho/para/pyinstaller ./build-appimage.sh
```

## O que o app faz

| Controle | Ação |
|---|---|
| **Conectar** | grava a config e sobe o `agent.js` |
| **Desconectar** | encerra o agente com SIGTERM e espera o relatório |
| **Desligado** | `run=false` — só ações de arquivo |
| **Supervisionado** | `run=true, auto=false` — cada comando abre uma janela de aprovação |
| **Autônomo** | `run=true, auto=true` — executa direto, com a trava anticatástrofe |
| **Deus** | `godMode=true` — como autônomo, sem confirmação (com aviso) |
| **Conversa** | texto + imagens ao vivo com a IA; ela responde pelo mesmo canal |
| **Atualizar** | baixa `latest-linux.yml` da última release do GitHub, confere o SHA-512 e substitui o AppImage |

A conversa precisa das rotas novas do relay (`/api/ponte/chat*` e o
`ponte-store.ts` atualizado). Num relay antigo o app mostra "Atualize o relay
para usar a conversa" e o restante continua funcionando.

O app e o CLI compartilham:

```
~/ponte-agent/
  ponte.config.json   # servidor, token, modo (0600)
  ponte-log.jsonl     # auditoria (0600)
  agent.js            # cópia local, pode se auto-atualizar
```

O `agent.js` que vem dentro do AppImage é copiado para essa pasta na primeira
execução (ou quando o do app é mais novo). Se o agente já se auto-atualizou
para uma versão maior, o app não faz downgrade.

## Interface nativa

- `Adw.ApplicationWindow` / `Adw.PreferencesPage` / `Adw.ActionRow`
- `Adw.ComboRow` para os modos
- `Adw.AlertDialog` para aprovação de comando e confirmações
- `Adw.PreferencesDialog` para configurações
- `Adw.Banner` para atualização disponível
- **Conversa:** `Gtk.Entry` + `Gtk.FileDialog` + `Gtk.Image` para texto e
  imagens; polling de 1,5 s no `/api/ponte/chat`
- Ícones SF Symbols renderizados a partir de SVG (ver
  `resources/icons/README.md`)

A aparência segue o tema claro/escuro do sistema. O único CSS customizado é
o `.compact-button` (padding/altura menor dos botões Conectar/Desconectar).

## Release

O AppImage e o `latest-linux.yml` são anexados à release do GitHub. O app
consulta a última release; o formato do feed é compatível com o antigo
electron-updater, então quem estava na 1.0.0 (Electron) também consegue
atualizar para a 2.0.0+ nativa (a versão atual é 2.1.0).

Windows (NSIS ou MSI) é o próximo alvo; a interface é portável, mas o
empacotamento GTK/Python no Windows ainda precisa ser feito.
