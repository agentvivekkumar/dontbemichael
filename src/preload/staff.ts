/** The employee's window (main/staffApp.ts): these few calls and nothing else. */
import { contextBridge, ipcRenderer } from 'electron';
import type { UpdatePlan } from '../shared/updateOnClose';
import type { UpdateStatus } from '../shared/updateState';
import type { JoinProblem, OfficeView, StaffAnswer, StaffState } from '../shared/officeDoor';

const on = <T>(channel: string) => (cb: (v: T) => void): (() => void) => {
  const l = (_e: unknown, v: T): void => cb(v);
  ipcRenderer.on(channel, l);
  return () => { ipcRenderer.removeListener(channel, l); };
};
const api = {
  now: (): Promise<{ state: StaffState; view: Partial<OfficeView> } | null> => ipcRenderer.invoke('staff:now'),
  join: (text: string): Promise<JoinProblem | null> => ipcRenderer.invoke('staff:join', text),
  again: (): Promise<void> => ipcRenderer.invoke('staff:again'),
  leave: (): Promise<void> => ipcRenderer.invoke('staff:leave'),
  own: (): Promise<void> => ipcRenderer.invoke('staff:own'),
  /** Report a problem (main/reportProblem.ts), from this computer: nothing of it goes through the office. */
  report: (): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('app:reportProblem'),
  /** `bytes`: the files sent with a message, one after the other. */
  ask: (act: string, args: Record<string, unknown>, bytes?: Uint8Array): Promise<StaffAnswer> => ipcRenderer.invoke('staff:ask', act, args, bytes),
  get: (act: 'download' | 'attachment' | 'passedOnFile', args: Record<string, unknown>): Promise<StaffAnswer> => ipcRenderer.invoke('staff:get', act, args),
  /** This computer's own app updates, the same as in the office (main/updater.ts).
   *  Spelled out here: this window is sandboxed, so its preload stays one file. */
  updates: {
    onUpdateStatus: on<UpdateStatus>('update:status'),
    updateCurrent: (): Promise<UpdateStatus> => ipcRenderer.invoke('update:current'),
    updateCheckNow: (): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('update:checkNow'),
    updateDownload: (): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('update:download'),
    updateRestartAndInstall: (): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('update:restartAndInstall'),
    updateOpenRelease: (url?: string): Promise<{ ok: boolean }> => ipcRenderer.invoke('update:openRelease', url),
    updateReleaseNotes: (): Promise<{ version: string; notes?: string; url: string }> => ipcRenderer.invoke('update:releaseNotes'),
    updatePlan: (): Promise<UpdatePlan> => ipcRenderer.invoke('update:plan'),
    onUpdatePlan: on<UpdatePlan>('update:plan'),
    updateLater: (): Promise<UpdatePlan> => ipcRenderer.invoke('update:later'),
    updateNewsSeen: (): Promise<UpdatePlan> => ipcRenderer.invoke('update:newsSeen'),
    updateSetOnClose: (v: boolean): Promise<UpdatePlan> => ipcRenderer.invoke('update:setOnClose', v),
    onUpdateInstalling: on<{ version: string; reopen: boolean }>('update:installing'),
    updateSkipInstall: (): Promise<void> => ipcRenderer.invoke('update:skipInstall')
  },
  onState: on<StaffState>('staff:state'),
  onParts: on<Partial<OfficeView>>('staff:parts')
};
contextBridge.exposeInMainWorld('staff', api);
export type StaffApi = typeof api;
