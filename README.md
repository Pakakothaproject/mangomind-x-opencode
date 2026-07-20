# Mangomind x Opencode

A beautiful, minimal terminal for AI-powered development. Built on top of [opencode](https://opencode.ai) with Electron, React, and xterm.js.

![Mangomind x Opencode](https://img.shields.io/badge/Mangomind-x--Opencode-v1.3.0-d97757?style=for-the-badge&labelColor=2e2b28)
![License](https://img.shields.io/badge/License-MIT-green?style=for-the-badge&labelColor=2e2b28)
![Platform](https://img.shields.io/badge/Platform-Windows%20x64-blue?style=for-the-badge&labelColor=2e2b28)

---

## What is this?

Mangomind x Opencode is a standalone desktop terminal that wraps [opencode](https://opencode.ai) — an AI-powered coding agent that runs directly in your terminal. It gives you a clean, warm, mid-dark interface with a thin expandable navbar, file explorer, and multiple terminal tabs.

**Created by users who just use opencode in terminal.**

---

## Features

- **Mid-dark warm theme** — comfortable on the eyes, designed for long sessions
- **Thin expandable navbar** — click empty space to expand, auto-collapses after 2 seconds
- **Multiple tabs** — run opencode in different project folders simultaneously
- **Shell tabs** — open a plain shell without opencode
- **File explorer** — browse and preview files directly from the navbar
- **Session restore** — your tabs are saved and restored on launch
- **Pinned folders** — quick access to your most-used projects
- **Native Windows experience** — custom title bar, taskbar icon, no install required

---

## Download

**[Download Mangomind-Opencode-v1.3.0-win32-x64.zip](https://github.com/Pakakothaproject/mangomind-x-opencode/releases/download/v1.3.0/Mangomind-Opencode-v1.3.0-win32-x64.zip)** (119 MB)

No install required. Unzip and run `Mangomind-Opencode.exe`.

---

## Getting Started

1. Download the zip from [Releases](https://github.com/Pakakothaproject/mangomind-x-opencode/releases)
2. Extract anywhere on your system
3. Run `Mangomind-Opencode.exe`
4. Click **New Tab** or **Open project** to get started
5. opencode will auto-install if not already present

### Prerequisites

- [Node.js](https://nodejs.org/) must be installed and available in PATH
- opencode will be installed automatically on first run if needed

---

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Ctrl/Cmd + T` | New tab (folder picker) |
| `Ctrl/Cmd + Shift + T` | Shell in current folder |
| `Ctrl/Cmd + W` | Close tab |
| `Ctrl/Cmd + E` | Toggle file explorer |
| `Ctrl/Cmd + 1-9` | Jump to tab |
| `Ctrl/Cmd + Tab` | Cycle tabs |
| `Ctrl/Cmd + V` | Paste into terminal |
| `Ctrl/Cmd + Shift + I` | Toggle DevTools |
| `Escape` | Close overlays |

---

## Tech Stack

- [Electron](https://www.electronjs.org/) 28
- [React](https://react.dev/) 18
- [Vite](https://vitejs.dev/) 5
- [xterm.js](https://xtermjs.org/) 5
- [node-pty](https://github.com/nicm/node-pty)

---

## Development

```bash
# Install dependencies
npm install

# Start dev mode (Vite + Electron)
npm run dev

# Build for production
npm run build

# Package for distribution
npm run package
```

---

## Credits

**Created by [Mangomind](https://www.mangomindbd.com/)**

Built with love by users who just use opencode in terminal.

- [Mangomind](https://www.mangomindbd.com/) — AI platform & development tools
- [opencode](https://opencode.ai) — The AI coding agent that powers this terminal
- [xterm.js](https://xtermjs.org/) — Terminal emulator for the web
- [Electron](https://www.electronjs.org/) — Desktop app framework

---

## License

MIT License. See [LICENSE](LICENSE) for details.

---

<p align="center">
  <a href="https://www.mangomindbd.com/">www.mangomindbd.com</a>
</p>
