import React, { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PartLines } from '../../src/renderer/src/components/AskAnswerFields';
import { CareQuestion } from '../../src/renderer/src/components/CareQuestion';
import type { AskPart, PartAnswer } from '../../src/shared/askMeRouting';
import type { CareGroup } from '../../src/shared/privacyRule';
import '../../src/renderer/src/i18n';
import '../../src/renderer/src/design/tokens.css';
import '../../src/renderer/src/design/global.css';

// A card's questions at the column's usual and narrow widths, and the setup
// question that shares the chip. Every name is made up.
const quiet = () => { const r = Promise.resolve(null); return Object.assign(() => {}, { then: r.then.bind(r), catch: r.catch.bind(r) }); };
const none = (): null => null;
const base: Record<string, unknown> = { rosterReadSync: none, harnessHomeSync: none, askFileNames: () => Promise.resolve({}) };
(window as unknown as { cth: unknown }).cth = new Proxy(base, { get: (t, k: string) => (k in t ? t[k] : () => quiet()) });

const parts: AskPart[] = [
  { q: 'What should we do about the late order?', options: [
    { label: 'Hold the next delivery while Kelly checks the count with the baker and writes to the customer for you', recommended: true },
    { label: 'Send it today' }] },
  { q: 'Which list is right?', options: [{ label: 'Yes', recommended: true }, { label: 'delivery_list_with_a_very_long_name_and_no_space_in_it_anywhere_at_all_2026.pdf' }] }
];
function Card({ id, width }: { id: string; width: number }) {
  const [answers, setAnswers] = useState<(PartAnswer | undefined)[]>([]);
  const [care, setCare] = useState<CareGroup[] | undefined>();
  return (
    <div id={id} style={{ width, boxSizing: 'border-box', padding: 14, background: 'var(--cth-card)', borderRadius: 14 }}>
      <PartLines parts={parts} answers={answers} onChange={setAnswers} onSend={() => {}} who={{}} />
      <CareQuestion value={care} onChange={setCare} />
    </div>
  );
}
(window as unknown as { chips: unknown }).chips = {
  pick: () => document.querySelectorAll<HTMLElement>('.cth-askme-chip').forEach((b) => { if (b.textContent?.startsWith('Hold')) b.click(); }),
  read: () => [...document.querySelectorAll<HTMLElement>('#usual .cth-askme-chip, #narrow .cth-askme-chip')].map((b) => {
    const range = document.createRange();
    range.selectNodeContents(b);
    const text = range.getBoundingClientRect(), box = b.getBoundingClientRect(), row = b.parentElement!.getBoundingClientRect();
    return {
      card: b.closest('[id]')!.id, text: b.textContent, height: Math.round(box.height), on: b.getAttribute('aria-pressed') === 'true',
      spills: text.top < box.top || text.bottom > box.bottom || text.left < box.left || text.right > box.right,
      wide: box.right > row.right + 0.5 || row.right > b.closest('[id]')!.getBoundingClientRect().right
    };
  })
};
createRoot(document.getElementById('root')!).render(
  <StrictMode><div style={{ display: 'flex', gap: 24, padding: 20, alignItems: 'flex-start' }}><Card id="usual" width={412} /><Card id="narrow" width={280} /></div></StrictMode>
);
