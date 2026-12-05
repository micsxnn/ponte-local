"use strict";

const { contextBridge, ipcRenderer } = require("electron");

function ouvir(canal, cb) {
  const handler = (_evento, payload) => cb(payload);
  ipcRenderer.on(canal, handler);
  return () => ipcRenderer.removeListener(canal, handler);
}

contextBridge.exposeInMainWorld("ponte", {
  getState: () => ipcRenderer.invoke("state:get"),
  getLogs: () => ipcRenderer.invoke("logs:get"),
  clearLogs: () => ipcRenderer.invoke("logs:clear"),
  connect: () => ipcRenderer.invoke("agent:connect"),
  disconnect: () => ipcRenderer.invoke("agent:disconnect"),
  setMode: (modo) => ipcRenderer.invoke("agent:mode", modo),
  answerApproval: (ok) => ipcRenderer.invoke("agent:approval", !!ok),
  saveConfig: (patch) => ipcRenderer.invoke("config:save", patch),
  generateTokens: () => ipcRenderer.invoke("tokens:generate"),
  openDataDir: () => ipcRenderer.invoke("data:open"),
  openExternal: (url) => ipcRenderer.invoke("external:open", url),
  checkUpdate: () => ipcRenderer.invoke("update:check"),
  installUpdate: () => ipcRenderer.invoke("update:install"),
  quit: () => ipcRenderer.invoke("app:quit"),
  onState: (cb) => ouvir("state", cb),
  onLog: (cb) => ouvir("log", cb),
  onLogsCleared: (cb) => ouvir("logs-cleared", cb),
  onApproval: (cb) => ouvir("approval", cb),
  onUpdate: (cb) => ouvir("update", cb),
  onAgentUpdate: (cb) => ouvir("agent-update", cb),
});
