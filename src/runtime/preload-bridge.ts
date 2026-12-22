interface ElectronPreloadLike {
  contextBridge: {
    exposeInMainWorld: (apiKey: string, api: Record<string, unknown>) => void;
  };
  ipcRenderer: {
    invoke: (channel: string, ...args: unknown[]) => Promise<unknown>;
  };
}

declare function require(id: string): ElectronPreloadLike;

export function exposeExtrasBridge(): void {
  try {
    const { contextBridge, ipcRenderer } = require('electron');
    contextBridge.exposeInMainWorld('antigravityExtras', {
      getState: () => ipcRenderer.invoke('extras:getState'),
      saveState: (patch: unknown) => ipcRenderer.invoke('extras:saveState', patch),
      pickImage: (target: 'avatar' | 'userAvatar') => ipcRenderer.invoke('extras:pickImage', target),
      clearImage: (target: 'avatar' | 'userAvatar') => ipcRenderer.invoke('extras:clearImage', target),
    });
  } catch {
    // Already exposed or running outside an Electron isolated world.
  }
}
