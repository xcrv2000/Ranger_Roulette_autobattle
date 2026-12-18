import { useState } from 'react';
import {
  ALL_TAGS,
  CARDS,
  GUN_RELICS,
  ORDINARY_ACCESSORIES,
  getGlossaryExplanation,
  type BulletTag,
} from '@rr/shared';
import { BULLET_ICON_ATLAS, atlasCssStyle } from '../data/iconAtlas';
import { UI_TEXT } from '../utils/uiText';
import { AccessoryIcon } from './AccessoryIcon';
import { rarityBorderClass, rarityLabel, rarityTextClass } from './CardBadge';

interface CodexModalProps {
  onClose: () => void;
}

export function CodexModal({ onClose }: CodexModalProps) {
  const [tab, setTab] = useState<'cards' | 'accessories' | 'guns'>('cards');
  const [tagFilter, setTagFilter] = useState<BulletTag | 'ALL'>('ALL');
  const [onlyPersistent, setOnlyPersistent] = useState(false);
  const [glossaryTerm, setGlossaryTerm] = useState<string | null>(null);

  const visibleCards = CARDS.filter((c) => {
    if (c.group === 'token') return false;
    if (onlyPersistent && !c.persistent) return false;
    if (tagFilter !== 'ALL' && !c.tags.includes(tagFilter)) return false;
    return true;
  });

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-2">
      <div className="w-full max-w-[420px] h-[88dvh] bg-[#151210] border-2 border-[#f59e0b]/60 cw-reticle flex flex-col overflow-hidden shadow-2xl">
        <div className="px-4 py-3 border-b border-[#3d322a] bg-[#120f0d] flex items-center justify-between shrink-0">
          <h2 className="text-base font-black text-[#fcd34d] m-0">{UI_TEXT.title.codex}</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-xs px-2.5 py-1 cw-chamfer-xs bg-[#27201c] text-[#f2e8da] border border-[#5b4a3e] cursor-pointer"
          >
            {UI_TEXT.common.close}
          </button>
        </div>

        <div className="px-3 py-2 border-b border-[#3d322a] bg-[#171311] flex gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setTab('cards')}
            className={`flex-1 text-xs py-1.5 cw-chamfer-xs font-black cursor-pointer transition ${
              tab === 'cards'
                ? 'bg-[#f59e0b] text-[#120f0d]'
                : 'bg-[#27201c] text-[#a69787] border border-[#3d322a]'
            }`}
          >
            子弹 (57)
          </button>
          <button
            type="button"
            onClick={() => setTab('accessories')}
            className={`flex-1 text-xs py-1.5 cw-chamfer-xs font-black cursor-pointer transition ${
              tab === 'accessories'
                ? 'bg-[#f59e0b] text-[#120f0d]'
                : 'bg-[#27201c] text-[#a69787] border border-[#3d322a]'
            }`}
          >
            饰品 (16)
          </button>
          <button
            type="button"
            onClick={() => setTab('guns')}
            className={`flex-1 text-xs py-1.5 cw-chamfer-xs font-black cursor-pointer transition ${
              tab === 'guns'
                ? 'bg-[#f59e0b] text-[#120f0d]'
                : 'bg-[#27201c] text-[#a69787] border border-[#3d322a]'
            }`}
          >
            新弹匣 (5)
          </button>
        </div>

        {tab === 'cards' && (
          <div className="px-3 py-2 border-b border-[#3d322a] space-y-1.5 bg-[#120f0d] shrink-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono text-[#a69787]">共 {visibleCards.length} 枚</span>
              <label className="text-xs text-[#6ee7b7] flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyPersistent}
                  onChange={(e) => setOnlyPersistent(e.target.checked)}
                  className="accent-[#10b981]"
                />
                只看常驻
              </label>
            </div>
            <div className="flex gap-1 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => setTagFilter('ALL')}
                className={`text-[11px] px-2.5 py-0.5 cw-chamfer-xs shrink-0 border cursor-pointer ${
                  tagFilter === 'ALL'
                    ? 'bg-[#22d3ee] text-[#0d0b0a] border-[#a5f3fc] font-black'
                    : 'bg-[#1d1815] text-[#a69787] border-[#3d322a]'
                }`}
              >
                全部
              </button>
              {ALL_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setTagFilter(tag)}
                  className={`text-[11px] px-2.5 py-0.5 cw-chamfer-xs shrink-0 border cursor-pointer ${
                    tagFilter === tag
                      ? 'bg-[#22d3ee] text-[#0d0b0a] border-[#a5f3fc] font-black'
                      : 'bg-[#1d1815] text-[#a69787] border-[#3d322a]'
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2">
          {tab === 'cards' &&
            visibleCards.map((c) => (
              <div
                key={c.id}
                className={`cw-chamfer-xs border p-2.5 flex items-start gap-2.5 ${rarityBorderClass(
                  c.rarity,
                )}`}
              >
                <div
                  className={`w-11 h-11 cw-chamfer-xs border-2 shrink-0 overflow-hidden bg-[#141110] ${rarityBorderClass(
                    c.rarity,
                  )}`}
                >
                  <div className="w-full h-full" style={atlasCssStyle(BULLET_ICON_ATLAS[c.id])} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className={`text-sm font-black truncate ${rarityTextClass(c.rarity)}`}>
                        {c.name}
                      </span>
                      <span className="text-[10px] px-1 bg-[#0d0b0a] border border-[#3d322a] text-[#d6c7b6] shrink-0">
                        {rarityLabel(c.rarity)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const key = c.persistent ? '常驻' : '消耗';
                        setGlossaryTerm((prev) => (prev === key ? null : key));
                      }}
                      className={`text-[10px] px-1.5 py-0.5 cw-chamfer-xs shrink-0 cursor-pointer ${
                        c.persistent
                          ? 'bg-[#0f241f] border border-[#10b981]/50 text-[#6ee7b7]'
                          : 'bg-[#27201c] text-[#a69787]'
                      }`}
                    >
                      {c.persistent ? '常驻' : '消耗'}
                    </button>
                  </div>
                  <p className="text-xs text-[#f2e8da] mt-1 mb-1.5 leading-relaxed">
                    {c.description}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {c.tags.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setGlossaryTerm((prev) => (prev === t ? null : t))}
                        className="text-[10px] px-1.5 py-0.5 cw-chamfer-xs bg-[#162024] border border-[#22d3ee]/35 text-[#67e8f9] hover:border-[#22d3ee] cursor-pointer"
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ))}

          {tab === 'accessories' &&
            ORDINARY_ACCESSORIES.map((acc) => (
              <div
                key={acc.id}
                className="cw-chamfer-xs border border-[#3d322a] bg-[#1a1512] p-2.5 flex items-start gap-2.5"
              >
                <AccessoryIcon accessoryId={acc.id} sizeClass="w-10 h-10" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-black text-[#fcd34d]">{acc.name}</span>
                    <span className="text-[10px] px-1.5 py-0.5 cw-chamfer-xs bg-[#27201c] text-[#a69787]">
                      {acc.archetype}
                    </span>
                  </div>
                  <p className="text-xs text-[#d6c7b6] mt-1 mb-0 leading-relaxed">
                    {acc.description}
                  </p>
                </div>
              </div>
            ))}

          {tab === 'guns' &&
            GUN_RELICS.map((g) => (
              <div
                key={g.id}
                className="cw-chamfer-xs border-2 p-3 bg-[#1a1512]"
                style={{ borderColor: g.colorHex }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-black text-[#f2e8da]">{g.name}</span>
                  <span
                    className="text-xs font-mono px-2 py-0.5 cw-chamfer-xs font-black"
                    style={{
                      backgroundColor: g.colorHex,
                      color: g.id === 'gun_two' ? '#0f172a' : '#ffffff',
                    }}
                  >
                    7
                  </span>
                </div>
                <p className="text-xs text-[#d6c7b6] mt-1.5 mb-0 leading-relaxed">
                  {g.description}
                </p>
              </div>
            ))}
        </div>

        {glossaryTerm && getGlossaryExplanation(glossaryTerm) && (
          <div
            onClick={() => setGlossaryTerm(null)}
            className="px-3 py-2 border-t border-[#22d3ee]/60 bg-[#0d0b0a] text-xs text-[#f2e8da] shrink-0 cursor-pointer"
          >
            <span className="font-black text-[#67e8f9] mr-1.5">{glossaryTerm}：</span>
            <span>{getGlossaryExplanation(glossaryTerm)}</span>
          </div>
        )}
      </div>
    </div>
  );
}
