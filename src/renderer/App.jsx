import React, { useEffect, useState, useRef, useCallback } from 'react';
import { Terminal } from 'xterm';
import { FitAddon } from 'xterm-addon-fit';
import { WebLinksAddon } from 'xterm-addon-web-links';
import 'xterm/css/xterm.css';

const { electronAPI } = window;

let nextId = 1;
const newId = () => `term-${nextId++}`;

const basename = (p) => {
  if (!p) return '';
  const parts = p.replace(/\\/g, '/').split('/').filter(Boolean);
  return parts[parts.length - 1] || p;
};

const pathDirname = (p) => {
  if (!p) return '';
  const normalized = p.replace(/\\/g, '/');
  const idx = normalized.lastIndexOf('/');
  if (idx <= 0) return p;
  return normalized.substring(0, idx).replace(/\//g, '\\');
};

const fuzzyMatch = (query, text) => {
  if (!query) return true;
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  let qi = 0;
  for (let i = 0; i < t.length && qi < q.length; i++) {
    if (t[i] === q[qi]) qi++;
  }
  return qi === q.length;
};

function getTerminalTheme() {
  return {
    background: '#1a1816', foreground: '#e8e3da', cursor: '#d97757', cursorAccent: '#1a1816',
    selectionBackground: 'rgba(217,119,87,0.25)',
    black: '#1a1816', red: '#d97361', green: '#7eb89b', yellow: '#d4a85f',
    blue: '#6c8eef', magenta: '#b58aac', cyan: '#7fb4c4', white: '#c2bdb5',
    brightBlack: '#5f5b56', brightRed: '#e08775', brightGreen: '#9bd2af',
    brightYellow: '#e0b870', brightBlue: '#8aa6f4', brightMagenta: '#cba1c1',
    brightCyan: '#9cc8d6', brightWhite: '#f3efe8'
  };
}

// ====================================================================
// TerminalView
// ====================================================================
function TerminalView({ tab, isActive, onReady }) {
  const hostRef = useRef(null);
  const termRef = useRef(null);
  const fitRef = useRef(null);
  const initDoneRef = useRef(false);

  useEffect(() => {
    if (!hostRef.current) return;
    const term = new Terminal({
      fontFamily: 'JetBrains Mono, Cascadia Code, Menlo, Consolas, monospace',
      fontSize: 13,
      lineHeight: 1.25,
      theme: getTerminalTheme(),
      cursorBlink: true,
      allowProposedApi: true,
      scrollback: 10000
    });
    const fit = new FitAddon();
    const links = new WebLinksAddon();
    term.loadAddon(fit);
    term.loadAddon(links);
    term.open(hostRef.current);
    termRef.current = term;
    fitRef.current = fit;
    if (onReady) onReady(term);

    term.attachCustomKeyEventHandler((e) => {
      if (e.type !== 'keydown') return true;
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return true;
      const key = e.key;
      if (key === 'e' || key === 'E' || key === 't' || key === 'T' || key === 'w' || key === 'W') return false;
      if (key === 'Tab') return false;
      if (/^[1-9]$/.test(key)) return false;
      if (e.shiftKey && (e.code === 'KeyI' || key === 'I' || key === 'i')) return false;
      if ((key === 'c' || key === 'C') && !e.shiftKey) {
        if (term.hasSelection()) {
          navigator.clipboard.writeText(term.getSelection()).catch(() => {});
          term.clearSelection();
          return false;
        }
        return true;
      }
      if ((key === 'v' || key === 'V') && !e.shiftKey) {
        navigator.clipboard.readText().then(text => { if (text) term.write(text); }).catch(() => {});
        return false;
      }
      if (key === 'ArrowUp') { term.scrollLines(-99999); return false; }
      if (key === 'ArrowDown') { term.scrollToBottom(); return false; }
      return true;
    });

    try { fit.fit(); } catch {}
    initDoneRef.current = true;

    term.onData((data) => {
      electronAPI.terminalWrite({ id: tab.id, data });
    });

    const resizeObserver = new ResizeObserver(() => {
      try {
        fit.fit();
        electronAPI.terminalResize({ id: tab.id, cols: term.cols, rows: term.rows });
      } catch {}
    });
    resizeObserver.observe(hostRef.current);

    return () => {
      resizeObserver.disconnect();
      term.dispose();
    };
  }, [tab.id]);

  useEffect(() => {
    if (isActive && termRef.current && initDoneRef.current) {
      requestAnimationFrame(() => {
        try {
          fitRef.current?.fit();
          electronAPI.terminalResize({ id: tab.id, cols: termRef.current.cols, rows: termRef.current.rows });
          termRef.current.focus();
        } catch {}
      });
    }
  }, [isActive, tab.id]);

  return (
    <div className="terminal-container">
      <div className="terminal-host" ref={hostRef} />
    </div>
  );
}

// ====================================================================
// Loading overlay
// ====================================================================
function LoadingOverlay({ folder, startedAt, installing }) {
  const [elapsed, setElapsed] = useState(0);
  const [step, setStep] = useState(0);

  useEffect(() => {
    const i = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 250);
    return () => clearInterval(i);
  }, [startedAt]);

  useEffect(() => {
    if (!installing) { setStep(0); return; }
    setStep(0);
    const i = setInterval(() => setStep(s => Math.min(s + 1, 4)), 3000);
    return () => clearInterval(i);
  }, [installing]);

  const steps = installing
    ? ['Resolving dependencies...', 'Downloading packages...', 'Extracting...', 'Linking dependencies...', 'Starting opencode...']
    : ['Spawning shell', 'Loading agent', 'Almost ready'];
  const displayStep = installing ? step : Math.min(Math.floor(elapsed / 2), 2);
  const progressPct = installing ? Math.min(100, ((step + 1) / steps.length) * 100) : Math.min(100, (elapsed / 8) * 100);

  return (
    <div className="loading">
      <div className="loading-bg-particles">
        {[...Array(12)].map((_, i) => (
          <span key={i} className="particle" style={{
            left: `${(i * 37 + 13) % 100}%`, top: `${(i * 53 + 7) % 100}%`,
            animationDelay: `${(i * 0.7) % 3}s`, width: `${4 + (i % 3) * 2}px`, height: `${4 + (i % 3) * 2}px`,
            opacity: 0.15 + (i % 4) * 0.05
          }} />
        ))}
      </div>
      <div className="loading-card">
        <div className="loading-glow" />
        <div className="loading-spinner-ring"><div className="loading-spinner-ring-segment" /></div>
        <div className="loading-title">
          {installing ? 'installing' : 'starting'}<span className="loading-title-accent"> opencode</span>
        </div>
        {installing && <div className="loading-install-cmd">npm install -g opencode-ai</div>}
        <div className="loading-folder" title={folder}>{folder}</div>
        <div className="loading-steps">
          {steps.slice(0, installing ? step + 1 : displayStep + 1).map((s, i) => {
            const isCurrent = i === (installing ? step : displayStep);
            const isDone = i < (installing ? step : displayStep);
            return (
              <div key={i} className={`loading-step ${isDone ? 'done' : ''} ${isCurrent ? 'current' : ''}`}>
                <span className="loading-step-icon">{isDone ? '✓' : isCurrent ? (installing ? '○' : '◉') : '○'}</span>
                <span className="loading-step-text">{s}</span>
              </div>
            );
          })}
        </div>
        {!installing && (
          <div className="loading-progress">
            <div className="loading-progress-track">
              <div className="loading-progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
          </div>
        )}
        <div className="loading-status">
          {installing ? 'This may take a minute...' : elapsed < 2 ? 'spawning shell' : elapsed < 6 ? 'loading agent' : 'almost ready'}
          <span className="loading-dots" />
        </div>
      </div>
    </div>
  );
}

