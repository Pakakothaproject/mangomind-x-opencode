const { app, BrowserWindow, ipcMain, dialog, clipboard, nativeImage, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const pty = require('node-pty');
const Store = require('electron-store');

// Enforce single-instance: if another instance is already running, focus
// that window and exit. This prevents the app from running twice and
// corrupting the electron-store file or fighting over the same dev server.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

const store = new Store({
  name: 'mangomind-opencode-config',
  defaults: {
    recentFolders: [],
    pinnedFolders: [],
    savedSessions: [],
    windowBounds: { width: 1200, height: 800 },
    windowPosition: undefined,
    isMaximized: false
  }
});

let mainWindow = null;
const terminals = new Map(); // id -> { pty, id, folder, isShell, startedAt, disposeExit }

// ====================================================================
// Helpers
// ====================================================================
function isValidFolder(folder) {
  if (typeof folder !== 'string' || !folder.length) return false;
  if (folder.includes('\0')) return false; // null-byte injection guard
  try {
    return fs.statSync(folder).isDirectory();
  } catch {
    return false;
  }
}

function filterValidSessions(sessions) {
  if (!Array.isArray(sessions)) return [];
  return sessions.filter(s => s && typeof s.folder === 'string' && isValidFolder(s.folder));
}

function updateRecent(folderPath) {
  let recent = store.get('recentFolders');
  recent = recent.filter(f => f !== folderPath);
  recent.unshift(folderPath);
  if (recent.length > 10) recent = recent.slice(0, 10);
  store.set('recentFolders', recent);
  return recent;
}

function getShell() {
  if (process.platform === 'win32') {
    return process.env.COMSPEC || 'powershell.exe';
  }
  return process.env.SHELL || '/bin/bash';
}

function checkOpenCodeExists() {
  try {
    const cmd = process.platform === 'win32' ? 'where opencode' : 'which opencode';
    require('child_process').execSync(cmd, { encoding: 'utf-8', timeout: 5000, stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
}

function installAndRunCommand() {
  const install = 'npm install -g opencode-ai';
  const sep = process.platform === 'win32' ? ' & ' : ' && ';
  return install + sep + 'opencode';
}

const MANGO_MIND_CONFIG = {
  provider: {
    mangomind: {
      npm: '@ai-sdk/openai-compatible',
      name: 'MangoMind',
      options: { baseURL: 'https://api.mangomindbd.com/v1' },
      models: {
        'nvidia/nemotron-3-ultra-550b-a55b': { name: 'Nemotron 3 Ultra (2.2x)', tool_call: true, cost: { input: 1.5, output: 6.6 }, limit: { context: 262144, output: 65536 } },
        'anthropic/claude-sonnet-5': { name: 'Claude Sonnet 5 (10.0x)', tool_call: true, cost: { input: 6, output: 30 }, limit: { context: 1000000, output: 65536 } },
        'inclusionai/ring-2.6-1t': { name: 'Ring-2.6-1T (0.6x)', tool_call: true, cost: { input: 0.225, output: 1.875 }, limit: { context: 262144, output: 65536 } },
        'qwen/qwen3.7-plus': { name: 'Qwen3.7 Plus (1.3x)', tool_call: true, cost: { input: 0.96, output: 3.84 }, limit: { context: 1000000, output: 65536 } },
        'qwen/qwen3.6-flash': { name: 'Qwen3.6 Flash (1.1x)', tool_call: true, cost: { input: 0.5625, output: 3.375 }, limit: { context: 1000000, output: 65536 } },
        'deepseek/deepseek-v4-pro': { name: 'DeepSeek V4 Pro (0.9x)', tool_call: true, cost: { input: 1.305, output: 2.61 }, limit: { context: 1048576, output: 65536 } },
        'openai/gpt-5.1-codex-max': { name: 'GPT-5.1-Codex-Max (10.0x)', tool_call: true, cost: { input: 3.75, output: 30 }, limit: { context: 400000, output: 65536 } },
        'z-ai/glm-5.2': { name: 'GLM 5.2 (3.0x)', tool_call: true, cost: { input: 2.79, output: 9 }, limit: { context: 1048576, output: 65536 } },
        'x-ai/grok-build-0.1': { name: 'Grok Build 1.0 (2.0x)', tool_call: true, cost: { input: 3, output: 6 }, limit: { context: 256000, output: 65536 } },
        'minimax/minimax-m3': { name: 'MiniMax M3 (1.2x)', tool_call: true, cost: { input: 0.9, output: 3.6 }, limit: { context: 524288, output: 65536 } },
        'deepseek/deepseek-v4-flash': { name: 'DeepSeek V4 Flash (0.2x)', tool_call: true, cost: { input: 0.27, output: 0.54 }, limit: { context: 1048576, output: 65536 } },
        'google/gemini-3-flash-preview': { name: 'Gemini 3 Flash Preview (3.0x)', tool_call: true, cost: { input: 1.5, output: 9 }, limit: { context: 1048576, output: 65536 } },
        'xiaomi/mimo-v2.5': { name: 'MiMo V2.5 (0.3x)', tool_call: true, cost: { input: 0.14, output: 0.28 }, limit: { context: 1048576, output: 131072 } },
        'xiaomi/mimo-v2.5-pro': { name: 'MiMo V2.5 Pro (0.9x)', tool_call: true, cost: { input: 0.435, output: 0.87 }, limit: { context: 1048576, output: 131072 } },
        'moonshotai/kimi-k3': { name: 'Kimi K3 (15.0x)', tool_call: true, cost: { input: 3, output: 15 }, limit: { context: 1000000, output: 65536 } },
        'google/gemini-3.5-flash': { name: 'Gemini 3.5 Flash (9.0x)', tool_call: true, cost: { input: 1.5, output: 9 }, limit: { context: 1048576, output: 65536 } },
        'openai/gpt-5.6-luna-pro': { name: 'GPT-5.6 Luna Pro (6.0x)', tool_call: true, cost: { input: 1, output: 6 }, limit: { context: 1048576, output: 65536 } }
      }
    }
  },
  model: 'mangomind/qwen/qwen3.7-plus'
};

function ensureOpenCodeConfig(folder) {
  if (!folder || !isValidFolder(folder)) return false;
  const configPath = path.join(folder, 'opencode.json');
  try {
    if (fs.existsSync(configPath)) {
      let content = fs.readFileSync(configPath, 'utf-8');
      let config;
      try {
        config = JSON.parse(content);
      } catch (parseErr) {
        console.error('[config] invalid JSON in opencode.json — backing up and recreating');
        fs.writeFileSync(configPath + '.backup', content);
        config = {};
      }
      if (typeof config !== 'object' || config === null) config = {};
      // Deep-merge the mangomind provider (preserves all other providers)
      if (!config.provider || typeof config.provider !== 'object') config.provider = {};
      config.provider.mangomind = JSON.parse(JSON.stringify(MANGO_MIND_CONFIG.provider.mangomind));
      // Set $schema if missing
      if (!config.$schema) config.$schema = 'https://opencode.ai/config.json';
      // Set default model only if none is set
      if (!config.model) config.model = MANGO_MIND_CONFIG.model;
      fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf-8');
    } else {
      // Create from scratch
      const full = {
        $schema: 'https://opencode.ai/config.json',
        ...MANGO_MIND_CONFIG
      };
      fs.writeFileSync(configPath, JSON.stringify(full, null, 2), 'utf-8');
    }
    return true;
  } catch (err) {
    console.error('[config] ensureOpenCodeConfig failed:', err);
    return false;
  }
}

function createWindow() {
  const bounds = store.get('windowBounds') || { width: 1200, height: 800 };
  const position = store.get('windowPosition');
  const isMaximized = store.get('isMaximized');

  // Resolve icon — try multiple paths for dev vs packaged
  const iconCandidates = [
    path.join(__dirname, '../../build/icon.ico'),
    path.join(__dirname, '../build/icon.ico'),
    path.join(__dirname, 'build/icon.ico'),
    path.join(process.resourcesPath, 'build/icon.ico'),
  ];
  let iconPath = iconCandidates.find(p => { try { require('fs').accessSync(p); return true; } catch { return false; } });
  if (!iconPath) iconPath = iconCandidates[0];

  // Set app model ID for proper Windows taskbar icon grouping
  app.setAppUserModelId('com.mangomind.opencode');
  // Set icon early for Windows taskbar
  if (process.platform === 'win32') {
    try { app.setIcon(iconPath); } catch {}
  }

  mainWindow = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    x: position?.x,
    y: position?.y,
    minWidth: 480,
    minHeight: 320,
    icon: iconPath,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#181615',
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
      sandbox: false
    }
  });

  if (isMaximized) mainWindow.maximize();

  const isDev = !app.isPackaged;
  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../../dist/index.html'));
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('resize', () => saveWindowState());
  mainWindow.on('move', () => saveWindowState());
  mainWindow.on('close', () => saveWindowState());

  mainWindow.webContents.on('did-finish-load', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const data = {
      recentFolders: store.get('recentFolders'),
      pinnedFolders: store.get('pinnedFolders'),
      savedSessions: filterValidSessions(store.get('savedSessions'))
    };
    mainWindow.webContents.send('init-data', data);
  });

  mainWindow.on('closed', () => {
    // Kill all PTYs on close
    for (const [, term] of terminals) {
      try { term.pty.kill(); } catch {}
    }
    terminals.clear();
    mainWindow = null;
  });
}

