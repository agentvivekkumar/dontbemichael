import { Component, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { OfficeView, StaffState } from '@shared/officeDoor';
import type { StaffApi } from '../../../preload/staff';
import { PixelButton } from '@/components/PixelButton';
import { InfoTip } from '@/components/InfoTip';
import { setGodName } from '@/i18n';
import { useAppTheme } from '@/design/theme';
import { AskPane } from './AskPane';
import { NeedsPane } from './NeedsPane';
import { WorkPane } from './WorkPane';
import { FilesPane } from './FilesPane';
import { box, hint, problem } from './parts';

/**
 * The app on the computer of someone who works in the office
 * (docs/designs/office-for-several-people.md, step 8): a window into an office
 * that runs on another computer. It shows what the office sends and asks it for
 * the rest. While the office can't be reached the last view stays, and nothing
 * can be sent or decided.
 */
declare global { interface Window { staff: StaffApi } }

type Pane = 'ask' | 'needs' | 'work' | 'files';

export function StaffApp({ marks }: { marks: { light: string; dark: string } }) {
  const theme = useAppTheme();
  const [state, setState] = useState<StaffState | null>(null);
  const [view, setView] = useState<Partial<OfficeView>>({});
  useEffect(() => {
    const offState = window.staff.onState((s) => { setState(s); if (s.status === 'none' || s.status === 'ended') setView({}); });
    const offParts = window.staff.onParts((p) => setView((v) => ({ ...v, ...p })));
    void window.staff.now().then((n) => { if (n) { setState((s) => s ?? n.state); setView((v) => ({ ...n.view, ...v })); } });
    return () => { offState(); offParts(); };
  }, []);
  if (!state) return null;
  // Every part is there once the first view arrived.
  if (view.me && view.areas && view.agents && view.cards && view.needs && view.turns) return <Office view={view as OfficeView} state={state} />;
  return <Door state={state} mark={marks[theme]} />;
}

/** A screen that can't be drawn still leaves the two ways out. */
export class StaffCrash extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } { return { failed: true }; }
  componentDidCatch(e: Error): void { console.error('[staff] a screen crashed', e); }
  render(): ReactNode { return this.state.failed ? <Crashed /> : this.props.children; }
}
function Crashed() {
  const { t } = useTranslation();
  return (
    <div role="alert" style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, background: 'var(--cth-bg)', color: 'var(--cth-ink)', fontFamily: 'var(--cth-font-ui)', fontSize: 14, fontWeight: 600 }}>
      {t('crash.line')}
      <PixelButton onClick={() => window.location.reload()}>{t('crash.reload')}</PixelButton>
      <button type="button" className="cth-link" onClick={() => void window.staff.leave().then(() => window.location.reload())} style={link}>{t('staff.leave')}</button>
    </div>
  );
}

