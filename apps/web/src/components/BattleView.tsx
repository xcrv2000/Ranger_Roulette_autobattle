import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  MAX_LOSSES,
  TARGET_WINS,
  getCardDef,
  type ActorSnapshotView,
  type BattleEvent,
  type BattleResult,
  type BattleRollSlotView,
  type BuildSnapshot,
  type CardDef,
  type StarLevel,
  type StatusId,
} from '@rr/shared';
import { sfx } from '../utils/sound';
import { UI_TEXT } from '../utils/uiText';
import { BulletIconTile } from './BulletIconTile';
import { OpponentBuildModal } from './OpponentBuildModal';

interface BattleViewProps {
  currentWins: number;
  currentLosses: number;
  initialSpeedMode?: 'step' | 'normal' | 'fast';
  playerSnapshot: BuildSnapshot;
  opponentSnapshot: BuildSnapshot;
  battleResult: BattleResult;
  onFinishBattle: () => void;
  onInspectCard: (card: CardDef, star: StarLevel) => void;
  onInspectAccessory: (accessoryId: string) => void;
}

interface FloatingText {
  id: number;
  side: 'player' | 'opponent';
  text: string;
  colorClass: string;
}

const STATUS_LABELS: Record<StatusId, string> = {
  strength: '力量',
  temp_strength: '临时力量',
  sluggish: '迟滞',
  halve_next_attack: '示警',
  next_attack_double: '凝神',
  next_hit_zero: '假目标',
  reflect_next_hit: '反击',
  intercept_move: '截击',
  death_dance: '死亡舞步',
  despair_dance: '绝望舞步',
  heroic_charge: '英勇冲锋',
  suppression_lock: '压制封锁',
  infinite_roulette: '无限轮盘',
};

const STATUS_DESCRIPTIONS: Record<StatusId, string> = {
  strength: '每层使你造成的所有攻击伤害提高1点（整场战斗持续生效）。',
  temp_strength: '本回合内每层使你的攻击伤害提高1点，回合结束时清零。',
  sluggish: '使下一次移动尝试失效（无论前进、后退或游走），每次触发消耗1层。',
  halve_next_attack: '使下一次攻击造成的伤害减半（向下取整，跨回合保留至触发）。',
  next_attack_double: '本回合下一次攻击发动两次。',
  next_hit_zero: '使下次受到对手的攻击伤害变为0。',
  reflect_next_hit: '直到下回合开始前，下次受到对手伤害时反击对应点数的伤害。',
  intercept_move: '直到下回合开始前，对手每次尝试移动时对其造成对应点数的伤害。',
  death_dance: '本场战斗中，每次前进时对对手造成对应点数的伤害。',
  despair_dance: '本场战斗中，每次后退时获得对应点数的格挡。',
  heroic_charge: '本回合每向前移动1格，获得对应点数的临时力量。',
  suppression_lock: '本场战斗中，每当对手的移动尝试被抑制时，每层获得4点格挡并造成6点伤害。',
  infinite_roulette: '本场战斗中，任意弹匣全部打空时立即重装该弹匣全部子弹（每个弹匣限1次）并获得2点力量。',
};

function initialViewFromSnapshot(snap: BuildSnapshot): ActorSnapshotView {
  const bonus = snap.accessories.includes('croissant') ? 6 : 0;
  return {
    hp: snap.maxHp + bonus,
    maxHp: snap.maxHp + bonus,
    block: 0,
    cell: 2,
    hatLost: false,
    statuses: snap.accessories.includes('black_powder_can') ? { strength: 3 } : {},
  };
}

function describeEvent(ev: BattleEvent): string | null {
  switch (ev.type) {
    case 'round_start':
      return `第 ${ev.round} 回合开始`;
    case 'fatigue':
      return `${ev.side === 'player' ? '你' : '对手'}受到${
        ev.reason === 'empty_magazines' ? '空膛疲劳' : '死斗疲劳'
      }伤害 -${ev.amount}`;
    case 'triple_combo':
      return `${ev.side === 'player' ? '你' : '对手'}触发三连【${
        getCardDef(ev.cardId)?.name ?? ev.cardId
      }】，额外发动一次！`;
    case 'fire_bullet': {
      const name = getCardDef(ev.cardId)?.name ?? ev.cardId;
      const prefix = ev.extraReason ? `[${ev.extraReason}] ` : '';
      return `${ev.side === 'player' ? '你' : '对手'}打出 ${prefix}【${name}】${
        ev.barrageTriggered ? '（触发补射）' : ''
      }`;
    }
    case 'move_blocked':
      return `${ev.side === 'player' ? '你' : '对手'}的移动被【迟滞】抑制`;
    case 'damage':
      if (ev.preventedByFakeTarget) {
        return `${ev.target === 'player' ? '你' : '对手'}用【假目标】免疫了本次攻击`;
      }
      return `${ev.label} → ${ev.target === 'player' ? '你' : '对手'} ${
        ev.hpLoss > 0 ? `失去 ${ev.hpLoss} 生命` : '完全格挡'
      }${ev.blockedAmount > 0 && ev.hpLoss > 0 ? `（格挡 ${ev.blockedAmount}）` : ''}`;
    case 'self_damage':
      return `${ev.side === 'player' ? '你' : '对手'}因【${ev.label}】自伤 ${ev.amount} 点生命`;
    case 'block':
      return `${ev.side === 'player' ? '你' : '对手'}获得 ${ev.amount} 点格挡`;
    case 'heal':
      return `${ev.side === 'player' ? '你' : '对手'}回复 ${ev.amount} 点生命`;
    case 'relic_trigger':
      return `${ev.side === 'player' ? '你' : '对手'} · ${ev.text}`;
    case 'reload_wheel':
      return `${ev.side === 'player' ? '你' : '对手'}的弹匣触发【无限轮盘】，重装 ${ev.restoredCount} 枚子弹`;
    case 'insert_dud':
      return `向${ev.target === 'player' ? '你' : '对手'}的弹匣塞入 1 枚沙尘哑弹`;
    case 'battle_end':
      if (ev.isDraw) {
        return ev.drawReason === 'both_empty'
          ? '双方弹匣均已打空，平局判定你获胜'
          : '双方同时倒下，平局判定你获胜';
      }
      return ev.winner === 'player' ? '战斗胜利！' : '战斗失败';
    default:
      return null;
  }
}

