import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '@/design/theme';
import { departments } from '@/design/tokens';
import { useResolvedGodName } from '@/hooks/useResolvedGodName';
import type { ApprovedItem } from '@shared/ontology';
import { chapters, plainText, plainTitle, type HandbookDoc, type PlainTopic } from '@shared/ontologyPlain';
import type { WayProps } from './DictionaryWays';
import { Nothing } from './DictionaryWays';
import { Icon } from './Icon';
import { PixelButton } from './PixelButton';
import { StanceTag, topicDept, useTopicLook } from './plainParts';

/** Every entry, in chapters, like a book the business could hand to someone
 *  new (docs/designs/dictionary-screen.md, section 6). Save as PDF makes a file. */
export function HandbookWay({ dict, sel, onOpen }: WayProps) {
  const { t } = useTranslation();
  const godName = useResolvedGodName();
  const look = useTopicLook();
  const dark = useAppTheme() === 'dark';
  const [topic, setTopic] = useState<PlainTopic | null>(null);
  const [business, setBusiness] = useState('');
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => { void window.cth.getConfig().then((c) => setBusiness((c as { businessName?: string } | null)?.businessName?.trim() ?? '')).catch(() => undefined); }, []);
  const book = chapters(dict.items);
  const at = book.find((c) => c.topic === topic) ?? book[0];
  const title = business ? t('ontology.book.title', { business }) : t('ontology.book.titlePlain');
  if (!at) return <div className="cth-dict-way"><h1 className="cth-dict-h1">{title}</h1><Nothing>{t('ontology.when.empty', { godName })}</Nothing></div>;
  const c = look(at.topic);
  const stance = (i: ApprovedItem): string | undefined => (i.kind === 'rule' && i.plain?.stance ? t(`ontology.stance.${i.plain.stance}`) : undefined);
  const save = async (): Promise<void> => {
    if (state === 'saving') return;
    setState('saving');
    const doc: HandbookDoc = {
      title, lead: t('ontology.book.lead'),
      chapters: book.map((ch) => ({
        name: t(`ontology.topic.${ch.topic}`), say: t(`ontology.say.${ch.topic}`), color: departments[topicDept(ch.topic)].m,
        entries: ch.items.map((i) => ({ title: plainTitle(i, dict.named), text: plainText(i), ...(stance(i) ? { tag: stance(i)! } : {}) }))
      }))
    };
    const r = await window.cth.ontologyHandbook(doc).catch(() => null);
    setState(!r?.ok ? 'failed' : r.saved ? 'saved' : 'idle');
  };
  return (
    <div className="cth-dict-book">
      <div className="cth-dict-bookhead">
        <h1 dir="auto">{title}</h1>
        <p>{t('ontology.book.lead')}</p>
        <span role={state === 'failed' ? 'alert' : 'status'} style={{ fontSize: 12.5, color: state === 'failed' ? 'var(--cth-coral-text)' : 'var(--cth-green-text)' }}>{state === 'saved' ? t('ontology.book.saved') : state === 'failed' ? t('ontology.book.failed') : ''}</span>
        <PixelButton variant="secondary" size="lg" disabled={state === 'saving'} onClick={() => void save()}>{t(state === 'saving' ? 'ontology.book.saving' : 'ontology.book.save')}</PixelButton>
      </div>
      <div className="cth-dict-pages">
        <div className="cth-dict-left" style={{ background: c.main, ['--rule' as string]: dark ? 'rgba(255, 255, 255, .16)' : 'rgba(30, 27, 46, .14)' }}>
          <Icon name={c.icon} size={3} />
          <h2>{t(`ontology.topic.${at.topic}`)}</h2>
          <p>{t(`ontology.say.${at.topic}`)}</p>
          <nav aria-label={t('ontology.book.contents')}>
            {book.map((ch) => (
              <button key={ch.topic} type="button" aria-current={ch.topic === at.topic} onClick={() => { setTopic(ch.topic); page.current?.scrollTo(0, 0); }}>
                <span>{t(`ontology.topic.${ch.topic}`)}</span><span>{ch.items.length}</span>
              </button>
            ))}
          </nav>
        </div>
        <div ref={page} className="cth-dict-right">
          {at.items.map((i) => (
            <button key={i.id} type="button" className="cth-dict-ent" aria-expanded={sel === i.id} onClick={() => onOpen(i.id)}>
              <span className="cth-dict-ent-name"><b dir="auto">{plainTitle(i, dict.named)}</b>{i.kind === 'rule' && i.plain?.stance && <StanceTag stance={i.plain.stance} small>{stance(i)}</StanceTag>}</span>
              {plainText(i) && <span dir="auto" className="cth-dict-ent-text">{plainText(i)}</span>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
