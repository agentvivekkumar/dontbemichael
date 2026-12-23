import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { CompanyAddress } from '@shared/companyProfile';
import { MIN_ADDRESS_QUERY, completeSuggestions, lookupStep, sameStreet, type AddressSuggestion, type CompletedSuggestion, type LookupAnswer, type LookupLine } from '@shared/photon';

/**
 * The company's street, with address suggestions as it is typed
 * (src/shared/photon.ts: OpenStreetMap through Photon, free, no key). Picking
 * one fills the street, city, region, postal code and country; every field
 * stays editable. A number and a suite already typed are kept, and a picked
 * street with no number asks for it (docs/designs/street-number.md).
 *
 * A line under the field says what the lookup is doing
 * (docs/designs/address-lookup-feedback.md): "Looking up addresses…" while it
 * waits, then nothing (answers in the list), no match, or not available. The
 * line keeps its height so the fields below never move, and screen readers
 * hear it change.
 *
 * An ARIA combobox: arrow keys move through the list, Enter picks, Esc closes.
 */
/** Ask this long after typing stops. */
const PAUSE_MS = 350;
/** Say "Looking up" only when an answer has not come this soon, so a
 *  remembered answer never flashes it. */
const SHOW_LOOKING_MS = 150;
/** Main spaces asks 300 ms apart; a busy answer is asked again after this. */
const BUSY_RETRY_MS = 320;
export function StreetField({ value, onType, onPick, placeholder, invalid, className, style }: {
  value: string;
  onType: (v: string) => void;
  onPick: (address: CompanyAddress) => void;
  placeholder?: string;
  invalid?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const { t, i18n } = useTranslation();
  const listId = useId();
  const lineId = useId();
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<{ asked: string; list: AddressSuggestion[] }>({ asked: '', list: [] });
  // Completed from the text as it is now, so the list shows what a pick saves.
  // Another street typed over the list closes it at once.
  const options = sameStreet(found.asked, value) ? completeSuggestions(found.list, value) : [];
  const shown = open && options.length > 0;
  /** The street last picked here, while it is still in the field. */
  const [picked, setPicked] = useState<{ street: string; needsNumber: boolean }>();
  const [active, setActive] = useState(-1);
  const [lookup, setLookup] = useState<LookupLine>('idle');
  const focused = useRef(false);
  const latest = useRef(value);
  latest.current = value;

  // Ask a moment after typing stops, and only while the field is in use; an
  // answer for text that has changed since is dropped. Typing clears a no
  // match or not available line at once; a lookup still running keeps its
  // line until the next ask takes over.
  useEffect(() => {
    const q = value.trim();
    setLookup((l) => (l === 'looking' ? l : 'idle'));
    if (!focused.current || q.length < MIN_ADDRESS_QUERY) { setFound({ asked: q, list: [] }); setLookup('idle'); return; }
    // Just picked: it needs no lookup, and the list stays closed.
    if (picked?.street === value) { setOpen(false); setLookup('idle'); return; }
    let done = false;
    let answered = false;
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    const current = (): boolean => !done && latest.current.trim() === q && focused.current;
    const ask = (retried: boolean): void => {
      const asked: Promise<LookupAnswer | undefined> = window.cth.suggestAddress?.(q, i18n.language) ?? Promise.resolve(undefined);
      void asked
        .catch(() => undefined)
        .then((res) => {
          if (!current()) return;
          const step = lookupStep(res, retried);
          setLookup(step.line);
          // Busy (too soon after the last ask): still looking, ask once more.
          if (step.askAgain) { timers.push(setTimeout(() => ask(true), BUSY_RETRY_MS)); return; }
          answered = true;
          if (step.suggestions) {
            setFound({ asked: q, list: step.suggestions });
            setActive(-1);
            setOpen(step.suggestions.length > 0);
          }
        });
    };
    timers.push(setTimeout(() => {
      timers.push(setTimeout(() => { if (current() && !answered) setLookup('looking'); }, SHOW_LOOKING_MS));
      ask(false);
    }, PAUSE_MS));
    return () => { done = true; timers.forEach(clearTimeout); };
  }, [value, i18n.language]);

  const pick = (s: CompletedSuggestion): void => {
    onPick(s.address);
    setPicked({ street: s.address.street ?? '', needsNumber: s.needsNumber });
    setOpen(false);
    setFound({ asked: '', list: [] });
    setLookup('idle');
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (!shown) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (a + 1) % options.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a <= 0 ? options.length - 1 : a - 1)); }
    else if (e.key === 'Enter' && options[active]) { e.preventDefault(); pick(options[active]); }
    else if (e.key === 'Escape') { e.preventDefault(); setOpen(false); }
  };

  return (
    // A column, so the field fills the width as the plain input did.
    <div style={{ position: 'relative', display: 'flex', flexDirection: 'column' }}>
      <input
        value={value}
        onChange={(e) => onType(e.target.value)}
        onFocus={() => { focused.current = true; }}
        onBlur={() => { focused.current = false; setLookup('idle'); setTimeout(() => setOpen(false), 120); }}
        onKeyDown={onKey}
        placeholder={placeholder}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={listId}
        aria-activedescendant={shown && active >= 0 ? `${listId}-${active}` : undefined}
        aria-describedby={lineId}
        aria-busy={lookup === 'looking'}
        aria-required
        aria-invalid={invalid}
        autoComplete="off"
        className={className}
        style={style}
      />
      {/* The lookup line: its height is kept when empty, so nothing below moves,
          and the list opens under it. */}
      <div id={lineId} role="status" aria-live="polite" style={lineStyle}>
        {lookup === 'looking' && (
          <>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" aria-hidden="true" className="cth-busy-spin" style={{ flex: 'none' }}><path d="M21 12a9 9 0 1 1-6.2-8.6" /></svg>
            {t('companyProfile.lookingUp')}
          </>
        )}
        {lookup === 'none' && t('companyProfile.noMatch')}
        {lookup === 'down' && t('companyProfile.lookupDown')}
        {/* Stays after the field is left: a pick is often followed by a look at City. */}
        {lookup === 'idle' && picked?.needsNumber && picked.street === value && t('companyProfile.addNumber')}
      </div>
      {shown && (
        <div style={listBox}>
          <ul id={listId} role="listbox" aria-label={t('companyProfile.suggestions')} style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {options.map((s, i) => (
              <li
                key={s.label}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                // Picked on mouse down, before the field's blur closes the list.
                onMouseDown={(e) => { e.preventDefault(); pick(s); }}
                onMouseEnter={() => setActive(i)}
                style={{ ...optionStyle, background: i === active ? 'var(--cth-neutral-soft)' : 'transparent' }}
              >
                {s.label}
              </li>
            ))}
          </ul>
          {/* OpenStreetMap's data is under the ODbL: say where suggestions come from. */}
          <div style={{ padding: '4px 10px 2px', fontSize: 11, color: 'var(--cth-ink-3)' }}>{t('companyProfile.fromOsm')}</div>
        </div>
      )}
    </div>
  );
}

const lineStyle: CSSProperties = {
  minHeight: 16, marginTop: 4, display: 'flex', alignItems: 'center', gap: 6,
  fontSize: 11, lineHeight: '15px', color: 'var(--cth-ink-3)'
};
const listBox: CSSProperties = {
  position: 'absolute', top: 'calc(100% + 4px)', insetInlineStart: 0, insetInlineEnd: 0, zIndex: 50, padding: 4,
  background: 'var(--cth-card)', borderRadius: 'var(--cth-r-md)', boxShadow: 'inset 0 0 0 1px var(--cth-line), var(--cth-shadow-lg)'
};
const optionStyle: CSSProperties = {
  padding: '7px 10px', borderRadius: 'var(--cth-r-sm)', cursor: 'pointer', fontSize: 13, lineHeight: '18px', color: 'var(--cth-ink)'
};
