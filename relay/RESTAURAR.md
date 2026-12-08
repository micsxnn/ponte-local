# Restaurar o relay da ponte (depois de um reset da VM)

A VM reseta e perde o projeto Next.js inteiro. Este guia reconstrói **só a parte da ponte** em ~5 minutos.

## 1. Criar o projeto Next.js

```bash
npx create-next-app@latest ponte-relay --typescript --app --no-eslint --src-dir --import-alias "@/*"
cd ponte-relay
```

> Se a plataforma de preview exigir Tailwind/shadcn (como o projeto original), pode criar com eles — a ponte não depende disso.

## 2. Copiar os arquivos deste repositório

Do clone deste repo (`git clone https://github.com/micsxnn/ponte-local`):

| Arquivo do repo                          | Destino no projeto Next.js                      |
|------------------------------------------|--------------------------------------------------|
| `relay/ponte-store.ts`                   | `src/lib/ponte-store.ts` (criar a pasta `lib`)   |
| `relay/api/poll/route.ts`                | `src/app/api/ponte/poll/route.ts`                |
| `relay/api/result/route.ts`              | `src/app/api/ponte/result/route.ts`              |
| `relay/api/cmd/route.ts`                 | `src/app/api/ponte/cmd/route.ts`                 |
| `relay/api/results/route.ts`             | `src/app/api/ponte/results/route.ts`             |
| `relay/api/status/route.ts`              | `src/app/api/ponte/status/route.ts`              |
| `relay/api/download/route.ts`            | `src/app/api/ponte/download/route.ts`            |
| `relay/api/chat/route.ts`                | `src/app/api/ponte/chat/route.ts`                |
| `relay/api/chat/ai/route.ts`             | `src/app/api/ponte/chat/ai/route.ts`             |
| `relay/api/chat/image/route.ts`          | `src/app/api/ponte/chat/image/route.ts`          |
| `relay/painel/page.tsx`                  | `src/app/page.tsx` (painel mínimo de status)     |
| `agente/agent.js`                        | `download/ponte-agent/agent.js` (a rota `/api/ponte/download` serve esse caminho) |

Se o projeto usa `src/` desativado, ajuste os caminhos (`app/`, `lib/`) — o `ponte-store.ts` é importado pelas routes como `@/lib/ponte-store`.

## 3. Rodar

```bash
npm install
npm run dev        # porta 3000
```

A URL pública de preview muda a cada rebuild. Confira o link atual na
plataforma que hospeda o relay e valide com:

```bash
curl -s http://127.0.0.1:3000/api/ponte/status -H "x-ponte-admin: $PONTE_ADMIN_TOKEN"
# sem o header a resposta é 401 — isso é o correto (status é privado)
```

## 4. Reconectar o agente

Se o PC do usuário continua com `~/ponte-agent/ponte.config.json` do relay antigo, o agente vai tentar o link antigo e falhar. Opções:

```bash
# opção A: apontar para o novo link
node ~/ponte-agent/agent.js --server https://NOVO-LINK --token SEU_TOKEN --save

# opção B: reinstalar via curl do novo relay (ou do raw deste repo — ver README)
```

## 5. Tokens e lanes

Todos via variáveis de ambiente (nada versionado, nada hardcoded no código).
Uma **lane por máquina**: o token do agente determina a fila dele — comando
de uma máquina nunca atravessa para a outra. Desde o relay **v1.5.0** a lane
é DINÂMICA: o sufixo da variável cria o nome — `PONTE_TOKEN_MAQUINA_1` cria a
lane `maquina_1`. Quantas máquinas quiser, sem editar código.

```bash
# no .env do projeto (Next lê sozinho) ou exportado antes do npm run dev:
PONTE_TOKEN_MAQUINA_1=$(openssl rand -hex 12)  # agente da máquina 1 (entregue no chat privado)
PONTE_TOKEN_MAQUINA_2=$(openssl rand -hex 16)  # agente da máquina 2, se houver
PONTE_TOKEN_CELULAR=$(openssl rand -hex 12)    # opcional — lane do celular (Termux)
PONTE_ADMIN_TOKEN=$(openssl rand -hex 16)      # operador/IA (nunca sai da VM)
```

- Aliases legados aceitos: `PONTE_AGENT_TOKEN` (= lane netbook) e
  `PONTE_TEST_TOKEN` (= lane test) — transição da era do token único.
- O operador lê `PONTE_ADMIN_TOKEN` (e `PONTE_URL` se não for `http://127.0.0.1:3000`).
- No PC, cada agente recebe o token DA SUA máquina na instalação
  (`--token ... --save`, fica em `~/ponte-agent/ponte.config.json`).
- `POST /cmd` EXIGE `"lane":"<nome>"` (relay 1.5.0): sem lane, com nome
  malformado ou para lane SEM token, responde 400 com erro que lista as lanes
  com token. O `/status` mostra todas as lanes.
- Lane antiga cujo token saiu do `.env` não perde o histórico: o `/status`
  a mostra marcada `semToken:true` até o estado ser limpo.

Trocou um token? **REINICIE o relay** (a lane nasce no boot dele) e religue o agente com `--token NOVO --save`.

Estado da fila/resultados vive em `globalThis` (`__ponteState2`) e, desde o
relay **v1.2.0**, persiste em `.ponte-estado.json` ao lado do projeto
(`PONTE_DATA_DIR` sobrepõe — v1.4.0; falha de escrita agora GRITA no log em
vez de engolir):
pendentes (<24h), últimos 400 resultados, specs/lastSeen **por lane** (desde
v1.3.0; snapshots v1 antigos migram sozinhos na carga) — sobrevivem a restart
do Next (edição de arquivo, rebuild, queda do processo).
O arquivo é runtime — não versionar (já está no `.gitignore` do repo). O
histórico completo continua no PC (`~/ponte-agent/ponte-log.jsonl`). O
reconnect do agente (poll sem cursor) entrega os pendentes <24h da lane dele;
o que passa disso é descartado.

A conversa ao vivo (texto + imagens) usa o mesmo `PONTE_DATA_DIR`: as imagens
ficam em `ponte-chat/<id>.<ext>` (0600) e só os metadados entram no snapshot.
O limite é 200 mensagens por lane; imagens de mensagens podadas são apagadas.
