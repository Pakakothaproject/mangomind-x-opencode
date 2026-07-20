const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const packager = require('electron-packager');

const ROOT = path.resolve(__dirname, '..');

async function build() {
  console.log('[package] Building Vite renderer...');
  execSync('npx vite build', { cwd: ROOT, stdio: 'inherit' });

  console.log('[package] Packaging Electron app...');
  const appPaths = await packager({
    dir: ROOT,
    name: 'Mangomind-Opencode',
    platform: 'win32',
    arch: 'x64',
    electronVersion: '28.3.3',
    icon: path.join(ROOT, 'build', 'icon'),
    out: path.join(ROOT, 'release-v3'),
    overwrite: true,
    asar: true,
    prune: true,
    ignore: [
      /\/\.git/,
      /\/scripts/,
      /\/node_modules\/\.pnpm/,
      /\/release/,
      /\.map$/,
      /595255432_/,
    ],
  });

  const appDir = appPaths[0];
  console.log(`[package] App built at: ${appDir}`);

  // Create a simple launcher batch file
  const launcher = `@echo off
start "" "%~dp0Mangomind-Opencode.exe"
`;
  fs.writeFileSync(path.join(appDir, 'launch.bat'), launcher);
  fs.writeFileSync(path.join(appDir, 'LAUNCH.bat'), launcher);

  // Create portable ZIP
  const zipName = `Mangomind-Opencode-v1.3.0-win32-x64.zip`;
  console.log(`[package] Creating zip: ${zipName} ...`);

  // Use PowerShell to zip
  const psCmd = `Compress-Archive -Path '${appDir}\\*' -DestinationPath '${path.join(ROOT, 'release-v3', zipName)}' -Force`;
  execSync(`powershell -Command "${psCmd}"`, { cwd: ROOT, stdio: 'inherit' });

  console.log(`[package] Done! Release files:`);
  console.log(`  1. ${appDir}   (run Mangomind-Opencode.exe)`);
  console.log(`  2. ${path.join(ROOT, 'release-v3', zipName)}   (portable zip)`);
}

build().catch(err => {
  console.error('[package] Failed:', err);
  process.exit(1);
});