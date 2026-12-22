interface ElectronPreloadLike {
  contextBridge: {
    exposeInMainWorld: (apiKey: string, api: Record<string, unknown>) => void;
  };
  ipcRenderer: {
    invoke: (channel: string, ...args: unknown[]) => Promise<unknown>;
  };
}

export interface ExtrasBridgeApi {
  getState: () => Promise<unknown>;
  saveState: (patch: unknown) => Promise<unknown>;
  pickImage: (target: 'avatar' | 'userAvatar') => Promise<unknown>;
  clearImage: (target: 'avatar' | 'userAvatar') => Promise<unknown>;
}

declare function require(id: string): ElectronPreloadLike;

/**
 * Returns a direct bridge for isolated-world preload callers while also
 * exposing it on the page main world via contextBridge.
 */
export function exposeExtrasBridge(): ExtrasBridgeApi | null {
  try {
    const { contextBridge, ipcRenderer } = require('electron');
    const api: ExtrasBridgeApi = {
      getState: () => ipcRenderer.invoke('extras:getState'),
      saveState: (patch: unknown) => ipcRenderer.invoke('extras:saveState', patch),
      pickImage: (target: 'avatar' | 'userAvatar') => ipcRenderer.invoke('extras:pickImage', target),
      clearImage: (target: 'avatar' | 'userAvatar') => ipcRenderer.invoke('extras:clearImage', target),
    };
    try {
      contextBridge.exposeInMainWorld('antigravityExtras', api as unknown as Record<string, unknown>);
    } catch {
      // Main world may already have exposed the API.
    }
    return api;
  } catch {
    return null;
  }
}
