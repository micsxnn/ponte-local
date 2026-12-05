"use strict";

const { app } = require("electron");

/**
 * Auto-update do app (AppImage no Linux, NSIS no Windows) via GitHub
 * Releases. Em desenvolvimento não faz nada — electron-updater só funciona
 * no pacote instalado.
 */
function criarUpdater({ onStatus }) {
  let autoUpdater = null;
  let ultimo = { estado: "dev", versao: null, progresso: null, erro: null };

  function emitir(patch) {
    ultimo = Object.assign({}, ultimo, patch);
    try {
      onStatus(ultimo);
    } catch (_) {}
  }

  if (!app.isPackaged) {
    emitir({ estado: "dev" });
    return {
      check() {
        emitir({ estado: "dev" });
      },
      install() {},
      getStatus() {
        return ultimo;
      },
    };
  }

  try {
    ({ autoUpdater } = require("electron-updater"));
  } catch (e) {
    emitir({ estado: "error", erro: "electron-updater indisponível: " + e.message });
    return {
      check() {},
      install() {},
      getStatus() {
        return ultimo;
      },
    };
  }

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = {
    info() {},
    warn() {},
    error() {},
    debug() {},
  };

  autoUpdater.on("checking-for-update", () => emitir({ estado: "checking", erro: null }));
  autoUpdater.on("update-available", (info) =>
    emitir({ estado: "available", versao: info && info.version, erro: null })
  );
  autoUpdater.on("update-not-available", () =>
    emitir({ estado: "current", versao: app.getVersion(), erro: null })
  );
  autoUpdater.on("download-progress", (p) =>
    emitir({ estado: "downloading", progresso: p ? Math.round(p.percent) : null })
  );
  autoUpdater.on("update-downloaded", (info) =>
    emitir({ estado: "downloaded", versao: info && info.version, progresso: 100 })
  );
  autoUpdater.on("error", (e) =>
    emitir({ estado: "error", erro: e && e.message ? e.message : String(e) })
  );

  function check() {
    if (ultimo.estado === "checking" || ultimo.estado === "downloading") return;
    autoUpdater.checkForUpdates().catch((e) => emitir({ estado: "error", erro: e.message }));
  }

  function install() {
    if (ultimo.estado !== "downloaded") return false;
    // Quem chama (main) para o agente antes de instalar.
    setImmediate(() => autoUpdater.quitAndInstall(false, true));
    return true;
  }

  // primeira checagem depois da janela abrir
  setTimeout(check, 6000).unref?.();

  return { check, install, getStatus: () => ultimo };
}

module.exports = { criarUpdater };
