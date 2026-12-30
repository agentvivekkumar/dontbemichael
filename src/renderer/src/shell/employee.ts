import { useSyncExternalStore } from 'react';
import type { OfficeView, StaffState } from '@shared/officeDoor';

/**
 * The same screens serve the owner and the people who work in the office
 * (docs/designs/office-for-several-people.md, step 12). On an employee's
 * computer the office runs elsewhere: `EMPLOYEE` hides what belongs to the whole
 * office. That is only how it looks. What someone may see and do is decided on
 * the office computer (main/doorDesk.ts).
 */
export const EMPLOYEE = typeof window !== 'undefined' && 'staff' in window;

export interface EmployeeOffice {
  view: OfficeView | null;
  state: StaffState | null;
  /** Whose files are open. */
  agent: string | null;
}
let office: EmployeeOffice = { view: null, state: null, agent: null };
const listeners = new Set<() => void>();
export const employeeOffice = (): EmployeeOffice => office;
export function setEmployeeOffice(next: Partial<EmployeeOffice>): void { office = { ...office, ...next }; listeners.forEach((l) => l()); }
const subscribe = (l: () => void): (() => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useEmployeeOffice = (): EmployeeOffice => useSyncExternalStore(subscribe, employeeOffice);
/** Their office can't be reached, so nothing can be sent or decided. Never on the owner's own computer. */
export const useOfficeAway = (): boolean => { const o = useEmployeeOffice(); return EMPLOYEE && o.state?.status !== 'in'; };

/** Why the office said no, by the card it was about: the text's key, or its own words. */
const refusals = new Map<string, { key?: string; words?: string }>();
const KNOWN = new Set(['away', 'gone', 'money', 'unread', 'long', 'runs', 'busy']);
export function refused(id: string, why?: string, words?: string): void {
  refusals.set(id, words ? { words } : { key: `staff.needFailed.${why && KNOWN.has(why) ? why : 'failed'}` });
}
/** What a card says when something didn't go through: the office's reason for an employee, `plain` for the owner. */
export const refusalWords = (id: string, plain: string, t: (key: string) => string): string => {
  const r = refusals.get(id);
  return r ? r.words ?? t(r.key!) : plain;
};

/** The window follows the computer's light or dark until they choose here. */
const THEME = 'dbm.staff.theme';
export const themeKept = (): boolean => { try { return window.localStorage.getItem(THEME) === '1'; } catch { return false; } };
export const keepTheme = (): void => { try { window.localStorage.setItem(THEME, '1'); } catch { /* until it closes */ } };

/** Files chosen on an employee's computer stay in the page, under a name of
 *  their own where the office's own box keeps a path. */
const files = new Map<string, File>();
let nth = 0;
export function holdFile(file: File): { path: string; name: string } {
  const path = `chosen:${++nth}`;
  files.set(path, file);
  return { path, name: file.name };
}
export const heldFile = (path: string): File | undefined => files.get(path);
export const dropFiles = (paths: string[]): void => paths.forEach((p) => files.delete(p));
