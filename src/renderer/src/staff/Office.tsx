import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { OfficeView, StaffState } from '@shared/officeDoor';
import { AgentDetailPanel } from '@/components/AgentDetailPanel';
import { FileTabView } from '@/components/FileTabView';
import { PixelButton } from '@/components/PixelButton';
import { PulseView } from '@/components/pulse/PulseView';
import { SidebarSplitter } from '@/components/SidebarSplitter';
import { TaskDetailOverlay } from '@/components/TaskDetailOverlay';
import { TasksKanban } from '@/components/TasksKanban';
import { WordPop } from '@/components/WordPop';
import { useCardCentered, useDockCentered } from '@/hooks/useCenter';
import { useFindKeys } from '@/components/FindBox';
import { useHarnessConfig } from '@/hooks/useHarnessConfig';
import { StudioStage } from '@/scene/studio/StudioStage';
import { BottomBar } from '@/shell/BottomBar';
import { NeedsYouBoard } from '@/shell/NeedsYouBoard';
import { NeedsYouRail, RAIL_W } from '@/shell/NeedsYouRail';
import { NEEDS_YOU_PILL_ID, columnEscAction, columnLocked, focusNeedsYouPill } from '@/shell/rightColumn';
import { NeedsYouStrip, TopBar } from '@/shell/TopBar';
import { useNeedsYou } from '@/shell/useNeedsYou';
import { CARD_CENTER_ID, DOCK_CENTER_ID, cardStrip, panelCentered } from '@/shell/wideCenter';
import { useStore } from '@/store/store';
import { StaffSettings } from './StaffSettings';

/** The office as someone who works there sees it: App.tsx's layout and its
 *  screens, without what belongs to the whole office. */
