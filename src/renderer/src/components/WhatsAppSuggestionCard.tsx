import { useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { showsAddBalance, type MailProposal } from '@shared/mailProposals';
import { BIRD_BILLING_URL, maskPhone, windowOpen } from '@shared/whatsapp';
import { useStore } from '@/store/store';
import { AgentAvatar } from './AgentAvatar';
import type { MemberLook } from './askMeFilter';
import { DeptTag } from './MemberDept';
import { CardPart, CardSide, FoldBody, FoldHeader, foldCardClass, foldCardStyle, wideLine, type FoldControl } from './AskCardFold';
import { WideGone, WideSlot, useGoneLine } from '@/shell/wideCard';
import { goneReason } from '@/shell/wideCenter';
import { useResolvedGodName } from '@/hooks/useResolvedGodName';
import { GrowingTextarea } from './GrowingTextarea';
import { PixelButton } from './PixelButton';
import { InfoTip } from './InfoTip';
import { ReplyAsks } from './ReplyAsks';
import { readStoredParts } from '@shared/replyParts';
import { OpenFailed } from './WhatsAppSetupSteps';
import { EMPLOYEE, refusalWords } from '@/shell/employee';

const isolate = (s: string): string => `⁨${s}⁩`;

/** The store's short answers; anything else is already plain words for the owner. */
const CODES = new Set(['invalid', 'not found', 'already decided', 'text needed', 'note needed', 'not recorded', 'use send or copy']);

const field: CSSProperties = {
  width: '100%', boxSizing: 'border-box', padding: '6px 8px', border: 'none', outline: 'none',
  background: 'var(--cth-card)', color: 'var(--cth-ink)',
  fontFamily: 'var(--cth-font-ui)', fontSize: 12.5, lineHeight: '18px'
};
const label: CSSProperties = { fontSize: 11, fontWeight: 600, color: 'var(--cth-ink-3)' };
const meta: CSSProperties = { fontSize: 11.5, lineHeight: '16px', color: 'var(--cth-ink-2)', overflowWrap: 'anywhere' };
const metaWide: CSSProperties = { ...meta, fontSize: 13, lineHeight: '20px' };

/**
 * A WhatsApp reply a member suggested (docs/designs/whatsapp-channel.md), on
 * Ask me. The owner can edit it, then Send it from the office (only within 24
 * hours of the customer's last message), Copy it to WhatsApp to send from the
 * phone, Ask for changes, or not send it.
 */
export function WhatsAppSuggestionCard({ p, refresh, look: lk, hide, fold: f, gone = false }: { p: MailProposal; refresh: () => void; look?: MemberLook; hide: boolean; fold: FoldControl; gone?: boolean }) {
  const { t } = useTranslation();
  const agents = useStore((s) => s.agents);
  const name = agents.find((a) => a.id === p.agentId)?.name ?? p.agentId;
  const masked = maskPhone(p.contact?.key ?? p.to);
  const who = p.contact?.name ? `${p.contact.name} (${masked})` : masked;
  const [text, setText] = useState(p.approved?.body ?? p.body);
  // The note box: Ask for changes, or Don't send's optional reason
  // (dont-send-reason.md, D1). Each keeps its own words.
  const [asking, setAsking] = useState<'' | 'changes' | 'decline'>('');
  const [note, setNote] = useState('');
  const [whyNot, setWhyNot] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canSend = windowOpen(p.lastInboundAt, Date.now());
  // Open wide, and gone while wide (needs-you-card-wide.md, 2A).
  const godName = useResolvedGodName();
  const wide = !!f.wide?.on;
  const goneLine = useGoneLine(gone, text !== (p.approved?.body ?? p.body) || !!note.trim() || !!whyNot.trim(),
    async () => goneReason(await window.cth.mailProposalState(p.id)),
    (r) => (r === 'answered' ? t('askMe.wideGoneAnswered', { godName }) : t('askMe.wideGoneTook', { name })));
  const shown = error ?? p.sendError ?? null;
  // A Send refused for balance: Add funds in Bird leads and Send steps back
  // until the next Send or Copy (docs/designs/whatsapp-setup-review.md, E3, DR-9).
  const addBalance = !EMPLOYEE && showsAddBalance(p);
  const [openFailed, setOpenFailed] = useState(false);
  const openBilling = (): void => {
    setOpenFailed(false);
    const failed = (): void => { console.warn('[whatsapp] open page failed'); setOpenFailed(true); };
    window.cth.openExternal(BIRD_BILLING_URL).then((r) => { if (!r?.ok) failed(); }, failed);
  };

  const decide = async (how: 'send' | 'copy' | 'changes' | 'decline'): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const res = await window.cth.decideWhatsApp(p.id, how, how === 'decline' ? undefined : text, how === 'changes' ? note : how === 'decline' ? whyNot.trim() : undefined);
      if (!res.ok) setError(res.error && !CODES.has(res.error) ? res.error : refusalWords(p.id, t('askMe.mailFailed'), t));
      else if (useStore.getState().wideCard?.key === `mail:${p.id}`) useStore.getState().setWideCard(null);
    } catch {
      setError(t('askMe.mailFailed'));
    } finally {
      setBusy(false);
      refresh();
    }
  };

  return (
    <WideSlot wide={f.wide} title={t('askMe.waTitle', { name })} pin={f.pin}>
    <section
      aria-label={lk ? `${t('askMe.waTitle', { name })}, ${lk.dept}` : t('askMe.waTitle', { name })}
      data-askme-hidden={hide || undefined}
      data-whatsapp-card
      className={foldCardClass(f.open, wide)}
      style={foldCardStyle(f.open, hide, wide, true)}
    >
      <FoldHeader open={f.open} toggle={f.toggle} late={f.late} wide={f.wide} sides head={{ photo: <AgentAvatar id={p.agentId} name={name} size={28} />, title: t('askMe.waTitle', { name }), line: wideLine(name, lk?.dept, p.createdAt) }} summary={<>{t('askMe.waTo', { to: isolate(who) })}<br />{text.split('\n')[0]}</>} title={
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap', fontSize: 12.5, fontWeight: 600, lineHeight: '17px', color: 'var(--cth-ink)' }}>
          <AgentAvatar id={p.agentId} name={name} size={17} />
          <span>{t('askMe.waTitle', { name })}<DeptTag dept={lk?.dept} /></span>
        </div>
      } />
      <FoldBody open={f.open} pin={f.pin} wide={wide} sides>
        {/* Two sides when wide, as an email's (open-wide-everywhere.md, D3). */}
        <CardSide side="read" wide={wide} label={t('askMe.sideAbout')}>
        <CardPart n={0}>
        <div style={wide ? metaWide : meta}>
          <div>{t('askMe.waTo', { to: isolate(who) })}</div>
          {p.why && <div dir="auto">{p.why}</div>}
        </div>
        </CardPart>
        <CardPart n={2}>
        {/* The customer's asks, as the app's check found them (D18, D19). */}
        <ReplyAsks parts={readStoredParts(p.parts)} unchecked={p.partsUnchecked === true} edited={text !== (p.approved?.body ?? p.body)} heading={label} />
        </CardPart>
        </CardSide>
        <CardSide side="write" wide={wide} label={t('askMe.sideMessage')}>
        <CardPart n={1}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <span style={{ ...label, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            {t('askMe.waReply')}
            <InfoTip text={t('askMe.waTip')} />
          </span>
          <GrowingTextarea className="cth-input" value={text} onChange={(e) => setText(e.target.value)} disabled={busy} maxHeight={wide ? Infinity : 320} dir="auto" style={field} />
        </label>
        </CardPart>
        <CardPart n={3}>
        {!canSend && <div style={meta}>{t('askMe.waWindowClosed')}</div>}
        </CardPart>
        </CardSide>
        <CardSide side="act" wide={wide}>
        {asking === 'changes' && (
          <GrowingTextarea
            className="cth-input" autoFocus value={note} onChange={(e) => setNote(e.target.value)} disabled={busy} dir="auto"
            placeholder={t('askMe.mailNote')} aria-label={t('askMe.mailNote')} style={field}
          />
        )}
        {asking === 'decline' && (
          <GrowingTextarea
            className="cth-input" autoFocus value={whyNot} onChange={(e) => setWhyNot(e.target.value)} disabled={busy} dir="auto"
            placeholder={t('askMe.mailWhyNot')} aria-label={t('askMe.mailWhyNot')} style={field}
          />
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {shown && !gone && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div role="alert" style={{ fontSize: 11, lineHeight: '15px', color: 'var(--cth-coral-text)' }}>{shown}</div>
            {addBalance && <PixelButton variant="primary" size="sm" onClick={openBilling}>{t('askMe.waAddBalance')}</PixelButton>}
          </div>
        )}
        {addBalance && openFailed && <OpenFailed url={BIRD_BILLING_URL} />}
        {goneLine && <WideGone line={goneLine} copy={() => text} />}
        <fieldset disabled={gone} style={{ display: 'contents', border: 0, margin: 0, padding: 0, minWidth: 0 }}>
        <div style={{ display: 'flex', gap: 7, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          {asking === 'changes' ? (
            <>
              <PixelButton variant="secondary" size="sm" disabled={busy} onClick={() => setAsking('')}>{t('askMe.mailCancel')}</PixelButton>
              <PixelButton variant="primary" size="sm" disabled={busy || !note.trim()} onClick={() => void decide('changes')}>{t('askMe.mailSendNote')}</PixelButton>
            </>
          ) : asking === 'decline' ? (
            <>
              {/* The reason is optional: an empty box declines as before. */}
              <PixelButton variant="secondary" size="sm" disabled={busy} onClick={() => setAsking('')}>{t('askMe.mailCancel')}</PixelButton>
              <PixelButton variant="primary" size="sm" disabled={busy} onClick={() => void decide('decline')}>{t('askMe.mailDecline')}</PixelButton>
            </>
          ) : (
            <>
              <PixelButton variant="secondary" size="sm" disabled={busy} onClick={() => setAsking('decline')}>{t('askMe.mailDecline')}</PixelButton>
              <PixelButton variant="secondary" size="sm" disabled={busy} onClick={() => setAsking('changes')}>{t('askMe.mailChanges')}</PixelButton>
              {!EMPLOYEE && <PixelButton variant={canSend ? 'secondary' : 'primary'} size="sm" disabled={busy || !text.trim()} onClick={() => void decide('copy')}>{t('askMe.waCopy')}</PixelButton>}
              {canSend && <PixelButton variant={addBalance ? 'secondary' : 'primary'} size="sm" disabled={busy || !text.trim()} onClick={() => void decide('send')}>{t('askMe.waSend')}</PixelButton>}
            </>
          )}
        </div>
        </fieldset>
        </div>
        </CardSide>
      </FoldBody>
    </section>
    </WideSlot>
  );
}
