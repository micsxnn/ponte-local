#!/usr/bin/env python3
"""
ponte.py — operador da Ponte Local (lado da IA, dentro da VM).
Uso: python3 ponte.py <ação> [args_json]
Ex:  python3 ponte.py ping
     PONTE_LANE=maquina_2 python3 ponte.py list '{"path":"C:\\Users\\u\\Downloads"}'
Envia o comando para a LANE alvo (a máquina que executa), espera o resultado
e imprime o JSON completo. Uma lane por máquina — comando não atravessa.
"""
import json
import os
import re
import sys
import time
import urllib.request

BASE = os.environ.get("PONTE_URL", "http://127.0.0.1:3000")
# Token admin da ponte — exporte antes de usar:
#   export PONTE_ADMIN_TOKEN=<o mesmo do relay>
ADMIN_TOKEN = os.environ.get("PONTE_ADMIN_TOKEN", "")
# Lane alvo (OBRIGATÓRIA desde o relay 1.5.0): o NOME da lane — o /status do
# relay mostra as lanes existentes (cada uma nasce de PONTE_TOKEN_<NOME> lá).
# Legado aceito: PONTE_CHANNEL=prod → netbook; PONTE_CHANNEL=test → test.
_LANE_RAW = os.environ.get("PONTE_LANE") or os.environ.get("PONTE_CHANNEL") or ""
LANE = {"prod": "netbook"}.get(_LANE_RAW, _LANE_RAW)
if not LANE:
    print("ERRO: informe a lane alvo — export PONTE_LANE=<nome> (o /status do relay mostra as lanes)")
    sys.exit(1)
if not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,31}", LANE):
    print("ERRO: PONTE_LANE inválida (%r) — use a-z, 0-9, \"-\" e \"_\" (começando com letra ou número)" % LANE)
    sys.exit(1)
_STATE_DIR = os.environ.get("PONTE_STATE_DIR", os.path.dirname(os.path.abspath(__file__)))


def _arquivo_baseline():
    """Baseline por lane; netbook herda o legado .ponte_since_prod se existir."""
    novo = os.path.join(_STATE_DIR, ".ponte_since_%s" % LANE)
    if LANE == "netbook" and not os.path.exists(novo):
        velho = os.path.join(_STATE_DIR, ".ponte_since_prod")
        if os.path.exists(velho):
            return velho
    return novo


BASELINE_FILE = _arquivo_baseline()


def req(path, body=None, method=None):
    # IMPORTANTE: montar a URL completa ANTES de criar o Request
    if "/results" in path and "lane=" not in path:
        sep = "&" if "?" in path else "?"
        path = path + sep + "lane=" + LANE
    r = urllib.request.Request(BASE + path, method=method)
    r.add_header("x-ponte-admin", ADMIN_TOKEN)
    data = None
    if body is not None:
        if isinstance(body, dict) and "lane" not in body and path.endswith("/cmd"):
            body["lane"] = LANE  # a máquina alvo — o relay separa as filas por lane
        data = json.dumps(body).encode()
        r.add_header("content-type", "application/json")
    # erro legível em vez de traceback cru (v1.11.0): 401, relay fora, etc.
    try:
        with urllib.request.urlopen(r, data=data, timeout=60) as resp:
            return json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        try:
            out = json.loads(e.read().decode())
            msg = out.get("error", str(out))
        except Exception:
            msg = e.reason
        print(f"ERRO HTTP {e.code}: {msg}")
        sys.exit(1)
    except urllib.error.URLError as e:
        print(f"ERRO: relay inacessível ({e.reason}) — está rodando em {BASE}?")
        sys.exit(1)


def get_since():
    try:
        with open(BASELINE_FILE) as f:
            return int(f.read().strip())
    except Exception:
        return 0  # instância nova: ids de resultado começam em 1


def set_since(n):
    with open(BASELINE_FILE, "w") as f:
        f.write(str(n))


