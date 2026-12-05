"""Configuração compartilhada com o CLI (`~/ponte-agent/ponte.config.json`)."""

from __future__ import annotations

import json
import os
import platform
import re
import secrets
import shutil
import sys
from pathlib import Path

from .version import APP_VERSION

MODES = ("off", "supervised", "auto", "god")
MODE_LABELS = {
    "off": "Desligado",
    "supervised": "Supervisionado",
    "auto": "Autônomo",
    "god": "Deus",
}
MODE_HELP = {
    "off": "Só arquivos. A IA não executa comandos no seu PC.",
    "supervised": "Cada comando aparece numa janela e só roda com o seu aceite.",
    "auto": "Comandos rodam direto. A trava anticatástrofe continua ativa.",
    "god": "Como o autônomo, sem confirmação. Use só enquanto estiver acompanhando.",
}
VISIBLE_MODES = ("off", "supervised", "auto", "god")


def is_frozen() -> bool:
    return bool(getattr(sys, "frozen", False))


def app_root() -> Path:
    if is_frozen():
        return Path(getattr(sys, "_MEIPASS", Path(sys.executable).parent))
    return Path(__file__).resolve().parent.parent


def resource_path(name: str) -> Path:
    return app_root() / "resources" / name


def data_dir() -> Path:
    env = os.environ.get("PONTE_HOME")
    return Path(env).expanduser().resolve() if env else Path.home() / "ponte-agent"


def config_file() -> Path:
    return data_dir() / "ponte.config.json"


def default_config() -> dict:
    return {
        "server": "",
        "token": "",
        "home": str(Path.home()),
        "run": False,
        "auto": False,
        "godMode": False,
        "godModeDeclined": False,
    }


def normalize(cfg: dict | None) -> dict:
    out = default_config()
    out.update(cfg or {})
    out["server"] = str(out.get("server") or "").strip().rstrip("/")
    out["token"] = str(out.get("token") or "")
    home = str(out.get("home") or "").strip()
    out["home"] = str(Path(home).expanduser().resolve()) if home else str(Path.home())
    out["run"] = bool(out.get("run"))
    out["auto"] = bool(out.get("auto"))
    out["godMode"] = bool(out.get("godMode"))
    out["godModeDeclined"] = bool(out.get("godModeDeclined"))
    if not out["run"]:
        out["auto"] = False
    if out["godMode"]:
        out["run"] = True
    return out


def read_config() -> dict:
    try:
        with config_file().open("r", encoding="utf-8") as fh:
            return normalize(json.load(fh))
    except Exception:
        return normalize({})


def write_config(cfg: dict) -> dict:
    normalized = normalize(cfg)
    directory = data_dir()
    directory.mkdir(parents=True, exist_ok=True, mode=0o700)
    target = config_file()
    tmp = target.with_suffix(".json.tmp")
    body = json.dumps(normalized, indent=2, ensure_ascii=False) + "\n"
    tmp.write_text(body, encoding="utf-8")
    try:
        os.chmod(tmp, 0o600)
    except OSError:
        pass
    os.replace(tmp, target)
    try:
        os.chmod(target, 0o600)
    except OSError:
        pass
    return normalized


def merge_config(current: dict, patch: dict) -> dict:
    base = normalize(current)
    patch = patch or {}
    next_cfg = dict(base)
    if "server" in patch:
        next_cfg["server"] = patch["server"]
    if patch.get("token"):
        next_cfg["token"] = patch["token"]
    if patch.get("home") and str(patch["home"]).strip():
        next_cfg["home"] = patch["home"]
    for key in ("run", "auto", "godMode", "godModeDeclined"):
        if key in patch:
            next_cfg[key] = bool(patch[key])
    return normalize(next_cfg)


def mode_from_config(cfg: dict) -> str:
    cfg = normalize(cfg)
    if cfg["godMode"]:
        return "god"
    if not cfg["run"]:
        return "off"
    return "auto" if cfg["auto"] else "supervised"


