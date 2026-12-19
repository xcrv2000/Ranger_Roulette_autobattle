import { useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  MAX_LOSSES,
  MAX_ORDINARY_ACCESSORIES,
  TARGET_WINS,
  enterForge,
  forgeOffer,
  getAccessoryDef,
  getCardDef,
  getDisplayWheelOrder,
  getEffectiveBurnCost,
  getExecutionWheelOrder,
  getGunRelicDef,
  getMergeableGroupsInWheel,
  manualMergeInWheel,
  moveBullet,
  openMailbox,
  resolvePendingAccessory,
  takeMailBullet,
  toggleInspirationTag,
  type BulletTag,
  type CardDef,
  type GunRelicId,
  type RunState,
  type StarLevel,
} from '@rr/shared';
import { sfx } from '../utils/sound';
import { trackTelemetryEvent } from '../utils/storage';
import { UI_TEXT } from '../utils/uiText';
import { AccessoryIcon } from './AccessoryIcon';
import { BulletIconTile } from './BulletIconTile';

interface LabViewProps {
  run: RunState;
  matching: boolean;
  soundOn: boolean;
  onUpdateRun: (next: RunState) => void;
  onStartBattle: () => void;
  onToggleSound: () => void;
  onOpenCodex: () => void;
  onOpenTutorial: () => void;
  onBackToTitle: () => void;
  onInspectCard: (card: CardDef, star: StarLevel) => void;
  onInspectAccessory: (accessoryId: string) => void;
  onInspectGunRelic: (gunRelicId: GunRelicId) => void;
}

