/**
 * The app on an employee's computer (docs/designs/office-for-several-people.md,
 * step 8): the same app, opened as a window into an office that runs on
 * another computer. No agents, no Claude account and none of the office's
 * files are here; only which office it is and this computer's key, locked to
 * this computer.
 */
import { BrowserWindow, app, dialog, ipcMain, powerMonitor, safeStorage, shell } from 'electron';
import type { WebContents } from 'electron';
import { randomBytes } from 'node:crypto';
import { readFileSync, rmSync } from 'node:fs';
import { hostname } from 'node:os';
import { extname, join } from 'node:path';
import { frameNavigationAllowed } from '../shared/emailFrame';
import { ASK_BYTES_MAX, type StaffAnswer } from '../shared/officeDoor';
import { writeFileAtomic } from './atomicFile';
import { saveFromElsewhere, wouldRun } from './fromElsewhere';
import { restartApp } from './restart';
import { StaffLink, type StaffOffice } from './staffLink';

interface Saved extends StaffOffice { key?: string }
const path = (): string => join(app.getPath('userData'), 'staff-office.json');
function read(): Saved | null {
  try {
    const v = JSON.parse(readFileSync(path(), 'utf8')) as Saved;
    return /^[0-9a-f]{64}$/.test(v.office) && Array.isArray(v.addrs) ? v : null;
  } catch { return null; }
}
/** This computer belongs to an office on another one, or waits to be let in. */
export const isStaffComputer = (): boolean => !!read();

/** What the page may ask of the office; anything else stops here, and the
 *  office checks every one of them again. */
const ASKS: readonly string[] = ['ask', 'askOwner', 'decide', 'answer', 'files', 'file', 'find', 'agent', 'messages', 'pulse', 'kpis', 'kpiHide', 'kpiUpdate', 'passedOn'];
const GETS: readonly string[] = ['download', 'attachment', 'passedOnFile'];

let win: BrowserWindow | null = null;
let wired = false;
/** Their window, for what the updater has to say. */
export const staffContents = (): WebContents | null => (win && !win.isDestroyed() ? win.webContents : null);