function Door({ state, mark }: { state: StaffState; mark: string }) {
  const { t } = useTranslation();
  const [code, setCode] = useState('');
  const [wrong, setWrong] = useState(state.problem ?? null);
  useEffect(() => { if (state.problem) setWrong(state.problem); }, [state]);
  const join = async (): Promise<void> => { setWrong(null); setWrong(await window.staff.join(code).catch(() => 'notSaved' as const)); };
  const office = state.business || t('staff.theOffice');
  let body: ReactNode;
  if (state.status === 'none') {
    body = (
      <form onSubmit={(e) => { e.preventDefault(); void join(); }} style={stack}>
        <h1 style={title}>{t('staff.joinTitle')}</h1>
        <label style={{ ...stack, gap: 6 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600 }}>{t('staff.code')}<InfoTip text={t('staff.codeTip')} label={t('staff.code')} /></span>
          <textarea className="cth-input" dir="ltr" rows={4} autoFocus spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)} aria-invalid={!!wrong || undefined}
            style={{ ...box, resize: 'none', fontFamily: 'var(--cth-font-mono)', fontSize: 12.5, lineHeight: '19px', wordBreak: 'break-all' }} />
        </label>
        {wrong && <div role="alert" style={problem}>{t(`staff.problem.${wrong}`)}</div>}
        <PixelButton type="submit" size="lg" fullWidth disabled={!code.trim()}>{t('staff.join')}</PixelButton>
        <button type="button" className="cth-link" onClick={() => void window.staff.own()} style={link}>{t('staff.own')}</button>
      </form>
    );
  } else if (state.status === 'waiting') {
    body = (
      <div style={stack} role="status">
        <h1 style={title}>{t('staff.waitTitle')}</h1>
        <div style={{ padding: '18px 0', textAlign: 'center', borderRadius: 'var(--cth-r-lg)', background: 'var(--cth-indigo-soft)', color: 'var(--cth-indigo-text)', fontFamily: 'var(--cth-font-mono)', fontSize: 34, fontWeight: 600, letterSpacing: '.04em' }}>{state.check}</div>
        <p style={{ ...hint, margin: 0, fontSize: 13.5, lineHeight: '20px' }}>{t('staff.waitBody', { office })}</p>
        <button type="button" className="cth-link" onClick={() => void window.staff.leave()} style={link}>{t('common.cancel')}</button>
      </div>
    );
  } else if (state.status === 'ended') {
    body = (
      <div style={stack} role="status">
        <h1 style={title}>{t(state.problem ? 'staff.keyTitle' : 'staff.endedTitle', { office })}</h1>
        <p style={{ ...hint, margin: 0, fontSize: 13.5, lineHeight: '20px' }}>{t(state.problem ? 'staff.keyBody' : 'staff.endedBody')}</p>
        <PixelButton size="lg" fullWidth onClick={() => void window.staff.leave()}>{t('staff.again')}</PixelButton>
      </div>
    );
  } else {
    const away = state.status === 'away';
    body = (
      <div style={stack} role="status">
        <h1 style={title}>{t(state.status === 'version' ? 'staff.versionTitle' : away ? 'staff.awayTitle' : 'staff.lookingTitle', { office })}</h1>
        {(away || state.status === 'version') && <p style={{ ...hint, margin: 0, fontSize: 13.5, lineHeight: '20px' }}>{t(away ? 'staff.awayBody' : 'staff.versionBody')}</p>}
        {away && <PixelButton size="lg" fullWidth onClick={() => void window.staff.again()}>{t('staff.tryNow')}</PixelButton>}
        {state.status === 'joining' ? <button type="button" className="cth-link" onClick={() => void window.staff.leave()} style={link}>{t('common.cancel')}</button>
          : <Leave office={office} />}
      </div>
    );
  }
  return (
    <main style={{ height: '100%', overflow: 'auto', display: 'grid', placeItems: 'center', background: 'var(--cth-bg)' }}>
      <div style={{ ...drag, position: 'fixed', insetInline: 0, top: 0, height: 44 }} />
      <div style={{ width: 380, maxWidth: 'calc(100% - 40px)', boxSizing: 'border-box', padding: 26, background: 'var(--cth-card)', borderRadius: 'var(--cth-r-2xl)', boxShadow: 'inset 0 0 0 1px var(--cth-line), var(--cth-shadow-lg)' }}>
        <img src={mark} alt="" style={{ height: 34, display: 'block', marginBottom: 18 }} />
        {body}
      </div>
    </main>
  );
}

function Leave({ office }: { office: string }) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  if (!asking) return <button type="button" className="cth-link" onClick={() => setAsking(true)} style={link}>{t('staff.leave')}</button>;
  return (
    <div role="group" style={{ ...stack, gap: 8 }}>
      <span style={{ fontSize: 12.5, lineHeight: '18px' }}>{t('staff.leaveAsk', { office })}</span>
      <div style={{ display: 'flex', gap: 8 }}>
        <PixelButton variant="ghost" size="sm" autoFocus onClick={() => setAsking(false)}>{t('common.cancel')}</PixelButton>
        <PixelButton variant="destructive" size="sm" onClick={() => void window.staff.leave()}>{t('staff.leaveYes')}</PixelButton>
      </div>
    </div>
  );
}