def apply_mode(cfg: dict, mode: str) -> dict:
    if mode not in MODES:
        raise ValueError("Modo inválido: " + mode)
    cfg = normalize(cfg)
    if mode == "off":
        return normalize({**cfg, "run": False, "auto": False, "godMode": False})
    if mode == "supervised":
        return normalize({**cfg, "run": True, "auto": False, "godMode": False})
    if mode == "auto":
        return normalize({**cfg, "run": True, "auto": True, "godMode": False})
    return normalize({**cfg, "run": True, "auto": False, "godMode": True, "godModeDeclined": False})


def generate_token(nbytes: int = 32) -> str:
    return secrets.token_urlsafe(nbytes)


def agent_version(source: str | None) -> str | None:
    match = re.search(r'const VERSION = "([0-9]+\.[0-9]+\.[0-9]+)"', source or "")
    return match.group(1) if match else None


def read_agent_version(path: Path) -> str | None:
    try:
        return agent_version(path.read_text(encoding="utf-8"))
    except Exception:
        return None


def _parts(version: str | None) -> list[int]:
    return [int(p) if p.isdigit() else 0 for p in str(version or "0").split(".")]


def compare_versions(a: str | None, b: str | None) -> int:
    pa, pb = _parts(a), _parts(b)
    for i in range(max(len(pa), len(pb))):
        x = pa[i] if i < len(pa) else 0
        y = pb[i] if i < len(pb) else 0
        if x != y:
            return -1 if x < y else 1
    return 0


def local_agent_path() -> Path:
    return data_dir() / "agent.js"


def bundled_agent_path() -> Path:
    packaged = resource_path("agent.js")
    if packaged.exists():
        return packaged
    # desenvolvimento: usa o agent.js do repositório
    repo = Path(__file__).resolve().parent.parent.parent / "agente" / "agent.js"
    return repo


def sync_bundled_agent() -> dict:
    """Copia o agent.js do app para a pasta de dados se ele for mais novo."""
    source = bundled_agent_path()
    target = local_agent_path()
    bundled = read_agent_version(source)
    local = read_agent_version(target)
    if not bundled:
        return {"updated": False, "from": local, "to": local, "reason": "agent.js do app inválido"}
    if local and compare_versions(bundled, local) <= 0:
        return {"updated": False, "from": local, "to": local, "reason": "local já está atualizado"}
    try:
        data_dir().mkdir(parents=True, exist_ok=True, mode=0o700)
        tmp = target.with_suffix(".js.tmp")
        shutil.copyfile(source, tmp)
        os.chmod(tmp, 0o755)
        os.replace(tmp, target)
        os.chmod(target, 0o755)
        return {"updated": True, "from": local, "to": bundled, "reason": "agent.js do app é mais novo"}
    except Exception as exc:
        return {"updated": False, "from": local, "to": local, "reason": str(exc)}


def node_path() -> Path | None:
    if is_frozen():
        bundled = resource_path("node")
        return bundled if bundled.exists() else None
    found = shutil.which("node")
    return Path(found) if found else None


def effective_agent_path() -> Path:
    local = local_agent_path()
    return local if local.exists() else bundled_agent_path()


def platform_label() -> str:
    return {"linux": "Linux", "windows": "Windows", "darwin": "macOS"}.get(
        platform.system().lower(), platform.system()
    )


__all__ = [
    "APP_VERSION",
    "MODES",
    "MODE_LABELS",
    "MODE_HELP",
    "VISIBLE_MODES",
    "data_dir",
    "config_file",
    "read_config",
    "write_config",
    "merge_config",
    "mode_from_config",
    "apply_mode",
    "generate_token",
    "agent_version",
    "read_agent_version",
    "compare_versions",
    "sync_bundled_agent",
    "local_agent_path",
    "bundled_agent_path",
    "effective_agent_path",
    "node_path",
    "resource_path",
    "platform_label",
]