// ====================================================================
// ErrorOverlay
// ====================================================================
function ErrorOverlay({ folder, error, onRestart }) {
  const errorMsg = error === 'pty-spawn-failed' ? 'Failed to spawn terminal process'
    : error === 'no-window' ? 'Main window unavailable'
    : error || 'Terminal exited unexpectedly';
  return (
    <div className="loading error">
      <div className="loading-card error-card">
        <div className="error-icon">!</div>
        <div className="loading-title">terminal <span className="error-text">disconnected</span></div>
        <div className="loading-folder" title={folder}>{folder || '(no folder)'}</div>
        <div className="error-message">{errorMsg}</div>
        <button className="picker-btn primary" onClick={onRestart}>↻ Restart</button>
      </div>
    </div>
  );
}

// ====================================================================
// PickerRow
// ====================================================================
function PickerRow({ folder, selected, pinned, onClick, onHover, onTogglePin }) {
  return (
    <div className={`picker-item ${selected ? 'selected' : ''}`} onClick={onClick} onMouseEnter={onHover}>
      <span className="picker-item-name">{basename(folder)}</span>
      <span className="picker-item-path">{folder}</span>
      <button
        className={`picker-pin-btn ${pinned ? 'pinned' : ''}`}
        onClick={(e) => { e.stopPropagation(); onTogglePin(); }}
        title={pinned ? 'Unpin folder' : 'Pin folder'}
      >{pinned ? '★' : '☆'}</button>
    </div>
  );
}

