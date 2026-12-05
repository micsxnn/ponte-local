"""Auto-update pelo feed `latest-linux.yml` das releases do GitHub."""

from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import threading
import time
import urllib.request
from pathlib import Path

from .version import APP_VERSION

RELEASES_API = "https://api.github.com/repos/micsxnn/ponte-local/releases/latest"
RELEASES_PAGE = "https://github.com/micsxnn/ponte-local/releases/latest"
USER_AGENT = f"PonteLocal/{APP_VERSION}"


def _fetch(url: str, timeout: int = 20) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def parse_version(value: str | None) -> tuple[int, ...]:
    return tuple(int(p) if str(p).isdigit() else 0 for p in str(value or "0").split("."))


def is_newer(candidate: str | None, current: str | None) -> bool:
    return parse_version(candidate) > parse_version(current)


def parse_feed(text: str) -> dict:
    version = re.search(r"^version:\s*(\S+)", text, re.M)
    path = re.search(r"^path:\s*(\S+)", text, re.M)
    sha = re.search(r"sha512:\s*(\S+)", text)
    size = re.search(r"size:\s*(\d+)", text)
    url = re.search(r"^\s*-\s*url:\s*(\S+)", text, re.M)
    return {
        "version": version.group(1) if version else None,
        "path": path.group(1) if path else (url.group(1) if url else None),
        "sha512": sha.group(1) if sha else None,
        "size": int(size.group(1)) if size else None,
    }


class Updater:
    def __init__(self, on_status=None):
        self.on_status = on_status or (lambda _s: None)
        self._status = {"state": "dev", "version": None, "progress": None, "error": None, "path": None}
        self._downloaded: Path | None = None
        self._lock = threading.Lock()

    def get_status(self) -> dict:
        with self._lock:
            return dict(self._status)

    def _emit(self, **patch) -> None:
        with self._lock:
            self._status.update(patch)
            snapshot = dict(self._status)
        self.on_status(snapshot)

    def check(self) -> None:
        if not os.environ.get("APPIMAGE"):
            self._emit(state="dev", error=None, progress=None)
            return
        threading.Thread(target=self._check_worker, daemon=True).start()

    def _check_worker(self) -> None:
        try:
            self._emit(state="checking", error=None, progress=None)
            release = json.loads(_fetch(RELEASES_API).decode("utf-8"))
            assets = release.get("assets") or []
            feed_asset = next((a for a in assets if a.get("name") == "latest-linux.yml"), None)
            if not feed_asset:
                self._emit(state="error", error="A release mais nova não tem latest-linux.yml.")
                return
            feed = parse_feed(_fetch(feed_asset["browser_download_url"]).decode("utf-8"))
            version = feed.get("version")
            if not version:
                self._emit(state="error", error="O feed de atualização está sem versão.")
                return
            if not is_newer(version, APP_VERSION):
                self._emit(state="current", version=version, error=None, progress=None)
                return
            self._emit(state="available", version=version, error=None, progress=0)
            app_asset = next(
                (
                    a
                    for a in assets
                    if a.get("name") == feed.get("path")
                    or str(a.get("name", "")).endswith(".AppImage")
                ),
                None,
            )
            if not app_asset:
                self._emit(state="error", version=version, error="A release não tem AppImage.")
                return
            cache = Path.home() / ".cache" / "ponte-local" / "updates"
            cache.mkdir(parents=True, exist_ok=True)
            target = cache / app_asset["name"]
            self._emit(state="downloading", version=version, progress=0)
            self._download(app_asset["browser_download_url"], target, feed, version)
            os.chmod(target, 0o755)
            self._downloaded = target
            self._emit(state="downloaded", version=version, progress=100, path=str(target), error=None)
        except Exception as exc:
            self._emit(state="error", error=str(exc))

    def _download(self, url: str, target: Path, feed: dict, version: str) -> None:
        tmp = target.with_suffix(".part")
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        digest = hashlib.sha512()
        total = int(feed.get("size") or 0)
        read = 0
        with urllib.request.urlopen(req, timeout=60) as resp, tmp.open("wb") as fh:
            while True:
                chunk = resp.read(1024 * 256)
                if not chunk:
                    break
                fh.write(chunk)
                digest.update(chunk)
                read += len(chunk)
                if total:
                    pct = int(read * 100 / total)
                    if pct != self.get_status().get("progress"):
                        self._emit(state="downloading", version=version, progress=pct)
        expected = feed.get("sha512")
        if expected:
            actual = base64.b64encode(digest.digest()).decode("ascii")
            if actual != expected:
                tmp.unlink(missing_ok=True)
                raise RuntimeError("checksum do AppImage não confere")
        os.replace(tmp, target)

    def install(self) -> tuple[bool, str]:
        current = os.environ.get("APPIMAGE")
        if not current:
            return False, "O auto-update só funciona rodando o AppImage."
        if not self._downloaded or not self._downloaded.exists():
            return False, "Nenhuma atualização baixada."
        try:
            os.chmod(self._downloaded, 0o755)
            os.replace(self._downloaded, current)
            return True, current
        except Exception as exc:
            return False, f"Não consegui substituir o AppImage: {exc}"


__all__ = ["Updater", "parse_feed", "is_newer", "RELEASES_PAGE"]
