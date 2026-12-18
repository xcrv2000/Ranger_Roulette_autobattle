import { useEffect, useState } from 'react';
import {
  getGlossaryExplanation,
  getScaledCardDescription,
  type CardDef,
  type Rarity,
  type StarLevel,
} from '@rr/shared';
import { BULLET_ICON_ATLAS, atlasCssStyle } from '../data/iconAtlas';
import { UI_TEXT } from '../utils/uiText';

export function rarityBorderClass(rarity: Rarity): string {
  switch (rarity) {
    case 'gold':
      return 'border-[#f59e0b]/90 bg-[#23190f]';
    case 'blue':
      return 'border-[#22d3ee]/80 bg-[#101c20]';
    case 'white':
      return 'border-[#d6c7b6]/70 bg-[#1d1815]';
    default:
      return 'border-[#5b4a3e]/80 bg-[#181412]';
  }
}

export function rarityTextClass(rarity: Rarity): string {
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

export function rarityLabel(rarity: Rarity): string {
  switch (rarity) {
    case 'gold':
      return '金';
    case 'blue':
      return '蓝';
    case 'white':
      return '白';
    default:
      return '基础';
  }
}

export function starsText(star: StarLevel): string {
  return '★'.repeat(star);
}

const DETECTABLE_KEYWORDS = ['补射', '迟滞', '临时力量', '力量', '游走', '走火'] as const;

function collectClickableTags(card: CardDef): string[] {
  const result: string[] = [];
  const pushUnique = (t: string) => {
    if (!result.includes(t)) result.push(t);
  };
  // 消耗/常驻作为精简状态标签，点击再弹出解释
  pushUnique(card.persistent ? '常驻' : '消耗');
  for (const t of card.tags) {
    pushUnique(t);
  }
  for (const kw of DETECTABLE_KEYWORDS) {
    if (card.description.includes(kw)) {
      pushUnique(kw);
    }
  }
  return result;
}

interface CardInspectModalProps {
  card: CardDef | null;
  star: StarLevel;
  onClose: () => void;
  /** 可选：开发模式下点击直接跳转到该子弹的文案编辑 */
  onEditCardText?: (card: CardDef) => void;
}

/**
 * 全局通用长按查看子弹效果弹窗（研发室弹匣、邮筒、战斗己方/敌方老虎机、对手构筑共用）
 */
export function CardInspectModal({
  card,
  star,
  onClose,
  onEditCardText,
}: CardInspectModalProps) {
  const [activeTerm, setActiveTerm] = useState<string | null>(null);

  useEffect(() => {
    setActiveTerm(null);
  }, [card?.id]);

  if (!card) return null;
  const atlas = BULLET_ICON_ATLAS[card.id];
  const displayDescription = getScaledCardDescription(card, star);
  const clickableTags = collectClickableTags(card);
  const activeExplanation = activeTerm ? getGlossaryExplanation(activeTerm) : undefined;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onClick={onClose}
      data-annotate="通用弹窗 · 子弹详情"
    >
      <div
        className={`w-full max-w-[350px] border-2 cw-reticle cw-plate-armor p-4 shadow-2xl ${rarityBorderClass(
          card.rarity,
        )}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div
            className={`w-16 h-16 cw-chamfer-sm border-2 shrink-0 overflow-hidden bg-[#141110] shadow-lg ${rarityBorderClass(
              card.rarity,
            )}`}
          >
            <div className="w-full h-full" style={atlasCssStyle(atlas)} />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-1">
              <span className={`text-base font-black truncate ${rarityTextClass(card.rarity)}`}>
                {card.name}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                {onEditCardText && (
                  <button
                    type="button"
                    onClick={() => onEditCardText(card)}
                    className="text-[11px] px-1.5 py-0.5 cw-chamfer-xs bg-[#2a1f12] text-[#fcd34d] border border-[#f59e0b]/60 cursor-pointer"
                    title="修改此子弹文案"
                  >
                    ✏️
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="text-xs px-2 py-0.5 cw-chamfer-xs bg-[#27201c] text-[#f2e8da] border border-[#5b4a3e] cursor-pointer"
                >
                  {UI_TEXT.common.close}
                </button>
              </div>
            </div>

            <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
              {star > 1 && (
                <span className="text-xs px-1.5 py-0.5 bg-[#0d0b0a] border border-[#f59e0b]/45 text-[#fcd34d] font-mono font-bold">
                  {starsText(star)}
                </span>
              )}
              <span className="text-[11px] px-1.5 py-0.5 bg-[#0d0b0a] border border-[#3d322a] text-[#d6c7b6]">
                {rarityLabel(card.rarity)}
              </span>
              <button
                type="button"
                onClick={() => {
                  const key = card.persistent ? '常驻' : '消耗';
                  setActiveTerm((prev) => (prev === key ? null : key));
                }}
                className={`text-[11px] px-2 py-0.5 cw-chamfer-xs border cursor-pointer transition-colors ${
                  card.persistent
                    ? activeTerm === '常驻'
                      ? 'bg-[#10b981] text-[#0d0b0a] border-[#6ee7b7] font-black'
                      : 'bg-[#0f241f] text-[#6ee7b7] border-[#10b981]/60'
                    : activeTerm === '消耗'
                      ? 'bg-[#f2e8da] text-[#0d0b0a] border-[#f2e8da] font-black'
                      : 'bg-[#1d1815] text-[#a69787] border-[#3d322a]'
                }`}
              >
                {card.persistent ? '常驻' : '消耗'}
              </button>
            </div>
          </div>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-[#f2e8da] bg-[#120f0d] p-3 border border-[#3d322a] m-0">
          {displayDescription}
        </p>

        {/* 所有标签与关键词均可点击查看解释 */}
        {clickableTags.length > 1 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {clickableTags.slice(1).map((t) => {
              const isSelected = activeTerm === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setActiveTerm((prev) => (prev === t ? null : t))}
                  className={`text-[11px] px-2.5 py-0.5 cw-chamfer-xs border cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-[#22d3ee] text-[#0d0b0a] border-[#a5f3fc] font-black'
                      : 'bg-[#162024] text-[#67e8f9] border-[#22d3ee]/45 hover:border-[#22d3ee]'
                  }`}
                >
                  {t}
                </button>
              );
            })}
          </div>
        )}

        {/* 点击标签后才弹出的词条说明气泡 */}
        {activeTerm && activeExplanation && (
          <div
            className="mt-2.5 bg-[#0d0b0a] border border-[#22d3ee]/65 px-3 py-2 text-xs text-[#f2e8da] leading-relaxed shadow-lg cursor-pointer"
            onClick={() => setActiveTerm(null)}
          >
            <div className="flex items-center justify-between gap-2 mb-0.5">
              <span className="font-black text-[#67e8f9]">{activeTerm}</span>
              <span className="text-[10px] text-[#6d6156]">点击收起</span>
            </div>
            <div>{activeExplanation}</div>
          </div>
        )}
      </div>
    </div>
  );
}
