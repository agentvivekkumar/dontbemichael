import { createContext, useContext, useEffect, useRef, useState } from 'react';

/** Words typed in an entry's form and not saved: whatever would replace the
 *  form calls leave(), which keeps it and says so (ship review 0.7.3). */
export function useUnsaved() {
  const dirty = useRef(false);
  const [held, setHeld] = useState(false);
  const leave = (go: () => void): void => { if (dirty.current) setHeld(true); else go(); };
  return { dirty, held, setHeld, leave };
}
export const Unsaved = createContext<ReturnType<typeof useUnsaved> | null>(null);

/** Tells the screen around a form that it holds unsaved words; true once it
 *  should ask for them to be saved or cancelled. */
export function useKeep(changed: boolean): boolean {
  const kept = useContext(Unsaved);
  useEffect(() => {
    if (!kept || !changed) return;
    kept.dirty.current = true;
    return () => { kept.dirty.current = false; kept.setHeld(false); };
  }, [changed]);
  return !!kept?.held;
}