def main():
    if not ADMIN_TOKEN:
        print("ERRO: PONTE_ADMIN_TOKEN não definido.")
        print("  export PONTE_ADMIN_TOKEN=<o mesmo token configurado no relay>")
        print("  (e PONTE_URL/PONTE_LANE se o relay não for 127.0.0.1:3000)")
        return 1
    if len(sys.argv) < 2:
        print("uso: ponte.py <ação> [args_json] | --status | --drain | pegar <remoto> <local> | enviar <local> <remoto>")
        print("  lane alvo via env: PONTE_LANE=<nome> — obrigatória; o /status do relay mostra as lanes")
        return 1
    if sys.argv[1] == "--status":
        print(json.dumps(req("/api/ponte/status"), ensure_ascii=False, indent=2))
        return 0
    if sys.argv[1] == "--drain":  # lê resultados pendentes sem mandar comando
        since = get_since()
        d = req(f"/api/ponte/results?since={since}")
        for r in d["results"]:
            print(json.dumps(r, ensure_ascii=False, indent=2)[:3000])
            set_since(max(since, r["id"]))
            since = max(since, r["id"])
        if not d["results"]:
            print(f"(nenhum resultado novo desde {since})")
        return 0
    if sys.argv[1] == "pegar":  # read_binary em pedaços (proximoOffset) → junta → salva local
        import base64
        remoto, local = sys.argv[2], sys.argv[3]
        since = get_since()
        # O agente devolve ~6 MB por chamada e um proximoOffset quando falta
        # arquivo (v1.4.0). Antes o pegar parava no 1º pedaço e imprimia o
        # tamanho TOTAL do arquivo — truncava em silêncio. Agora segue o
        # proximoOffset até o fim e reporta o tamanho REAL baixado.
        offset = 0
        baixado = 0
        pedacos = 0
        bytes_agente = None  # tamanho total que o agente diz que o arquivo tem
        f = None  # abre só no 1º pedaço BOM: antes o open("wb") vinha antes do
        try:      # 1º POST e truncava o arquivo local mesmo se o relay estivesse
                  # fora ou o comando fosse recusado
            for _pedaco in range(200):  # teto de segurança: 200 pedaços × ~6 MB
                out = req("/api/ponte/cmd", {"action": "read_binary", "args": {"path": remoto, "offset": offset}}, method="POST")
                if not out.get("ok"):
                    print("ERRO:", out); return 1
                cid = out["id"]
                r = None
                for _ in range(40):  # espera do pedaço: 60 s, como antes
                    time.sleep(1.5)
                    d = req(f"/api/ponte/results?since={since}")
                    for rr in d["results"]:
                        # v1.20.3: o baseline so avanca até o resultado que
                        # estamos ESPERANDO. Antes ele advancing para todo id
                        # visto — e como o poll traz TUDO que chegou depois do
                        # since, o resultado de um comando PARALELO era
                        # consumido (sumia do historico) sem nunca ser lido.
                        if rr["id"] == cid:
                            r = rr
                            set_since(cid)
                            since = max(since, cid)
                            break
                        if rr["id"] < cid:
                            # resultado mais antigo: ja foi tratado por
                            # outra chamada — pode passar o baseline
                            set_since(rr["id"])
                            since = max(since, rr["id"])
                    if r is not None:
                        break
                if r is None:
                    print(f"TEMPO ESGOTADO esperando o pedaço em offset {offset}"); return 3
                if not r["ok"]:
                    print(f"ERRO do agente no pedaço em offset {offset}:", r.get("error"))
                    if baixado:
                        print(f"  ({baixado} bytes já gravados em {local} — arquivo parcial)")
                    return 2
                data = r.get("data") or {}
                # v1.18.0: o relay corta o payload grande no snapshot e marca
                # com _cortado. Sem esta checagem, o base64 ausente virava
                # "" e o arquivo ficava com 0 bytes — e o operador ainda
                # imprimia "OK" (perda silenciosa de dados).
                if data.get("_cortado"):
                    print(f"ERRO: o relay devolveu o pedaço em offset {offset} CORTADO")
                    print("  (o historico em disco guarda so o inicio do payload — refaça o download ao vivo)")
                    if baixado:
                        print(f"  ({baixado} bytes já gravados em {local} — arquivo parcial)")
                    return 2
                if "base64" not in data:
                    print(f"ERRO: o relay nao devolveu base64 no offset {offset} (resposta inesperada: {str(data)[:120]})")
                    if baixado:
                        print(f"  ({baixado} bytes já gravados em {local} — arquivo parcial)")
                    return 2
                try:
                    raw = base64.b64decode(data.get("base64", ""))
                except Exception as e:
                    print(f"ERRO: base64 invalido no offset {offset}: {e}")
                    if baixado:
                        print(f"  ({baixado} bytes já gravados em {local} — arquivo parcial)")
                    return 2
                if len(raw) == 0 and data.get("bytes"):
                    print(f"ERRO: o relay devolveu um pedaço vazio no offset {offset}")
                    if baixado:
                        print(f"  ({baixado} bytes já gravados em {local} — arquivo parcial)")
                    return 2
                if f is None:
                    f = open(local, "wb")  # 1º pedaço válido chegou — agora sim
                f.write(raw)
                baixado += len(raw)
                pedacos += 1
                if data.get("bytes") is not None:
                    bytes_agente = data["bytes"]
                prox = data.get("proximoOffset")
                if not prox:  # null/ausente = fim do arquivo
                    break
                offset = prox
            else:
                print(f"ERRO: {remoto} não terminou depois de 200 pedaços — desistindo (parcial em {local})")
                return 2
        except OSError as e:
            print(f"ERRO ao gravar {local}: {e}")
            return 1
        finally:
            if f is not None:
                f.close()
        if bytes_agente is not None and baixado != bytes_agente:
            print(f"AVISO: o agente diz que o arquivo tem {bytes_agente} bytes, mas só {baixado} foram baixados")
        print(f"OK: {remoto} ({baixado} bytes em {pedacos} pedaço(s)) → {local}")
        return 0
    if sys.argv[1] == "enviar":  # codifica local em base64 → write_binary
        import base64
        local, remoto = sys.argv[2], sys.argv[3]
        size = os.path.getsize(local)
        if size > 8 * 1024 * 1024:
            print(f"ERRO: {local} tem {size} bytes — limite 8 MB"); return 1
        with open(local, "rb") as f:
            b64 = base64.b64encode(f.read()).decode()
        since = get_since()
        out = req("/api/ponte/cmd", {"action": "write_binary", "args": {"path": remoto, "base64": b64, "overwrite": True}}, method="POST")
        if not out.get("ok"):
            print("ERRO:", out); return 1
        cid = out["id"]
        for _ in range(40):
            time.sleep(1.5)
            d = req(f"/api/ponte/results?since={since}")
            for r in d["results"]:
                # v1.20.3: baseline só avança até o resultado esperado (ver
                # explicação no bloco "pegar" acima)
                if r["id"] == cid:
                    set_since(cid)
                    since = max(since, cid)
                    if not r["ok"]:
                        print("ERRO do agente:", r.get("error")); return 2
                    print(f"OK: {local} ({size} bytes) → {remoto} (substituiu: {(r.get('data') or {}).get('substituiu')})")
                    return 0
                if r["id"] < cid:
                    set_since(r["id"])
                    since = max(since, r["id"])
        print("TEMPO ESGOTADO"); return 3

    action = sys.argv[1]
    args = {}
    if len(sys.argv) >= 3:
        try:
            args = json.loads(sys.argv[2])
        except Exception as e:
            print(f"ERRO: os argumentos nao sao JSON valido: {e}")
            print("  use: ponte.py <acao> '{\"arg\":\"valor\"}'")
            return 1

    since = get_since()
    out = req("/api/ponte/cmd", {"action": action, "args": args}, method="POST")
    if not out.get("ok"):
        print("ERRO ao enfileirar:", out)
        return 1
    cid = out["id"]
    print(f"→ comando #{cid} ({action}) na fila da lane {out.get('lane', LANE)}; aguardando o agente...")

    # Espera padrão: 150s — precisa cobrir o prompt s/N (60s) + execução do comando.
    # Ajustável via env: PONTE_WAIT_S=300 python3 ponte.py ...
    deadline = time.time() + int(os.environ.get("PONTE_WAIT_S", "150"))
    while time.time() < deadline:
        time.sleep(1.5)
        d = req(f"/api/ponte/results?since={since}")
        for r in d["results"]:
            # v1.20.3: o baseline avança só até o resultado que estamos
            # esperando — resultado de comando PARALELO não é consumido
            # (antes sumia do histórico sem nunca ser lido)
            if r["id"] == cid:
                set_since(cid)
                since = max(since, cid)
                ok = "OK" if r["ok"] else f"ERRO: {r.get('error')}"
                print(f"← #{cid} [{ok}] ({r.get('durationMs', 0)}ms no seu PC)")
                # Sem corte prático: pedaços de read_text/read_binary (v1.4.0) chegam
                # com ~8 MB de base64/texto e precisam sair INTEIROS p/ o chamador.
                print(json.dumps(r.get("data"), ensure_ascii=False, indent=2)[:16_000_000])
                return 0 if r["ok"] else 2
            if r["id"] < cid:
                set_since(r["id"])
                since = max(since, r["id"])
    print(f"TEMPO ESGOTADO esperando o resultado do comando #{cid}")
    return 3


if __name__ == "__main__":
    sys.exit(main())
