import { useRef } from 'react';
import { getCardDef, type CardDef, type Rarity, type StarLevel } from '@rr/shared';
import { BULLET_ICON_ATLAS, atlasCssStyle } from '../data/iconAtlas';

export function rarityFrameClass(rarity: Rarity): string {
  switch (rarity) {
    case 'gold':
      return 'border-[#f59e0b] shadow-[0_0_8px_rgba(245,158,11,0.28)]';
    case 'blue':
      return 'border-[#22d3ee] shadow-[0_0_8px_rgba(34,211,238,0.22)]';
    case 'white':
      return 'border-[#d6c7b6]/80';
    default:
      return 'border-[#5b4a3e]';
  }
}

export function rarityNameClass(rarity: Rarity): string {
  switch (rarity) {
    case 'gold':
      return 'text-[#fcd34d]';
    case 'blue':
      return 'text-[#67e8f9]';
    case 'white':
      return 'text-[#f2e8da]';
    default:
      return 'text-[#a69787]';
  }
}

interface BulletIconTileProps {
  cardId: string;
  star?: StarLevel;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  showName?: boolean;
  selected?: boolean;
  burnMarked?: boolean;
  active?: boolean;
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent) => void;
  onDragEnd?: (e: React.DragEvent) => void;
  onClick?: () => void;
  /** 长按（360ms）或桌面右键触发全局通用查看详情弹窗 */
  onLongPressInspect?: (card: CardDef, star: StarLevel) => void;
}

export function BulletIconTile({
  cardId,
  star = 1,
  size = 'sm',
  showName = true,
  selected = false,
  burnMarked = false,
  active = false,
  draggable = false,
  onDragStart,
  onDragEnd,
  onClick,
  onLongPressInspect,
}: BulletIconTileProps) {
  const def = getCardDef(cardId);
  const timerRef = useRef<number | null>(null);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const longPressedRef = useRef(false);

  if (!def) return null;

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!onLongPressInspect) return;
    longPressedRef.current = false;
    startPosRef.current = { x: e.clientX, y: e.clientY };
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      longPressedRef.current = true;
      onLongPressInspect(def, star);
    }, 360);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!startPosRef.current || timerRef.current === null) return;
    const dx = Math.abs(e.clientX - startPosRef.current.x);
    const dy = Math.abs(e.clientY - startPosRef.current.y);
    if (dx > 10 || dy > 10) {
      clearTimer();
    }
  };

  const handlePointerUpOrCancel = () => {
    clearTimer();
    startPosRef.current = null;
  };

  const handleClick = (e: React.MouseEvent) => {
    if (longPressedRef.current) {
      e.preventDefault();
      e.stopPropagation();
      longPressedRef.current = false;
      return;
    }
    onClick?.();
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    if (!onLongPressInspect) return;
    e.preventDefault();
    e.stopPropagation();
    clearTimer();
    onLongPressInspect(def, star);
  };

  const dimClass =
    size === 'xs'
      ? 'w-[30px] h-[30px] cw-chamfer-xs'
      : size === 'sm'
        ? 'w-10 h-10 cw-chamfer-xs'
        : size === 'md'
          ? 'w-11 h-11 cw-chamfer-sm'
          : 'w-12 h-12 cw-chamfer-sm';

  const atlas = BULLET_ICON_ATLAS[cardId];

  return (
    <div
      draggable={draggable}
      onDragStart={(e) => {
        clearTimer();
        onDragStart?.(e);
      }}
      onDragEnd={onDragEnd}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
      onPointerLeave={handlePointerUpOrCancel}
      onClick={handleClick}
      onContextMenu={handleContextMenu}
      className="flex flex-col items-center gap-0.5 shrink-0 select-none cursor-pointer touch-manipulation"
    >
      <div
        className={`relative ${dimClass} border-2 ${rarityFrameClass(
          def.rarity,
        )} overflow-hidden bg-[#141110] transition-transform ${
          burnMarked
            ? 'border-[#f43f5e] shadow-[0_0_12px_rgba(244,63,94,0.65)] scale-95'
            : selected
              ? 'border-[#fcd34d] shadow-[0_0_14px_rgba(245,158,11,0.65)] scale-105'
              : active
                ? 'border-[#fcd34d] shadow-[0_0_14px_rgba(245,158,11,0.75)] scale-105'
                : ''
        }`}
      >
        <div className="w-full h-full" style={atlasCssStyle(atlas)} />

        {/* 仅 2★/3★ 显示星标，1★不显示降噪 */}
        {star > 1 && (
          <span className="absolute top-0 right-0.5 text-[9px] font-black text-[#fcd34d] leading-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
            {'★'.repeat(star)}
          </span>
        )}

        {/* 仅【常驻】显示左下角 45° 旋转翡翠菱形微标 */}
        {def.persistent && (
          <span
            className="absolute bottom-1 left-1 w-2 h-2 rotate-45 bg-[#10b981] ring-1 ring-black/90"
            title="常驻"
          />
        )}

        {burnMarked && (
          <span className="absolute inset-0 bg-[#881337]/60 flex items-center justify-center text-xs font-black text-white">
            🔥
          </span>
        )}
      </div>

      {showName && (
        <span className="text-[10px] text-[#e6dace] leading-tight truncate max-w-[66px] text-center">
          {def.name}
        </span>
      )}
    </div>
  );
}
