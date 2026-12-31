// The page for html-page.electron.test.cjs: the real file tab, with main's
// answers given here.
import { createRoot } from 'react-dom/client';
import '@/i18n';
import '@/design/tokens.css';
import '@/design/global.css';
import { FileTabView } from '@/components/FileTabView';
import { useStore } from '@/store/store';

const cth = (window as unknown as { cth: Record<string, unknown> }).cth;
const files: Record<string, string> = {};
const copied: unknown[] = [];
cth.readAskFile = (id: string) => Promise.resolve({ ok: true, kind: 'text', text: files[id], size: files[id].length, place: 'office', folder: ['Sales'] });
cth.watchAskFile = cth.unwatchAskFile = () => Promise.resolve();
cth.copyRich = (d: unknown) => { copied.push(d); return Promise.resolve({ ok: true }); };

createRoot(document.getElementById('root')!).render(<div style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}><FileTabView /></div>);
const button = (words: string) => Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes(words));

(window as unknown as { tab: unknown }).tab = {
  open: (name: string, html: string) => {
    const id = `/office/Sales/${name}`;
    files[id] = html;
    useStore.setState({ fileTabs: [{ id, title: name, who: {}, openedAt: 1 }], activeFileTab: id } as never);
  },
  press: (words: string) => { button(words)!.click(); },
  state: () => ({
    frame: !!document.querySelector('iframe'), shut: document.querySelector('iframe')?.contentDocument === null,
    code: document.querySelector('.cth-file-tab pre')?.textContent ?? null,
    partial: document.querySelector('[data-page-partial]')?.textContent ?? null,
    says: document.querySelector('.cth-find-count')?.textContent ?? null,
    buttons: Array.from(document.querySelectorAll('button')).map((b) => b.textContent).filter((w) => /^Show (code|page)/.test(w ?? '')),
    leaked: (window as unknown as { leaked?: boolean }).leaked ?? false, copied
  })
};
