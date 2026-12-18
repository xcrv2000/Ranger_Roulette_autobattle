import { useMemo, useState } from 'react';
import {
  MAX_LOSSES,
  TARGET_WINS,
  getAccessoryDef,
  getCardDef,
  getDisplayWheelOrder,
  getGunRelicDef,
  type CardDef,
  type GunRelicId,
  type RunState,
  type StarLevel,
} from '@rr/shared';
import { UI_TEXT } from '../utils/uiText';
import { AccessoryIcon } from './AccessoryIcon';
import { BulletIconTile } from './BulletIconTile';

interface EndScreenProps {
  run: RunState;
  onStartNewRun: () => void;
  onBackToTitle: () => void;
  onOpenLeaderboard: () => void;
  onInspectCard: (card: CardDef, star: StarLevel) => void;
  onInspectAccessory: (accessoryId: string) => void;
  onInspectGunRelic: (gunRelicId: GunRelicId) => void;
}

export function EndScreen({
  run,
  onStartNewRun,
  onBackToTitle,
  onOpenLeaderboard,
  onInspectCard,
  onInspectAccessory,
  onInspectGunRelic,
}: EndScreenProps) {
  const [copied, setCopied] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const isVictory = run.status === 'victory';
  const gunDef = getGunRelicDef(run.gunRelic);

  const displayWheelIndices = useMemo(() => getDisplayWheelOrder(run), [run]);

  const shareText = () => {
    const accNames =
      run.accessories.map((id) => getAccessoryDef(id)?.name ?? id).join('、') || '无';
    const wheelsText = displayWheelIndices
      .map((wheelIdx, displayPos) => {
        const w = run.wheels[wheelIdx];
        const list = w.bullets
          .map(
            (b) =>
              `${getCardDef(b.cardId)?.name ?? b.cardId}${b.star > 1 ? `(${b.star}★)` : ''}`,
          )
          .join('/');
        const isGunChamber =
          (wheelIdx === 3 && gunDef && gunDef.id !== 'gun_zero') ||
          (wheelIdx === 0 && gunDef?.id === 'gun_zero');
        const title = isGunChamber && gunDef
          ? `${gunDef.name}${w.unlocked ? '' : `(${UI_TEXT.common.magazineSealed})`}`
          : w.unlocked
            ? `${UI_TEXT.common.magazinePrefix}${displayPos + 1}`
            : `${UI_TEXT.common.magazinePrefix}${displayPos + 1}(${UI_TEXT.common.magazineSealed})`;
        return `${title}: ${list || UI_TEXT.common.emptyMagazine}`;
      })
      .join('\n');
    return `【${UI_TEXT.common.gameTitle}】${run.nickname} ${
      isVictory ? UI_TEXT.end.victoryTitle : UI_TEXT.end.defeatTitle
    } (🏆${run.wins}/${TARGET_WINS} ❤️${MAX_LOSSES - run.losses}/${MAX_LOSSES})\n新弹匣：${
      gunDef?.name ?? '无'
    }\n饰品：${accNames}\n${wheelsText}`;
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareText());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="h-[100dvh] flex flex-col justify-between p-3 overflow-hidden cw-bg-desert-grid gap-2.5 text-[#f2e8da]"
      data-annotate="终局结算 · 整体"
    >
      {/* 顶部结果与玩家信息（紧凑适合截屏） */}
      <div
        className="pt-1 text-center space-y-1 shrink-0"
        data-annotate="终局结算 · 胜负与奖杯血量"
      >
        <div className="flex items-center justify-center gap-2">
          <span className="text-2xl">{isVictory ? '🏆' : '🌵'}</span>
          <h1
            className={`text-xl font-black tracking-wide m-0 ${
              isVictory ? 'text-[#fcd34d]' : 'text-[#fda4af]'
            }`}
          >
            {isVictory ? UI_TEXT.end.victoryTitle : UI_TEXT.end.defeatTitle}
          </h1>
        </div>
        <div className="flex items-center justify-center gap-3 text-sm font-mono font-black">
          <span className="text-[#d6c7b6] font-sans font-bold text-xs">{run.nickname}</span>
          <span className="text-[#fcd34d] tabular-nums">
            🏆 {run.wins}/{TARGET_WINS}
          </span>
          <span className="text-[#fda4af] tabular-nums">
            ❤️ {MAX_LOSSES - run.losses}/{MAX_LOSSES}
          </span>
        </div>
      </div>

      {/* 中间核心构筑截图展示卡：实体装甲框 + 四弹匣可视化图标墙 */}
      <div
        className="flex-1 min-h-0 flex flex-col gap-2 cw-plate-armor border border-[#f59e0b]/60 cw-reticle p-2.5 overflow-hidden shadow-xl"
        data-annotate="终局结算 · 构筑展示(饰品与四弹匣)"
      >
        {/* 饰品与新弹匣条 */}
        <div className="flex items-center justify-between gap-1.5 shrink-0 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            {gunDef && (
              <button
                type="button"
                onClick={() => onInspectGunRelic(gunDef.id)}
                className="text-[11px] px-2 py-0.5 cw-chamfer-xs font-black border border-white/20 cursor-pointer"
                style={{
                  backgroundColor: gunDef.colorHex,
                  color: gunDef.id === 'gun_two' ? '#0f172a' : '#fff',
                }}
              >
                {gunDef.name}
              </button>
            )}
            {run.accessories.length === 0 ? (
              <span className="text-[11px] text-[#6d6156]">无普通饰品</span>
            ) : (
              run.accessories.map((id, i) => (
                <button
                  key={`${id}_${i}`}
                  type="button"
                  onClick={() => onInspectAccessory(id)}
                  className="text-[11px] px-1.5 py-0.5 cw-chamfer-xs bg-[#2a1f12] border border-[#f59e0b]/55 text-[#fcd34d] flex items-center gap-1 cursor-pointer"
                >
                  <AccessoryIcon accessoryId={id} sizeClass="w-4 h-4" />
                  <span>{getAccessoryDef(id)?.name ?? id}</span>
                </button>
              ))
            )}
          </div>
        </div>

        {/* 四个弹匣图标可视化列 */}
        <div className="flex-1 min-h-0 grid grid-cols-4 gap-1.5 overflow-hidden">
          {displayWheelIndices.map((wheelIdx, displayPos) => {
            const w = run.wheels[wheelIdx];
            const isLocked = !w.unlocked;
            const isGunChamber =
              (wheelIdx === 3 && gunDef && gunDef.id !== 'gun_zero') ||
              (wheelIdx === 0 && gunDef?.id === 'gun_zero');

            return (
              <div
                key={wheelIdx}
                style={
                  isGunChamber && gunDef
                    ? {
                        borderColor: gunDef.colorHex,
                        boxShadow: `inset 0 0 12px ${gunDef.colorHex}26`,
                      }
                    : undefined
                }
                className={`h-full min-h-0 border flex flex-col overflow-hidden ${
                  isLocked
                    ? 'bg-[#120f0d]/90 border-[#3d322a] cw-hazard-amber'
                    : 'bg-[#14100e]/95 border-[#3d322a]'
                }`}
              >
                <div
                  className="h-7 shrink-0 px-1.5 border-b border-[#3d322a] flex items-center justify-between bg-[#1d1815]"
                  style={
                    isGunChamber && gunDef
                      ? {
                          backgroundColor: gunDef.colorHex,
                          color: gunDef.id === 'gun_two' ? '#0f172a' : '#f2e8da',
                        }
                      : undefined
                  }
                >
                  <span
                    className={`text-[10px] font-black truncate ${
                      isGunChamber ? '' : isLocked ? 'text-[#a69787]' : 'text-[#fcd34d]'
                    }`}
                  >
                    {isGunChamber && gunDef
                      ? gunDef.name
                      : `${UI_TEXT.common.magazinePrefix}${displayPos + 1}`}
                  </span>
                  <span className="text-[10px] font-mono opacity-80">{w.bullets.length}</span>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar p-1 flex flex-col items-center gap-1.5">
                  {w.bullets.length === 0 ? (
                    <div className="my-auto text-[10px] text-[#6d6156] text-center">
                      {isLocked ? UI_TEXT.common.magazineSealed : UI_TEXT.common.emptyMagazine}
                    </div>
                  ) : (
                    w.bullets.map((b) => (
                      <BulletIconTile
                        key={b.uid}
                        cardId={b.cardId}
                        star={b.star}
                        size="sm"
                        onClick={() => {
                          const def = getCardDef(b.cardId);
                          if (def) onInspectCard(def, b.star);
                        }}
                        onLongPressInspect={onInspectCard}
                      />
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 底部操作区 */}
      <div className="space-y-2 safe-pb shrink-0">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="py-2 cw-chamfer-sm cw-btn-steel border border-[#f59e0b]/65 text-[#fcd34d] text-xs font-bold cursor-pointer"
          >
            {copied ? `✓ ${UI_TEXT.end.copied}` : `📋 ${UI_TEXT.end.copyShare}`}
          </button>
          <button
            type="button"
            onClick={() => setShowHistory(true)}
            className="py-2 cw-chamfer-sm cw-btn-steel border border-[#5b4a3e] text-[#f2e8da] text-xs font-bold cursor-pointer"
          >
            📜 {UI_TEXT.end.toggleHistory}（{run.history.length}）
          </button>
        </div>

        <div className="cw-bezel-amber cw-chamfer-md">
          <button
            type="button"
            onClick={onStartNewRun}
            className="w-full py-2.5 cw-chamfer-md cw-btn-amber font-black text-sm cursor-pointer"
          >
            {UI_TEXT.end.playAgain}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onOpenLeaderboard}
            className="py-2 cw-chamfer-sm cw-btn-steel border border-[#4b3e34] text-[#f2e8da] text-xs font-bold cursor-pointer"
          >
            🏆 {UI_TEXT.title.leaderboard}
          </button>
          <button
            type="button"
            onClick={onBackToTitle}
            className="py-2 cw-chamfer-sm cw-btn-steel border border-[#3d322a] text-[#a69787] text-xs font-bold cursor-pointer"
          >
            {UI_TEXT.end.backToTitle}
          </button>
        </div>
      </div>

      {/* 对局记录抽屉 */}
      {showHistory && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setShowHistory(false)}
        >
          <div
            className="w-full max-w-[350px] max-h-[70dvh] bg-[#1a1512] border-2 border-[#f59e0b]/70 cw-reticle p-4 flex flex-col gap-2.5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between shrink-0">
              <span className="text-sm font-black text-[#fcd34d]">
                对局记录（{run.history.length} 场）
              </span>
              <button
                type="button"
                onClick={() => setShowHistory(false)}
                className="text-xs px-2.5 py-1 cw-chamfer-xs bg-[#27201c] border border-[#5b4a3e] text-[#f2e8da] cursor-pointer"
              >
                {UI_TEXT.common.close}
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5">
              {run.history.length === 0 ? (
                <div className="text-xs text-[#6d6156] text-center py-6">暂无对局记录</div>
              ) : (
                run.history.map((h, i) => (
                  <div
                    key={i}
                    className="text-xs flex items-center justify-between text-[#f2e8da] bg-[#120f0d] px-2.5 py-1.5 border border-[#3d322a]"
                  >
                    <span>
                      #{i + 1} vs {h.opponentName}
                    </span>
                    <span
                      className={`font-black ${
                        h.winner === 'player' ? 'text-[#10b981]' : 'text-[#f43f5e]'
                      }`}
                    >
                      {h.isDraw ? '平局(胜)' : h.winner === 'player' ? '胜' : '负'}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
