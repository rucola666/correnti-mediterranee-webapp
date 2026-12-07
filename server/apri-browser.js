// Apre la webapp nel browser, preferendo Chrome o Edge (A3: ottimizzata per Chromium).
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

const prova = (cmd, args) => new Promise((ok) => {
  try {
    const p = spawn(cmd, args, { stdio: 'ignore', detached: true, windowsHide: true });
    p.once('error', () => ok(false));
    p.once('exit', (code) => ok(code === 0));
    p.unref();
  } catch { ok(false); }
});

export async function apriBrowser(url) {
  if (process.platform === 'darwin') {
    for (const app of ['Google Chrome', 'Microsoft Edge', 'Brave Browser', 'Arc']) {
      if (await prova('open', ['-a', app, url])) return;
    }
    await prova('open', [url]);
  } else if (process.platform === 'win32') {
    const e = process.env;
    const candidati = [
      [e.ProgramFiles, 'Google/Chrome/Application/chrome.exe'],
      [e['ProgramFiles(x86)'], 'Google/Chrome/Application/chrome.exe'],
      [e.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'],
      [e['ProgramFiles(x86)'], 'Microsoft/Edge/Application/msedge.exe'],
      [e.ProgramFiles, 'Microsoft/Edge/Application/msedge.exe'],
    ].filter(([b]) => b).map(([b, f]) => path.join(b, f));
    for (const exe of candidati) {
      if (existsSync(exe)) { spawn(exe, [url], { stdio: 'ignore', detached: true }).unref(); return; }
    }
    await prova('cmd', ['/c', 'start', '""', url]);
  } else {
    for (const app of ['google-chrome', 'chromium', 'chromium-browser', 'microsoft-edge']) {
      if (await prova(app, [url])) return;
    }
    await prova('xdg-open', [url]);
  }
}