// ====================================================================
// FileExplorer
// ====================================================================
function FileExplorer({ folder, onClose }) {
  const [currentPath, setCurrentPath] = useState(folder || '');
  const [entries, setEntries] = useState([]);
  const [sortCol, setSortCol] = useState('name');
  const [sortDir, setSortDir] = useState('asc');
  const [preview, setPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [history, setHistory] = useState([]);
  const [ctxMenu, setCtxMenu] = useState(null);
  const [copied, setCopied] = useState('');

  const doCopy = useCallback(async (text, label) => {
    try { await electronAPI.clipCopy(text); setCopied(label); setTimeout(() => setCopied(''), 1500); } catch {}
  }, []);

  useEffect(() => { if (folder && !currentPath) setCurrentPath(folder); }, [folder]);
  useEffect(() => {
    if (!currentPath) return;
    electronAPI.listDirectory(currentPath).then(list => { if (Array.isArray(list)) setEntries(list); }).catch(() => {});
    setPreview(null);
  }, [currentPath]);

  const navigateTo = useCallback((dirPath) => { setHistory(h => [...h, currentPath]); setCurrentPath(dirPath); }, [currentPath]);
  const goBack = useCallback(() => { if (history.length === 0) return; const prev = history[history.length - 1]; setHistory(h => h.slice(0, -1)); setCurrentPath(prev); }, [history]);
  const goUp = useCallback(() => { const parent = pathDirname(currentPath); if (parent && parent !== currentPath) navigateTo(parent); }, [currentPath, navigateTo]);
  const openFile = useCallback(async (filePath, fileName) => {
    setPreviewLoading(true); setPreview({ name: fileName, text: '', loading: true });
    try { const result = await electronAPI.readFile(filePath); if (result.error) setPreview({ name: fileName, error: result.error, size: result.size }); else setPreview({ name: fileName, text: result.text || '' }); }
    catch (err) { setPreview({ name: fileName, error: String(err && err.message || err) }); }
    setPreviewLoading(false);
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') { if (ctxMenu) { setCtxMenu(null); return; } if (preview) { setPreview(null); return; } if (history.length > 0) { goBack(); return; } onClose(); }
      if (e.key === 'Backspace' && !preview && currentPath !== folder) { e.preventDefault(); goUp(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [preview, history, goBack, goUp, onClose, currentPath, folder, ctxMenu]);

  useEffect(() => { if (!ctxMenu) return; const close = () => setCtxMenu(null); window.addEventListener('click', close); return () => window.removeEventListener('click', close); }, [ctxMenu]);

  if (!currentPath) return null;
  if (preview) {
    return (
      <div className="explorer-backdrop" onClick={onClose}>
        <div className="explorer preview-mode" onClick={e => e.stopPropagation()}>
          <div className="explorer-header">
            <button className="explorer-nav-btn" onClick={() => setPreview(null)} title="Back to list">←</button>
            <span className="explorer-title">{preview.name}</span>
            <div className="explorer-header-actions">
              {!preview.loading && !preview.error && preview.text != null && (
                <button className="explorer-action-btn" onClick={() => doCopy(preview.text, 'Content copied')} title="Copy all content">
                  {copied === 'Content copied' ? '✓ Copied' : 'Copy content'}
                </button>
              )}
              <button className="explorer-action-btn" onClick={() => doCopy(currentPath, 'Path copied')} title="Copy folder path">
                {copied === 'Path copied' ? '✓ Copied' : 'Copy path'}
              </button>
            </div>
            <button className="explorer-close" onClick={onClose}>×</button>
          </div>
          <div className="explorer-header-bar"><span className="explorer-location" title={currentPath}>{currentPath}</span></div>
          <div className="explorer-preview">
            {preview.loading ? <div className="explorer-preview-loading">Loading...</div>
              : preview.error === 'too-large' ? <div className="explorer-preview-error">File too large ({((preview.size || 0) / 1024 / 1024).toFixed(1)} MB) — max 2 MB</div>
              : preview.error === 'binary' ? <div className="explorer-preview-error">Binary file — cannot preview as text</div>
              : preview.error ? <div className="explorer-preview-error">{preview.error}</div>
              : <pre className="explorer-preview-text">{preview.text}</pre>}
          </div>
          {ctxMenu && (
            <div className="explorer-ctxmenu" style={{ left: ctxMenu.x, top: ctxMenu.y }} onClick={e => e.stopPropagation()}>
              <div className="explorer-ctxmenu-item" onClick={() => { doCopy(ctxMenu.entry.path, 'Path copied'); setCtxMenu(null); }}>
                Copy path: <span className="explorer-ctxmenu-hint">{ctxMenu.entry.name}</span>
              </div>
              {!ctxMenu.entry.isDirectory && (
                <div className="explorer-ctxmenu-item" onClick={async () => { const result = await electronAPI.readFile(ctxMenu.entry.path); if (result && result.text) doCopy(result.text, 'Content copied'); setCtxMenu(null); }}>
                  Copy file content
                </div>
              )}
            </div>
          )}
          <div className="explorer-footer">
            <span className="explorer-footer-text">{preview.loading ? '' : preview.error ? 'Preview unavailable' : `${(preview.text || '').split('\n').length} lines`}</span>
            <span className="explorer-footer-hint">Esc to go back</span>
          </div>
        </div>
      </div>
    );
  }

  const pathParts = currentPath.split(/[/\\]/).filter(Boolean);
  const formatSize = (bytes) => { if (bytes === 0) return ''; const units = ['B', 'KB', 'MB', 'GB']; let i = 0, size = bytes; while (size >= 1024 && i < units.length - 1) { size /= 1024; i++; } return `${size.toFixed(i === 0 ? 0 : 1)} ${units[i]}`; };
  const formatDate = (ms) => { if (!ms) return ''; try { return new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
  const toggleSort = (col) => { if (sortCol === col) setSortDir(d => d === 'asc' ? 'desc' : 'asc'); else { setSortCol(col); setSortDir('asc'); } };
  const sorted = [...entries].sort((a, b) => {
    let cmp = 0;
    if (sortCol === 'name') { if (a.isDirectory !== b.isDirectory) cmp = a.isDirectory ? -1 : 1; if (!cmp) cmp = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }); }
    else if (sortCol === 'created') cmp = (a.created || 0) - (b.created || 0);
    else if (sortCol === 'modified') cmp = (a.modified || 0) - (b.modified || 0);
    else if (sortCol === 'size') { if (a.isDirectory !== b.isDirectory) cmp = a.isDirectory ? -1 : 1; if (!cmp) cmp = (a.size || 0) - (b.size || 0); }
    return sortDir === 'asc' ? cmp : -cmp;
  });
  const sortArrow = (col) => sortCol === col ? (sortDir === 'asc' ? ' ▲' : ' ▼') : '';
  const isRoot = currentPath === folder;

  return (
    <div className="explorer-backdrop" onClick={onClose}>
      <div className="explorer" onClick={e => e.stopPropagation()}>
        <div className="explorer-header">
          <button className="explorer-nav-btn" disabled={history.length === 0} onClick={goBack} title="Back">←</button>
          <button className="explorer-nav-btn" disabled={isRoot} onClick={goUp} title="Go up">↑</button>
          <span className="explorer-title">{basename(currentPath)}</span>
          <button className="explorer-close" onClick={onClose}>×</button>
        </div>
        <div className="explorer-header-bar">
          <span className="explorer-breadcrumbs">
            {pathParts.map((part, i) => (
              <span key={i} className="explorer-crumb">
                {i > 0 && <span className="explorer-crumb-sep">\</span>}
                <span className="explorer-crumb-link" onClick={() => {
                  const prefix = currentPath.startsWith('\\\\') ? '\\\\' : '';
                  const drive = pathParts[0].includes(':') ? pathParts[0] : '';
                  const sep = '\\';
                  const target = (prefix || drive ? prefix + drive + sep : '') + pathParts.slice(drive ? 1 : 0, i + 1).join(sep);
                  navigateTo(target);
                }}>{part}</span>
              </span>
            ))}
          </span>
        </div>
        <div className="explorer-table-header">
          <span className="explorer-col name" onClick={() => toggleSort('name')}>Name{sortArrow('name')}</span>
          <span className="explorer-col created" onClick={() => toggleSort('created')}>Date created{sortArrow('created')}</span>
          <span className="explorer-col modified" onClick={() => toggleSort('modified')}>Date modified{sortArrow('modified')}</span>
          <span className="explorer-col size" onClick={() => toggleSort('size')}>Size{sortArrow('size')}</span>
        </div>
        <div className="explorer-body">
          {sorted.length === 0 ? <div className="explorer-empty">Empty folder</div> : sorted.map((entry, i) => (
            <div key={entry.path} className={`explorer-row ${i % 2 === 0 ? 'even' : 'odd'}`}
              onClick={() => entry.isDirectory ? navigateTo(entry.path) : openFile(entry.path, entry.name)}
              onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setCtxMenu({ x: e.clientX, y: e.clientY, entry }); }}
              style={{ cursor: 'pointer' }}
              title={entry.isDirectory ? 'Click to open' : 'Click to preview'}>
              <span className="explorer-cell name">
                <span className="explorer-icon">{entry.isDirectory ? '📁' : '📄'}</span>
                <span className="explorer-filename">{entry.name}</span>
              </span>
              <span className="explorer-cell created">{formatDate(entry.created)}</span>
              <span className="explorer-cell modified">{formatDate(entry.modified)}</span>
              <span className="explorer-cell size">{entry.isDirectory ? '' : formatSize(entry.size)}</span>
            </div>
          ))}
        </div>
        <div className="explorer-footer">
          <span className="explorer-footer-text">{entries.length} item{entries.length !== 1 ? 's' : ''}</span>
          <span className="explorer-footer-hint">↩ folder · click file to preview · Esc back</span>
        </div>
      </div>
    </div>
  );
}

// ====================================================================
// FolderPicker
// ====================================================================
function FolderPicker({ recentFolders, pinnedFolders, onSelect, onClose, onPin, onUnpin }) {
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const filterFn = (f) => fuzzyMatch(query, f) || fuzzyMatch(query, basename(f));
  const filteredPinned = pinnedFolders.filter(filterFn);
  const filteredRecent = recentFolders.filter(f => !pinnedFolders.includes(f)).filter(filterFn);
  const useUnified = query.trim().length > 0;
  const unified = [...filteredPinned, ...filteredRecent];

  useEffect(() => { setSelectedIdx(0); }, [query]);

  const handleKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSelectedIdx(i => Math.min(i + 1, unified.length)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSelectedIdx(i => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (unified[selectedIdx]) onSelect(unified[selectedIdx]); }
    else if (e.key === 'Escape') { e.preventDefault(); onClose(); }
  };

  const renderRow = (folder, idx) => (
    <PickerRow key={folder} folder={folder} selected={idx === selectedIdx} pinned={pinnedFolders.includes(folder)}
      onClick={() => onSelect(folder)} onHover={() => setSelectedIdx(idx)}
      onTogglePin={() => { if (pinnedFolders.includes(folder)) onUnpin(folder); else onPin(folder); }} />
  );

  return (
    <div className="picker-backdrop" onClick={onClose}>
      <div className="picker" onClick={e => e.stopPropagation()}>
        <input autoFocus className="picker-search" type="text" placeholder="Search folders, or paste a path..."
          value={query} onChange={e => setQuery(e.target.value)} onKeyDown={handleKey} />
        <div className="picker-list">
          {unified.length === 0 ? (
            <div className="picker-empty">
              {query ? <>No matching folders<div className="picker-empty-hint">Press Enter to use this path, or Esc to cancel</div></>
                : <>No pinned or recent folders<div className="picker-empty-hint">Click Browse to pick a folder</div></>}
            </div>
          ) : useUnified ? unified.map((f, i) => renderRow(f, i)) : (
            <>
              {filteredPinned.length > 0 && (<>
                <div className="picker-section"><span className="star">★</span> Pinned</div>
                {filteredPinned.map((f, i) => renderRow(f, i))}
              </>)}
              {filteredRecent.length > 0 && (<>
                <div className="picker-section">Recent</div>
                {filteredRecent.map((f, i) => renderRow(f, filteredPinned.length + i))}
              </>)}
            </>
          )}
        </div>
        <div className="picker-actions">
          <button className="picker-btn primary" onClick={async () => { const folder = await electronAPI.selectFolder(); if (folder) onSelect(folder); }}>📁 Browse</button>
          <button className="picker-btn" onClick={onClose}>Cancel</button>
          <span className="picker-hint">↑↓ navigate · ↵ open · esc cancel</span>
        </div>
      </div>
    </div>
  );
}

// ====================================================================
// Empty state
// ====================================================================
function EmptyState({ onNew, onPick, hasPinned, pinnedFolders, onOpenPinned }) {
  return (
    <div className="empty">
      <div className="empty-logo">
        <span className="caret">▌</span>
        <span>Mangomind <span style={{color:'var(--accent)'}}>·</span> opencode</span>
      </div>
      {hasPinned && (
        <div className="empty-actions" style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
          {pinnedFolders.slice(0, 5).map(p => (
            <button key={p} className="pinned-chip" onClick={() => onOpenPinned(p)} title={p}>
              <span className="star">★</span>{basename(p)}
            </button>
          ))}
        </div>
      )}
      <div className="empty-actions">
        <button className="picker-btn primary" onClick={onPick}>📁 Open project</button>
        <button className="picker-btn" onClick={onNew}>+ New blank tab</button>
      </div>
      <div className="empty-hint">
        <kbd>⌘T</kbd> new · <kbd>⌘⇧T</kbd> shell here · <kbd>⌘W</kbd> close · <kbd>⌘1-9</kbd> jump
      </div>
    </div>
  );
}

// ====================================================================
// App
// ====================================================================
export default function App() {
  const [tabs, setTabs] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [recentFolders, setRecentFolders] = useState([]);
  const [pinnedFolders, setPinnedFolders] = useState([]);
  const [restored, setRestored] = useState(false);
  const [windowWidth, setWindowWidth] = useState(window.innerWidth);
  const [fileExplorerOpen, setFileExplorerOpen] = useState(false);
  const [navExpanded, setNavExpanded] = useState(false);
  const [navTooltip, setNavTooltip] = useState(null);
  const fileExplorerRef = useRef(false);
  const tabsRef = useRef([]);
  const navCollapseTimeout = useRef(null);

  const handleNavCollapse = useCallback(() => {
    clearTimeout(navCollapseTimeout.current);
    setNavExpanded(false);
  }, []);

  // Expand only when clicking empty space (not buttons) on the navbar
  const handleNavbarClick = useCallback((e) => {
    // Only expand if clicking directly on the nav background or nav-items container — not on a button/link
    const tag = e.target.tagName.toLowerCase();
    const isButton = tag === 'button' || tag === 'a' || e.target.closest('button') || e.target.closest('a');
    if (isButton) return; // Don't expand when clicking buttons
    if (!navExpanded) {
      clearTimeout(navCollapseTimeout.current);
      setNavExpanded(true);
      navCollapseTimeout.current = setTimeout(() => setNavExpanded(false), 2000);
    } else {
      handleNavCollapse();
    }
  }, [navExpanded, handleNavCollapse]);

  useEffect(() => { fileExplorerRef.current = fileExplorerOpen; }, [fileExplorerOpen]);
  useEffect(() => { tabsRef.current = tabs; }, [tabs]);

  // Track window width
  useEffect(() => {
    const onResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Persist terminal-mode tabs
  useEffect(() => {
    if (!restored) return;
    const toSave = tabs.filter(t => t.mode === 'terminal' && t.folder && !t.loading && !t.error)
      .map(t => ({ folder: t.folder, active: t.id === activeId, isShell: !!t.isShell }));
    try { electronAPI.saveSessions(toSave); } catch {}
  }, [tabs, activeId, restored]);

  useEffect(() => {
    const onBeforeUnload = () => {
      if (!restored) return;
      const toSave = tabsRef.current.filter(t => t.mode === 'terminal' && t.folder && !t.loading && !t.error)
        .map(t => ({ folder: t.folder, active: t.id === activeId, isShell: !!t.isShell }));
      try { electronAPI.saveSessions(toSave); } catch {}
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [restored, activeId]);

  const openInFolder = useCallback(async (folder, opts = {}) => {
    const { runStartupCommand = true } = opts;
    const id = newId();
    const startedAt = Date.now();
    const tab = { id, folder, label: basename(folder), mode: 'terminal', running: true, loading: true, startedAt, termRef: { current: null }, buffer: '', error: null };
    setTabs(ts => [...ts, tab]);
    setActiveId(id);
    try {
      const recent = await electronAPI.addRecentFolder(folder);
      if (Array.isArray(recent)) setRecentFolders(recent);
      const result = await electronAPI.createTerminal({ id, folder, command: runStartupCommand ? 'opencode' : null });
      if (result && result.ok === false) setTabs(ts => ts.map(t => t.id === id ? { ...t, loading: false, running: false, error: result.error || 'spawn-failed' } : t));
      else if (result && result.didInstall) setTabs(ts => ts.map(t => t.id === id ? { ...t, installing: true } : t));
    } catch (err) {
      console.error('[openInFolder] failed:', err);
      setTabs(ts => ts.map(t => t.id === id ? { ...t, loading: false, running: false, error: String(err && err.message || err) } : t));
    }
  }, []);

  const openShellInFolder = useCallback(async (folder) => {
    if (!folder) return;
    const id = newId();
    const tab = { id, folder, label: `${basename(folder)} · shell`, mode: 'terminal', running: true, loading: true, startedAt: Date.now(), termRef: { current: null }, buffer: '', isShell: true, error: null };
    setTabs(ts => [...ts, tab]);
    setActiveId(id);
    try {
      const recent = await electronAPI.addRecentFolder(folder);
      if (Array.isArray(recent)) setRecentFolders(recent);
      const result = await electronAPI.createTerminal({ id, folder, command: null });
      if (result && result.ok === false) setTabs(ts => ts.map(t => t.id === id ? { ...t, loading: false, running: false, error: result.error || 'spawn-failed' } : t));
    } catch (err) {
      setTabs(ts => ts.map(t => t.id === id ? { ...t, loading: false, running: false, error: String(err && err.message || err) } : t));
    }
  }, []);

  // New terminal at default location (no opencode)
  const openNewTerminal = useCallback(async () => {
    const id = newId();
    const folder = process.env.HOME || process.env.USERPROFILE || '';
    const tab = { id, folder, label: 'Terminal', mode: 'terminal', running: true, loading: true, startedAt: Date.now(), termRef: { current: null }, buffer: '', isShell: true, error: null };
    setTabs(ts => [...ts, tab]);
    setActiveId(id);
    try {
      const result = await electronAPI.createTerminal({ id, folder: null, command: null });
      if (result && result.ok === false) setTabs(ts => ts.map(t => t.id === id ? { ...t, loading: false, running: false, error: result.error || 'spawn-failed' } : t));
    } catch (err) {
      setTabs(ts => ts.map(t => t.id === id ? { ...t, loading: false, running: false, error: String(err && err.message || err) } : t));
    }
  }, []);

  // Initial data
  useEffect(() => {
    let cancelled = false;
    let usedFallback = false;
    const applyInit = (data) => {
      if (cancelled || usedFallback) return;
      usedFallback = true;
      setRecentFolders(data.recentFolders || []);
      setPinnedFolders(data.pinnedFolders || []);
      const saved = Array.isArray(data.savedSessions) ? data.savedSessions : [];
      if (saved.length) {
        const newTabs = [];
        for (const sess of saved) {
          const id = newId();
          const isShell = !!sess.isShell;
          const folder = sess.folder;
          newTabs.push({ id, folder, label: isShell ? `${basename(folder)} · shell` : basename(folder), mode: 'terminal', running: true, loading: true, startedAt: Date.now(), termRef: { current: null }, buffer: '', isShell });
          electronAPI.createTerminal({ id, folder, command: isShell ? null : 'opencode' });
        }
        setTabs(newTabs);
        const activeSess = saved.find(s => s.active) || saved[0];
        const activeTab = newTabs.find(t => t.folder === activeSess.folder);
        if (activeTab) setActiveId(activeTab.id);
        else if (newTabs.length) setActiveId(newTabs[0].id);
      }
      setRestored(true);
    };
    const unsub = electronAPI.onInitData(applyInit);
    const fallbackTimer = setTimeout(() => {
      if (cancelled || usedFallback) return;
      Promise.all([electronAPI.getRecentFolders(), electronAPI.getPinnedFolders(), electronAPI.getSavedSessions()])
        .then(([rf, pf, ss]) => { if (cancelled || usedFallback) return; applyInit({ recentFolders: rf, pinnedFolders: pf, savedSessions: ss }); });
    }, 800);
    return () => { cancelled = true; clearTimeout(fallbackTimer); if (typeof unsub === 'function') unsub(); };
  }, []);

  // Wire terminal data/exit events
  useEffect(() => {
    const unsubData = electronAPI.onTerminalData(({ id, data }) => {
      const tab = tabsRef.current.find(t => t.id === id);
      if (!tab) return;
      if (tab.termRef?.current) tab.termRef.current.write(data);
      else tab.buffer = (tab.buffer || '') + data;
      if (tab.loading) {
        const elapsed = Date.now() - (tab.startedAt || 0);
        if (elapsed > 350) setTabs(ts => { const cur = ts.find(x => x.id === id); if (cur && cur.loading) return ts.map(x => x.id === id ? { ...x, loading: false } : x); return ts; });
      }
    });
    const unsubExit = electronAPI.onTerminalExit(({ id, exitCode }) => {
      const tab = tabsRef.current.find(t => t.id === id);
      if (tab && tab.termRef?.current) {
        if (tab.loading) return;
        if (exitCode == null) tab.termRef.current.write('\r\n\x1b[33m[process exited]\x1b[0m\r\n');
        else tab.termRef.current.write(`\r\n\x1b[33m[process exited with code ${exitCode}]\x1b[0m\r\n`);
      }
      setTabs(ts => ts.map(t => t.id === id ? { ...t, running: false, loading: false } : t));
    });
    const safety = setInterval(() => {
      const now = Date.now();
      setTabs(ts => ts.map(t => { if (t.loading && now - (t.startedAt || 0) > 6000) return { ...t, loading: false }; return t; }));
    }, 1500);
    return () => { clearInterval(safety); if (typeof unsubData === 'function') unsubData(); if (typeof unsubExit === 'function') unsubExit(); };
  }, []);

  // Global keyboard shortcuts
  const handlersRef = useRef({});
  useEffect(() => {
    const handleGlobalKey = (e) => {
      if (e.key === 'Escape' && fileExplorerRef.current) { e.preventDefault(); setFileExplorerOpen(false); return; }
      if (e.key === 'Escape' && navExpanded) { e.preventDefault(); handleNavCollapse(); return; }
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const h = handlersRef.current;
      if (e.shiftKey && (e.code === 'KeyI' || e.key === 'I' || e.key === 'i')) {
        e.preventDefault();
        if (window.electronAPI?.toggleDevTools) window.electronAPI.toggleDevTools().catch(() => {});
        return;
      }
      if (e.key === 'e' || e.key === 'E') { e.preventDefault(); h.toggleFileExplorer(); return; }
      if (e.key === 't' || e.key === 'T') {
        if (e.shiftKey) { e.preventDefault(); h.openShellFromActive(); return; }
        e.preventDefault(); h.newPickerTab();
      }
      else if (e.key === 'w' || e.key === 'W') { e.preventDefault(); h.closeActive(); }
      else if (e.key === 'Tab') { e.preventDefault(); h.cycleTab(e.shiftKey ? -1 : 1); }
      else if (/^[1-9]$/.test(e.key)) { e.preventDefault(); h.jumpToTab(parseInt(e.key, 10) - 1); }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, []);

  const newPickerTab = useCallback(() => {
    const id = newId();
    setTabs(ts => [...ts, { id, folder: null, label: 'New Tab', mode: 'picker', running: false, loading: false, termRef: { current: null } }]);
    setActiveId(id);
  }, []);

  const openShellFromActive = useCallback(() => {
    const active = tabsRef.current.find(t => t.id === activeId);
    if (active?.folder) openShellInFolder(active.folder);
    else newPickerTab();
  }, [activeId, openShellInFolder, newPickerTab]);

  const newBlankTab = useCallback(() => {
    const id = newId();
    const tab = { id, folder: null, label: 'Shell', mode: 'terminal', running: true, loading: true, startedAt: Date.now(), termRef: { current: null }, buffer: '', isShell: true, error: null };
    setTabs(ts => [...ts, tab]);
    setActiveId(id);
    electronAPI.createTerminal({ id, folder: null, command: null })
      .then(result => { if (result && result.ok === false) setTabs(ts => ts.map(t => t.id === id ? { ...t, loading: false, running: false, error: result.error || 'spawn-failed' } : t)); })
      .catch(err => setTabs(ts => ts.map(t => t.id === id ? { ...t, loading: false, running: false, error: String(err && err.message || err) } : t)));
  }, []);

  const restartTerminal = useCallback((id) => {
    const tab = tabsRef.current.find(t => t.id === id);
    if (!tab) return;
    setTabs(ts => ts.map(t => t.id === id ? { ...t, running: true, loading: true, error: null, startedAt: Date.now(), buffer: '' } : t));
    electronAPI.terminalRestart({ id, folder: tab.folder, command: tab.isShell ? null : 'opencode', isShell: !!tab.isShell })
      .then(result => { if (result && result.ok === false) setTabs(ts => ts.map(t => t.id === id ? { ...t, loading: false, running: false, error: result.error || 'restart-failed' } : t)); })
      .catch(err => setTabs(ts => ts.map(t => t.id === id ? { ...t, loading: false, running: false, error: String(err && err.message || err) } : t)));
  }, []);

  const duplicateTab = useCallback((id) => {
    const tab = tabsRef.current.find(t => t.id === id);
    if (!tab || !tab.folder) return;
    openInFolder(tab.folder, { runStartupCommand: true });
  }, [openInFolder]);

  const closeTab = useCallback((id) => {
    const tab = tabsRef.current.find(t => t.id === id);
    if (tab?.running && tab.mode === 'terminal') { const ok = confirm('A process is still running in this tab. Close anyway?'); if (!ok) return; }
    if (tab?.mode === 'terminal') electronAPI.terminalKill({ id });
    setTabs(ts => {
      const idx = ts.findIndex(t => t.id === id);
      const next = ts.filter(t => t.id !== id);
      if (activeId === id) { const newActive = next[Math.max(0, idx - 1)] || next[0]; setActiveId(newActive?.id || null); }
      return next;
    });
  }, [activeId]);

  const closeActive = useCallback(() => { if (activeId) closeTab(activeId); }, [activeId, closeTab]);
  const cycleTab = useCallback((dir) => {
    setTabs(ts => { const visible = ts.filter(t => t.mode === 'terminal'); if (!visible.length) return ts; const idx = visible.findIndex(t => t.id === activeId); const ni = (idx + dir + visible.length) % visible.length; setActiveId(visible[ni].id); return ts; });
  }, [activeId]);
  const jumpToTab = useCallback((idx) => { setTabs(ts => { const visible = ts.filter(t => t.mode === 'terminal'); if (idx >= 0 && idx < visible.length) setActiveId(visible[idx].id); return ts; }); }, []);

  useEffect(() => { handlersRef.current = { newPickerTab, closeActive, cycleTab, jumpToTab, openShellFromActive, toggleFileExplorer }; });

  const selectFolder = useCallback(async (folder) => {
    if (!activeId) return;
    setTabs(ts => ts.filter(t => t.id !== activeId));
    await openInFolder(folder, { runStartupCommand: true });
  }, [activeId, openInFolder]);

  const cancelPicker = useCallback(() => {
    setTabs(ts => ts.filter(t => t.id !== activeId));
    const remaining = tabsRef.current.filter(t => t.id !== activeId);
    if (remaining.length) setActiveId(remaining[remaining.length - 1].id);
    else setActiveId(null);
  }, [activeId]);

  const openPinned = useCallback(async (folder) => { await openInFolder(folder, { runStartupCommand: true }); }, [openInFolder]);
  const pinFolder = useCallback(async (folder) => { const updated = await electronAPI.pinFolder(folder); setPinnedFolders(updated); }, []);
  const unpinFolder = useCallback(async (folder) => { const updated = await electronAPI.unpinFolder(folder); setPinnedFolders(updated); }, []);

  const toggleFileExplorer = useCallback(() => {
    const active = tabsRef.current.find(t => t.id === activeId);
    if (!active?.folder) return;
    setFileExplorerOpen(prev => !prev);
  }, [activeId]);

  const handleTermReady = useCallback((id, term) => {
    setTabs(ts => ts.map(t => {
      if (t.id !== id) return t;
      if (t.buffer) { term.write(t.buffer); return { ...t, termRef: { current: term }, buffer: '' }; }
      return { ...t, termRef: { current: term } };
    }));
  }, []);

  const activeTab = tabs.find(t => t.id === activeId);
  const isVeryNarrow = windowWidth < 540;

  // Nav tooltip helpers
  const showTooltip = useCallback((text, e) => {
    if (navExpanded) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setNavTooltip({ text, x: rect.right + 8, y: rect.top + rect.height / 2 });
  }, [navExpanded]);
  const hideTooltip = useCallback(() => setNavTooltip(null), []);

  return (
    <div className="app">
      {/* Left Navbar */}
      <nav className={`navbar ${navExpanded ? 'expanded' : ''}`} onClick={handleNavbarClick}>
        {navExpanded && <div className="nav-overlay" onClick={handleNavCollapse} />}

        <div className="nav-items">
          {/* New Tab */}
          <button className="nav-item" onClick={() => { newPickerTab(); handleNavCollapse(); }}
            onMouseEnter={e => showTooltip('New Tab (⌘T)', e)} onMouseLeave={hideTooltip}>
            <span className="nav-item-icon">+</span>
            <span className="nav-item-label">New Tab</span>
          </button>

          {/* New Terminal (no opencode) */}
          <button className="nav-item" onClick={() => { openNewTerminal(); handleNavCollapse(); }}
            onMouseEnter={e => showTooltip('New Terminal', e)} onMouseLeave={hideTooltip}>
            <span className="nav-item-icon">{'>'}_</span>
            <span className="nav-item-label">New Terminal</span>
          </button>

          {/* Duplicate active tab */}
          <button className="nav-item" onClick={() => { if (activeId) duplicateTab(activeId); handleNavCollapse(); }}
            onMouseEnter={e => showTooltip('Duplicate Tab', e)} onMouseLeave={hideTooltip}
            disabled={!activeTab?.folder}>
            <span className="nav-item-icon">⊞</span>
            <span className="nav-item-label">Duplicate</span>
          </button>

          {/* Shell in same folder */}
          <button className="nav-item" onClick={() => { if (activeTab?.folder) openShellInFolder(activeTab.folder); handleNavCollapse(); }}
            onMouseEnter={e => showTooltip('Shell Here (⌘⇧T)', e)} onMouseLeave={hideTooltip}
            disabled={!activeTab?.folder}>
            <span className="nav-item-icon">⌘</span>
            <span className="nav-item-label">Shell Here</span>
          </button>

          <div className="nav-divider" />

          {/* File Explorer */}
          <button className={`nav-item ${fileExplorerOpen ? 'active' : ''}`}
            onClick={() => { toggleFileExplorer(); handleNavCollapse(); }}
            onMouseEnter={e => showTooltip('File Explorer (⌘E)', e)} onMouseLeave={hideTooltip}
            disabled={!activeTab?.folder}>
            <span className="nav-item-icon">📁</span>
            <span className="nav-item-label">Explorer</span>
          </button>

          {/* DevTools */}
          <button className="nav-item" onClick={() => { if (window.electronAPI?.toggleDevTools) window.electronAPI.toggleDevTools(); handleNavCollapse(); }}
            onMouseEnter={e => showTooltip('DevTools (⌘⇧I)', e)} onMouseLeave={hideTooltip}>
            <span className="nav-item-icon">{'</>'}</span>
            <span className="nav-item-label">DevTools</span>
          </button>
        </div>

        {/* Mangomind logo at bottom */}
        <div className="nav-bottom">
          <button className="nav-logo-link" onClick={(e) => { e.stopPropagation(); window.electronAPI?.openExternal('https://app.mangomindbd.com/settings/usage'); }}
            onMouseEnter={e => showTooltip('Mangomind', e)} onMouseLeave={hideTooltip}
            title="Mangomind">
            <svg className="nav-logo-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <path d="M8 12 L12 8 L16 12 L12 16 Z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </button>
        </div>
      </nav>

      {/* Tooltip */}
      {navTooltip && !navExpanded && (
        <div className="nav-tooltip" style={{ left: navTooltip.x, top: navTooltip.y, transform: 'translateY(-50%)' }}>
          {navTooltip.text}
        </div>
      )}

      {/* Main content area */}
      <div className="app-main">
        {/* Title bar + Tab strip */}
        <div className="titlebar">
          <div className="window-traffic" />
          <div className="tab-strip">
            {tabs.map(t => (
              <div key={t.id} className={`tab ${t.id === activeId ? 'active' : ''} ${t.isShell ? 'is-shell' : ''}`}
                onClick={() => setActiveId(t.id)}
                title={t.folder ? `${t.folder}${t.isShell ? '  (shell)' : ''}` : 'New tab'}>
                {t.folder && pinnedFolders.includes(t.folder) && !isVeryNarrow && <span className="tab-pin" title="Pinned">★</span>}
                {t.mode === 'terminal' && !isVeryNarrow && <span className={`tab-status ${t.loading ? 'loading' : ''}`} />}
                <span className="tab-label">{t.label}</span>
                <button className="tab-close" onClick={e => { e.stopPropagation(); closeTab(t.id); }} title="Close" aria-label="Close tab">×</button>
              </div>
            ))}
            <button className="new-tab-btn" onClick={newPickerTab} title="New tab (Ctrl/Cmd+T)">+</button>
          </div>
          <div className="window-controls">
            <button className="window-btn" onClick={() => electronAPI.minimize()} title="Minimize">–</button>
            <button className="window-btn" onClick={() => electronAPI.maximize()} title="Maximize">▢</button>
            <button className="window-btn close" onClick={() => electronAPI.close()} title="Close">×</button>
          </div>
        </div>

        {/* Tab content */}
        <div className="tab-content">
          {tabs.length === 0 ? (
            <EmptyState onNew={newBlankTab} onPick={newPickerTab} hasPinned={pinnedFolders.length > 0} pinnedFolders={pinnedFolders} onOpenPinned={openPinned} />
          ) : (
            tabs.map(t => (
              <div key={t.id} style={{ position: 'absolute', inset: 0, display: t.id === activeId ? 'block' : 'none' }}>
                {t.mode === 'picker' ? (
                  <FolderPicker recentFolders={recentFolders} pinnedFolders={pinnedFolders} onSelect={selectFolder} onClose={cancelPicker} onPin={pinFolder} onUnpin={unpinFolder} />
                ) : (
                  <>
                    {t.error && <ErrorOverlay folder={t.folder} error={t.error} onRestart={() => {
                      openInFolder(t.folder, { runStartupCommand: true });
                      setTimeout(() => { electronAPI.terminalKill({ id: t.id }); setTabs(ts => ts.filter(t2 => t2.id !== t.id)); }, 500);
                    }} />}
                    {!t.error && t.loading && <LoadingOverlay folder={t.folder} startedAt={t.startedAt || Date.now()} installing={t.installing} />}
                    <TerminalView tab={t} isActive={t.id === activeId} onReady={(term) => handleTermReady(t.id, term)} />
                  </>
                )}
              </div>
            ))
          )}

          {tabs.length === 0 && pinnedFolders.length > 0 && (
            <div className="pinned-bar">
              {pinnedFolders.slice(0, 4).map(p => (
                <button key={p} className="pinned-chip" onClick={() => openPinned(p)} title={p}>
                  <span className="star">★</span>{basename(p)}
                </button>
              ))}
            </div>
          )}

          {fileExplorerOpen && (() => {
            const active = tabsRef.current.find(t => t.id === activeId);
            const folder = active?.folder;
            if (!folder) return null;
            return <FileExplorer folder={folder} onClose={() => setFileExplorerOpen(false)} />;
          })()}
        </div>
      </div>
    </div>
  );
}
