import { contextBridge, ipcRenderer } from 'electron';
import { API_METHODS, type Api, type Bridge } from '../shared/api';

const api = Object.fromEntries(
  API_METHODS.map((m) => [m, (...args: unknown[]) => ipcRenderer.invoke('api', m, ...args)]),
) as unknown as Api;

const bridge: Bridge = {
  api,
  on(event, listener) {
    const channel = `event:${event}`;
    const handler = (_e: Electron.IpcRendererEvent, payload: unknown) => listener(payload as never);
    ipcRenderer.on(channel, handler);
    return () => ipcRenderer.removeListener(channel, handler);
  },
  platform: process.platform,
};

contextBridge.exposeInMainWorld('bridge', bridge);
