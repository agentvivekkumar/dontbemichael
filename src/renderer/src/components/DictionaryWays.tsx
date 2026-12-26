import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useResolvedGodName } from '@/hooks/useResolvedGodName';
import type { ApprovedItem } from '@shared/ontology';
import { PLAIN_TOPICS, cardRound, plainText, type PlainStance, type PlainTopic } from '@shared/ontologyPlain';
import { DictionarySearch, type Dictionary } from './dictionaryParts';
import { Icon } from './Icon';
import { PixelButton } from './PixelButton';
import { StanceTag, TopicDot, stanceLook, useTopicLook } from './plainParts';

/**
 * The Dictionary's easy screens (owner, 2026-12-25: the list "still looks like
 * an ocean of text"; docs/designs/dictionary-screen.md, section 6): by what
 * happens, as house rules, and as quick cards. Each shows only short lines the
 * owner approved; the full words open beside them.
 */

export interface WayProps {
  dict: Dictionary;
  sel: string | null;
  onOpen: (id: string) => void;
  /** Entries this screen can't show yet, and where to read them. */
  onAll: () => void;
}

export function WayHead({ title, lead }: { title: string; lead: string }) {
  return (
    <>
      <h1 dir="auto" className="cth-dict-h1">{title}</h1>
      <p className="cth-dict-lead">{lead}</p>
    </>
  );
}

/** What this screen leaves out, said plainly, with the way to it. */
function Rest({ count, onAll }: { count: number; onAll: () => void }) {
  const { t } = useTranslation();
  if (!count) return null;
  return <button type="button" className="cth-dict-rest" onClick={onAll}>{t('ontology.when.rest', { count })}</button>;
}

/** Nothing to show here yet: why, in one line. */
export const Nothing = ({ children }: { children: ReactNode }) => <p role="status" className="cth-dict-nothing">{children}</p>;

/** "What happens when": the situations the entries decide, and what the team does then. */
export function WhenWay({ dict, sel, onOpen, onAll }: WayProps) {
  const { t } = useTranslation();
  const godName = useResolvedGodName();
  const [q, setQ] = useState('');
  const [topic, setTopic] = useState<PlainTopic | null>(null);
  const rows = dict.items.filter((i) => i.plain?.when);
  const topics = PLAIN_TOPICS.filter((x) => rows.some((i) => i.plain!.topic === x));
  const at = topic && topics.includes(topic) ? topic : null;
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = rows.filter((i) => {
    const text = [i.plain!.when, i.plain!.then, i.name, i.plain!.short, i.definition, i.text, ...(i.aliases ?? [])].join(' ').toLowerCase();
    return (!at || i.plain!.topic === at) && words.every((w) => text.includes(w));
  }).sort((a, b) => PLAIN_TOPICS.indexOf(a.plain!.topic) - PLAIN_TOPICS.indexOf(b.plain!.topic) || a.plain!.when!.localeCompare(b.plain!.when!));
  return (
    <div className="cth-dict-way" style={{ maxWidth: 1000 }}>
      <WayHead title={t('ontology.when.title')} lead={t('ontology.when.lead')} />
      {rows.length > 0 && <>
        <div style={{ maxWidth: 680, margin: '20px 0 14px', display: 'flex' }}><DictionarySearch big value={q} onChange={setQ} label={t('ontology.when.search')} /></div>
        {topics.length > 1 && (
          <div role="group" aria-label={t('ontology.plain.topic')} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
            {[null, ...topics].map((x) => (
              <button key={x ?? 'all'} type="button" className="cth-dict-pill" aria-pressed={at === x} onClick={() => setTopic(x)}>{t(x ? `ontology.topic.${x}` : 'ontology.when.everything')}</button>
            ))}
          </div>
        )}
      </>}
      <ul role="list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {shown.map((i) => (
          <li key={i.id}>
            <button type="button" className="cth-dict-sit" aria-expanded={sel === i.id} onClick={() => onOpen(i.id)}>
              <TopicDot topic={i.plain!.topic} />
              <span dir="auto" className="cth-dict-sit-when">{i.plain!.when}</span>
              <StanceTag stance={i.plain!.stance ?? 'always'}>{i.plain!.then}</StanceTag>
            </button>
          </li>
        ))}
      </ul>
      {rows.length > 0 && !shown.length && <Nothing>{t('ontology.when.nothing', { godName })}</Nothing>}
      {!rows.length && <Nothing>{t(dict.items.length ? 'ontology.when.writing' : 'ontology.when.empty', { godName })}</Nothing>}
      {!q && !at && <Rest count={dict.items.length - rows.length} onAll={onAll} />}
    </div>
  );
}