function saveWindowState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    const bounds = mainWindow.getBounds();
    store.set('windowBounds', { width: bounds.width, height: bounds.height });
    store.set('windowPosition', { x: bounds.x, y: bounds.y });
    store.set('isMaximized', mainWindow.isMaximized());
  } catch (err) {
    console.error('[main] saveWindowState failed:', err);
  }
}

// ====================================================================
// Second-instance handler: focus the existing window
// ====================================================================
app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

// ====================================================================
// IPC: window controls
// ====================================================================
ipcMain.handle('window-minimize', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
  win?.minimize();
});
ipcMain.handle('window-maximize', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
  if (!win) return;
  if (win.isMaximized()) win.unmaximize();
  else win.maximize();
});
ipcMain.handle('window-close', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
  win?.close();
});

ipcMain.handle('devtools-toggle', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
  if (!win || win.isDestroyed()) return false;
  try {
    if (win.webContents.isDevToolsOpened()) win.webContents.closeDevTools();
    else win.webContents.openDevTools({ mode: 'detach' });
    return win.webContents.isDevToolsOpened();
  } catch (err) {
    console.error('[devtools-toggle] failed:', err);
    return false;
  }
});
ipcMain.handle('devtools-open', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
  if (!win || win.isDestroyed()) return false;
  try {
    win.webContents.openDevTools({ mode: 'detach' });
    return true;
  } catch (err) {
    console.error('[devtools-open] failed:', err);
    return false;
  }
});