export function LabView({
  run,
  matching,
  soundOn,
  onUpdateRun,
  onStartBattle,
  onToggleSound,
  onOpenCodex,
  onOpenTutorial,
  onBackToTitle,
  onInspectCard,
  onInspectAccessory,
  onInspectGunRelic,
}: LabViewProps) {
  const [selectedBulletUid, setSelectedBulletUid] = useState<string | null>(null);
  const [selectedMailOfferId, setSelectedMailOfferId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    wheelIndex: number;
    insertIndex: number;
  } | null>(null);
  const [selectedForgeOfferId, setSelectedForgeOfferId] = useState<string | null>(null);
  const [burnSelection, setBurnSelection] = useState<string[]>([]);
  const [showInspDrawer, setShowInspDrawer] = useState(false);
  const [showSkipLabActionConfirm, setShowSkipLabActionConfirm] = useState(false);
  const [showSkipMailConfirm, setShowSkipMailConfirm] = useState(false);
  const [showSkipInspConfirm, setShowSkipInspConfirm] = useState(false);
  const [showMenuDrawer, setShowMenuDrawer] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // 锻造卡片长按计时器（360ms 触发完整详情展开，并抑制松手误选中）
  const forgeHoldTimerRef = useRef<number | null>(null);
  const forgeSuppressClickUntilRef = useRef<number>(0);
  const forgeHoldStartPosRef = useRef<{ x: number; y: number } | null>(null);

  const clearForgeHold = () => {
    if (forgeHoldTimerRef.current !== null) {
      window.clearTimeout(forgeHoldTimerRef.current);
      forgeHoldTimerRef.current = null;
    }
    forgeHoldStartPosRef.current = null;
  };

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2000);
  };

  const mutateRun = (fn: (draft: RunState) => void) => {
    const draft = structuredClone(run);
    fn(draft);
    onUpdateRun(draft);
  };

  const executionOrder = useMemo(() => getExecutionWheelOrder(run), [run]);
  const gunRelicDef = getGunRelicDef(run.gunRelic);

  const displayWheelIndices = useMemo(() => getDisplayWheelOrder(run), [run]);

  const activeForgeOffer = useMemo(
    () => run.lab.forgeOffers.find((o) => o.offerId === selectedForgeOfferId && !o.claimed) ?? null,
    [run.lab.forgeOffers, selectedForgeOfferId],
  );
  const activeForgeRequired = activeForgeOffer
    ? getEffectiveBurnCost(run, activeForgeOffer)
    : 0;

  const isTargetHighlighting = Boolean(selectedBulletUid || selectedMailOfferId);

  const selectedCardDef = useMemo(() => {
    if (selectedMailOfferId) {
      const m = run.lab.mailBullets.find((x) => x.offerId === selectedMailOfferId);
      return m ? getCardDef(m.cardId) : undefined;
    }
    if (selectedBulletUid) {
      for (const w of run.wheels) {
        const b = w.bullets.find((x) => x.uid === selectedBulletUid);
        if (b) return getCardDef(b.cardId);
      }
    }
    return undefined;
  }, [run.lab.mailBullets, run.wheels, selectedBulletUid, selectedMailOfferId]);

  const lastExecutionWheelIdx =
    executionOrder.length > 0 ? executionOrder[executionOrder.length - 1] : 2;

  const handleOpenMailbox = () => {
    sfx.click();
    let ok = false;
    mutateRun((draft) => {
      const res = openMailbox(draft);
      ok = res.ok;
      if (!res.ok && res.error) showToast(res.error);
    });
    if (ok) {
      trackTelemetryEvent({
        playerId: run.playerId,
        eventType: 'lab_mailbox',
        day: run.day,
        wins: run.wins,
      });
    }
  };

  const isForgeLockedDay1 = run.day <= 1;
  const remainingMailCount = useMemo(
    () => run.lab.mailBullets.filter((m) => !m.taken).length,
    [run.lab.mailBullets],
  );
  const hasEarlyRemainingMail =
    run.lab.mode === 'mailbox' && run.gunRelic === null && remainingMailCount > 0;

  const handleEnterForge = () => {
    if (isForgeLockedDay1) return;
    sfx.click();
    setSelectedBulletUid(null);
    setSelectedMailOfferId(null);
    let ok = false;
    mutateRun((draft) => {
      const res = enterForge(draft);
      ok = res.ok;
      if (!res.ok && res.error) showToast(res.error);
    });
    if (ok) {
      trackTelemetryEvent({
        playerId: run.playerId,
        eventType: 'lab_forge',
        day: run.day,
        wins: run.wins,
      });
    }
  };

  const handlePlaceMailIntoWheel = (
    offerId: string,
    wheelIndex: number,
    targetIndex?: number,
  ) => {
    let errorMsg: string | undefined;
    mutateRun((draft) => {
      const res = takeMailBullet(draft, offerId, wheelIndex, targetIndex);
      if (!res.ok) errorMsg = res.error;
    });
    if (errorMsg) {
      showToast(errorMsg);
    } else {
      sfx.click();
      setSelectedMailOfferId(null);
    }
    setDropTarget(null);
  };

  const handleMoveBulletToWheel = (
    bulletUid: string,
    targetWheelIndex: number,
    targetIndex?: number,
  ) => {
    let errorMsg: string | undefined;
    mutateRun((draft) => {
      const res = moveBullet(draft, bulletUid, targetWheelIndex, targetIndex);
      if (!res.ok) errorMsg = res.error;
    });
    if (errorMsg) {
      showToast(errorMsg);
    } else {
      sfx.click();
      setSelectedBulletUid(null);
    }
    setDropTarget(null);
  };

  const handleManualMerge = (wheelIndex: number) => {
    let errorMsg: string | undefined;
    let mergedInfo: { cardId: string; newStar: StarLevel } | undefined;
    mutateRun((draft) => {
      const res = manualMergeInWheel(draft, wheelIndex);
      if (!res.ok) errorMsg = res.error;
      else mergedInfo = res.merged;
    });
    if (errorMsg) {
      showToast(errorMsg);
    } else if (mergedInfo) {
      sfx.merge();
      const name = getCardDef(mergedInfo.cardId)?.name ?? mergedInfo.cardId;
      showToast(`融合成功：${name} ${'★'.repeat(mergedInfo.newStar)}`);
      trackTelemetryEvent({
        playerId: run.playerId,
        eventType: 'manual_merge',
        day: run.day,
        wins: run.wins,
        payload: mergedInfo,
      });
    }
  };

  const handleBulletClick = (uid: string) => {
    if (run.lab.mode === 'forge' && activeForgeOffer) {
      sfx.click();
      setBurnSelection((prev) => {
        if (prev.includes(uid)) return prev.filter((x) => x !== uid);
        if (prev.length >= activeForgeRequired) {
          showToast(`只需销毁 ${activeForgeRequired} 枚子弹`);
          return prev;
        }
        return [...prev, uid];
      });
      return;
    }

    sfx.click();
    setSelectedMailOfferId(null);
    setSelectedBulletUid((prev) => (prev === uid ? null : uid));
  };

  const handleWheelClick = (wheelIndex: number) => {
    if (selectedMailOfferId) {
      handlePlaceMailIntoWheel(selectedMailOfferId, wheelIndex);
      return;
    }
    if (selectedBulletUid) {
      handleMoveBulletToWheel(selectedBulletUid, wheelIndex);
    }
  };

  const handleConfirmForge = () => {
    if (!activeForgeOffer) return;
    let errorMsg: string | undefined;
    let needsReplace = false;
    mutateRun((draft) => {
      const res = forgeOffer(draft, activeForgeOffer.offerId, burnSelection);
      if (!res.ok) errorMsg = res.error;
      else needsReplace = Boolean(res.needsReplaceChoice);
    });
    if (errorMsg) {
      showToast(errorMsg);
    } else {
      sfx.merge();
      trackTelemetryEvent({
        playerId: run.playerId,
        eventType: 'forge_item',
        day: run.day,
        wins: run.wins,
        payload: { kind: activeForgeOffer.kind, itemId: activeForgeOffer.itemId },
      });
      setBurnSelection([]);
      setSelectedForgeOfferId(null);
      if (!needsReplace) {
        showToast(
          activeForgeOffer.kind === 'gun_relic' ? '新弹匣已解锁' : '饰品已装备',
        );
      }
    }
  };

  const handleResolvePending = (
    action: { type: 'discard' } | { type: 'replace'; slotIndex: number },
  ) => {
    sfx.click();
    mutateRun((draft) => {
      resolvePendingAccessory(draft, action);
    });
  };

  const handleToggleTag = (tag: BulletTag) => {
    sfx.click();
    mutateRun((draft) => {
      toggleInspirationTag(draft, tag);
    });
  };

  const pendingAccDef = run.lab.pendingOrdinaryAccessory
    ? getAccessoryDef(run.lab.pendingOrdinaryAccessory)
    : null;

  const renderAccessoryRail = (extraClass = '') => (
    <div
      data-annotate="研发室 · 饰品槽(锻造上方)"
      className={`cw-well-recessed border border-[#5b4a3e]/90 cw-wing-acc pl-3 pr-1.5 flex items-center justify-between gap-1 ${extraClass}`}
    >
      {Array.from({ length: MAX_ORDINARY_ACCESSORIES }).map((_, idx) => {
        const accId = run.accessories[idx];
        return (
          <button
            key={idx}
            type="button"
            onClick={() => accId && onInspectAccessory(accId)}
            className={`flex-1 h-[28px] flex items-center justify-center overflow-hidden border transition ${
              accId
                ? 'border-[#f59e0b]/90 bg-[#27201c] hover:border-[#fcd34d] shadow-[inset_0_1px_0_rgba(255,235,205,0.25),0_1px_4px_rgba(0,0,0,0.65)] cursor-pointer'
                : 'border-[#3d322a] bg-[#0c0a09]/95 shadow-[inset_0_2px_5px_rgba(0,0,0,0.9)] cursor-default'
            }`}
          >
            {accId ? (
              <AccessoryIcon accessoryId={accId} sizeClass="w-full h-full" />
            ) : (
              <span className="w-1.5 h-1.5 bg-[#3d322a] rotate-45" />
            )}
          </button>
        );
      })}
    </div>
  );

  const renderInspirationButton = (extraClass = '') => (
    <button
      type="button"
      data-annotate="研发室 · 灵感入口(邮筒下方)"
      onClick={() => {
        sfx.click();
        setShowInspDrawer(true);
      }}
      className={`cw-btn-cyan border border-[#22d3ee]/75 hover:border-[#67e8f9] cw-wing-insp pl-2.5 pr-4 flex items-center justify-between gap-1 cursor-pointer ${extraClass}`}
    >
      <span className="flex items-center gap-1 text-[11px] font-black text-[#67e8f9] whitespace-nowrap">
        <span className="w-1 h-3 bg-[#22d3ee] shrink-0 shadow-[0_0_6px_#22d3ee]" />
        <span>💡 {UI_TEXT.lab.inspirationButton}</span>
      </span>
      <span className="px-1.5 py-0.5 bg-[#0c171b] border border-[#22d3ee]/55 text-[#a5f3fc] font-mono text-[10px] font-black leading-none shrink-0 shadow-[inset_0_1px_3px_rgba(0,0,0,0.8)]">
        {run.lab.selectedTags.length}
      </span>
    </button>
  );

  return (
    <div className="h-[100dvh] flex flex-col overflow-hidden cw-bg-desert-grid text-[#f2e8da] relative">
      {/* A. Sculpted Chrome Telemetry Header */}
      <header
        data-annotate="研发室 · 极简顶栏(奖杯/血量/4饰品)"
        className="h-11 shrink-0 px-3 border-b border-[#3d322a] cw-bar-chrome flex items-center justify-between gap-2 relative z-10"
      >
        <div className="absolute bottom-0 left-0 w-28 h-[2px] bg-gradient-to-r from-[#f59e0b] to-transparent" />

        <div className="flex items-center gap-2 text-xs font-mono">
          <span className="flex items-center gap-1.5 px-2.5 py-1 cw-well-recessed border border-[#f59e0b]/45 cw-chamfer-xs text-[#fcd34d] font-black tabular-nums">
            <span className="w-1 h-3 bg-[#f59e0b] shadow-[0_0_6px_rgba(245,158,11,0.7)]" />
            <span>
              🏆 {run.wins}/{TARGET_WINS}
            </span>
          </span>
          <span className="flex items-center gap-1.5 px-2.5 py-1 cw-well-recessed border border-[#f43f5e]/45 cw-chamfer-xs text-[#fda4af] font-black tabular-nums">
            <span className="w-1 h-3 bg-[#f43f5e] shadow-[0_0_6px_rgba(244,63,94,0.7)]" />
            <span>
              ❤️ {MAX_LOSSES - run.losses}/{MAX_LOSSES}
            </span>
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowMenuDrawer(true)}
          className="w-8 h-7 cw-btn-steel border border-[#5b4a3e] hover:border-[#f59e0b] text-[#f2e8da] text-sm flex items-center justify-center cw-chamfer-xs cursor-pointer"
          title="菜单"
        >
          ☰
        </button>
      </header>

      {/* B. Fixed-Height 4-Magazine Ballistic Rail Workbench */}
      <section className="flex-1 min-h-0 overflow-hidden px-2 pt-2 pb-1.5 grid grid-cols-4 gap-1.5">
        {displayWheelIndices.map((wheelIdx, displayPos) => {
          const w = run.wheels[wheelIdx];
          const isLocked = !w.unlocked;
          const isGunChamber =
            (wheelIdx === 3 && gunRelicDef && gunRelicDef.id !== 'gun_zero') ||
            (wheelIdx === 0 && gunRelicDef?.id === 'gun_zero');
          const mergeables = getMergeableGroupsInWheel(run, wheelIdx);
          const canHighlightThisWheel =
            isTargetHighlighting &&
            (!selectedCardDef?.lastUnlockedWheelOnly ||
              isLocked ||
              wheelIdx === lastExecutionWheelIdx);

          return (
            <div
              key={wheelIdx}
              data-annotate={
                isLocked
                  ? `研发室 · 弹匣${displayPos + 1}(封印中)`
                  : `研发室 · 弹匣${displayPos + 1}`
              }
              onClick={() => handleWheelClick(wheelIdx)}
              onDragOver={(e) => {
                e.preventDefault();
                setDropTarget({ wheelIndex: wheelIdx, insertIndex: w.bullets.length });
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setDropTarget((prev) => (prev?.wheelIndex === wheelIdx ? null : prev));
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                const dragUid = e.dataTransfer.getData('text/bullet-uid');
                const dragMail = e.dataTransfer.getData('text/mail-offer');
                if (dragUid) handleMoveBulletToWheel(dragUid, wheelIdx, w.bullets.length);
                if (dragMail) handlePlaceMailIntoWheel(dragMail, wheelIdx, w.bullets.length);
                setDropTarget(null);
              }}
              style={
                canHighlightThisWheel
                  ? {
                      borderColor: '#f59e0b',
                      boxShadow:
                        '0 0 0 1px rgba(245, 158, 11, 0.9), inset 0 0 18px rgba(245, 158, 11, 0.22)',
                    }
                  : isGunChamber && gunRelicDef
                    ? {
                        borderColor: gunRelicDef.colorHex,
                        boxShadow: `inset 0 0 16px ${gunRelicDef.colorHex}26`,
                      }
                    : undefined
              }
              className={`h-full min-h-0 border flex flex-col overflow-hidden transition ${
                isLocked
                  ? 'cw-well-recessed border-[#3d322a] cw-hazard-amber'
                  : mergeables.length > 0
                    ? 'cw-well-recessed border-[#6d5848] cw-reticle'
                    : 'cw-well-recessed border-[#3d322a]'
              } ${canHighlightThisWheel ? 'bg-[#2a1f12]/70 cursor-pointer' : ''}`}
            >
              {/* Fixed 44px Sculpted Metallic Magazine Cap */}
              <div
                className={`h-[44px] shrink-0 px-1.5 py-1 border-b flex flex-col justify-between relative ${
                  isLocked
                    ? 'cw-cap-metal border-[#f59e0b]/35'
                    : mergeables.length > 0
                      ? 'cw-cap-metal border-[#f59e0b]/60'
                      : 'cw-cap-metal border-[#4b3e34]'
                }`}
                style={
                  isGunChamber && gunRelicDef
                    ? {
                        backgroundImage:
                          'url(/assets/ui/tex_brushed_gunmetal.svg), linear-gradient(180deg, rgba(255,255,255,0.16) 0%, rgba(0,0,0,0.22) 100%)',
                        backgroundColor: gunRelicDef.colorHex,
                        color: gunRelicDef.id === 'gun_two' ? '#0f172a' : '#f2e8da',
                        borderBottomColor: 'rgba(255,255,255,0.28)',
                      }
                    : undefined
                }
              >
                <div className="flex items-center justify-between gap-0.5">
                  <span
                    className={`text-[11px] font-black truncate ${
                      isGunChamber
                        ? ''
                        : isLocked
                          ? 'text-[#a69787]'
                          : mergeables.length > 0
                            ? 'text-[#fcd34d]'
                            : 'text-[#f2e8da]'
                    }`}
                  >
                    {isGunChamber && gunRelicDef
                      ? gunRelicDef.name
                      : `${UI_TEXT.common.magazinePrefix}${displayPos + 1}`}
                  </span>
                  <span className="text-[10px] font-mono font-bold opacity-85 tabular-nums">
                    {w.bullets.length}
                  </span>
                </div>

                <div className="h-3.5 flex items-center">
                  {mergeables.length > 0 ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleManualMerge(wheelIdx);
                      }}
                      className="w-full text-[9px] px-1 py-[1px] cw-btn-amber font-black leading-tight cw-chamfer-xs cursor-pointer"
                    >
                      ⚡{UI_TEXT.lab.mergeButton}
                    </button>
                  ) : isLocked ? (
                    <span className="text-[9px] font-bold text-[#f59e0b]/85 leading-none">
                      {UI_TEXT.common.magazineSealed}
                    </span>
                  ) : (
                    <div className="h-[4px] w-full bg-[#0d0b0a] border border-[#3d322a]/70 overflow-hidden shadow-[inset_0_1px_2px_rgba(0,0,0,0.9)]">
                      <div
                        className="h-full transition-all"
                        style={{
                          width: `${Math.min(100, w.bullets.length * 16)}%`,
                          backgroundColor: isGunChamber ? 'rgba(255,255,255,0.55)' : '#f59e0b',
                        }}
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Inner-only scrollable bullet list */}
              <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar p-1.5 flex flex-col items-center gap-2">
                {w.bullets.length === 0 ? (
                  <div className="my-auto flex flex-col items-center gap-1.5 text-[10px] text-[#6d6156] text-center">
                    {isLocked && (
                      <svg viewBox="0 0 40 40" className="w-7 h-7 opacity-45">
                        <polygon
                          points="20,4 34,12 34,28 20,36 6,28 6,12"
                          fill="none"
                          stroke="#f59e0b"
                          strokeWidth="1.5"
                          strokeDasharray="4 3"
                        />
                        <rect
                          x="14"
                          y="18"
                          width="12"
                          height="10"
                          fill="none"
                          stroke="#f59e0b"
                          strokeWidth="1.5"
                        />
                        <path
                          d="M16 18 V14 A4 4 0 0 1 24 14 V18"
                          fill="none"
                          stroke="#f59e0b"
                          strokeWidth="1.5"
                        />
                      </svg>
                    )}
                    <span>{UI_TEXT.common.emptyMagazine}</span>
                  </div>
                ) : (
                  w.bullets.map((b, bulletIdx) => {
                    const showInsertBefore =
                      dropTarget?.wheelIndex === wheelIdx && dropTarget.insertIndex === bulletIdx;
                    const showInsertAfter =
                      bulletIdx === w.bullets.length - 1 &&
                      dropTarget?.wheelIndex === wheelIdx &&
                      dropTarget.insertIndex === w.bullets.length;

                    return (
                      <div
                        key={b.uid}
                        onClick={(e) => e.stopPropagation()}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          const rect = e.currentTarget.getBoundingClientRect();
                          const isUpperHalf = e.clientY < rect.top + rect.height / 2;
                          const nextInsert = isUpperHalf ? bulletIdx : bulletIdx + 1;
                          setDropTarget((prev) =>
                            prev?.wheelIndex === wheelIdx && prev.insertIndex === nextInsert
                              ? prev
                              : { wheelIndex: wheelIdx, insertIndex: nextInsert },
                          );
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          const rect = e.currentTarget.getBoundingClientRect();
                          const isUpperHalf = e.clientY < rect.top + rect.height / 2;
                          const targetIdx = isUpperHalf ? bulletIdx : bulletIdx + 1;
                          const dragUid = e.dataTransfer.getData('text/bullet-uid');
                          const dragMail = e.dataTransfer.getData('text/mail-offer');
                          if (dragUid) handleMoveBulletToWheel(dragUid, wheelIdx, targetIdx);
                          if (dragMail) handlePlaceMailIntoWheel(dragMail, wheelIdx, targetIdx);
                          setDropTarget(null);
                        }}
                        className="w-full flex flex-col items-center relative"
                      >
                        {showInsertBefore && (
                          <div className="pointer-events-none absolute -top-1.5 inset-x-1 h-[2.5px] bg-[#fcd34d] shadow-[0_0_8px_#f59e0b] z-10" />
                        )}
                        <BulletIconTile
                          cardId={b.cardId}
                          star={b.star}
                          size="sm"
                          selected={selectedBulletUid === b.uid}
                          burnMarked={burnSelection.includes(b.uid)}
                          draggable={run.lab.mode !== 'forge' || !activeForgeOffer}
                          onDragStart={(e) => {
                            e.dataTransfer.setData('text/bullet-uid', b.uid);
                          }}
                          onDragEnd={() => setDropTarget(null)}
                          onClick={() => {
                            if (selectedMailOfferId) {
                              handlePlaceMailIntoWheel(selectedMailOfferId, wheelIdx, bulletIdx);
                              return;
                            }
                            if (selectedBulletUid && selectedBulletUid !== b.uid) {
                              const srcIdxInSameWheel = w.bullets.findIndex(
                                (x) => x.uid === selectedBulletUid,
                              );
                              const targetIdx =
                                srcIdxInSameWheel >= 0 && srcIdxInSameWheel < bulletIdx
                                  ? bulletIdx + 1
                                  : bulletIdx;
                              handleMoveBulletToWheel(selectedBulletUid, wheelIdx, targetIdx);
                              return;
                            }
                            handleBulletClick(b.uid);
                          }}
                          onLongPressInspect={onInspectCard}
                        />
                        {showInsertAfter && (
                          <div className="pointer-events-none absolute -bottom-1.5 inset-x-1 h-[2.5px] bg-[#fcd34d] shadow-[0_0_8px_#f59e0b] z-10" />
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </section>

      {/* Heavy Machined Rail Divider */}
      <div className="cw-rail-divider shrink-0 relative">
        <div className="absolute inset-x-0 top-[1px] h-[1px] bg-gradient-to-r from-[#f59e0b]/75 via-[#5b4a3e]/40 to-[#f43f5e]/75" />
      </div>

      {/* C. Fixed-Height 248px Volumetric Interlocking Desk (邮筒/灵感 × 饰品/锻造，三态零跳动) */}
      <section className="h-[248px] shrink-0 relative bg-[#110e0c] p-2 overflow-hidden shadow-[inset_0_4px_12px_rgba(0,0,0,0.8)]">
        {run.lab.mode === 'choose' && (
          <div className="relative w-full h-full">
            {/* ① 左上大块：邮筒（实体装甲台面 + 绘制赛博邮筒美术插画） */}
            <button
              type="button"
              data-annotate="研发室 · 桌面左侧邮筒入口"
              onClick={handleOpenMailbox}
              className="cw-interlock-mail absolute inset-0 text-left cw-plate-armor hover:brightness-110 active:brightness-95 transition group cursor-pointer border-0 overflow-hidden"
              style={{
                backgroundImage:
                  'url(/assets/ui/tex_brushed_gunmetal.svg), radial-gradient(circle at 38% 36%, rgba(245,158,11,0.22) 0%, rgba(28,21,16,0.94) 55%, rgba(16,13,11,0.98) 100%)',
              }}
            >
              {/* 顶部与左侧立体装甲光条 */}
              <div className="absolute top-0 left-0 w-[60%] h-[3px] bg-gradient-to-r from-[#fcd34d] via-[#f59e0b] to-transparent" />
              <div className="absolute top-0 left-0 h-[79%] w-[2.5px] bg-gradient-to-b from-[#fcd34d] via-[#f59e0b]/70 to-[#5b4a3e]/40" />

              {/* 绘制的赛博邮筒位图美术资产（边缘柔融进暗枪钢互锁台面） */}
              <img
                src="/assets/ui/prop_mailbox.jpg"
                alt={UI_TEXT.lab.mailboxTitle}
                className="pointer-events-none absolute left-[10%] -top-2 w-[198px] h-[186px] object-cover object-center opacity-95 group-hover:scale-105 transition duration-300"
                style={{
                  maskImage: 'radial-gradient(ellipse 68% 68% at 50% 48%, #000 54%, transparent 100%)',
                  WebkitMaskImage:
                    'radial-gradient(ellipse 68% 68% at 50% 48%, #000 54%, transparent 100%)',
                }}
              />

              {/* 左上指示灯与铆钉 */}
              <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                <span className="w-2 h-2 bg-[#fcd34d] rotate-45 shadow-[0_0_8px_#f59e0b]" />
                <span className="h-[2px] w-7 bg-gradient-to-r from-[#f59e0b] to-transparent" />
              </div>

              {/* 邮筒文案（带底部暗角衬底确保高对比） */}
              <div className="absolute left-2.5 bottom-[23%] space-y-0.5 max-w-[39%] bg-[#0d0b0a]/55 backdrop-blur-[1px] px-2 py-1 border-l-2 border-[#f59e0b]">
                <div className="text-base font-black text-[#fcd34d] tracking-wide leading-tight drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                  {UI_TEXT.lab.mailboxTitle}
                </div>
                <div className="text-[10px] text-[#e6dace] font-medium leading-tight">
                  {UI_TEXT.lab.mailboxSub}
                </div>
              </div>
            </button>

            {/* ② 右下大块：锻造（第1天灰显不可点防呆，次日起解锁） */}
            <button
              type="button"
              disabled={isForgeLockedDay1}
              data-annotate="研发室 · 桌面右侧锻造炉入口"
              onClick={handleEnterForge}
              className={`cw-interlock-forge absolute inset-0 text-right cw-plate-armor transition group border-0 overflow-hidden ${
                isForgeLockedDay1
                  ? 'grayscale opacity-45 cursor-not-allowed'
                  : 'hover:brightness-110 active:brightness-95 cursor-pointer'
              }`}
              style={{
                backgroundImage: isForgeLockedDay1
                  ? 'url(/assets/ui/tex_brushed_gunmetal.svg), radial-gradient(circle at 72% 62%, rgba(90,82,76,0.22) 0%, rgba(22,20,19,0.95) 55%, rgba(14,13,12,0.98) 100%)'
                  : 'url(/assets/ui/tex_brushed_gunmetal.svg), radial-gradient(circle at 72% 62%, rgba(244,63,94,0.24) 0%, rgba(30,17,18,0.94) 55%, rgba(16,13,11,0.98) 100%)',
              }}
            >
              <div
                className={`absolute bottom-0 right-0 w-[64%] h-[3px] ${
                  isForgeLockedDay1
                    ? 'bg-gradient-to-l from-[#6d6156] via-[#4a413b] to-transparent'
                    : 'bg-gradient-to-l from-[#fda4af] via-[#f43f5e] to-transparent'
                }`}
              />
              <div
                className={`absolute bottom-0 right-0 h-[79%] w-[2.5px] ${
                  isForgeLockedDay1
                    ? 'bg-gradient-to-t from-[#6d6156] via-[#4a413b]/70 to-[#3d322a]/40'
                    : 'bg-gradient-to-t from-[#fda4af] via-[#f43f5e]/70 to-[#5b4a3e]/40'
                }`}
              />

              {/* 绘制的赛博等离子锻造炉位图美术资产（边缘柔融进暗枪钢互锁台面） */}
              <img
                src="/assets/ui/prop_forge.jpg"
                alt={UI_TEXT.lab.forgeTitle}
                className={`pointer-events-none absolute right-[2%] bottom-1 w-[212px] h-[184px] object-cover object-center transition duration-300 ${
                  isForgeLockedDay1 ? 'opacity-55' : 'opacity-95 group-hover:scale-105'
                }`}
                style={{
                  maskImage: 'radial-gradient(ellipse 68% 68% at 52% 52%, #000 56%, transparent 100%)',
                  WebkitMaskImage:
                    'radial-gradient(ellipse 68% 68% at 52% 52%, #000 56%, transparent 100%)',
                }}
              />

              {/* 右上指示灯 */}
              <div className="absolute top-[23%] right-2.5 flex items-center justify-end gap-1.5">
                <span
                  className={`h-[2px] w-7 ${
                    isForgeLockedDay1
                      ? 'bg-gradient-to-l from-[#6d6156] to-transparent'
                      : 'bg-gradient-to-l from-[#f43f5e] to-transparent'
                  }`}
                />
                <span
                  className={`w-2 h-2 rotate-45 ${
                    isForgeLockedDay1
                      ? 'bg-[#6d6156]'
                      : 'bg-[#fda4af] shadow-[0_0_8px_#f43f5e]'
                  }`}
                />
              </div>

              {/* 锻造文案 */}
              <div
                className={`absolute right-2.5 bottom-2.5 space-y-0.5 max-w-[44%] bg-[#0d0b0a]/65 backdrop-blur-[1px] px-2 py-1 border-r-2 ${
                  isForgeLockedDay1 ? 'border-[#6d6156]' : 'border-[#f43f5e]'
                }`}
              >
                <div
                  className={`text-base font-black tracking-wide leading-tight drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)] ${
                    isForgeLockedDay1 ? 'text-[#9c9187]' : 'text-[#fda4af]'
                  }`}
                >
                  {isForgeLockedDay1 ? `🔒 ${UI_TEXT.lab.forgeTitle}` : UI_TEXT.lab.forgeTitle}
                </div>
                <div className="text-[10px] text-[#b8aca0] font-medium leading-tight">
                  {isForgeLockedDay1 ? UI_TEXT.lab.forgeLockedDay1Sub : UI_TEXT.lab.forgeSub}
                </div>
              </div>
            </button>

            {/* 中央立体机加工「斜 → 横 → 斜」折线金属缝与铆钉锚点 */}
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 w-full h-full z-10"
            >
              <defs>
                <linearGradient id="cwZSeam" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#fcd34d" stopOpacity="0.95" />
                  <stop offset="50%" stopColor="#f2e8da" stopOpacity="0.85" />
                  <stop offset="100%" stopColor="#fda4af" stopOpacity="0.95" />
                </linearGradient>
              </defs>
              <polyline
                points="61,0 55,49.2 43,49.2 35.5,100"
                fill="none"
                stroke="#090706"
                strokeWidth="4.2"
                vectorEffect="non-scaling-stroke"
              />
              <polyline
                points="61,0 55,49.2 43,49.2 35.5,100"
                fill="none"
                stroke="url(#cwZSeam)"
                strokeWidth="1.4"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            <div className="pointer-events-none absolute left-[49%] top-[49.2%] -translate-x-1/2 -translate-y-1/2 z-20">
              <div className="w-4 h-4 bg-gradient-to-br from-[#3b3029] to-[#120f0d] border border-[#fcd34d]/90 rotate-45 flex items-center justify-center shadow-[0_2px_10px_rgba(0,0,0,0.95)]">
                <div className="w-1.5 h-1.5 bg-[#f59e0b]" />
              </div>
            </div>

            {/* ③ 右上外退小块（紧贴锻造上方）：4 饰品槽 */}
            {renderAccessoryRail('absolute top-0 right-0 w-[37.5%] h-[40px] z-20')}

            {/* ④ 左下外退小块（紧贴邮筒下方）：灵感 */}
            {renderInspirationButton('absolute bottom-0 left-0 w-[34%] h-[40px] z-20')}
          </div>
        )}

        {run.lab.mode === 'mailbox' && (
          <div
            className="h-full flex flex-col justify-between gap-1.5 overflow-hidden"
            data-annotate="研发室 · 邮筒子弹货架"
          >
            {/* 顶行：左=邮筒读数，右=原位4饰品槽 */}
            <div className="h-[36px] shrink-0 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 pl-1">
                <span className="w-1.5 h-3.5 bg-[#f59e0b]" />
                <span className="text-xs font-black text-[#fcd34d]">{UI_TEXT.lab.mailboxTitle}</span>
                <span className="text-[11px] font-mono text-[#a69787] tabular-nums">
                  {run.lab.mailBullets.filter((m) => !m.taken).length}/{run.lab.mailBullets.length}
                </span>
              </div>
              {renderAccessoryRail('w-[39%] h-full')}
            </div>

            {/* 中央：邮筒子弹补给托盘 */}
            <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar grid grid-cols-3 gap-1.5 content-start">
              {run.lab.mailBullets.map((m) => {
                const isSel = selectedMailOfferId === m.offerId;
                return (
                  <div
                    key={m.offerId}
                    className={`border py-1 flex items-center justify-center cw-chamfer-xs transition ${
                      m.taken
                        ? 'opacity-20 border-[#27201c] bg-[#0d0b0a] pointer-events-none'
                        : isSel
                          ? 'bg-[#2a1f12] border-[#f59e0b] shadow-[inset_0_0_12px_rgba(245,158,11,0.28)]'
                          : 'bg-[#1a1512]/90 border-[#3d322a] hover:border-[#f59e0b]/65'
                    }`}
                  >
                    <BulletIconTile
                      cardId={m.cardId}
                      star={1}
                      size="sm"
                      selected={isSel}
                      draggable={!m.taken}
                      onDragStart={(e) => {
                        setSelectedMailOfferId(m.offerId);
                        e.dataTransfer.setData('text/mail-offer', m.offerId);
                      }}
                      onDragEnd={() => setDropTarget(null)}
                      onClick={() => {
                        if (m.taken) return;
                        sfx.click();
                        setSelectedBulletUid(null);
                        setSelectedMailOfferId((prev) =>
                          prev === m.offerId ? null : m.offerId,
                        );
                      }}
                      onLongPressInspect={onInspectCard}
                    />
                  </div>
                );
              })}
            </div>

            {/* 底行：左=原位灵感，右=提示条 */}
            <div className="h-[36px] shrink-0 flex items-center justify-between gap-2">
              {renderInspirationButton('w-[34%] h-full shrink-0')}
              <div className="flex-1 h-full bg-[#1a1512]/80 border border-[#3d322a] cw-chamfer-xs px-2.5 flex items-center justify-end text-[11px] text-[#a69787]">
                {UI_TEXT.lab.mailboxSub}
              </div>
            </div>
          </div>
        )}

        {run.lab.mode === 'forge' && (
          <div
            className="h-full flex flex-col justify-between gap-1.5 overflow-hidden"
            data-annotate="研发室 · 锻造炉4饰品与确认条"
          >
            {/* 顶行：左=锻造标题，右=原位4饰品槽（边看已有饰品边锻造） */}
            <div className="h-[36px] shrink-0 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 pl-1">
                <span className="w-1.5 h-3.5 bg-[#f43f5e]" />
                <span className="text-xs font-black text-[#fda4af]">{UI_TEXT.lab.forgeTitle}</span>
              </div>
              {renderAccessoryRail('w-[39%] h-full border-[#f43f5e]/45')}
            </div>

            {/* 中央：2x2 锻造选项 */}
            <div className="flex-1 min-h-0 grid grid-cols-2 grid-rows-2 gap-1.5">
              {run.lab.forgeOffers.map((offer) => {
                const cost = getEffectiveBurnCost(run, offer);
                const isGun = offer.kind === 'gun_relic';
                const gunDef = isGun
                  ? getGunRelicDef(offer.itemId as RunState['gunRelic'])
                  : null;
                const accDef = !isGun ? getAccessoryDef(offer.itemId) : null;
                const isSel = selectedForgeOfferId === offer.offerId;

                const openOfferDetail = () => {
                  if (isGun && gunDef) {
                    onInspectGunRelic(gunDef.id);
                  } else if (accDef) {
                    onInspectAccessory(accDef.id);
                  }
                };

                return (
                  <button
                    key={offer.offerId}
                    type="button"
                    disabled={offer.claimed}
                    onPointerDown={(e) => {
                      if (e.pointerType === 'mouse' && e.button !== 0) return;
                      forgeHoldStartPosRef.current = { x: e.clientX, y: e.clientY };
                      clearForgeHold();
                      forgeHoldTimerRef.current = window.setTimeout(() => {
                        forgeHoldTimerRef.current = null;
                        forgeSuppressClickUntilRef.current = Date.now() + 550;
                        openOfferDetail();
                      }, 360);
                    }}
                    onPointerMove={(e) => {
                      if (!forgeHoldStartPosRef.current || forgeHoldTimerRef.current === null) return;
                      if (
                        Math.abs(e.clientX - forgeHoldStartPosRef.current.x) > 10 ||
                        Math.abs(e.clientY - forgeHoldStartPosRef.current.y) > 10
                      ) {
                        clearForgeHold();
                      }
                    }}
                    onPointerUp={clearForgeHold}
                    onPointerCancel={clearForgeHold}
                    onPointerLeave={clearForgeHold}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      clearForgeHold();
                      if (Date.now() < forgeSuppressClickUntilRef.current) {
                        forgeSuppressClickUntilRef.current = Date.now() + 550;
                        return;
                      }
                      forgeSuppressClickUntilRef.current = Date.now() + 550;
                      openOfferDetail();
                    }}
                    onClick={(e) => {
                      if (Date.now() < forgeSuppressClickUntilRef.current) {
                        e.preventDefault();
                        e.stopPropagation();
                        return;
                      }
                      sfx.click();
                      setBurnSelection([]);
                      setSelectedForgeOfferId((prev) =>
                        prev === offer.offerId ? null : offer.offerId,
                      );
                    }}
                    style={
                      isGun && gunDef && !offer.claimed
                        ? { borderColor: gunDef.colorHex }
                        : undefined
                    }
                    className={`cw-no-callout text-left border-2 px-2 py-1.5 flex flex-col justify-between overflow-hidden cw-chamfer-xs transition cursor-pointer ${
                      offer.claimed
                        ? 'opacity-30 border-[#27201c] bg-[#0d0b0a]'
                        : isSel
                          ? 'bg-[#2b1519] border-[#f43f5e] shadow-[0_0_12px_rgba(244,63,94,0.28)]'
                          : 'bg-[#1a1512]/92 border-[#3d322a] hover:border-[#5b4a3e]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {!isGun && accDef && (
                          <AccessoryIcon accessoryId={accDef.id} sizeClass="w-5 h-5" />
                        )}
                        <span className="text-xs font-black text-[#f2e8da] truncate">
                          {isGun ? gunDef?.name : accDef?.name}
                        </span>
                      </div>
                      <span
                        className={`text-[11px] font-mono px-1.5 py-0.5 font-black leading-none shrink-0 cw-chamfer-xs ${
                          offer.claimed
                            ? 'bg-[#27201c] text-[#6d6156]'
                            : isGun
                              ? 'bg-[#f59e0b] text-[#151210]'
                              : 'bg-[#f43f5e] text-white'
                        }`}
                      >
                        {offer.claimed ? '✓' : cost}
                      </span>
                    </div>
                    <p className="text-[10px] text-[#a69787] m-0 leading-tight line-clamp-2">
                      {isGun ? gunDef?.description : accDef?.description}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* 底行：左=原位灵感，右=销毁确认条 */}
            <div className="h-[36px] shrink-0 flex items-center justify-between gap-1.5">
              {renderInspirationButton('w-[34%] h-full shrink-0')}
              <div className="flex-1 h-full px-2 bg-[#2a1417] border border-[#f43f5e]/60 cw-hazard-crimson cw-chamfer-xs flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-mono font-bold text-[#fda4af] truncate">
                  {activeForgeOffer
                    ? `${UI_TEXT.lab.forgeSelected}：${burnSelection.length} / ${activeForgeRequired}`
                    : '点选上方要锻造的饰品'}
                </span>
                <button
                  type="button"
                  disabled={!activeForgeOffer || burnSelection.length !== activeForgeRequired}
                  onClick={handleConfirmForge}
                  className={`text-[11px] font-black px-2.5 py-0.5 cw-chamfer-xs shrink-0 transition ${
                    activeForgeOffer && burnSelection.length === activeForgeRequired
                      ? 'bg-[#f43f5e] text-white cursor-pointer shadow-[0_0_10px_rgba(244,63,94,0.45)]'
                      : 'bg-[#27201c] text-[#6d6156]'
                  }`}
                >
                  {UI_TEXT.lab.forgeConfirm}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* D. Full-Width Sculpted Bottom Start Battle Dock */}
      <footer
        data-annotate="研发室 · 底栏(灵感与开始战斗)"
        className="shrink-0 px-2.5 pt-2 safe-pb border-t border-[#3d322a] cw-bar-chrome"
      >
        <div className="cw-bezel-amber cw-chamfer-md">
          <button
            type="button"
            disabled={matching || Boolean(run.lab.pendingOrdinaryAccessory)}
            onClick={() => {
              sfx.click();
              if (run.lab.mode === 'choose') {
                setShowSkipLabActionConfirm(true);
                return;
              }
              if (hasEarlyRemainingMail) {
                setShowSkipMailConfirm(true);
                return;
              }
              if (run.lab.selectedTags.length === 0) {
                setShowSkipInspConfirm(true);
                return;
              }
              onStartBattle();
            }}
            className="w-full h-11 cw-chamfer-md cw-btn-amber disabled:opacity-50 font-black text-sm tracking-widest cursor-pointer"
          >
            {matching ? UI_TEXT.lab.matching : `⚔️ ${UI_TEXT.lab.startBattle}`}
          </button>
        </div>
      </footer>

      {/* 灵感抽屉（战术电青 Cyber-Western 主题） */}
      {showInspDrawer && (
        <div
          className="fixed inset-0 z-40 bg-black/75 flex flex-col justify-end items-center"
          onClick={() => setShowInspDrawer(false)}
        >
          <div
            className="w-full max-w-[430px] cw-chamfer-top bg-[#151210] border-t-2 border-[#22d3ee] p-4 space-y-3 shadow-2xl safe-pb"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-sm font-black text-[#67e8f9]">
                  💡 {UI_TEXT.lab.inspirationTitle}
                </div>
                <div className="text-[11px] text-[#a69787]">{UI_TEXT.lab.inspirationSub}</div>
              </div>
              <button
                type="button"
                onClick={() => setShowInspDrawer(false)}
                className="text-xs px-3 py-1 cw-chamfer-xs bg-[#27201c] border border-[#22d3ee]/60 text-[#f2e8da] font-bold cursor-pointer"
              >
                {UI_TEXT.common.done}
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {run.lab.inspirationPool.map((tag) => {
                const active = run.lab.selectedTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => handleToggleTag(tag)}
                    className={`py-2.5 cw-chamfer-xs text-xs font-bold border transition cursor-pointer ${
                      active
                        ? 'bg-[#22d3ee] text-[#0d0b0a] border-[#a5f3fc] font-black shadow-[0_0_12px_rgba(34,211,238,0.35)]'
                        : 'bg-[#1d1815] text-[#a69787] border-[#3d322a] hover:border-[#22d3ee]/50'
                    }`}
                  >
                    {active ? '✓ ' : ''}
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 轻量菜单抽屉 */}
      {showMenuDrawer && (
        <div
          className="fixed inset-0 z-40 bg-black/75 flex items-center justify-center p-5"
          onClick={() => setShowMenuDrawer(false)}
        >
          <div
            className="w-full max-w-[300px] bg-[#1a1512] border border-[#5b4a3e] cw-reticle p-4 space-y-2.5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => {
                setShowMenuDrawer(false);
                onOpenCodex();
              }}
              className="w-full py-2.5 cw-chamfer-sm bg-[#27201c] border border-[#5b4a3e] hover:border-[#f59e0b] text-[#f2e8da] text-xs font-bold cursor-pointer"
            >
              📖 {UI_TEXT.title.codex}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowMenuDrawer(false);
                onOpenTutorial();
              }}
              className="w-full py-2.5 cw-chamfer-sm bg-[#27201c] border border-[#5b4a3e] hover:border-[#22d3ee] text-[#f2e8da] text-xs font-bold cursor-pointer"
            >
              ❓ {UI_TEXT.title.tutorial}
            </button>
            <button
              type="button"
              onClick={onToggleSound}
              className="w-full py-2.5 cw-chamfer-sm bg-[#27201c] border border-[#5b4a3e] hover:border-[#f59e0b] text-[#f2e8da] text-xs font-bold cursor-pointer"
            >
              {soundOn ? '🔊 音效：开' : '🔇 音效：关'}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowMenuDrawer(false);
                onBackToTitle();
              }}
              className="w-full py-2.5 cw-chamfer-sm bg-[#151210] border border-[#3d322a] hover:border-[#5b4a3e] text-[#a69787] text-xs font-bold cursor-pointer"
            >
              返回首页
            </button>
          </div>
        </div>
      )}

      {/* 满4饰品槽二选一弹窗 */}
      {pendingAccDef && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-[350px] bg-[#1a1512] border-2 border-[#f59e0b] cw-reticle p-4 space-y-3 shadow-2xl">
            <div className="flex items-center gap-2.5">
              <AccessoryIcon accessoryId={pendingAccDef.id} sizeClass="w-11 h-11" />
              <div>
                <div className="text-xs text-[#fcd34d] font-bold">
                  {UI_TEXT.lab.replaceModalTitle}
                </div>
                <div className="text-base font-black text-[#f2e8da]">{pendingAccDef.name}</div>
              </div>
            </div>
            <p className="text-xs text-[#d6c7b6] bg-[#120f0d] border border-[#3d322a] p-2.5 m-0">
              {pendingAccDef.description}
            </p>
            <div className="space-y-1.5">
              <div className="text-xs text-[#a69787]">{UI_TEXT.lab.replaceModalHint}</div>
              {run.accessories.map((oldId, idx) => {
                const oldDef = getAccessoryDef(oldId);
                return (
                  <button
                    key={`${oldId}_${idx}`}
                    type="button"
                    onClick={() => handleResolvePending({ type: 'replace', slotIndex: idx })}
                    className="w-full text-left px-2.5 py-2 cw-chamfer-xs bg-[#27201c] border border-[#3d322a] hover:border-[#f59e0b] flex items-center gap-2 cursor-pointer"
                  >
                    <AccessoryIcon accessoryId={oldId} sizeClass="w-7 h-7" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-[#f2e8da]">{oldDef?.name ?? oldId}</div>
                      <div className="text-[10px] text-[#a69787] truncate">
                        {oldDef?.description}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => handleResolvePending({ type: 'discard' })}
              className="w-full py-2.5 cw-chamfer-sm bg-[#27201c] border border-[#5b4a3e] text-[#f2e8da] text-xs font-bold cursor-pointer"
            >
              {UI_TEXT.lab.replaceDiscard}
            </button>
          </div>
        </div>
      )}

      {/* 本回合未选择邮筒或锻造时的防呆确认弹窗 */}
      {showSkipLabActionConfirm && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-5"
          onClick={() => setShowSkipLabActionConfirm(false)}
          data-annotate="研发室 · 未选邮筒或锻造确认弹窗"
        >
          <div
            className="w-full max-w-[320px] bg-[#1a1512] border-2 border-[#f59e0b]/85 cw-reticle p-5 space-y-4 shadow-2xl text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-base font-black text-[#fcd34d]">
              {UI_TEXT.lab.skipLabActionTitle}
            </div>
            <p className="text-sm text-[#f2e8da] m-0">
              {isForgeLockedDay1
                ? UI_TEXT.lab.skipLabActionMessageDay1
                : UI_TEXT.lab.skipLabActionMessage}
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  setShowSkipLabActionConfirm(false);
                }}
                className="py-2.5 cw-chamfer-sm bg-gradient-to-r from-[#f59e0b] to-[#ff6b1a] text-[#0d0b0a] text-xs font-black cursor-pointer"
              >
                {UI_TEXT.lab.skipLabActionGoBack}
              </button>
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  setShowSkipLabActionConfirm(false);
                  if (run.lab.selectedTags.length === 0) {
                    setShowSkipInspConfirm(true);
                  } else {
                    onStartBattle();
                  }
                }}
                className="py-2.5 cw-chamfer-sm bg-[#27201c] border border-[#5b4a3e] text-[#f2e8da] text-xs font-bold cursor-pointer"
              >
                {UI_TEXT.lab.skipLabActionConfirm}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 前期邮筒未拿空防呆确认弹窗 */}
      {showSkipMailConfirm && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-5"
          onClick={() => setShowSkipMailConfirm(false)}
          data-annotate="研发室 · 跳过剩余邮筒确认弹窗"
        >
          <div
            className="w-full max-w-[320px] bg-[#1a1512] border-2 border-[#f59e0b]/85 cw-reticle p-5 space-y-4 shadow-2xl text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-base font-black text-[#fcd34d]">
              {UI_TEXT.lab.skipMailTitle}（{remainingMailCount}）
            </div>
            <p className="text-sm text-[#f2e8da] m-0">{UI_TEXT.lab.skipMailMessage}</p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  setShowSkipMailConfirm(false);
                }}
                className="py-2.5 cw-chamfer-sm bg-gradient-to-r from-[#f59e0b] to-[#ff6b1a] text-[#0d0b0a] text-xs font-black cursor-pointer"
              >
                {UI_TEXT.lab.skipMailGoTake}
              </button>
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  setShowSkipMailConfirm(false);
                  if (run.lab.selectedTags.length === 0) {
                    setShowSkipInspConfirm(true);
                  } else {
                    onStartBattle();
                  }
                }}
                className="py-2.5 cw-chamfer-sm bg-[#27201c] border border-[#5b4a3e] text-[#f2e8da] text-xs font-bold cursor-pointer"
              >
                {UI_TEXT.lab.skipMailConfirm}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 未选择灵感确认弹窗 */}
      {showSkipInspConfirm && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-5"
          onClick={() => setShowSkipInspConfirm(false)}
          data-annotate="研发室 · 跳过灵感确认弹窗"
        >
          <div
            className="w-full max-w-[320px] bg-[#1a1512] border-2 border-[#22d3ee]/80 cw-reticle p-5 space-y-4 shadow-2xl text-center"
            style={{ '--cw-reticle-color': '#22d3ee' } as CSSProperties}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-base font-black text-[#67e8f9]">
              {UI_TEXT.lab.skipInspirationTitle}
            </div>
            <p className="text-sm text-[#f2e8da] m-0">{UI_TEXT.lab.skipInspirationMessage}</p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  setShowSkipInspConfirm(false);
                  setShowInspDrawer(true);
                }}
                className="py-2.5 cw-chamfer-sm bg-[#22d3ee] text-[#0d0b0a] text-xs font-black cursor-pointer"
              >
                {UI_TEXT.lab.skipInspirationGoSelect}
              </button>
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  setShowSkipInspConfirm(false);
                  onStartBattle();
                }}
                className="py-2.5 cw-chamfer-sm bg-[#27201c] border border-[#5b4a3e] text-[#f2e8da] text-xs font-bold cursor-pointer"
              >
                {UI_TEXT.lab.skipInspirationConfirm}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 cw-chamfer-xs bg-[#1d1815]/95 border border-[#f59e0b] text-[#fcd34d] text-xs font-bold shadow-xl whitespace-nowrap">
          {toast}
        </div>
      )}
    </div>
  );
}