export function openStaffApp(o: { title: string; preload: string; page: { url?: string; file: string }; relay: string | null }): void {
  if (win && !win.isDestroyed()) { win.show(); win.focus(); return; }
  const send = (channel: string, v: unknown): void => { if (win && !win.isDestroyed()) win.webContents.send(channel, v); };
  const w = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1024, minHeight: 640, title: o.title, backgroundColor: '#F7F7FB', titleBarStyle: 'hiddenInset', show: false,
    webPreferences: { preload: o.preload, sandbox: true, contextIsolation: true, nodeIntegration: false }
  });
  win = w;
  w.once('ready-to-show', () => w.show());
  w.on('closed', () => { if (win === w) win = null; });
  // What agents and others wrote is shown here: nothing in it opens a window,
  // leaves the page or gets a permission. Web links go to the browser.
  w.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//i.test(url)) void shell.openExternal(url); return { action: 'deny' }; });
  w.webContents.on('will-navigate', (e, url) => { if (url.split('#')[0] !== w.webContents.getURL().split('#')[0]) { e.preventDefault(); if (/^https?:\/\//i.test(url)) void shell.openExternal(url); } });
  // An HTML file shows in a frame of its own (FileTabView), as in the office.
  w.webContents.on('will-frame-navigate', (e) => { if (!frameNavigationAllowed(e.url, e.isMainFrame)) e.preventDefault(); });
  w.webContents.session.setPermissionRequestHandler((_wc, p, done) => done(p === 'clipboard-sanitized-write'));
  if (!wired) {
    wired = true;
    const link = new StaffLink({
      load: read,
      save: (next) => {
        try {
          if (!next) { rmSync(path(), { force: true }); return true; }
          writeFileAtomic(path(), JSON.stringify({ ...next, key: read()?.key ?? sealed ?? undefined }), 0o600);
          return true;
        } catch (e) { console.error('[staff] save', e); return false; }
      },
      // Never the calls that wait: macOS may ask for the keychain password
      // here, and the app would stand still with no window until it is given.
      key: async (fresh) => {
        try {
          if (!await safeStorage.isAsyncEncryptionAvailable()) return null;
          if (fresh) { const k = randomBytes(32); const kept = (await safeStorage.encryptStringAsync(k.toString('hex'))).toString('base64'); rmSync(path(), { force: true }); sealed = kept; return k; }
          const kept = read()?.key ?? sealed;
          return kept ? Buffer.from((await safeStorage.decryptStringAsync(Buffer.from(kept, 'base64'))).result, 'hex') : null;
        } catch (e) { console.error('[staff] key', e); return null; }
      },
      relay: o.relay,
      computer: hostname().replace(/\.local$/, ''),
      state: (s) => send('staff:state', s),
      parts: (p) => send('staff:parts', p)
    });
    const mine = (evt: Electron.IpcMainInvokeEvent): boolean => !!win && !win.isDestroyed() && evt.sender === win.webContents && evt.senderFrame === win.webContents.mainFrame;
    ipcMain.handle('staff:now', (evt) => (mine(evt) ? link.now() : null));
    ipcMain.handle('staff:join', (evt, text: unknown) => (mine(evt) && typeof text === 'string' ? link.join(text.slice(0, 2000)) : 'code'));
    ipcMain.handle('staff:again', (evt) => { if (mine(evt)) link.again(); });
    ipcMain.handle('staff:leave', async (evt) => { if (mine(evt)) await link.leave(); });
    // Joining was not what they came for: back to setting up an office here.
    ipcMain.handle('staff:own', async (evt) => { if (!mine(evt) || read()?.joined) return; await link.leave(); restartApp(app); });
    ipcMain.handle('staff:ask', async (evt, act: unknown, args: unknown, bytes: unknown): Promise<StaffAnswer> => {
      if (!mine(evt) || typeof act !== 'string' || !ASKS.includes(act)) return { ok: false, why: 'no' };
      const files = act === 'ask' && bytes instanceof Uint8Array && bytes.length ? Buffer.from(bytes) : undefined;
      if (files && files.length > ASK_BYTES_MAX) return { ok: false, why: 'big' };
      try { return (await link.ask(act, args && typeof args === 'object' ? args as Record<string, unknown> : {}, files)).head as unknown as StaffAnswer; } catch { return { ok: false, why: 'away' }; }
    });
    ipcMain.handle('staff:get', async (evt, act: unknown, args: unknown): Promise<StaffAnswer> => {
      if (!mine(evt) || typeof act !== 'string' || !GETS.includes(act) || !win) return { ok: false, why: 'no' };
      try {
        const r = await link.ask(act, args && typeof args === 'object' ? args as Record<string, unknown> : {});
        if (r.head.ok !== true || !r.bytes) return { ok: false, why: String(r.head.why ?? 'no') };
        const name = String(r.head.name ?? 'file').replace(/[\\/:*?"<>|\p{C}]/gu, ' ').trim().slice(0, 180) || 'file';
        if (wouldRun(name)) return { ok: false, why: 'runs' };
        const ext = extname(name).slice(1);
        const to = await dialog.showSaveDialog(win, { defaultPath: join(app.getPath('downloads'), name), ...(ext ? { filters: [{ name: ext.toUpperCase(), extensions: [ext] }] } : {}) });
        if (to.canceled || !to.filePath) return { ok: false, why: 'cancelled' };
        if (wouldRun(to.filePath)) return { ok: false, why: 'runs' };
        await saveFromElsewhere(to.filePath, r.bytes, app.getName());
        shell.showItemInFolder(to.filePath);
        return { ok: true };
      } catch { return { ok: false, why: 'away' }; }
    });
    powerMonitor.on('resume', () => link.again());
    app.on('will-quit', () => { void link.stop(); });
    link.start();
  }
  if (o.page.url) void w.loadURL(o.page.url); else void w.loadFile(o.page.file);
}
/** A key made for an office that is not saved yet. */
let sealed: string | null = null;