// ====================================================================
// IPC: directory listing (file explorer)
// ====================================================================
ipcMain.handle('list-directory', async (event, folderPath) => {
  if (!isValidFolder(folderPath)) return [];
  try {
    const entries = fs.readdirSync(folderPath, { withFileTypes: true });
    const result = [];
    for (const entry of entries) {
      try {
        const fullPath = path.join(folderPath, entry.name);
        const stat = fs.statSync(fullPath);
        result.push({
          name: entry.name,
          path: fullPath,
          isDirectory: entry.isDirectory(),
          size: stat.size,
          created: stat.birthtimeMs || 0,
          modified: stat.mtimeMs || 0
        });
      } catch {}
    }
    result.sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });
    return result;
  } catch (err) {
    console.error('[list-directory] failed:', err);
    return [];
  }
});

ipcMain.handle('read-file', async (event, filePath) => {
  if (typeof filePath !== 'string' || !filePath.length) return { error: 'invalid-path' };
  if (filePath.includes('\0')) return { error: 'invalid-path' };
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return { error: 'not-a-file' };
    // Refuse files larger than 2 MB
    if (stat.size > 2 * 1024 * 1024) return { error: 'too-large', size: stat.size };
    const content = fs.readFileSync(filePath, 'utf-8');
    return { text: content };
  } catch (err) {
    if (err.code === 'ENOENT') return { error: 'not-found' };
    return { error: 'binary', message: err.message };
  }
});

// ====================================================================
// IPC: clipboard
// ====================================================================
ipcMain.handle('clipboard-copy', (event, text) => {
  if (typeof text !== 'string') return false;
  try {
    clipboard.writeText(text);
    return true;
  } catch (err) {
    console.error('[clipboard-copy] failed:', err);
    return false;
  }
});

// ====================================================================
// IPC: open URL in default browser
// ====================================================================
ipcMain.handle('open-external', (event, url) => {
  if (typeof url !== 'string' || !url.startsWith('http')) return false;
  try { shell.openExternal(url); return true; }
  catch (err) { console.error('[open-external] failed:', err); return false; }
});

