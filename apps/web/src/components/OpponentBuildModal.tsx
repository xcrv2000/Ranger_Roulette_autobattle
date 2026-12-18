import {
  getAccessoryDef,
  getExecutionWheelOrder,
  getGunRelicDef,
  type BuildSnapshot,
  type CardDef,
  type StarLevel,
} from '@rr/shared';
import { UI_TEXT } from '../utils/uiText';
import { AccessoryIcon } from './AccessoryIcon';
import { BulletIconTile } from './BulletIconTile';

interface OpponentBuildModalProps {
  snapshot: BuildSnapshot;
  onClose: () => void;
  onInspectCard: (card: CardDef, star: StarLevel) => void;
  onInspectAccessory: (accessoryId: string) => void;
}

export function OpponentBuildModal({
  snapshot,
  onClose,
  onInspectCard,
  onInspectAccessory,
}: OpponentBuildModalProps) {
  const execOrder =
    snapshot.gunRelic === 'gun_zero'
      ? [0, 1, 2]
      : getExecutionWheelOrder({
          wheels: snapshot.wheels.map((w, idx) => ({
            index: idx,
            unlocked: w.unlocked,
            bullets: [],
          })),
          gunRelic: snapshot.gunRelic,
        });
  const gunDef = getGunRelicDef(snapshot.gunRelic);
  const colsClass = execOrder.length >= 4 ? 'grid-cols-4' : 'grid-cols-3';

  return (
    <div
      className="fixed inset-0 z-40 bg-black/75 flex flex-col justify-end items-center"
      onClick={onClose}
    >
      <div
        data-annotate="对手构筑 · 抽屉面板"
        className="w-full max-w-[430px] h-[72dvh] cw-chamfer-top bg-[#151210] border-t-2 border-[#f43f5e] p-3 flex flex-col gap-2.5 overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 顶栏：左饰品图标 + 右返回按钮 */}
        <div className="flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
            {snapshot.accessories.length === 0 ? (
              <span className="text-xs text-[#6d6156]">无普通饰品</span>
            ) : (
              snapshot.accessories.map((accId, idx) => {
                const acc = getAccessoryDef(accId);
                return (
                  <button
                    key={`${accId}_${idx}`}
                    type="button"
                    onClick={() => onInspectAccessory(accId)}
                    className="flex items-center gap-1 px-1.5 py-1 cw-chamfer-xs bg-[#2b1519] border border-[#f43f5e]/60 text-[11px] text-[#fda4af] cursor-pointer"
                  >
                    <AccessoryIcon accessoryId={accId} sizeClass="w-5 h-5" />
                    <span>{acc?.name ?? accId}</span>
                  </button>
                );
              })
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-xs px-3 py-1.5 cw-chamfer-xs bg-[#27201c] border border-[#5b4a3e] text-[#f2e8da] font-bold shrink-0 cursor-pointer"
          >
            {UI_TEXT.battle.resumeBattle}
          </button>
        </div>

        {/* 弹匣列表 */}
        <div className={`flex-1 min-h-0 overflow-hidden grid ${colsClass} gap-2`}>
          {execOrder.map((wi, slotIdx) => {
            const w = snapshot.wheels[wi];
            const isGunChamber =
              (wi === 3 && gunDef && gunDef.id !== 'gun_zero') ||
              (wi === 0 && gunDef?.id === 'gun_zero');
            const isSealedZero = wi === 0 && gunDef?.id === 'gun_zero';
            return (
              <div
                key={wi}
                style={isGunChamber && gunDef ? { borderColor: gunDef.colorHex } : undefined}
                className={`h-full min-h-0 bg-[#1a1512]/90 border border-[#3d322a] flex flex-col overflow-hidden ${
                  isSealedZero ? 'cw-hazard-amber' : ''
                }`}
              >
                <div
                  className="h-7 shrink-0 px-2 border-b border-[#3d322a] flex items-center justify-between bg-[#1d1815]"
                  style={
                    isGunChamber && gunDef
                      ? {
                          backgroundColor: gunDef.colorHex,
                          color: gunDef.id === 'gun_two' ? '#0f172a' : '#fff',
                        }
                      : undefined
                  }
                >
                  <span className="text-[10px] font-black truncate text-[#fda4af]">
                    {isGunChamber && gunDef
                      ? gunDef.name
                      : `${UI_TEXT.common.magazinePrefix}${slotIdx + 1}`}
                  </span>
                  <span className="text-[10px] font-mono opacity-80">
                    {w?.bullets.length ?? 0}
                  </span>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar p-1.5 flex flex-col items-center gap-2">
                  {(w?.bullets ?? []).length === 0 ? (
                    <div className="my-auto text-[10px] text-[#6d6156]">
                      {UI_TEXT.common.emptyMagazine}
                    </div>
                  ) : (
                    w.bullets.map((b, bi) => (
                      <BulletIconTile
                        key={`${b.cardId}_${bi}`}
                        cardId={b.cardId}
                        star={b.star}
                        size="sm"
                        onLongPressInspect={onInspectCard}
                        onClick={() => {
                          const def = b.cardId ? undefined : undefined;
                          void def;
                        }}
                      />
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
