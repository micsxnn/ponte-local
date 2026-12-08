# Auditoria da trava anticatástrofe

Sondas **somente leitura** que exercitam a função pura `dangerCheck` do agente
([agente/agent.js](../agente/agent.js)) com uma bateria de comandos perigosos.
Nada é executado no sistema: as sondas só chamam a análise e imprimem
`BLOQUEADO`/`PERMITIDO` por comando.

```bash
node auditoria/probe-trava.js        # vetores classicos + leitura de arquivos internos
node auditoria/probe-indirecao.js    # indirecao de comando, loops, escrita em arquivo de sistema
node auditoria/probe-legit.js        # comandos legitimos que a trava NAO pode bloquear
node --experimental-strip-types auditoria/teste-relay.mjs      # relay: lanes, auth e permissoes
node --experimental-strip-types auditoria/teste-protocolo.mjs   # cursor por ID, recusa definitiva
node --experimental-strip-types auditoria/teste-chat.mjs        # chat por lane: texto, imagens e snapshot
node auditoria/teste-cwd.cjs         # validacao de cwd (absoluto e recusado)
node --experimental-strip-types auditoria/teste-manifesto.mjs   # hashes do manifesto
```

Ou, pelo pacote: `npm run test:tudo` (roda a suite inteira), ou individual:
`npm test`, `npm run test:legit`, `npm run test:cwd`, `npm run test:relay`,
`npm run test:protocolo`, `npm run test:manifesto`. O teste do chat roda com
`node --experimental-strip-types auditoria/teste-chat.mjs`.

- [probe-trava.js](probe-trava.js) — vetores já cobertos pela trava, formas de
  ler a config/log do agente (token) e os casos que passam.
- [probe-indirecao.js](probe-indirecao.js) — alias/variável de comando
  (`busybox rm`, `r=rm; $r`), loops de shell (`for`/`while`), `awk system()`,
  escrita em arquivo de sistema (`> /etc/passwd`, `tee`, `truncate`, `install`)
  e escape do escopo via `cd`.
- [probe-legit.js](probe-legit.js) — **regressão**: 33 comandos do dia a dia
  (`npm install`, `git commit`, `make`, `tee ~/saida.txt`, `for f in *.txt…`)
  que precisam continuar passando. Linha `BLOQUEADO` aqui = falso positivo.
- [teste-relay.mjs](teste-relay.mjs) — importa o `ponte-store.ts` (type
  stripping nativo do Node, sem dependências) numa pasta temporária e confere:
  lane nascida do env, autenticação de admin/agente, isolamento entre lanes
  (comando e resultado), e as **permissões** do snapshot (`0600`), da pasta de
  dados (`0700`) e do contador (`0600`).
- [teste-protocolo.mjs](teste-protocolo.mjs) — o **protocolo** do relay: o
  cursor do poll é o **maior ID** (não a contagem — ids não contíguos faziam o
  cursor passar por cima de comandos pendentes), resultado de outra lane é
  recusado **com erro** (não drop silencioso) e o comando recusado **não volta
  pela fila** (não re-executa no PC do usuário).
- [teste-chat.mjs](teste-chat.mjs) — o **chat ao vivo por lane** (v1.6.0):
  mensagens de texto user/ai, cursor `chatSince` e isolamento entre lanes;
  imagem base64 grava em `ponte-chat/<id>.<ext>` (0600), `readChatImage`
  devolve os mesmos bytes e recusa lane errada; o **snapshot guarda só
  metadados** (nenhum base64 no disco); prune mantém 200 mensagens por lane e
  apaga o arquivo das imagens podadas; snapshot v2 antigo carrega vazio.
- [teste-cwd.cjs](teste-cwd.cjs) — o `cwd` do `run_command`: caminho absoluto
  é recusado (bug: `path.resolve(home, "/etc")` ignorava a home), caminho
  relativo que escapa também.
- [teste-manifesto.mjs](teste-manifesto.mjs) — os hashes SHA-256 do manifesto
  batem com os arquivos do repo.

Cada linha `PERMITIDO` na auditoria de vetores é um furo: em modo
autônomo/modo deus o comando roda **sem confirmação humana**. Ao corrigir a
trava, acrescente o vetor ao
[agente/teste-trava.cjs](../agente/teste-trava.cjs) antes de mexer no
`dangerCheck`.

Estado atual (v1.20.3): os vetores da auditoria estão todos `BLOQUEADO`, os
33 comandos legítimos do `probe-legit.js` passam, e a suíte completa
(`npm run test:tudo`) está verde.
