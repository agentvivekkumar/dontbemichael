import React from 'react';
import { createRoot } from 'react-dom/client';
import { MarkdownPreview } from '../../src/renderer/src/markdown/MarkdownPreview';
import { FileText } from '../../src/renderer/src/components/FileChip';
import { BidiText } from '../../src/renderer/src/markdown/BidiText';
import '../../src/renderer/src/i18n';
import '../../src/renderer/src/design/tokens.css';
import '../../src/renderer/src/design/global.css';

// An Arabic report, an English one, and the same words in a card and a chat
// reply. Every name is made up.
const quiet = () => { const r = Promise.resolve(null); return Object.assign(() => {}, { then: r.then.bind(r), catch: r.catch.bind(r) }); };
const none = (): null => null;
const base: Record<string, unknown> = { platform: 'win32', rosterReadSync: none, harnessHomeSync: none, askFileNames: () => Promise.resolve({}) };
(window as unknown as { cth: unknown }).cth = new Proxy(base, { get: (t, k: string) => (k in t ? t[k] : () => quiet()) });

const arabic = [
  '# خطة التطوير: ما تعلمناه وما نفعله',
  'سري، للاستخدام الداخلي فقط. أعدّه الفريق في 24 ديسمبر 2026.',
  'آخر تحديث 2026-12-24، والنمو 4.2% فقط، والهاتف +20 100 555 0100 للأسئلة.',
  'المصدر \\`C:\\\\Office\\\\Marketing\\\\دراسة السوق - الربع.docx\\` كما ورد.',
  'الملف `C:\\Office\\plan` جاهز، والرابط https://example.com/report/ (مهم)!',
  'Alpha Stone وBeta هما الأفضل خدمة.',
  '## 1. الخلاصة',
  '1. زمن رد 24 ساعة.\n2. نموذج طلب موحد (PDF).\n3. Omega هي الأولى.\n4. Send the price list (new).',
  '- [ ] نقطة أولى\n- [x] Call the baker.\n  - نقطة فرعية',
  '> اقتباس قصير من العميل.',
  '| الموضوع | أهم ما ورد (بحسب الملف) | المبلغ |\n|---|---|--:|\n| السوق | صادرات 2024 نحو 212.5 ألف طن. | $1,300 |\n| المنافسون | Alpha Stone وBeta وGamma. | 600 |\n| الاسم | Alpha Stone (Cairo). | -5% |',
  'This line is plain English (really).',
  '```post\nعرض الربيع يبدأ في 2026-03-01.\n```'
].join('\n\n');
const english = [
  '## English report', 'The client is called شركة النخيل (Cairo).', '1. One\n2. Two',
  '| Item | Price |\n|---|--:|\n| Tea | 4 |', 'مرحبا بكم في التقرير.'
].join('\n\n');
const plain = english.replace(/[\u0600-\u06ff]+/g, 'Name');
const reply = 'Alpha Stone وBeta جاهزان.\n\n- الأولى في 2026-12-24\n- الثانية\n\n| البند | المبلغ |\n|---|--:|\n| شاي | 40 |';

const box: React.CSSProperties = { background: 'var(--cth-card)', borderRadius: 14, padding: 14, boxSizing: 'border-box' };
createRoot(document.getElementById('root')!).render(
  <div style={{ display: 'flex', gap: 16, color: 'var(--cth-ink)', fontFamily: 'var(--cth-font-ui)' }}>
    <div className="cth-file-tab" style={{ width: 760 }}>
      <div id="title" dir="auto" style={{ fontSize: 14, fontWeight: 600, padding: '12px 20px' }}><BidiText text="خطة التطوير (2026-12-24)" /></div>
      <div id="arabic"><MarkdownPreview source={arabic} /></div>
    </div>
    <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 16 }}>
      <div id="card" dir="auto" style={{ ...box, fontSize: 12.5, lineHeight: '18px' }}><FileText source={reply} who={{}} variant="card" /></div>
      <div id="chat" dir="auto" className="cth-dock-reply" style={{ ...box, fontSize: 12.5, lineHeight: '18px' }}><FileText source={reply} who={{}} variant="card" /></div>
      <div id="chat-en" dir="auto" className="cth-dock-reply" style={{ ...box, fontSize: 12.5, lineHeight: '18px' }}><MarkdownPreview source={'النخيل is the client we should call first.\n\n- One\n- Two'} variant="card" /></div>
      <div id="english"><MarkdownPreview source={english} /></div>
      <div id="plain" hidden><MarkdownPreview source={plain} /></div>
    </div>
  </div>
);

/** Where each character sits, left to right, so the order on screen is a string. */
function seen(el: Element): string {
  const at: { c: string; x: number; y: number }[] = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const text = n.textContent ?? '';
    for (let i = 0; i < text.length; i++) {
      const r = document.createRange();
      r.setStart(n, i); r.setEnd(n, i + 1);
      const b = r.getBoundingClientRect();
      if (b.width) at.push({ c: text[i], x: b.left + b.width / 2, y: Math.round(b.top / 8) });
    }
  }
  return at.sort((a, b) => a.y - b.y || a.x - b.x).map((p) => p.c).join('');
}
const side = (el: Element, within: Element): string => {
  const r = document.createRange();
  r.selectNodeContents(el);
  const b = r.getBoundingClientRect(), w = within.getBoundingClientRect();
  return b.left - w.left < w.right - b.right ? 'left' : 'right';
};
(window as unknown as { report: unknown }).report = {
  read: () => {
    const all = (s: string) => [...document.querySelectorAll<HTMLElement>(s)];
    const lines = (id: string) => {
      const page = document.querySelector(`#${id} .cth-md-preview`)!;
      return all(`#${id} :is(h1,h2,p,li,blockquote)`).map((e) => ({ tag: e.tagName, text: e.textContent!.trim(), dir: getComputedStyle(e).direction, side: side(e, page), seen: seen(e).trim() }));
    };
    const table = (id: string) => all(`#${id} tr`).map((r) => [...r.children].map((c) => ({ text: c.textContent, x: c.getBoundingClientRect().left, seen: seen(c) })).sort((a, b) => a.x - b.x).map(({ text, seen: s }) => ({ text, seen: s })));
    return {
      title: seen(document.querySelector('#title')!),
      arabic: lines('arabic'), arabicTable: table('arabic'), tableSide: side(document.querySelector('#arabic table')!, document.querySelector('#arabic .cth-md-preview')!),
      english: lines('english'), englishTable: table('english'), card: lines('card'), cardTable: table('card'), chat: lines('chat'), chatEn: lines('chat-en'),
      plain: document.querySelector('#plain')!.innerHTML
    };
  }
};
