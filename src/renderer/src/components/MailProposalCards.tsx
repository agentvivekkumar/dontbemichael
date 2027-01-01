import { useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { EARLIER_TIMES_NOTE, blankProblem, cardForwardEmail, cardReplyRows, fillBlanks, isGroup, overlaps, type LeftOut, type MailProposal, type ProposalDecision } from '@shared/mailProposals';
import { useStore } from '@/store/store';
import { useHarnessConfig } from '@/hooks/useHarnessConfig';
import { AgentAvatar } from './AgentAvatar';
import type { MemberLook } from './askMeFilter';
import { DeptTag } from './MemberDept';
import { ALWAYS_OPEN, CardPart, CardSide, FoldBody, FoldHeader, foldCardClass, foldCardStyle, wideLine, type FoldControl } from './AskCardFold';
import { WideGone, WideSlot, useGoneLine, useKeepWide } from '@/shell/wideCard';
import { goneReason } from '@/shell/wideCenter';
import { GrowingTextarea } from './GrowingTextarea';
import { HoldsLine, WarnLine } from './HoldsLine';
import { blankHeld, heldKinds } from '@shared/outgoingSecrets';
import { WordsHere } from './DictionaryLookup';
import { PixelButton } from './PixelButton';
import { emailHref, parseEmailHref } from '@shared/emailLink';
import { EmailChip } from '@/markdown/EmailChip';
import { Icon } from './Icon';
import { InfoTip } from './InfoTip';
import { ReplyAsks } from './ReplyAsks';
import { readStoredParts } from '@shared/replyParts';
import { sizeWords } from './EmailTabView';
import { useResolvedGodName } from '@/hooks/useResolvedGodName';
import { WhatsAppSuggestionCard } from './WhatsAppSuggestionCard';
import { EMPLOYEE, refusalWords } from '@/shell/employee';

/** Rows shown before "Show all" on a card with many files or people. */
const FILES_SHOWN = 5;

/** The last part of a folder path, on either system. */
const folderName = (path: string): string => path.split(/[\\/]/).filter(Boolean).pop() ?? path;

/**
 * Send on approval (docs/designs/send-on-approval.md): an email a team member
 * proposed, on Ask me. The owner can edit the subject and body, then Approve,
 * Ask for changes (with a note) or Don't send. The team member sends the
 * approved version; the app keeps it, so nothing changes after the owner's yes.
 */
export function MailProposalCards({ proposals, refresh, look, hiddenIds, fold }: {
  proposals: MailProposal[];
  refresh: () => void;
  /** Each member's department look (docs/designs/ask-me-department-colors.md). */
  look?: (agentId: string) => MemberLook | undefined;
  /** Proposals the board's department filter hides: kept mounted, so typed
   *  edits survive, and drawn nowhere. */
  hiddenIds?: ReadonlySet<string>;
  /** Folding under the board's one open card rule; open when not given. */
  fold?: (id: string) => FoldControl;
}) {
  // A card open wide that left the list stays, from its last copy, while the
  // owner's edits are in it (needs-you-card-wide.md, 2A).
  const shown = useKeepWide(proposals, (p) => `mail:${p.id}`);
  // A WhatsApp suggestion has its own card (docs/designs/whatsapp-channel.md).
  return <>{shown.map(({ item: p, gone }) => p.channel === 'whatsapp'
    ? <WhatsAppSuggestionCard key={p.id} p={p} refresh={refresh} look={look?.(p.agentId)} hide={!gone && !!hiddenIds?.has(p.id)} fold={fold?.(p.id) ?? ALWAYS_OPEN} gone={gone} />
    : <ProposalCard key={p.id} p={p} all={proposals} refresh={refresh} look={look?.(p.agentId)} hide={!gone && !!hiddenIds?.has(p.id)} fold={fold?.(p.id) ?? ALWAYS_OPEN} gone={gone} />)}</>;
}

/** Wraps text in a bidi isolate (FSI ... PDI) for use inside a translated line. */
const isolate = (s: string): string => `\u2068${s}\u2069`;

// .cth-input draws the resting edge and the focus ring; the resets here keep
// the browser's own border, outline and field colors out (as CompanyProfileFields).
const field: CSSProperties = {
  width: '100%', boxSizing: 'border-box', padding: '6px 8px', border: 'none', outline: 'none',
  background: 'var(--cth-card)', color: 'var(--cth-ink)',
  fontFamily: 'var(--cth-font-ui)', fontSize: 12.5, lineHeight: '18px'
};
const label: CSSProperties = { fontSize: 11, fontWeight: 600, color: 'var(--cth-ink-3)' };
const meta: CSSProperties = { fontSize: 11.5, lineHeight: '16px', color: 'var(--cth-ink-2)', overflowWrap: 'anywhere' };
const metaWide: CSSProperties = { ...meta, fontSize: 13, lineHeight: '20px' };

const LEFT_OUT_SHOWN = 3;
/** The first few people by name, "Sam Lee, Kim Roy and 4 more". */
const leftOutNames = (l: LeftOut, t: TFunction): string => {
  const people = l.people.slice(0, LEFT_OUT_SHOWN).map((p) => isolate(p.name || p.address)).join(', ');
  return l.count > LEFT_OUT_SHOWN ? t('emailTab.notOnReplyMore', { people, more: l.count - LEFT_OUT_SHOWN }) : people;
};
/** Everyone kept, with the address: a name in an email can claim anything. */
const leftOutAll = (l: LeftOut, t: TFunction): string => {
  const people = l.people.map((p) => isolate(p.name ? `${p.name} (${p.address})` : p.address)).join(', ');
  return l.count > l.people.length ? t('emailTab.notOnReplyMore', { people, more: l.count - l.people.length }) : people;
};

function ProposalCard({ p, all, refresh, look: lk, hide, fold: f, gone = false }: { p: MailProposal; all: MailProposal[]; refresh: () => void; look?: MemberLook; hide: boolean; fold: FoldControl; gone?: boolean }) {
  // The other person's last email, and ours when it came after theirs, so
  // the owner sees what they last wrote (reply-card-last-email.md, A1). A
  // card without them links as before: the email the member named, else the
  // reply's thread record (cardReplyEmail); a card filed while the server was
  // out of reach may have neither.
  const rows = cardReplyRows(p);
  const linkOf = (e: { mailbox: string; messageId: string } | null) => {
    const href = e ? emailHref(e) : null;
    return href ? parseEmailHref(href) : null;
  };
  const theirs = linkOf(rows.theirs);
  const ours = linkOf(rows.ours);
  const replying = linkOf(rows.replying);
  const replyWords = (rows.replying && rows.replying.label) || p.to;
  const { t } = useTranslation();
  // The email a forward sends, whole, one click away (owner, 2026-12-18).
  const fwd = cardForwardEmail(p);
  const fwdHref = fwd ? emailHref(fwd) : null;
  const forwarding = fwdHref ? parseEmailHref(fwdHref) : null;
  const fwdWords = (fwd && fwd.label) || t('askMe.mailForwardsOriginal');
  const agents = useStore((s) => s.agents);
  const mailboxes = useHarnessConfig()?.mailboxes;
  const name = agents.find((a) => a.id === p.agentId)?.name ?? p.agentId;
  const godName = useResolvedGodName();
  const from = mailboxes?.find((m) => m.id === p.mailbox)?.address ?? p.mailbox;
  const [subject, setSubject] = useState(p.subject);
  const [body, setBody] = useState(p.body);
  // The note box: Ask for changes, or Don't send's optional reason
  // (dont-send-reason.md, D1). Each keeps its own words.
  const [asking, setAsking] = useState<'' | 'changes' | 'decline'>('');
  const [note, setNote] = useState('');
  const [whyNot, setWhyNot] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // The agent's offer to send this kind without asking from now on: off until
  // the owner ticks it, and its words can be narrowed first.
  const [standOn, setStandOn] = useState(false);
  const [kind, setKind] = useState(p.offerStanding ?? '');
  // Files the member attached from its folder (agent-attach-files.md): the
  // positions still on the email; the owner may take any off before approving.
  const files = p.files?.items ?? [];
  const [kept, setKept] = useState<number[]>(() => files.map((_, i) => i));
  const [allFiles, setAllFiles] = useState(false);
  const [fileState, setFileState] = useState<Record<number, 'opening' | 'gone' | 'failed'>>({});
  const openFile = async (i: number): Promise<void> => {
    setFileState((s) => ({ ...s, [i]: 'opening' }));
    let r: { ok: boolean; reason?: 'gone' | 'failed' };
    try { r = await window.cth.openMailProposalFile(p.id, i); } catch { r = { ok: false, reason: 'failed' }; }
    setFileState((s) => {
      const next = { ...s };
      if (r.ok) delete next[i]; else next[i] = r.reason === 'gone' ? 'gone' : 'failed';
      return next;
    });
  };
  const keptFolders = Array.from(new Set(kept.map((i) => folderName(files[i].from))));
  // A group email (one-approval-many-recipients.md): one text, the people it
  // goes to, each as their own email. The owner may take people off, and sees
  // any person also on another waiting email (OV2) or taken off last time (OV3).
  const group = isGroup(p);
  const people = p.people ?? [];
  const [keptPeople, setKeptPeople] = useState<number[]>(() => people.map((_, i) => i));
  const [allPeople, setAllPeople] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [previewOf, setPreviewOf] = useState(0);
  const others = group ? overlaps(all, p) : {};
  const before = new Set(p.removedBefore ?? []);
  const blank = group ? blankProblem([subject, body, ...(p.promises ?? [])], keptPeople.map((i) => people[i])) : null;
  const shownPerson = people[keptPeople.includes(previewOf) ? previewOf : keptPeople[0]];
  const toWords = group ? t('askMe.mailGroupTo', { count: keptPeople.length }) : t('askMe.mailTo', { to: isolate(p.to) });
  // Open wide (needs-you-card-wide.md): the reading layout, and when the card
  // left the board meanwhile, why, with the owner's text to copy (2A).
  const wide = !!f.wide?.on;
  // People and files taken off, and the offer ticked or reworded, count as much
  // as typed words.
  const edited = subject !== p.subject || body !== p.body || !!note.trim() || !!whyNot.trim()
    || keptPeople.length < people.length || kept.length < files.length || standOn || kind !== (p.offerStanding ?? '');
  const goneLine = useGoneLine(gone, edited,
    async () => goneReason(await window.cth.mailProposalState(p.id)),
    (r) => (r === 'answered' ? t('askMe.wideGoneAnswered', { godName }) : t('askMe.wideGoneTook', { name })));
  const title = group ? t('askMe.mailGroupTitle', { name, count: keptPeople.length }) : t('askMe.mailTitle', { name });

  // The note goes with Ask for changes (the owner's own, or Find earlier
  // times' fixed one on an email that offers times, owner, 2026-12-11) and
  // with Don't send, as the owner's optional reason (dont-send-reason.md).
  const decide = async (decision: ProposalDecision, changeNote: string = note): Promise<void> => {
    setBusy(true);
    setFailed(false);
    try {
      const standing = decision === 'approve' && standOn && kind.trim() ? kind : undefined;
      // The files left on it go only when the owner took some off.
      const left = {
        ...(files.length && kept.length < files.length ? { files: kept } : {}),
        // A group's people go by position, the ones left on the card.
        ...(group ? { people: keptPeople } : {})
      };
      // Ask for changes carries the card as the owner left it too: wording
      // edited on the card was lost when only the note went (a business
      // owner, 2026-12-01).
      const res = await window.cth.decideMailProposal(p.id, decision, decision !== 'decline' ? { subject, body, ...left } : {}, decision === 'changes' || decision === 'decline' ? changeNote : undefined, standing);
      if (!res.ok) setFailed(true);
      // Decided: a wide card goes back with no fuss (M6).
      else if (useStore.getState().wideCard?.key === `mail:${p.id}`) useStore.getState().setWideCard(null);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
      refresh();
    }
  };

  return (
    <WideSlot wide={f.wide} title={title} pin={f.pin}>
    <section
      aria-label={`${group ? t('askMe.mailGroupTitle', { name, count: keptPeople.length }) : t('askMe.mailTitle', { name })}${lk ? `, ${lk.dept}` : ''}`}
      data-askme-hidden={hide || undefined}
      data-mail-card
      className={foldCardClass(f.open, wide)}
      style={foldCardStyle(f.open, hide, wide, true)}
    >
      {/* Folded: who it goes to and the subject as it stands (owner, 2026-11-05). */}
      <FoldHeader open={f.open} toggle={f.toggle} late={f.late} wide={f.wide} sides head={{ photo: <AgentAvatar id={p.agentId} name={name} size={28} />, title, line: wideLine(name, lk?.dept, p.createdAt) }} summary={<>{toWords}<br />{blankHeld(subject)}{kept.length > 0 && <><br />{t('askMe.mailFilesCount', { count: kept.length })}</>}</>} title={
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap', fontSize: 12.5, fontWeight: 600, lineHeight: '17px', color: 'var(--cth-ink)' }}>
          <AgentAvatar id={p.agentId} name={name} size={17} />
          <span>{title}<DeptTag dept={lk?.dept} /></span>
        </div>
      } />
      <FoldBody open={f.open} pin={f.pin} wide={wide} sides>
      {/* Wide, about it on the left and the message on the right
          (open-wide-everywhere.md, D3); in the column, one list by part. */}
      <CardSide side="read" wide={wide} label={t('askMe.sideAbout')}>
      <CardPart n={0}>
      {/* What it holds, while the email still holds it: gone once the owner edits it out. */}
      <HoldsLine words="askMe.mailHolds" kinds={group ? p.holds : p.holds?.filter((k) => heldKinds(`${subject}\n${body}`).includes(k))} />
      {p.filesForOwner && <WarnLine>{t('askMe.mailFileHolds')}</WarnLine>}
      <div style={wide ? metaWide : meta}>
        {/* Addresses isolated, so they read left to right inside an Arabic line. */}
        <div>{t('askMe.mailFrom', { from: isolate(from) })}</div>
        <div>{toWords}</div>
        {p.cc && <div>{t('askMe.mailCc', { cc: isolate(p.cc) })}</div>}
        {/* The email this reply answers, one click away (original-email-view.md, E1). */}
        {theirs && rows.theirs && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {t('emailTab.theirLast')}
            <EmailChip email={theirs} words={rows.theirs.label}>{rows.theirs.label}</EmailChip>
          </div>
        )}
        {ours && rows.ours && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {t('emailTab.ourLast')}
            <EmailChip email={ours} words={rows.ours.label}>{rows.ours.label}</EmailChip>
          </div>
        )}
        {replying && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {t('emailTab.replyingTo')}
            <EmailChip email={replying} words={replyWords}>{replyWords}</EmailChip>
          </div>
        )}
        {/* Who was on their last email and does not get this one (reply-card-right-person.md, D1). */}
        {!!p.leftOut?.count && (
          <div data-mail-left-out>
            {t('emailTab.notOnReply', { people: leftOutNames(p.leftOut, t) })}{' '}
            <InfoTip text={leftOutAll(p.leftOut, t)} />
          </div>
        )}
      </div>
      </CardPart>
      <CardPart n={2}>
      {group && (
        <div data-mail-people style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <span style={{ ...label, display: 'flex', alignItems: 'center', gap: 5 }}>
            {t('askMe.mailPeople', { count: keptPeople.length })}
            <InfoTip text={t('askMe.mailPeopleTip')} />
          </span>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, borderRadius: 'var(--cth-r-md)', boxShadow: 'inset 0 0 0 1px var(--cth-line-2)' }}>
            {(allPeople ? keptPeople : keptPeople.slice(0, FILES_SHOWN)).map((i, row) => {
              const person = people[i];
              const also = others[person.email.toLowerCase()];
              const who = person.name || person.email;
              return (
                <li key={i} style={{ display: 'flex', flexDirection: 'column', padding: '3px 6px 3px 9px', boxShadow: row ? 'inset 0 1px 0 var(--cth-line)' : undefined }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 24, fontSize: 11.5 }}>
                    <span dir="auto" style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--cth-ink)' }}>
                      {person.name && <span style={{ fontWeight: 600 }}>{person.name} </span>}
                      <span style={{ color: 'var(--cth-ink-2)' }}>{isolate(person.email)}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setKeptPeople((k) => k.filter((x) => x !== i))}
                      disabled={busy}
                      aria-label={t('askMe.mailPersonRemove', { name: who })}
                      title={t('askMe.mailPersonRemove', { name: who })}
                      style={{ display: 'grid', placeItems: 'center', width: 22, height: 22, flexShrink: 0, marginInlineStart: 'auto', padding: 0, border: 0, borderRadius: 'var(--cth-r-sm)', background: 'transparent', color: 'var(--cth-ink-3)', cursor: 'pointer' }}
                    >
                      <Icon name="x" size={0.75} />
                    </button>
                  </div>
                  {/* No {line} here: the preview below shows each person's email filled in. */}
                  {/* Warnings are coral lines, never a tint (house pattern). */}
                  {also !== undefined && <span role="note" style={{ fontSize: 11, lineHeight: '15px', color: 'var(--cth-coral-text)' }}>⚠ {t('askMe.mailPersonOverlap', { subject: isolate(blankHeld(also)) })}</span>}
                  {before.has(person.email.toLowerCase()) && <span role="note" style={{ fontSize: 11, lineHeight: '15px', color: 'var(--cth-coral-text)' }}>⚠ {t('askMe.mailPersonRemovedBefore')}</span>}
                </li>
              );
            })}
            {!allPeople && keptPeople.length > FILES_SHOWN && (
              <li style={{ boxShadow: 'inset 0 1px 0 var(--cth-line)' }}>
                <button type="button" onClick={() => setAllPeople(true)} style={{ padding: '4px 9px', border: 0, background: 'transparent', cursor: 'pointer', fontFamily: 'var(--cth-font-ui)', fontSize: 11, fontWeight: 600, color: 'var(--cth-indigo-text)' }}>
                  {t('askMe.mailFilesAll', { count: keptPeople.length })}
                </button>
              </li>
            )}
          </ul>
          {keptPeople.length < people.length && (
            <button type="button" onClick={() => setKeptPeople(people.map((_, i) => i))} disabled={busy} style={{ alignSelf: 'flex-start', padding: 0, border: 0, background: 'transparent', cursor: 'pointer', fontFamily: 'var(--cth-font-ui)', fontSize: 11, fontWeight: 600, color: 'var(--cth-indigo-text)' }}>
              {t('askMe.mailPeoplePutBack', { count: people.length - keptPeople.length })}
            </button>
          )}
        </div>
      )}
      {/* What else leaves with it (eng review D2): the owner approves seeing it. */}
      {(p.forward || (p.attachFrom?.length ?? 0) > 0) && (
        <div style={wide ? metaWide : meta}>
          {p.forward && (forwarding ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              {t('askMe.mailForwardsLead')}
              <EmailChip email={forwarding} words={fwdWords}>{fwdWords}</EmailChip>
              {t('askMe.mailForwardsWhole')}
            </div>
          ) : <div>{t('askMe.mailForwards')}</div>)}
          {(p.attachFrom?.length ?? 0) > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              {t('askMe.mailAttaches', { count: p.attachFrom!.length })}
              {p.attachFrom!.map((r, i) => {
                const from = linkOf(r.messageId ? { mailbox: r.mailbox, messageId: r.messageId } : null);
                const words = t('askMe.mailAttachesFrom', { n: i + 1 });
                return from && <EmailChip key={i} email={from} words={words}>{words}</EmailChip>;
              })}
            </div>
          )}
        </div>
      )}
      {kept.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <span style={{ ...label, display: 'flex', alignItems: 'center', gap: 5 }}>
            {t('askMe.mailFiles', { count: kept.length, from: isolate(keptFolders.join(', ')) })}
            <InfoTip text={t('askMe.mailFilesTip', { name })} />
          </span>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, borderRadius: 'var(--cth-r-md)', boxShadow: 'inset 0 0 0 1px var(--cth-line-2)' }}>
            {(allFiles ? kept : kept.slice(0, FILES_SHOWN)).map((i, row) => {
              const file = files[i];
              const st = fileState[i];
              return (
                <li key={i} style={{ display: 'flex', flexDirection: 'column', padding: '3px 6px 3px 9px', boxShadow: row ? 'inset 0 1px 0 var(--cth-line)' : undefined }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 24 }}>
                    <button
                      type="button"
                      className="cth-email-attachment"
                      onClick={() => void openFile(i)}
                      disabled={busy || st === 'opening'}
                      aria-label={t('emailTab.attachmentOpen', { name: file.name })}
                      style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, flex: 1, padding: 0, border: 0, background: 'transparent', cursor: st === 'opening' ? 'default' : 'pointer', fontFamily: 'var(--cth-font-ui)', fontSize: 11.5, textAlign: 'start' }}
                    >
                      <span aria-hidden style={{ color: 'var(--cth-ink-3)', display: 'grid' }}><Icon name="file" size={0.8125} /></span>
                      <span dir="auto" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--cth-indigo-text)' }}>{file.name}</span>
                      <span style={{ marginInlineStart: 'auto', flexShrink: 0, fontSize: 10.5, color: 'var(--cth-ink-3)' }}>{st === 'opening' ? t('emailTab.attachmentOpening') : sizeWords(file.size)}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setKept((k) => k.filter((x) => x !== i))}
                      disabled={busy}
                      aria-label={t('askMe.mailFileRemove', { name: file.name })}
                      title={t('askMe.mailFileRemove', { name: file.name })}
                      style={{ display: 'grid', placeItems: 'center', width: 22, height: 22, flexShrink: 0, padding: 0, border: 0, borderRadius: 'var(--cth-r-sm)', background: 'transparent', color: 'var(--cth-ink-3)', cursor: 'pointer' }}
                    >
                      <Icon name="x" size={0.75} />
                    </button>
                  </div>
                  {(st === 'gone' || st === 'failed') && (
                    <span role="status" style={{ paddingInlineStart: 20, fontSize: 11, lineHeight: '15px', color: 'var(--cth-ink-3)' }}>
                      {refusalWords(`${p.id}/${i}`, t(st === 'gone' ? 'askMe.mailFileGone' : 'emailTab.attachmentFailed'), t)}
                    </span>
                  )}
                </li>
              );
            })}
            {!allFiles && kept.length > FILES_SHOWN && (
              <li style={{ boxShadow: 'inset 0 1px 0 var(--cth-line)' }}>
                <button type="button" onClick={() => setAllFiles(true)} style={{ padding: '4px 9px', border: 0, background: 'transparent', cursor: 'pointer', fontFamily: 'var(--cth-font-ui)', fontSize: 11, fontWeight: 600, color: 'var(--cth-indigo-text)' }}>
                  {t('askMe.mailFilesAll', { count: kept.length })}
                </button>
              </li>
            )}
          </ul>
        </div>
      )}
      {kept.length < files.length && (
        <button type="button" onClick={() => setKept(files.map((_, i) => i))} disabled={busy} style={{ alignSelf: 'flex-start', padding: 0, border: 0, background: 'transparent', cursor: 'pointer', fontFamily: 'var(--cth-font-ui)', fontSize: 11, fontWeight: 600, color: 'var(--cth-indigo-text)' }}>
          {t('askMe.mailFilesPutBack', { count: files.length - kept.length })}
        </button>
      )}
      </CardPart>
      <CardPart n={4}>
      {/* The sender's asks, as the app's check found them, under the reply
          they judge and above what it promises (D18, D19). */}
      <ReplyAsks parts={readStoredParts(p.parts)} unchecked={p.partsUnchecked === true} edited={body !== p.body} heading={label} />
      {/* What the email promises for later: each becomes a card Michael keeps
          once it is sent (owner, 2026-11-27). */}
      {(p.promises?.length ?? 0) > 0 && (
        <div data-mail-promises style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <span style={{ ...label, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            {t('askMe.mailPromises')}
            <InfoTip text={t('askMe.mailPromisesTip', { name, manager: godName })} />
          </span>
          <ul style={{ margin: 0, paddingInlineStart: 16, display: 'flex', flexDirection: 'column', gap: 2, fontSize: 12.5, lineHeight: '18px', color: 'var(--cth-ink)' }}>
            {p.promises!.map((line, i) => <li key={i} dir="auto">{line}</li>)}
          </ul>
        </div>
      )}
      </CardPart>
      </CardSide>
      <CardSide side="write" wide={wide} label={t('askMe.sideMessage')}>
      <CardPart n={1}>
      <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        <span style={label}>{t('askMe.mailSubject')}</span>
        <input className="cth-input" value={subject} onChange={(e) => setSubject(e.target.value)} disabled={busy} dir="auto" style={field} />
      </label>
      </CardPart>
      <CardPart n={3}>
      <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        <span style={label}>{t('askMe.mailBody')}</span>
        {/* Wide, the message grows with its text and the card scrolls as one (M2). */}
        <GrowingTextarea className="cth-input" value={body} onChange={(e) => setBody(e.target.value)} disabled={busy} maxHeight={wide ? Infinity : 320} dir="auto" style={field} />
      </label>
      <WordsHere text={`${subject}\n${body}`} />
      {/* An email that offers times: ask for the first free times from now
          (owner, 2026-12-11). A link under the times it is about, so the
          card's three buttons keep one line on a narrow panel. */}
      {p.offersTimes && !asking && (
        <button type="button" data-mail-earlier onClick={() => void decide('changes', EARLIER_TIMES_NOTE)} disabled={busy} style={{ alignSelf: 'flex-start', padding: 0, border: 0, background: 'transparent', cursor: 'pointer', fontFamily: 'var(--cth-font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--cth-indigo-text)' }}>
          {t('askMe.mailEarlierTimes')}
        </button>
      )}
      {group && blank && (
        <div role="alert" style={{ fontSize: 11, lineHeight: '15px', color: 'var(--cth-coral-text)' }}>⚠ {blank}</div>
      )}
      {group && !keptPeople.length && (
        <div role="alert" style={{ fontSize: 11, lineHeight: '15px', color: 'var(--cth-coral-text)' }}>⚠ {t('askMe.mailNoPeople')}</div>
      )}
      {group && shownPerson && (
        <div data-mail-preview style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <button type="button" onClick={() => setPreviewing((v) => !v)} aria-expanded={previewing} style={{ alignSelf: 'flex-start', padding: 0, border: 0, background: 'transparent', cursor: 'pointer', fontFamily: 'var(--cth-font-ui)', fontSize: 11, fontWeight: 600, color: 'var(--cth-indigo-text)' }}>
            {t(previewing ? 'askMe.mailPreviewHide' : 'askMe.mailPreviewShow')}
          </button>
          {previewing && (
            <>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, ...label }}>
                {t('askMe.mailPreview')}
                <select className="cth-input" value={people.indexOf(shownPerson)} onChange={(e) => setPreviewOf(Number(e.target.value))} style={{ ...field, width: 'auto' }}>
                  {keptPeople.map((i) => <option key={i} value={i}>{people[i].name || people[i].email}</option>)}
                </select>
              </label>
              <div dir="auto" style={{ ...meta, whiteSpace: 'pre-wrap', padding: '6px 8px', borderRadius: 'var(--cth-r-md)', boxShadow: 'inset 0 0 0 1px var(--cth-line-2)' }}>
                <div style={{ fontWeight: 600, color: 'var(--cth-ink)' }}>{fillBlanks(subject, shownPerson)}</div>
                {fillBlanks(body, shownPerson)}
              </div>
            </>
          )}
        </div>
      )}
      </CardPart>
      </CardSide>
      <CardSide side="act" wide={wide}>
      {p.offerStanding && !EMPLOYEE && !group && !asking && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--cth-ink)' }}>
            <input type="checkbox" checked={standOn} onChange={(e) => setStandOn(e.target.checked)} disabled={busy} />
            {t('askMe.mailStanding')}
          </label>
          {standOn && (
            <input className="cth-input" value={kind} onChange={(e) => setKind(e.target.value)} disabled={busy} aria-label={t('askMe.mailStanding')} dir="auto" style={field} />
          )}
        </div>
      )}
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
      {/* A failed send says so right above the buttons, in view when wide (M4). */}
      {failed && !gone && (
        <div role="alert" style={{ fontSize: 11, lineHeight: '15px', color: 'var(--cth-coral-text)' }}>{refusalWords(p.id, t('askMe.mailFailed'), t)}</div>
      )}
      {goneLine && <WideGone line={goneLine} copy={() => `${subject}\n\n${body}`} />}
      {/* A card that left the board keeps its text; its buttons go off (2A). */}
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
            <PixelButton variant="primary" size="sm" disabled={busy} onClick={() => void decide('decline', whyNot.trim())}>{t('askMe.mailDecline')}</PixelButton>
          </>
        ) : (
          <>
            <PixelButton variant="secondary" size="sm" disabled={busy} onClick={() => setAsking('decline')}>{t('askMe.mailDecline')}</PixelButton>
            <PixelButton variant="secondary" size="sm" disabled={busy} onClick={() => setAsking('changes')}>{t('askMe.mailChanges')}</PixelButton>
            <PixelButton variant="primary" size="sm" disabled={busy || !subject.trim() || !body.trim() || (group && (!!blank || !keptPeople.length))} onClick={() => void decide('approve')}>{group ? t('askMe.approveCount', { count: keptPeople.length }) : t('askMe.approve')}</PixelButton>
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