export function BattleView({
  currentWins,
  currentLosses,
  initialSpeedMode = 'normal',
  playerSnapshot,
  opponentSnapshot,
  battleResult,
  onFinishBattle,
  onInspectCard,
  onInspectAccessory,
}: BattleViewProps) {
  const [speedMode, setSpeedMode] = useState<'step' | 'normal' | 'fast'>(initialSpeedMode);
  const [paused, setPaused] = useState(false);
  const [eventIdx, setEventIdx] = useState(0);
  const [done, setDone] = useState(false);
  const [viewingLogAfterEnd, setViewingLogAfterEnd] = useState(false);
  const [showOppModal, setShowOppModal] = useState(false);
  const [inspectStatus, setInspectStatus] = useState<{
    id: StatusId;
    value: number;
    side: 'player' | 'opponent';
  } | null>(null);

  const [playerView, setPlayerView] = useState<ActorSnapshotView>(() =>
    initialViewFromSnapshot(playerSnapshot),
  );
  const [oppView, setOppView] = useState<ActorSnapshotView>(() =>
    initialViewFromSnapshot(opponentSnapshot),
  );
  const [playerRoll, setPlayerRoll] = useState<BattleRollSlotView[]>([]);
  const [oppRoll, setOppRoll] = useState<BattleRollSlotView[]>([]);
  const [activeSlot, setActiveSlot] = useState<{
    side: 'player' | 'opponent';
    wheelIndex: number;
  } | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [floats, setFloats] = useState<FloatingText[]>([]);
  const [shakeSide, setShakeSide] = useState<'player' | 'opponent' | null>(null);

  const floatIdRef = useRef(0);
  const logBoxRef = useRef<HTMLDivElement | null>(null);

  // 瀑布流日志自动滚到底部
  useEffect(() => {
    if (logBoxRef.current) {
      logBoxRef.current.scrollTop = logBoxRef.current.scrollHeight;
    }
  }, [logs]);

  const pushFloat = (side: 'player' | 'opponent', text: string, colorClass: string) => {
    const id = ++floatIdRef.current;
    setFloats((prev) => [...prev.slice(-6), { id, side, text, colorClass }]);
    setTimeout(() => {
      setFloats((prev) => prev.filter((f) => f.id !== id));
    }, 850);
  };

  const applyEvent = (ev: BattleEvent) => {
    if ('player' in ev && ev.player) setPlayerView(ev.player);
    if ('opponent' in ev && ev.opponent) setOppView(ev.opponent);

    if (ev.type === 'roll') {
      setPlayerRoll(ev.playerRoll);
      setOppRoll(ev.opponentRoll);
      setActiveSlot(null);
    } else if (ev.type === 'fire_bullet') {
      setActiveSlot({ side: ev.side, wheelIndex: ev.wheelIndex });
      sfx.shot();
    } else if (ev.type === 'damage') {
      if (ev.preventedByFakeTarget) {
        pushFloat(ev.target, '免疫!', 'text-sky-300');
      } else if (ev.hpLoss > 0) {
        setShakeSide(ev.target);
        setTimeout(() => setShakeSide(null), 240);
        pushFloat(ev.target, `-${ev.hpLoss}`, 'text-rose-400');
      } else if (ev.blockedAmount > 0) {
        pushFloat(ev.target, `格挡 ${ev.blockedAmount}`, 'text-sky-300');
      }
    } else if (ev.type === 'self_damage') {
      pushFloat(ev.side, `-${ev.amount}`, 'text-orange-400');
    } else if (ev.type === 'fatigue') {
      pushFloat(ev.side, `疲劳 -${ev.amount}`, 'text-purple-300');
    } else if (ev.type === 'block') {
      sfx.shield();
      pushFloat(ev.side, `+${ev.amount} 格挡`, 'text-sky-300');
    } else if (ev.type === 'move_blocked') {
      pushFloat(ev.side, '迟滞!', 'text-amber-300');
    } else if (ev.type === 'heal') {
      pushFloat(ev.side, `+${ev.amount}`, 'text-emerald-400');
    } else if (ev.type === 'hat_lost') {
      pushFloat(ev.side, '失去帽子!', 'text-amber-200');
    } else if (ev.type === 'battle_end') {
      setDone(true);
      if (ev.winner === 'player') sfx.victory();
    }

    const line = describeEvent(ev);
    if (line) {
      setLogs((prev) => [...prev, line]);
    }
  };

  // 自动播放（普通 / 加速），打开对手构筑抽屉、查看状态详情或点击暂停时自动暂停；逐帧模式等待用户点「下一帧」
  useEffect(() => {
    if (done || showOppModal || inspectStatus || speedMode === 'step' || paused) return;
    if (eventIdx >= battleResult.events.length) {
      setDone(true);
      return;
    }

    const ev = battleResult.events[eventIdx];
    const baseDelay =
      ev.type === 'battle_start'
        ? 180
        : ev.type === 'round_start' || ev.type === 'roll'
          ? 520
          : ev.type === 'fire_bullet'
            ? 500
            : ev.type === 'damage' || ev.type === 'move' || ev.type === 'move_blocked'
              ? 360
              : ev.type === 'consume' || ev.type === 'status'
                ? 90
                : 220;

    const factor = speedMode === 'fast' ? 0.38 : 1;
    const timer = setTimeout(() => {
      applyEvent(ev);
      setEventIdx((i) => i + 1);
    }, Math.max(35, Math.round(baseDelay * factor)));

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventIdx, done, showOppModal, inspectStatus, speedMode, paused]);

  // 逐帧单步推进：跳过无视觉意义的静默事件，直到推进一个有实质表现的事件
  const handleNextStep = () => {
    if (done) return;
    let idx = eventIdx;
    while (idx < battleResult.events.length) {
      const ev = battleResult.events[idx];
      applyEvent(ev);
      idx += 1;
      if (ev.type !== 'battle_start' && ev.type !== 'consume' && ev.type !== 'status') {
        break;
      }
    }
    setEventIdx(idx);
    if (idx >= battleResult.events.length) setDone(true);
  };

  const handleSkip = () => {
    const collectedLogs: string[] = [];
    for (let i = eventIdx; i < battleResult.events.length; i++) {
      const line = describeEvent(battleResult.events[i]);
      if (line) collectedLogs.push(line);
    }
    if (collectedLogs.length > 0) {
      setLogs((prev) => [...prev, ...collectedLogs]);
    }
    const lastEnd = battleResult.events.at(-1);
    if (lastEnd && lastEnd.type === 'battle_end') {
      setPlayerView(lastEnd.player);
      setOppView(lastEnd.opponent);
    }
    setEventIdx(battleResult.events.length);
    setPaused(false);
    setViewingLogAfterEnd(false);
    setDone(true);
    if (battleResult.winner === 'player') sfx.victory();
  };

  const handleReplayFromStart = () => {
    sfx.click();
    setPlayerView(initialViewFromSnapshot(playerSnapshot));
    setOppView(initialViewFromSnapshot(opponentSnapshot));
    setPlayerRoll([]);
    setOppRoll([]);
    setActiveSlot(null);
    setLogs([]);
    setFloats([]);
    setEventIdx(0);
    setPaused(false);
    setViewingLogAfterEnd(false);
    setDone(false);
  };

  const postWins = battleResult.winner === 'player' ? currentWins + 1 : currentWins;
  const postLosses = battleResult.winner === 'opponent' ? currentLosses + 1 : currentLosses;
  const isRunFinished = postWins >= TARGET_WINS || postLosses >= MAX_LOSSES;
  const playerSlotCols = playerRoll.length >= 4 ? 'grid-cols-4' : 'grid-cols-3';

  const playerHpPct = Math.max(0, Math.min(100, (playerView.hp / Math.max(1, playerView.maxHp)) * 100));
  const oppHpPct = Math.max(0, Math.min(100, (oppView.hp / Math.max(1, oppView.maxHp)) * 100));
  const playerShieldPct =
    playerView.block > 0
      ? Math.max(6, Math.min(100, (playerView.block / Math.max(1, playerView.maxHp)) * 100))
      : 0;
  const oppShieldPct =
    oppView.block > 0
      ? Math.max(6, Math.min(100, (oppView.block / Math.max(1, oppView.maxHp)) * 100))
      : 0;

  return (
    <div className="h-[100dvh] flex flex-col overflow-hidden bg-[#120f0d] text-[#f2e8da] relative">
      {/* A. Sculpted Chrome Battle Control Header */}
      <header
        data-annotate="战斗页 · 顶栏(奖杯血量/倍速/跳过)"
        className="h-11 shrink-0 px-2.5 border-b border-[#3d322a] cw-bar-chrome flex items-center justify-between gap-1.5 relative z-10"
      >
        <div className="absolute bottom-0 left-0 w-24 h-[2px] bg-gradient-to-r from-[#f59e0b] to-transparent" />
        <div className="text-xs font-mono flex items-center gap-2">
          <span className="text-[#fcd34d] font-black tabular-nums">
            🏆 {currentWins}/{TARGET_WINS}
          </span>
          <span className="text-[#fda4af] font-black tabular-nums">
            ❤️ {MAX_LOSSES - currentLosses}/{MAX_LOSSES}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="inline-flex border border-[#4b3e34] cw-well-recessed p-0.5 cw-chamfer-xs text-[11px]">
            {(
              [
                ['step', UI_TEXT.battle.speedStep],
                ['normal', UI_TEXT.battle.speedNormal],
                ['fast', UI_TEXT.battle.speedFast],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setSpeedMode(k);
                  if (k !== 'step') setPaused(false);
                }}
                className={`px-2 py-0.5 transition cursor-pointer ${
                  speedMode === k
                    ? 'cw-btn-amber font-black'
                    : 'text-[#a69787] hover:text-[#f2e8da]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
          {!done && (
            <button
              type="button"
              onClick={handleSkip}
              className="text-[11px] px-2.5 py-1 cw-chamfer-xs cw-btn-steel border border-[#5b4a3e] hover:border-[#f59e0b] text-[#fcd34d] font-bold cursor-pointer"
            >
              {UI_TEXT.battle.skip}
            </button>
          )}
        </div>
      </header>

      {/* B. Fixed 76px Sculpted Dual Slanted HP Bars + Right-to-Left Translucent Blue Shield Overlay */}
      <section
        data-annotate="战斗页 · 双人血条护盾与对手构筑键"
        className="h-[76px] shrink-0 px-2.5 py-1.5 grid grid-cols-2 gap-3 border-b border-[#3d322a] cw-plate-armor"
      >
        {/* Player */}
        <div className="flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between gap-1 text-[11px]">
            <span className="font-black text-[#fcd34d] truncate">{playerSnapshot.nickname}</span>
            <span className="font-mono text-[#67e8f9] font-black shrink-0 tabular-nums">
              🛡{playerView.block}
            </span>
          </div>
          <div className="w-full h-[18px] bg-[#0d0b0a] border border-[#3d322a] cw-slant overflow-hidden relative p-[2px]">
            {/* 己方炙铜琥珀血条（左→右） */}
            <div
              className="h-full bg-gradient-to-r from-[#d97706] to-[#f59e0b] transition-all duration-300"
              style={{ width: `${playerHpPct}%` }}
            />
            {/* 护盾覆盖层（半透明战术蓝，自右向左覆盖生长） */}
            {playerView.block > 0 && (
              <div
                className="cw-shield-overlay absolute top-[2px] bottom-[2px] right-[2px] transition-all duration-300 pointer-events-none"
                style={{ width: `calc(${playerShieldPct}% - 4px)` }}
              />
            )}
            <span className="cw-unslant absolute inset-0 flex items-center justify-center text-[10px] font-mono font-black text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] tabular-nums">
              {playerView.hp}/{playerView.maxHp}
            </span>
          </div>
          <div className="h-4 flex items-center gap-1 overflow-x-auto no-scrollbar whitespace-nowrap">
            {Object.entries(playerView.statuses).map(([k, v]) => (
              <button
                key={k}
                type="button"
                onClick={() =>
                  setInspectStatus({
                    id: k as StatusId,
                    value: Number(v ?? 0),
                    side: 'player',
                  })
                }
                className="text-[9px] px-1.5 bg-[#2a1f12] border border-[#f59e0b]/60 text-[#fcd34d] hover:border-[#fcd34d] cursor-pointer cw-chamfer-xs leading-tight"
              >
                {STATUS_LABELS[k as StatusId] ?? k} {v}
              </button>
            ))}
          </div>
        </div>

        {/* Opponent */}
        <div className="flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between gap-1 text-[11px]">
            <span className="font-black text-[#fda4af] truncate">{opponentSnapshot.nickname}</span>
            <span className="font-mono text-[#67e8f9] font-black shrink-0 tabular-nums">
              🛡{oppView.block}
            </span>
          </div>
          <div className="w-full h-[18px] bg-[#0d0b0a] border border-[#3d322a] cw-slant overflow-hidden relative p-[2px]">
            {/* 敌方等离子绯红血条（左→右） */}
            <div
              className="h-full bg-gradient-to-r from-[#be123c] to-[#f43f5e] transition-all duration-300"
              style={{ width: `${oppHpPct}%` }}
            />
            {/* 护盾覆盖层（半透明战术蓝，自右向左覆盖生长） */}
            {oppView.block > 0 && (
              <div
                className="cw-shield-overlay absolute top-[2px] bottom-[2px] right-[2px] transition-all duration-300 pointer-events-none"
                style={{ width: `calc(${oppShieldPct}% - 4px)` }}
              />
            )}
            <span className="cw-unslant absolute inset-0 flex items-center justify-center text-[10px] font-mono font-black text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] tabular-nums">
              {oppView.hp}/{oppView.maxHp}
            </span>
          </div>
          <div className="h-4 flex items-center justify-between gap-1">
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar whitespace-nowrap min-w-0">
              {Object.entries(oppView.statuses).map(([k, v]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() =>
                    setInspectStatus({
                      id: k as StatusId,
                      value: Number(v ?? 0),
                      side: 'opponent',
                    })
                  }
                  className="text-[9px] px-1.5 bg-[#2a1418] border border-[#f43f5e]/60 text-[#fda4af] hover:border-[#fda4af] cursor-pointer cw-chamfer-xs leading-tight"
                >
                  {STATUS_LABELS[k as StatusId] ?? k} {v}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowOppModal(true)}
              className="text-[10px] px-1.5 py-0 bg-[#27201c] border border-[#f43f5e]/70 hover:border-[#f43f5e] text-[#fda4af] leading-4 shrink-0 cw-chamfer-xs cursor-pointer"
            >
              🔍{UI_TEXT.battle.viewOpponent}
            </button>
          </div>
        </div>
      </section>

      {/* C. Compact 184px 3+3 Main Stage + Holographic Floor Pads & Opponent Reticle Mini Slot */}
      <section
        data-annotate="战斗页 · 3+3主舞台"
        className="h-[184px] shrink-0 px-2.5 py-2 flex flex-col justify-end relative bg-cover bg-center overflow-hidden"
        style={{
          backgroundImage:
            'linear-gradient(to bottom, rgba(21,16,15,0.62) 0%, rgba(36,20,16,0.48) 52%, rgba(16,12,10,0.88) 100%), url(/assets/ui/arena_bg.jpg)',
        }}
      >
        {/* 微妙恶土黄昏地平线装饰光条 */}
        <div className="pointer-events-none absolute inset-x-0 bottom-[66px] h-[1px] bg-gradient-to-r from-transparent via-[#f59e0b]/40 to-transparent" />

        <div className="grid grid-cols-[1fr_10px_1fr] items-end gap-1 h-full relative z-10">
          {/* Player 3 cells */}
          <div className="h-full flex flex-col justify-end">
            <div className="relative grid grid-cols-3 gap-1.5 h-24 items-end">
              {([1, 2, 3] as const).map((cell) => {
                const isHere = playerView.cell === cell;
                return (
                  <div
                    key={cell}
                    className={`h-[66px] flex flex-col items-center justify-end pb-1 transition ${
                      isHere
                        ? 'bg-[#f59e0b]/15 border border-[#f59e0b]/85 border-b-2 shadow-[inset_0_-12px_18px_rgba(245,158,11,0.24)]'
                        : 'bg-[#0d0b0a]/45 border-b-2 border-[#3d322a]'
                    }`}
                  >
                    <span
                      className={`text-[10px] font-black ${
                        isHere ? 'text-[#fcd34d]' : 'text-[#6d6156]'
                      }`}
                    >
                      {cell === 1 ? '后' : cell === 2 ? '中' : '前'}
                    </span>
                  </div>
                );
              })}
              <div
                className={`absolute bottom-4 w-1/3 flex justify-center transition-all duration-300 pointer-events-none ${
                  shakeSide === 'player' ? 'animate-hit-shake' : ''
                }`}
                style={{ left: `${(playerView.cell - 1) * 33.333}%` }}
              >
                <div className="relative">
                  <img
                    src={
                      playerView.hatLost
                        ? '/assets/images/gunslinger_nohat.png'
                        : '/assets/images/gunslinger.png'
                    }
                    alt="己方"
                    className="w-16 h-16 object-contain drop-shadow-[0_6px_10px_rgba(0,0,0,0.92)]"
                  />
                  {floats
                    .filter((f) => f.side === 'player')
                    .map((f) => (
                      <div
                        key={f.id}
                        className={`animate-float-pop absolute -top-3 left-1/2 whitespace-nowrap text-xs font-black drop-shadow ${f.colorClass}`}
                      >
                        {f.text}
                      </div>
                    ))}
                </div>
              </div>
            </div>
          </div>

          {/* Center Laser Divider */}
          <div className="h-[68px] flex justify-center items-end">
            <div className="w-[2px] h-full bg-gradient-to-b from-transparent via-[#f59e0b] to-[#ff6b1a] animate-cw-pulse" />
          </div>

          {/* Opponent Half: Reticle Mini Slot Centered Above Enemy Middle Cell */}
          <div className="h-full flex flex-col justify-end items-center gap-1.5">
            <div
              data-annotate="战斗页 · 敌方中格上方小老虎机"
              className="inline-flex items-center gap-1 px-1.5 py-1 bg-[#140c0e]/90 border border-[#f43f5e]/70 cw-reticle shadow-md min-h-[38px]"
              style={{ '--cw-reticle-color': '#f43f5e' } as CSSProperties}
            >
              {oppRoll.length === 0 ? (
                <span className="text-[10px] text-[#6d6156] px-2">...</span>
              ) : (
                oppRoll.map((slot, idx) =>
                  slot.cardId ? (
                    <BulletIconTile
                      key={idx}
                      cardId={slot.cardId}
                      star={slot.star ?? 1}
                      size="xs"
                      showName={false}
                      active={
                        activeSlot?.side === 'opponent' &&
                        activeSlot.wheelIndex === slot.wheelIndex
                      }
                      onLongPressInspect={onInspectCard}
                    />
                  ) : (
                    <div
                      key={idx}
                      className="w-[30px] h-[30px] cw-chamfer-xs border border-[#3d322a] bg-[#0d0b0a]/85 flex items-center justify-center text-[9px] text-[#6d6156]"
                    >
                      —
                    </div>
                  ),
                )
              )}
            </div>

            <div className="w-full relative grid grid-cols-3 gap-1.5 h-24 items-end">
              {([3, 2, 1] as const).map((cell) => {
                const isHere = oppView.cell === cell;
                return (
                  <div
                    key={cell}
                    className={`h-[66px] flex flex-col items-center justify-end pb-1 transition ${
                      isHere
                        ? 'bg-[#f43f5e]/15 border border-[#f43f5e]/85 border-b-2 shadow-[inset_0_-12px_18px_rgba(244,63,94,0.24)]'
                        : 'bg-[#0d0b0a]/45 border-b-2 border-[#3d322a]'
                    }`}
                  >
                    <span
                      className={`text-[10px] font-black ${
                        isHere ? 'text-[#fda4af]' : 'text-[#6d6156]'
                      }`}
                    >
                      {cell === 3 ? '前' : cell === 2 ? '中' : '后'}
                    </span>
                  </div>
                );
              })}
              <div
                className={`absolute bottom-4 w-1/3 flex justify-center transition-all duration-300 pointer-events-none ${
                  shakeSide === 'opponent' ? 'animate-hit-shake' : ''
                }`}
                style={{ left: `${(3 - oppView.cell) * 33.333}%` }}
              >
                <div className="relative">
                  <img
                    src={
                      oppView.hatLost
                        ? '/assets/images/gunslinger_nohat.png'
                        : '/assets/images/gunslinger.png'
                    }
                    alt="对手"
                    className="w-16 h-16 object-contain scale-x-[-1] hue-rotate-180 drop-shadow-[0_6px_10px_rgba(0,0,0,0.92)]"
                  />
                  {floats
                    .filter((f) => f.side === 'opponent')
                    .map((f) => (
                      <div
                        key={f.id}
                        className={`animate-float-pop absolute -top-3 left-1/2 whitespace-nowrap text-xs font-black drop-shadow ${f.colorClass}`}
                      >
                        {f.text}
                      </div>
                    ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Heavy Machined Rail Divider */}
      <div className="cw-rail-divider shrink-0 relative">
        <div className="absolute inset-x-0 top-[1px] h-[1px] bg-gradient-to-r from-[#f59e0b]/60 via-[#5b4a3e]/35 to-[#f43f5e]/60" />
      </div>

      {/* D. Fixed 122px Sculpted Player-Only Cyber Slot Machine */}
      <section
        data-annotate="战斗页 · 己方专属老虎机"
        className="h-[122px] shrink-0 border-b-2 border-[#3d322a] cw-plate-armor px-2.5 py-2 flex flex-col justify-between"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <span className="w-1.5 h-3 bg-[#f59e0b]" />
            <span className="text-[11px] text-[#fcd34d] font-black">
              {UI_TEXT.battle.playerSlotTitle}
            </span>
          </div>
          <div className="flex gap-1">
            {playerRoll.map((slot, i) => {
              const isAct =
                activeSlot?.side === 'player' && activeSlot.wheelIndex === slot.wheelIndex;
              return (
                <span
                  key={i}
                  className={`w-3 h-1 transition ${
                    isAct ? 'bg-[#f59e0b]' : slot.cardId ? 'bg-[#5b4a3e]' : 'bg-[#27201c]'
                  }`}
                />
              );
            })}
          </div>
        </div>
        <div className={`grid ${playerSlotCols} gap-2`}>
          {playerRoll.length === 0 ? (
            <div className="col-span-3 h-[84px] flex items-center justify-center text-xs text-[#6d6156]">
              准备摇动弹匣...
            </div>
          ) : (
            playerRoll.map((slot, idx) => {
              const isActive =
                activeSlot?.side === 'player' && activeSlot.wheelIndex === slot.wheelIndex;
              const isGunZeroSealed =
                playerSnapshot.gunRelic === 'gun_zero' && slot.wheelIndex === 0;
              return (
                <div
                  key={idx}
                  className={`cw-chamfer-sm border px-1 py-1.5 flex flex-col items-center justify-center h-[84px] transition ${
                    isGunZeroSealed
                      ? 'border-[#7c3aed]/75 cw-well-recessed cw-hazard-amber'
                      : isActive
                        ? 'border-[#f59e0b] bg-[#241a10] shadow-[inset_0_1px_0_rgba(255,235,205,0.22),0_0_16px_rgba(245,158,11,0.34)]'
                        : 'border-[#3d322a] cw-well-recessed'
                  }`}
                >
                  <span
                    className={`text-[9px] mb-0.5 font-bold ${
                      isGunZeroSealed
                        ? 'text-[#c4b5fd]'
                        : isActive
                          ? 'text-[#fcd34d]'
                          : 'text-[#6d6156]'
                    }`}
                  >
                    {isGunZeroSealed
                      ? '零之枪'
                      : `${UI_TEXT.common.magazinePrefix}${idx + 1}`}
                  </span>
                  {slot.cardId ? (
                    <BulletIconTile
                      cardId={slot.cardId}
                      star={slot.star ?? 1}
                      size="md"
                      active={isActive}
                      onLongPressInspect={onInspectCard}
                    />
                  ) : (
                    <span className="text-[11px] text-[#6d6156] my-auto">
                      {isGunZeroSealed ? UI_TEXT.common.magazineSealed : UI_TEXT.common.emptyMagazine}
                    </span>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* E. Tall Recessed Tactical Terminal Waterfall Combat Log */}
      <section
        data-annotate="战斗页 · 瀑布流战报与逐帧栏"
        className="flex-1 min-h-0 cw-well-recessed flex flex-col overflow-hidden"
      >
        <div ref={logBoxRef} className="flex-1 min-h-0 overflow-y-auto px-3 py-2 space-y-1.5">
          {logs.length === 0 ? (
            <div className="text-xs text-[#6d6156] text-center py-4">战斗即将开始...</div>
          ) : (
            logs.map((line, i) => (
              <div
                key={i}
                className={`text-xs leading-relaxed pl-2 pr-2 py-1 ${
                  i === logs.length - 1
                    ? 'bg-[#241910] border-l-2 border-[#f59e0b] text-[#f2e8da] font-bold cw-chamfer-xs'
                    : 'border-l border-[#3d322a] text-[#a69787]'
                }`}
              >
                ▸ {line}
              </div>
            ))
          )}
        </div>

        {/* 底部固定控制栏 */}
        {!done && (
          <div className="shrink-0 px-3 pt-2 safe-pb border-t border-[#3d322a] cw-bar-chrome flex items-center justify-between">
            <span className="text-[11px] text-[#a69787] font-mono tabular-nums">
              {speedMode === 'step'
                ? `逐帧 · ${eventIdx}/${battleResult.events.length}`
                : `${paused ? '已暂停' : speedMode === 'fast' ? '加速' : '普通'} · ${eventIdx}/${battleResult.events.length}`}
            </span>
            {speedMode === 'step' ? (
              <button
                type="button"
                onClick={handleNextStep}
                className="text-xs font-black px-5 py-2 cw-chamfer-sm cw-btn-amber cursor-pointer"
              >
                ▶ {UI_TEXT.battle.nextStep}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  setPaused((p) => !p);
                }}
                className={`text-xs font-black px-5 py-2 cw-chamfer-sm cursor-pointer ${
                  paused
                    ? 'bg-[#10b981] text-[#0d0b0a] shadow-[inset_0_1px_0_rgba(255,255,255,0.4),inset_0_-2.5px_0_rgba(6,78,59,0.7)]'
                    : 'cw-btn-steel border border-[#5b4a3e] text-[#f2e8da]'
                }`}
              >
                {paused ? `▶ ${UI_TEXT.battle.resume}` : `⏸ ${UI_TEXT.battle.pause}`}
              </button>
            )}
          </div>
        )}
        {/* 战后回看完整战报时的底部返回栏 */}
        {done && viewingLogAfterEnd && (
          <div className="shrink-0 px-3 pt-2 safe-pb border-t border-[#3d322a] bg-[#14100e] flex items-center justify-between gap-2">
            <span className="text-[11px] text-[#a69787]">共 {logs.length} 条战斗记录</span>
            <button
              type="button"
              onClick={() => {
                sfx.click();
                setViewingLogAfterEnd(false);
              }}
              className="text-xs font-black px-5 py-2 cw-chamfer-sm bg-gradient-to-r from-[#f59e0b] to-[#ff6b1a] text-[#120f0d] shadow active:scale-95 transition cursor-pointer"
            >
              {UI_TEXT.battle.backToResult}
            </button>
          </div>
        )}
      </section>

      {/* Buff 状态点击效果说明弹窗 */}
      {inspectStatus && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-5"
          onClick={() => setInspectStatus(null)}
          data-annotate="战斗页 · Buff效果弹窗"
        >
          <div
            className={`w-full max-w-[310px] bg-[#1a1512] border-2 cw-reticle p-4 space-y-2.5 shadow-2xl ${
              inspectStatus.side === 'player' ? 'border-[#f59e0b]/85' : 'border-[#f43f5e]/85'
            }`}
            style={
              {
                '--cw-reticle-color': inspectStatus.side === 'player' ? '#f59e0b' : '#f43f5e',
              } as CSSProperties
            }
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`text-base font-black ${
                    inspectStatus.side === 'player' ? 'text-[#fcd34d]' : 'text-[#fda4af]'
                  }`}
                >
                  {STATUS_LABELS[inspectStatus.id] ?? inspectStatus.id}
                </span>
                <span className="text-xs font-mono px-2 py-0.5 bg-[#0d0b0a] border border-[#3d322a] text-[#f2e8da] font-bold">
                  × {inspectStatus.value}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setInspectStatus(null)}
                className="text-xs px-2 py-0.5 cw-chamfer-xs bg-[#27201c] text-[#f2e8da] border border-[#5b4a3e] cursor-pointer"
              >
                {UI_TEXT.common.close}
              </button>
            </div>
            <p className="text-sm text-[#d6c7b6] leading-relaxed m-0 bg-[#120f0d] p-3 border border-[#3d322a]">
              {STATUS_DESCRIPTIONS[inspectStatus.id] ?? '战斗状态效果。'}
            </p>
          </div>
        </div>
      )}

      {/* 对手构筑抽屉 */}
      {showOppModal && (
        <OpponentBuildModal
          snapshot={opponentSnapshot}
          onClose={() => setShowOppModal(false)}
          onInspectCard={onInspectCard}
          onInspectAccessory={onInspectAccessory}
        />
      )}

      {/* 战后结算浮层 */}
      {done && !showOppModal && !viewingLogAfterEnd && (
        <div
          data-annotate="战斗页 · 战后结算浮层"
          className="fixed inset-0 z-30 bg-black/80 flex items-center justify-center p-5"
        >
          <div
            className="w-full max-w-[340px] bg-[#1a1512] border-2 border-[#f59e0b]/85 cw-reticle p-5 text-center space-y-4 shadow-2xl"
            style={
              {
                '--cw-reticle-color': battleResult.winner === 'player' ? '#f59e0b' : '#f43f5e',
              } as CSSProperties
            }
          >
            <div className="text-3xl">
              {battleResult.isDraw ? '⚖️' : battleResult.winner === 'player' ? '🏆' : '💀'}
            </div>
            <h2
              className={`text-xl font-black m-0 ${
                battleResult.winner === 'player' ? 'text-[#fcd34d]' : 'text-[#fda4af]'
              }`}
            >
              {battleResult.isDraw
                ? UI_TEXT.battle.drawTitle
                : battleResult.winner === 'player'
                  ? UI_TEXT.battle.victoryTitle
                  : UI_TEXT.battle.defeatTitle}
            </h2>

            <div className="grid grid-cols-2 gap-3 bg-[#120f0d] p-3.5 border border-[#3d322a] items-center">
              <div className="flex flex-col items-center">
                <span className="text-xl font-mono font-black text-[#fcd34d] tabular-nums">
                  🏆 {postWins}/{TARGET_WINS}
                </span>
                {battleResult.winner === 'player' && (
                  <span className="text-xs text-[#10b981] font-black mt-0.5">+1</span>
                )}
              </div>
              <div className="flex flex-col items-center">
                <span className="text-xl font-mono font-black text-[#fda4af] tabular-nums">
                  ❤️ {MAX_LOSSES - postLosses}/{MAX_LOSSES}
                </span>
                {battleResult.winner === 'opponent' && (
                  <span className="text-xs text-[#f43f5e] font-black mt-0.5">-1</span>
                )}
              </div>
            </div>

            {(battleResult.postBattleRewards.extraMailBullets > 0 ||
              battleResult.postBattleRewards.guaranteedRareMail ||
              battleResult.postBattleRewards.forgeDiscount > 0) && (
              <div className="bg-[#0f241f] border border-[#10b981]/60 p-2 text-xs text-[#6ee7b7] space-y-0.5 cw-chamfer-xs">
                {battleResult.postBattleRewards.extraMailBullets > 0 && (
                  <div>补射：下回合邮筒子弹 +{battleResult.postBattleRewards.extraMailBullets}</div>
                )}
                {battleResult.postBattleRewards.guaranteedRareMail && (
                  <div>补射：下回合邮筒必含蓝/金子弹</div>
                )}
                {battleResult.postBattleRewards.forgeDiscount > 0 && (
                  <div>补射：下次锻造销毁子弹 -{battleResult.postBattleRewards.forgeDiscount}</div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={onFinishBattle}
              className="w-full py-3 cw-chamfer-md bg-gradient-to-r from-[#f59e0b] via-[#f97316] to-[#ff6b1a] hover:brightness-110 text-[#120f0d] font-black text-sm shadow-lg cursor-pointer"
            >
              {isRunFinished ? UI_TEXT.battle.finalSummary : UI_TEXT.battle.nextLab}
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleReplayFromStart}
                className="py-2.5 cw-chamfer-sm bg-[#27201c] border border-[#5b4a3e] text-[#f2e8da] text-xs font-bold cursor-pointer"
              >
                🔁 {UI_TEXT.battle.replayFromStart}
              </button>
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  setViewingLogAfterEnd(true);
                }}
                className="py-2.5 cw-chamfer-sm bg-[#27201c] border border-[#5b4a3e] text-[#f2e8da] text-xs font-bold cursor-pointer"
              >
                📜 {UI_TEXT.battle.viewFullLog}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowOppModal(true)}
              className="w-full py-2 cw-chamfer-sm bg-[#151210] border border-[#3d322a] text-[#a69787] hover:text-[#f2e8da] text-xs font-bold cursor-pointer"
            >
              🔍 {UI_TEXT.battle.opponentBuildTitle}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
