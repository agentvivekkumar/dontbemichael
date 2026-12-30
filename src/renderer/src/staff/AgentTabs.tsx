import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { fileTitle, kindOf } from '@shared/askFiles';
import type { AccessItem } from '@shared/agentAccess';
import type { OfficeFile } from '@shared/officeDoor';
import { RESEARCH_ID } from '@shared/research';
import { useScheduledJobs } from '@/components/ScheduledJobs';
import { SENDING_LABEL_KEY } from '@/components/sendingLabels';
import { whenText } from '@/components/triggers/ScheduleList';
import { TriggerCard } from '@/components/triggers/ui';
import { officeFileId, useOfficeAway, useOfficeProfile } from '@/shell/employee';
import { useStore, type Agent } from '@/store/store';
import { hint, problem, useWhen } from './parts';

/** An agent's Access and Files as someone who works in the office sees them,
 *  in the agent's own panel (components/AgentDetailPanel.tsx). */

/** The Access tab's sections, read only: the owner decides what an agent may use. */
export function AgentAccess({ agent }: { agent: Agent }) {
  const { t } = useTranslation();
  const profile = useOfficeProfile(agent.id);
  const jobs = useScheduledJobs(agent.id);
  const { name } = agent;
  if (!profile) return null;
  const of = (kinds: AccessItem['kind'][]) => profile.access.filter((i) => kinds.includes(i.kind));
  const email = of(['mailbox', 'send-only']);
  const connectors = of(['connector', 'quickbooks', 'whatsapp', 'google']);
  const connector = (i: AccessItem): [string, string] =>
    i.kind === 'quickbooks' ? ['QuickBooks', t(i.changes ? 'capabilities.booksCanChange' : 'capabilities.booksReadOnly')]
      : i.kind === 'whatsapp' ? [t('whatsapp.title'), '']
        : i.kind === 'google' ? [t('google.title'), i.email]
          : [i.kind === 'connector' ? i.key : '', ''];
  const section = (title: string, blurb: string, rows: Array<[string, string]>, none: string): ReactNode => (
    <TriggerCard title={title} blurb={blurb} summary={rows.length || t('capabilities.schedulesNone')} defaultOpen={rows.length > 0}>
      {!rows.length && <span style={hint}>{none}</span>}
      {rows.map(([what, how], i) => (
        <div key={`${what} ${i}`} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '2px 12px', padding: '7px 0', fontSize: 13, lineHeight: '18px', ...(i ? { borderTop: '1px solid var(--cth-line)' } : {}) }}>
          <span dir="auto" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{what}</span>
          <span style={{ color: 'var(--cth-ink-3)' }}>{how}</span>
        </div>
      ))}
    </TriggerCard>
  );
  return (
    <div style={{ flex: 1, minWidth: 0, overflowY: 'auto', padding: 14 }}>
      {agent.id === RESEARCH_ID ? <p style={{ ...hint, margin: 0 }}>{t('capabilities.research', { name })}</p> : <>
        {section(t('capabilities.email'), t('capabilities.emailBlurb', { name }), email.map((i) => ('address' in i ? [i.address, t(SENDING_LABEL_KEY[i.sending])] : ['', ''])), t('capabilities.emailNone', { name }))}
        {section(t('capabilities.connectors'), t('staff.connectorsBlurb', { name }), connectors.map(connector), t('staff.connectorsNone'))}
        {section(t('capabilities.integrations'), t('staff.integrationsBlurb', { name }), profile.connections.map((c) => [c.label, t(c.level === 'read' ? 'capabilities.booksReadOnly' : 'capabilities.integrationCanChange')]), t('staff.connectorsNone'))}
        {section(t('capabilities.schedules'), t('staff.jobsBlurb', { name }), jobs.map((j) => [j.label, j.enabled ? whenText(j, t) : t('scheduledJobs.paused')]), t('scheduledJobs.none'))}
      </>}
    </div>
  );
}

/** The agent's own folder, newest first. A file opens in a tab, as it does for the owner. */
export function AgentFiles({ agent }: { agent: Agent }) {
  const { t } = useTranslation();
  const when = useWhen();
  const here = !useOfficeAway();
  const [files, setFiles] = useState<OfficeFile[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!here) return;
    let alive = true;
    void window.staff.ask('files', { agent: agent.id }).then((r) => { if (!alive) return; if (r.ok && r.files) { setFiles(r.files); setFailed(false); } else setFailed(true); });
    return () => { alive = false; };
  }, [here, agent.id]);
  const open = (f: OfficeFile): void => useStore.getState().openFileTab({ id: officeFileId({ agent: agent.id, path: f.path }), title: fileTitle(f.path), kind: kindOf(f.path), who: { assignee: agent.id } });
  return (
    <div style={{ flex: 1, minWidth: 0, overflowY: 'auto', padding: '4px 0 14px' }}>
      {failed && here && <div role="alert" style={{ ...problem, padding: '10px 14px' }}>{t('staff.fileFailed')}</div>}
      {files && !files.length && <p style={{ ...hint, margin: 0, padding: '14px' }}>{t('staff.noFiles', { name: agent.name })}</p>}
      {files?.map((f, i) => {
        const dir = f.path.slice(0, -f.name.length).replace(/\/$/, '');
        return (
          <button key={f.path} type="button" className="cth-staff-row" disabled={!here} onClick={() => open(f)} style={{ padding: '10px 14px', ...(i ? { borderTop: '1px solid var(--cth-line)' } : {}) }}>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span dir="auto" style={{ display: 'block', fontSize: 13, lineHeight: '18px', overflowWrap: 'anywhere' }}>{f.name}</span>
              {dir && <span dir="auto" style={{ ...hint, display: 'block', fontSize: 12, lineHeight: '17px' }}>{dir}</span>}
            </span>
            <span style={{ ...hint, flexShrink: 0, fontSize: 12 }}>{when(f.at)}</span>
          </button>
        );
      })}
    </div>
  );
}
