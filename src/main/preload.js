const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // Window controls
  minimize: () => ipcRenderer.invoke('window-minimize'),
  maximize: () => ipcRenderer.invoke('window-maximize'),
  close: () => ipcRenderer.invoke('window-close'),
  toggleDevTools: () => ipcRenderer.invoke('devtools-toggle'),
  openDevTools: () => ipcRenderer.invoke('devtools-open'),

  // Folder selection
  selectFolder: () => ipcRenderer.invoke('select-folder'),
  listDirectory: (path) => ipcRenderer.invoke('list-directory', path),
  readFile: (path) => ipcRenderer.invoke('read-file', path),

  // Recent folders (MRU)
  getRecentFolders: () => ipcRenderer.invoke('get-recent-folders'),
  addRecentFolder: (folder) => ipcRenderer.invoke('add-recent-folder', folder),

  // Pinned folders (sticky)
  getPinnedFolders: () => ipcRenderer.invoke('get-pinned-folders'),
  pinFolder: (folder) => ipcRenderer.invoke('pin-folder', folder),
  unpinFolder: (folder) => ipcRenderer.invoke('unpin-folder', folder),
  isPinned: (folder) => ipcRenderer.invoke('is-pinned', folder),

  // Saved sessions (restore on launch)
  getSavedSessions: () => ipcRenderer.invoke('get-saved-sessions'),
  saveSessions: (sessions) => ipcRenderer.invoke('save-sessions', sessions),
  clearSavedSessions: () => ipcRenderer.invoke('clear-saved-sessions'),

  // Terminal
  createTerminal: (opts) => ipcRenderer.invoke('create-terminal', opts),
  terminalWrite: (opts) => ipcRenderer.invoke('terminal-write', opts),
  terminalResize: (opts) => ipcRenderer.invoke('terminal-resize', opts),
  terminalKill: (opts) => ipcRenderer.invoke('terminal-kill', opts),
  terminalRestart: (opts) => ipcRenderer.invoke('terminal-restart', opts),

  clipCopy: (text) => ipcRenderer.invoke('clipboard-copy', text),

  // Open URL in default browser
  openExternal: (url) => ipcRenderer.invoke('open-external', url),

  // Events — return an unsubscribe function so React can clean up properly.
  onTerminalData: (cb) => {
    const handler = (_, data) => cb(data);
    ipcRenderer.on('terminal-data', handler);
    return () => ipcRenderer.removeListener('terminal-data', handler);
  },
  onTerminalExit: (cb) => {
    const handler = (_, data) => cb(data);
    ipcRenderer.on('terminal-exit', handler);
    return () => ipcRenderer.removeListener('terminal-exit', handler);
  },
  onInitData: (cb) => {
    const handler = (_, data) => cb(data);
    ipcRenderer.on('init-data', handler);
    return () => ipcRenderer.removeListener('init-data', handler);
  }
});