const COLUMNS: PlainStance[] = ['ask', 'never', 'always'];

/** "House rules": what they ask first, never do and always do, then the words they share. */
export function RulesWay({ dict, sel, onOpen }: WayProps) {
  const { t } = useTranslation();
  const look = useTopicLook();
  const godName = useResolvedGodName();
  const rules = dict.items.filter((i) => i.kind === 'rule');
  const words = dict.items.filter((i) => i.kind === 'term').sort((a, b) => a.name.localeCompare(b.name));
  // A rule nobody has sorted yet is still a rule: it shows in full below.
  const plain = rules.filter((i) => i.plain?.stance);
  const other = rules.filter((i) => !i.plain?.stance);
  return (
    <div className="cth-dict-way" style={{ maxWidth: 1180 }}>
      <WayHead title={t('ontology.rules.title')} lead={t('ontology.rules.lead')} />
      {!rules.length && <Nothing>{t('ontology.rules.none', { godName })}</Nothing>}
      {plain.length > 0 && (
        <div className="cth-dict-cols">
          {COLUMNS.map((s) => {
            const mine = plain.filter((i) => i.plain!.stance === s).sort((a, b) => a.plain!.short.localeCompare(b.plain!.short));
            return mine.length > 0 && (
              <section key={s} data-dict-col={s} style={{ background: stanceLook(s).soft }}>
                <div className="cth-dict-count">{mine.length}</div>
                <h2>{t(`ontology.rules.${s}`, { count: mine.length })}</h2>
                {mine.map((i) => (
                  <button key={i.id} type="button" aria-expanded={sel === i.id} onClick={() => onOpen(i.id)}>
                    <Icon name={stanceLook(s).icon} size={1.05} style={{ flexShrink: 0, color: stanceLook(s).ink }} /><span dir="auto">{i.plain!.short}</span>
                  </button>
                ))}
              </section>
            );
          })}
        </div>
      )}
      {other.length > 0 && (
        <section className="cth-dict-block">
          <h2>{t(plain.length ? 'ontology.rules.more' : 'ontology.list.rules')}</h2>
          {other.map((i) => <button key={i.id} type="button" className="cth-dict-full" aria-expanded={sel === i.id} onClick={() => onOpen(i.id)}><span dir="auto">{i.text || i.name}</span></button>)}
        </section>
      )}
      {words.length > 0 && (
        <section className="cth-dict-block">
          <h2>{t('ontology.rules.words', { count: words.length })}</h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {words.map((i) => {
              const c = look(i.plain?.topic);
              return (
                <button key={i.id} type="button" className="cth-dict-chip" aria-expanded={sel === i.id} onClick={() => onOpen(i.id)} style={{ background: c.soft, ['--ring' as string]: c.ink }}>
                  <i aria-hidden style={{ background: c.ink }} /><span dir="auto">{i.name}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

/** "Quick cards": does the team work the way the owner thinks? Nothing is saved
 *  or sent: an answer the owner disagrees with is changed on its entry. */
export function CardsWay({ dict, onOpen, onEdit }: WayProps & { onEdit: (id: string) => void }) {
  const { t } = useTranslation();
  const godName = useResolvedGodName();
  const look = useTopicLook();
  const [seen, setSeen] = useState<string[]>([]);
  const [round, setRound] = useState<string[]>(() => cardRound(dict.items, []));
  const [at, setAt] = useState(0);
  const [said, setSaid] = useState<Record<string, 'yes' | 'no'>>({});
  const named = useMemo(() => new Map(dict.items.map((i) => [i.id, i])), [dict.items]);
  // An entry retired or changed meanwhile leaves the round.
  const cards = round.map((id) => named.get(id)).filter((i): i is ApprovedItem => !!i?.plain?.question);
  const some = dict.items.some((i) => i.plain?.question);
  const again = (): void => {
    const next = [...new Set([...seen, ...round])];
    const all = dict.items.filter((i) => i.plain?.question).map((i) => i.id);
    const start = all.every((id) => next.includes(id)) ? [] : next;
    setSeen(start); setRound(cardRound(dict.items, start)); setAt(0); setSaid({});
  };
  if (!some) return <div className="cth-dict-way"><WayHead title={t('ontology.cards.title')} lead={t('ontology.cards.lead')} /><Nothing>{t(dict.items.length ? 'ontology.when.writing' : 'ontology.when.empty', { godName })}</Nothing></div>;
  // The questions came after the screen opened, or all of this round's went.
  if (!cards.length) return <div className="cth-dict-way"><WayHead title={t('ontology.cards.title')} lead={t('ontology.cards.lead')} /><div style={{ marginTop: 20 }}><PixelButton variant="primary" size="lg" onClick={again}>{t('ontology.cards.start')}</PixelButton></div></div>;
  const card = cards[at];
  if (!card) {
    const other = cards.filter((i) => said[i.id] && said[i.id] !== i.plain!.answer);
    return (
      <div className="cth-dict-deck" style={{ background: look('other').soft }}>
        <div className="cth-dict-card" key="end">
          <h1 tabIndex={-1} ref={focusOnce} dir="auto">{t(other.length ? 'ontology.cards.endSome' : 'ontology.cards.endAll', { same: cards.length - other.length, count: cards.length })}</h1>
          {other.length > 0 && <>
            <p className="cth-dict-answer">{t('ontology.cards.endHow')}</p>
            <div style={{ marginTop: 8 }}>{other.map((i) => <button key={i.id} type="button" className="cth-dict-full" onClick={() => onOpen(i.id)}><span dir="auto">{i.plain!.question}</span></button>)}</div>
          </>}
          <div className="cth-dict-acts"><PixelButton variant="primary" size="lg" style={bigBtn} onClick={again}>{t('ontology.cards.again')}</PixelButton></div>
        </div>
      </div>
    );
  }
  const p = card.plain!;
  const mine = said[card.id];
  const same = mine === p.answer;
  const c = look(p.topic);
  return (
    <div className="cth-dict-deck" style={{ background: c.soft }}>
      <div className="cth-dict-deckhead">
        <span>{t('ontology.cards.at', { place: at + 1, total: cards.length })}</span>
        <div aria-hidden style={{ flex: 1, display: 'flex', gap: 5 }}>{cards.map((i, n) => <i key={i.id} style={{ flex: 1, height: 5, borderRadius: 'var(--cth-r-pill)', background: n <= at ? 'var(--cth-ink)' : 'color-mix(in srgb, var(--cth-ink) 16%, transparent)' }} />)}</div>
        <span>{t('ontology.cards.time', { count: Math.max(1, Math.round((cards.length * 15) / 60)) })}</span>
      </div>
      <div className="cth-dict-card" key={`${card.id}:${mine ?? ''}`} data-dict-card={card.id}>
        <TopicDot topic={p.topic} size={64} />
        {!mine ? <>
          <h1 tabIndex={-1} ref={at > 0 ? focusOnce : undefined} dir="auto">{p.question}</h1>
          <div className="cth-dict-acts">
            {(['yes', 'no'] as const).map((a) => <PixelButton key={a} variant="secondary" size="lg" style={{ ...bigBtn, minWidth: 120 }} onClick={() => setSaid({ ...said, [card.id]: a })}>{t(`ontology.answer.${a}`)}</PixelButton>)}
          </div>
        </> : <>
          <p className="cth-dict-verdict" role="status" style={{ color: same ? 'var(--cth-green-text)' : 'var(--cth-amber-text)' }}>
            <Icon name={same ? 'check' : 'help'} size={1.05} />{t(same ? 'ontology.cards.same' : 'ontology.cards.differs')}
          </p>
          <h1 tabIndex={-1} ref={focusOnce}>{t(`ontology.answer.${p.answer!}`)}</h1>
          {p.stance && <div style={{ marginTop: 12 }}><StanceTag stance={p.stance}>{p.then || t(`ontology.stance.${p.stance}`)}</StanceTag></div>}
          <p className="cth-dict-answer" dir="auto">{card.kind === 'term' ? <><b>{card.name}.</b> {plainText(card)}</> : plainText(card)}</p>
          <div className="cth-dict-acts">
            <PixelButton variant="primary" size="lg" style={bigBtn} onClick={() => setAt(at + 1)}>{t('ontology.cards.next')}</PixelButton>
            <PixelButton variant="secondary" size="lg" style={bigBtn} onClick={() => onEdit(card.id)}>{t('ontology.cards.change')}</PixelButton>
          </div>
        </>}
      </div>
      <p className="cth-dict-foot">{t('ontology.cards.foot')}</p>
    </div>
  );
}

const bigBtn = { height: 48, padding: '0 24px', fontSize: 15 };
/** The new card is read from its heading; no answer is focused for the owner. */
const focusOnce = (el: HTMLElement | null): void => { el?.focus({ preventScroll: true }); };