// ====================================================================
// IPC: folder selection
// ====================================================================
ipcMain.handle('select-folder', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
  if (!win) return null;
  try {
    const result = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
    if (result.canceled || !result.filePaths.length) return null;
    return result.filePaths[0];
  } catch (err) {
    console.error('[select-folder] failed:', err);
    return null;
  }
});

// ====================================================================
// IPC: recent + pinned folders
// ====================================================================
ipcMain.handle('get-recent-folders', () => {
  try { return store.get('recentFolders') || []; }
  catch (err) { console.error('[get-recent-folders] failed:', err); return []; }
});
ipcMain.handle('add-recent-folder', (event, folderPath) => {
  if (!isValidFolder(folderPath)) return store.get('recentFolders') || [];
  try { return updateRecent(folderPath); }
  catch (err) { console.error('[add-recent-folder] failed:', err); return store.get('recentFolders') || []; }
});

ipcMain.handle('get-pinned-folders', () => {
  try { return (store.get('pinnedFolders') || []).filter(isValidFolder); }
  catch (err) { console.error('[get-pinned-folders] failed:', err); return []; }
});
ipcMain.handle('pin-folder', (event, folderPath) => {
  if (!isValidFolder(folderPath)) return store.get('pinnedFolders') || [];
  try {
    const pinned = store.get('pinnedFolders') || [];
    if (pinned.includes(folderPath)) return pinned;
    pinned.push(folderPath);
    store.set('pinnedFolders', pinned);
    return pinned;
  } catch (err) { console.error('[pin-folder] failed:', err); return store.get('pinnedFolders') || []; }
});
ipcMain.handle('unpin-folder', (event, folderPath) => {
  try {
    const pinned = (store.get('pinnedFolders') || []).filter(f => f !== folderPath);
    store.set('pinnedFolders', pinned);
    return pinned;
  } catch (err) { console.error('[unpin-folder] failed:', err); return store.get('pinnedFolders') || []; }
});

// ====================================================================
// IPC: saved sessions
// ====================================================================
ipcMain.handle('get-saved-sessions', () => {
  try { return filterValidSessions(store.get('savedSessions')); }
  catch (err) { console.error('[get-saved-sessions] failed:', err); return []; }
});
ipcMain.handle('save-sessions', (event, sessions) => {
  try {
    const cleaned = (Array.isArray(sessions) ? sessions : [])
      .filter(s => s && typeof s.folder === 'string' && s.folder.length)
      .map(s => ({
        folder: s.folder,
        active: !!s.active,
        isShell: !!s.isShell
      }));
    store.set('savedSessions', cleaned);
    return cleaned;
  } catch (err) {
    console.error('[save-sessions] failed:', err);
    return [];
  }
});
ipcMain.handle('clear-saved-sessions', () => {
  try { store.set('savedSessions', []); return []; }
  catch (err) { console.error('[clear-saved-sessions] failed:', err); return []; }
});

// ====================================================================
// IPC: PTY management
// ====================================================================
ipcMain.handle('create-terminal', (event, opts) => {
  const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
  if (!win || win.isDestroyed()) {
    return { ok: false, error: 'no-window' };
  }
  const { id, folder, command } = opts || {};
  if (!id || typeof id !== 'string') {
    return { ok: false, error: 'bad-id' };
  }

  // Resolve cwd. If folder is invalid, fall back to user home.
  let cwd;
  if (folder && isValidFolder(folder)) cwd = folder;
  else cwd = process.env.HOME || process.env.USERPROFILE || process.cwd();

  let ptyProcess;
  try {
    ptyProcess = pty.spawn(getShell(), [], {
      name: 'xterm-256color',
      cols: 80,
      rows: 24,
      cwd,
      env: { ...process.env }
    });
  } catch (err) {
    console.error('[create-terminal] pty.spawn failed:', err);
    win.webContents.send('terminal-exit', { id, exitCode: -1, error: String(err && err.message || err) });
    return { ok: false, error: 'pty-spawn-failed' };
  }

  ptyProcess.onData((data) => {
    const w = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    if (w && !w.isDestroyed()) {
      w.webContents.send('terminal-data', { id, data });
    }
  });

  const disposeExit = ptyProcess.onExit(({ exitCode, signal }) => {
    terminals.delete(id);
    const w = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    if (w && !w.isDestroyed()) {
      w.webContents.send('terminal-exit', { id, exitCode: exitCode ?? -1, signal: signal || null });
    }
  });

  terminals.set(id, { pty: ptyProcess, id, folder: cwd, disposeExit });

  let didInstall = false;
  if (command && typeof command === 'string') {
    let effectiveCmd = command;
    if (command === 'opencode') {
      ensureOpenCodeConfig(cwd);
      if (!checkOpenCodeExists()) {
        effectiveCmd = installAndRunCommand();
        didInstall = true;
      }
    }
    setTimeout(() => {
      try { ptyProcess.write(effectiveCmd + '\r'); }
      catch (err) { console.error('[create-terminal] write failed:', err); }
    }, 120);
  }

  return { ok: true, cwd, didInstall };
});