export function Office({ view, state }: { view: OfficeView; state: StaffState }) {
  const { t } = useTranslation();
  const config = useHarnessConfig();
  const floorView = useStore((s) => s.floorView);
  const rightColumn = useStore((s) => s.rightColumn);
  const panelWide = useStore((s) => s.panelWide);
  // Never Michael: his panel is the whole office's. Clicking him opens their conversation.
  const agent = useStore((s) => [...s.agents, ...s.restorableAgents].find((a) => a.id === s.selectedId && !a.isGod));
  const [settings, setSettings] = useState(false);
  const columnMinimized = useStore((s) => s.columnMinimized);
  const sidebarWidth = useStore((s) => s.sidebarWidth);
  const setSidebarWidth = useStore((s) => s.setSidebarWidth);
  const note = useStore((s) => s.wideCardNote);
  const feed = useNeedsYou();
  const here = state.status === 'in';
  const { runs } = view.me;
  const [vpWidth, setVpWidth] = useState(window.innerWidth);
  useEffect(() => {
    const on = (): void => setVpWidth(window.innerWidth);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);

  // As on the owner's screen: open while something waits, and once nothing
  // does the next click beside it closes it.
  const locked = runs && columnLocked(feed.status, feed.count);
  useEffect(() => { if (locked && rightColumn === 'closed') useStore.getState().setRightColumn('board', { claim: false }); }, [locked, rightColumn]);
  const columnRef = useRef<HTMLDivElement>(null);
  const allClear = rightColumn === 'board' && floorView === 'office' && feed.status === 'ready' && feed.count === 0;
  useEffect(() => {
    if (!allClear) return;
    const onDown = (e: PointerEvent): void => {
      const target = e.target as Element | null;
      if (!target || columnRef.current?.contains(target) || target.closest(`#${NEEDS_YOU_PILL_ID}, #${CARD_CENTER_ID}, .cth-splitter, [data-needs-you-rail]`)) return;
      useStore.getState().setRightColumn('closed');
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [allClear]);

  // Someone who only views has no board, only the panel of who they clicked.
  const person = rightColumn === 'person' && !!agent;
  const columnOpen = person || (runs && rightColumn !== 'closed');
  const columnView = floorView === 'office' || floorView === 'file';
  const columnShown = columnOpen && columnView;
  const barHidden = floorView === 'pulse' || floorView === 'file';
  useFindKeys();
  const dockWide = useDockCentered();
  const wide = panelCentered({ panelWide, panelOpen: columnShown && person, dockCentered: dockWide });
  const cardWide = useCardCentered();
  const cardStripOn = cardWide && cardStrip(vpWidth, sidebarWidth);
  const railed = !wide && ((columnMinimized && runs) || cardStripOn);
  const columnW = railed ? RAIL_W : sidebarWidth;
  const stageRef = useRef<HTMLDivElement>(null);
  useEffect(() => { stageRef.current?.toggleAttribute('inert', wide || dockWide || cardWide); }, [wide, dockWide, cardWide]);
  if (!config) return null;
  const scrim = <div aria-hidden className="cth-wide-scrim" style={{ position: 'absolute', inset: 0, zIndex: 190, background: 'var(--cth-backdrop)', ...(columnShown && !wide ? { insetInlineEnd: columnW + 16 } : {}) }} />;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: '100vw', height: '100vh', overflow: 'clip', background: 'var(--cth-bg)' }}>
      <TopBar onOpenSettings={() => setSettings(true)} />
      {!here && (
        <div role="alert" style={{ flexShrink: 0, padding: '8px 16px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, background: 'var(--cth-amber-soft)', color: 'var(--cth-amber-text)', fontFamily: 'var(--cth-font-ui)', fontSize: 13, lineHeight: '19px' }}>
          <span>{t(state.status === 'version' ? 'staff.versionBody' : 'staff.awayBody')}</span>
          {state.status !== 'version' && <PixelButton variant="secondary" size="sm" onClick={() => void window.staff.again()}>{t('staff.tryNow')}</PixelButton>}
        </div>
      )}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', position: 'relative' }}>
        <div ref={stageRef} style={{ flex: 1, minHeight: 0, minWidth: 0, position: 'relative', background: 'var(--cth-bg)' }}>
          <StudioStage config={config} bleed={columnShown ? columnW + 10 : 0} />
          {(floorView === 'tasks' || barHidden) && (
            <div style={{ position: 'absolute', inset: 0, zIndex: 50, display: 'flex', flexDirection: 'column', paddingBottom: view.me.mayAsk && !barHidden ? 96 : 0, background: 'var(--cth-bg)' }}>
              {floorView === 'tasks' && <TasksKanban />}
              {floorView === 'pulse' && <PulseView />}
              {floorView === 'file' && <FileTabView />}
            </div>
          )}
          <div style={{ display: barHidden ? 'none' : 'contents' }}><BottomBar /></div>
        </div>
        {columnShown && !railed && !wide && <SidebarSplitter width={sidebarWidth} onChange={setSidebarWidth} viewportWidth={vpWidth} />}
        {columnOpen && (
          <div
            ref={columnRef}
            data-right-column
            data-wide-panel={wide || undefined}
            className="cth-col-in"
            onKeyDown={(e) => {
              const target = e.target as HTMLElement;
              const field = target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement ? target : null;
              const action = columnEscAction({ key: e.key, defaultPrevented: e.defaultPrevented, inColumn: e.currentTarget.contains(target), fieldHasText: !!field?.value.trim(), locked, wide });
              if (action === 'none') return;
              e.preventDefault();
              if (action === 'blur') { field?.blur(); e.currentTarget.querySelector<HTMLElement>('[data-needs-you-heading]')?.focus(); return; }
              if (action === 'collapse') { useStore.getState().setPanelWide(false); return; }
              useStore.getState().setRightColumn('closed');
              focusNeedsYouPill();
            }}
            style={{
              flexShrink: 0, minHeight: 0, display: columnShown && !railed ? 'flex' : 'none', flexDirection: 'column', overflow: 'hidden',
              ...(wide ? { position: 'absolute', top: 12, bottom: 12, left: '10%', right: '10%', zIndex: 200, margin: 0 } : { position: 'relative', width: sidebarWidth, zIndex: 60, margin: '4px 6px 0 0' })
            }}
          >
            {!person ? <NeedsYouBoard /> : (
              <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 10, padding: '12px 12px 0' }}>
                {runs && <NeedsYouStrip />}
                <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}><AgentDetailPanel agent={agent!} /></div>
              </div>
            )}
          </div>
        )}
        {columnShown && railed && <NeedsYouRail />}
        {(wide || dockWide || cardWide) && scrim}
        {/* Michael's conversation and a long card are drawn here while wide (App.tsx). */}
        <div id={DOCK_CENTER_ID} style={{
          position: 'absolute', top: 12, bottom: 12, zIndex: 200,
          ...(columnShown ? { insetInlineStart: 24, insetInlineEnd: columnW + 28 } : { insetInlineStart: '10%', insetInlineEnd: '10%' }),
          display: dockWide ? 'flex' : 'none', flexDirection: 'column', pointerEvents: 'none'
        }} />
        <div id={CARD_CENTER_ID} style={{
          position: 'absolute', top: 12, bottom: 12, zIndex: 200,
          ...(columnShown && !cardStripOn ? { insetInlineStart: 24, insetInlineEnd: columnW + 28 } : { insetInlineStart: '10%', insetInlineEnd: cardStripOn ? `max(10%, ${columnW + 28}px)` : '10%' }),
          display: cardWide ? 'flex' : 'none', flexDirection: 'column', pointerEvents: 'none'
        }} />
        <div role="status" aria-live="polite" className="cth-sr-only">{note?.text ?? ''}</div>
        {/* The panel's place stays while it is wide, so the office keeps its size. */}
        {wide && <div aria-hidden style={{ width: sidebarWidth + 6, flexShrink: 0 }} />}
      </div>
      <TaskDetailOverlay />
      <WordPop />
      {settings && <StaffSettings onClose={() => setSettings(false)} />}
    </div>
  );
}