function Office({ view, state }: { view: OfficeView; state: StaffState }) {
  const { t } = useTranslation();
  const { me } = view;
  const here = state.status === 'in';
  const runs = view.areas.filter((a) => a.runs).map((a) => a.name);
  useEffect(() => { setGodName(me.michael); }, [me.michael]);
  const [pane, setPane] = useState<Pane>(view.needs.length ? 'needs' : me.mayAsk ? 'ask' : 'work');
  const [agent, setAgent] = useState<string | null>(null);
  const tabs: Array<{ id: Pane; name: string; count?: number }> = [
    ...(me.mayAsk ? [{ id: 'ask' as const, name: me.michael }] : []),
    ...(me.runs ? [{ id: 'needs' as const, name: t('staff.needs'), count: view.needs.length }] : []),
    { id: 'work', name: t('staff.work') },
    { id: 'files', name: t('staff.files') }
  ];
  const now = tabs.some((x) => x.id === pane) ? pane : 'work';
  const head = useRef<HTMLHeadingElement>(null);
  return (
    <div style={{ height: '100%', display: 'flex', background: 'var(--cth-bg)', color: 'var(--cth-ink)', fontFamily: 'var(--cth-font-ui)' }}>
      <aside style={{ width: 216, flexShrink: 0, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', background: 'var(--cth-rail)', boxShadow: 'inset -1px 0 0 var(--cth-line)' }}>
        <div style={{ ...drag, height: 48, flexShrink: 0 }} />
        <div style={{ padding: '4px 18px 18px' }}>
          <div dir="auto" style={{ fontSize: 16, lineHeight: '21px', fontWeight: 600, letterSpacing: '-0.02em', overflowWrap: 'anywhere' }}>{me.business}</div>
          <div dir="auto" style={hint}>{me.name}</div>
          {runs.length > 0 && <div dir="auto" style={{ ...hint, overflowWrap: 'anywhere' }}>{t('staff.runs', { areas: runs.join(', ') })}</div>}
        </div>
        <nav aria-label={me.business} style={{ display: 'flex', flexDirection: 'column', gap: 2, padding: '0 10px' }}>
          {tabs.map((x) => (
            <button key={x.id} type="button" className="cth-staff-tab" aria-current={now === x.id ? 'page' : undefined} onClick={() => { setPane(x.id); head.current?.focus(); }}>
              <span dir="auto" style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.name}</span>
              {!!x.count && <span style={{ minWidth: 20, boxSizing: 'border-box', padding: '0 6px', borderRadius: 'var(--cth-r-pill)', background: 'var(--cth-coral-strong)', color: 'var(--cth-on-coral)', fontSize: 11.5, lineHeight: '20px', fontWeight: 600, textAlign: 'center' }}>{x.count}</span>}
            </button>
          ))}
        </nav>
        <span style={{ flex: 1 }} />
        <div style={{ padding: '14px 18px 16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div role="status" style={{ ...hint, display: 'flex', alignItems: 'center', gap: 7 }}>
            <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', flexShrink: 0, background: here ? 'var(--cth-green)' : 'var(--cth-ink-4)' }} />
            {t(here ? 'staff.connected' : 'staff.notConnected')}
          </div>
          <Leave office={me.business} />
        </div>
      </aside>
      <main style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <div style={{ ...drag, height: 20, flexShrink: 0 }} />
        <div style={{ ...drag, padding: '8px 32px 14px', flexShrink: 0 }}>
          <h1 ref={head} tabIndex={-1} dir="auto" style={{ ...title, outline: 'none', width: 'fit-content' }}>{tabs.find((x) => x.id === now)?.name}</h1>
        </div>
        {!here && (
          <div role="alert" style={{ margin: '0 32px 14px', padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 12, borderRadius: 'var(--cth-r-lg)', background: 'var(--cth-amber-soft)', color: 'var(--cth-amber-text)', fontSize: 13, lineHeight: '19px' }}>
            <span style={{ flex: 1 }}>{t(state.status === 'version' ? 'staff.versionBody' : 'staff.awayBody')}</span>
            {state.status !== 'version' && <PixelButton variant="secondary" size="sm" onClick={() => void window.staff.again()}>{t('staff.tryNow')}</PixelButton>}
          </div>
        )}
        <div style={{ flex: 1, minHeight: 0 }}>
          {/* Kept while another tab is open, so what was typed is still there. */}
          {me.mayAsk && <div hidden={now !== 'ask'} style={{ height: '100%' }}><AskPane view={view} here={here} shown={now === 'ask'} /></div>}
          {me.runs && <div hidden={now !== 'needs'} style={{ height: '100%' }}><NeedsPane view={view} here={here} /></div>}
          {now === 'work' && <WorkPane view={view} />}
          {now === 'files' && <FilesPane view={view} here={here} agent={agent} setAgent={setAgent} />}
        </div>
      </main>
    </div>
  );
}

const drag = { WebkitAppRegion: 'drag' } as CSSProperties;
const stack: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 14 };
const title: CSSProperties = { margin: 0, fontFamily: 'var(--cth-font-ui)', fontSize: 21, lineHeight: '28px', fontWeight: 600, letterSpacing: '-0.03em', color: 'var(--cth-ink)', overflowWrap: 'anywhere' };
const link: CSSProperties = { border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontFamily: 'var(--cth-font-ui)', fontSize: 12.5, lineHeight: '18px', color: 'var(--cth-ink-3)', textDecoration: 'underline', textUnderlineOffset: 2, alignSelf: 'flex-start' };