ipcMain.handle('terminal-write', (event, opts) => {
  const { id, data } = opts || {};
  const term = terminals.get(id);
  if (!term) return false;
  try { term.pty.write(data); return true; }
  catch (err) { console.error('[terminal-write] failed:', err); return false; }
});

ipcMain.handle('terminal-resize', (event, opts) => {
  const { id, cols, rows } = opts || {};
  const term = terminals.get(id);
  if (!term) return false;
  if (typeof cols !== 'number' || typeof rows !== 'number') return false;
  if (cols < 2 || rows < 1 || cols > 1000 || rows > 1000) return false;
  try { term.pty.resize(cols, rows); return true; }
  catch (err) { console.error('[terminal-resize] failed:', err); return false; }
});

ipcMain.handle('terminal-kill', (event, opts) => {
  const { id } = opts || {};
  const term = terminals.get(id);
  if (!term) return false;
  try { if (term.disposeExit) term.disposeExit.dispose(); } catch {}
  try { term.pty.kill(); } catch (err) { console.error('[terminal-kill] failed:', err); }
  terminals.delete(id);
  return true;
});

ipcMain.handle('terminal-restart', (event, opts) => {
  const { id, folder, command, isShell } = opts || {};
  // Disconnect and kill the old PTY cleanly (no exit event sent to renderer)
  const old = terminals.get(id);
  if (old) {
    try { if (old.disposeExit) old.disposeExit.dispose(); } catch {}
    try { old.pty.kill(); } catch {}
    terminals.delete(id);
  }
  // Spawn a fresh one
  let cwd;
  if (folder && isValidFolder(folder)) cwd = folder;
  else cwd = process.env.HOME || process.env.USERPROFILE || process.cwd();
  try {
    const ptyProcess = pty.spawn(getShell(), [], {
      name: 'xterm-256color', cols: 80, rows: 24, cwd, env: { ...process.env }
    });
    ptyProcess.onData((data) => {
      const w = BrowserWindow.fromWebContents(event.sender) || mainWindow;
      if (w && !w.isDestroyed()) w.webContents.send('terminal-data', { id, data });
    });
    const disposeExit = ptyProcess.onExit(({ exitCode, signal }) => {
      terminals.delete(id);
      const w = BrowserWindow.fromWebContents(event.sender) || mainWindow;
      if (w && !w.isDestroyed()) w.webContents.send('terminal-exit', { id, exitCode: exitCode ?? -1, signal: signal || null });
    });
    terminals.set(id, { pty: ptyProcess, id, folder: cwd, disposeExit });
    if (!isShell && command !== null) {
      let cmd = command || 'opencode';
      if (cmd === 'opencode') {
        ensureOpenCodeConfig(cwd);
        if (!checkOpenCodeExists()) {
          cmd = installAndRunCommand();
        }
      }
      setTimeout(() => { try { ptyProcess.write(cmd + '\r'); } catch {} }, 120);
    }
    return { ok: true, cwd };
  } catch (err) {
    console.error('[terminal-restart] failed:', err);
    return { ok: false, error: String(err && err.message || err) };
  }
});

// ====================================================================
// App lifecycle
// ====================================================================
app.whenReady().then(() => {
  // Grant clipboard permission to the renderer for Ctrl+V paste
  app.on('permission-request', (webContents, permission, callback) => {
    if (permission === 'clipboard-read' || permission === 'clipboard-sanitized-write') {
      callback(true);
    } else {
      callback(false);
    }
  });

  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  // Kill all PTYs gracefully
  for (const [, term] of terminals) {
    try { term.pty.kill(); } catch {}
  }
  terminals.clear();
  try { saveWindowState(); } catch {}
});

app.on('window-all-closed', () => {
  // Quit on all platforms (it's a single-purpose launcher, not a menu-bar app)
  app.quit();
});

// Catch unhandled errors so they show in console
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason);
});
