/** The employee's window (main/staffApp.ts): these few calls and nothing else. */
import { contextBridge, ipcRenderer } from 'electron';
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
  onState: on<StaffState>('staff:state'),
  onParts: on<Partial<OfficeView>>('staff:parts')
};
contextBridge.exposeInMainWorld('staff', api);
export type StaffApi = typeof api;
