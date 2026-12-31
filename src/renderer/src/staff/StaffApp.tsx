import { Component, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { StaffState } from '@shared/officeDoor';
import type { StaffApi } from '../../../preload/staff';
import { PixelButton } from '@/components/PixelButton';
import { InfoTip } from '@/components/InfoTip';
import { useAppTheme } from '@/design/theme';
import { onEmployeeOffice, setEmployeeOffice, useEmployeeOffice } from '@/shell/employee';
import { LeaveOffice } from '@/shell/LeaveOffice';
import { ReportProblemButton } from '@/shell/TopBar';
import { Office } from './Office';
import { showOffice } from './showOffice';
import { box, hint, problem } from './parts';

/**
 * The app on the computer of someone who works in the office
 * (docs/designs/office-for-several-people.md, step 12): the office itself,
 * which runs on another computer, with what this person may see and do. While
 * it can't be reached the last view stays, and nothing can be sent or decided.
 */
declare global { interface Window { staff: StaffApi } }

export function StaffApp({ marks }: { marks: { light: string; dark: string } }) {
  const theme = useAppTheme();
  const { state, view } = useEmployeeOffice();
  useEffect(() => {
    const offState = window.staff.onState((s) => { setEmployeeOffice({ state: s }); if (s.status === 'none' || s.status === 'ended') showOffice(null); });
    const offParts = window.staff.onParts(showOffice);
    void window.staff.now().then((n) => { if (n) { setEmployeeOffice({ state: n.state }); showOffice(n.view); } });
    return () => { offState(); offParts(); };
  }, []);
  if (!state) return null;
  return view ? <Office view={view} state={state} /> : <Door state={state} mark={marks[theme]} />;
}

/** A screen that can't be drawn still leaves the two ways out, and is tried
 *  again when the office sends something new. */
export class StaffCrash extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } { return { failed: true }; }
  private off: (() => void) | null = null;
  componentDidMount(): void { this.off = onEmployeeOffice(() => { if (this.state.failed) this.setState({ failed: false }); }); }
  componentWillUnmount(): void { this.off?.(); }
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
      <ReportProblemButton />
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
          : <LeaveOffice office={office} />}
      </div>
    );
  }
  return (
    <main style={{ height: '100%', overflow: 'auto', display: 'grid', placeItems: 'center', background: 'var(--cth-bg)' }}>
      <div style={{ ...drag, position: 'fixed', insetInline: 0, top: 0, height: 44 }} />
      <div style={{ position: 'fixed', top: 14, insetInlineEnd: 16 }}><ReportProblemButton /></div>
      <div style={{ width: 380, maxWidth: 'calc(100% - 40px)', boxSizing: 'border-box', padding: 26, background: 'var(--cth-card)', borderRadius: 'var(--cth-r-2xl)', boxShadow: 'inset 0 0 0 1px var(--cth-line), var(--cth-shadow-lg)' }}>
        <img src={mark} alt="" style={{ height: 34, display: 'block', marginBottom: 18 }} />
        {body}
      </div>
    </main>
  );
}

const drag = { WebkitAppRegion: 'drag' } as CSSProperties;
const stack: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 14 };
const title: CSSProperties = { margin: 0, fontFamily: 'var(--cth-font-ui)', fontSize: 21, lineHeight: '28px', fontWeight: 600, letterSpacing: '-0.03em', color: 'var(--cth-ink)', overflowWrap: 'anywhere' };
const link: CSSProperties = { border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontFamily: 'var(--cth-font-ui)', fontSize: 12.5, lineHeight: '18px', color: 'var(--cth-ink-3)', textDecoration: 'underline', textUnderlineOffset: 2, alignSelf: 'flex-start' };
