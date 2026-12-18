import { useState } from 'react';
import { UI_TEXT } from '../utils/uiText';

interface TutorialModalProps {
  onClose: () => void;
}

interface TutorialSlide {
  badge: string;
  icon: string;
  title: string;
  accent: string;
  bullets: Array<{ lead: string; text: string }>;
  tip?: string;
}

const SLIDES: TutorialSlide[] = [
  {
    badge: '01 / 核心目标与自动战斗',
    icon: '🎯',
    title: '12 胜夺冠 · 弹匣自动轮流开火',
    accent: '#f59e0b',
    bullets: [
      {
        lead: '胜负赛制',
        text: '每局达到 🏆12 胜通关、❤️6 负淘汰；每场战斗前自动满血，对手为真实玩家快照。',
      },
      {
        lead: '交替出枪',
        text: '每回合从每个活跃弹匣随机摇出 1 枚子弹，按「你弹匣1 → 对手弹匣1 → 你弹匣2…」依次自动结算。',
      },
      {
        lead: '默认消耗与常驻',
        text: '大多数子弹打出后本场消耗；左下角带绿点的是【常驻】子弹，可反复摇出。',
      },
    ],
    tip: '己方所有活跃弹匣打空会提前进入疲劳扣血；双方同时打空判平局（真实玩家胜）。',
  },
  {
    badge: '02 / 研发室决策',
    icon: '📮',
    title: '邮筒拿弹 vs 锻造饰品 · 灵感定向',
    accent: '#f43f5e',
    bullets: [
      {
        lead: '每回合二选一',
        text: '打开左侧「邮筒」可免费任拿 6 枚子弹；或放弃邮筒进入右侧「锻造」（第 2 天开放）销毁子弹换强力饰品。',
      },
      {
        lead: '新弹匣解锁',
        text: '第 4 天起锻造首位固定刷出新弹匣（需销毁 7 枚子弹），解锁第 4 弹匣或超频改装。',
      },
      {
        lead: '💡 灵感定向',
        text: '在左下角选择 0~6 个标签，可大幅提高下回合邮筒刷出对应流派子弹的概率。',
      },
    ],
    tip: '前期弹药宝贵，第 1 天先从邮筒补齐核心子弹与流派雏形。',
  },
  {
    badge: '03 / 弹匣构筑技巧',
    icon: '⚡',
    title: '自由调仓 · 封印仓暂存 · 手动融合',
    accent: '#22d3ee',
    bullets: [
      {
        lead: '自由排布',
        text: '点击或拖拽子弹可在所有弹匣间任意移动；控制单匣子弹数量可精准提高关键牌抽中概率。',
      },
      {
        lead: '封印仓暂存',
        text: '解锁第 4 弹匣前，弹匣 4（封印中）不参与战斗摇奖，可用来暂存融合胚子或锻造燃料。',
      },
      {
        lead: '手动三合一',
        text: '同一弹匣内凑齐 3 枚同名同星子弹时，点击弹匣顶部「⚡融合」即可原地升星并精简弹匣。',
      },
    ],
    tip: '把增益牌（如凝神）放前面弹匣，爆发牌放后面弹匣，可打出稳定连招。',
  },
  {
    badge: '04 / 实用交互提示',
    icon: '🔍',
    title: '长按查详情 · 战斗随时控速与复盘',
    accent: '#10b981',
    bullets: [
      {
        lead: '长按看效果',
        text: '在任何界面长按（桌面右键）子弹或锻造饰品即可展开完整说明；点击弹窗里的标签可查看词条含义。',
      },
      {
        lead: '控速与暂停',
        text: '战斗顶栏可切换「逐帧 / 普通 / 加速」，右下角可随时暂停，战后还能「从头回放」或「查看战报」。',
      },
      {
        lead: '洞察对手',
        text: '战斗中点击对手血条下方的「🔍构筑」可暂停查看对方全部弹匣与饰品，点击任意 Buff 可查看层数效果。',
      },
    ],
    tip: '随时可在首页「玩法说明」或研发室右上角「☰ 菜单」中重新打开本教程。',
  },
];

export function TutorialModal({ onClose }: TutorialModalProps) {
  const [step, setStep] = useState(0);
  const current = SLIDES[step];
  const isLast = step === SLIDES.length - 1;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/82 flex items-center justify-center p-4"
      onClick={onClose}
      data-annotate="通用弹窗 · 新手教程"
    >
      <div
        className="w-full max-w-[360px] bg-[#1a1512] border-2 cw-reticle p-4 flex flex-col gap-3 shadow-2xl"
        style={{
          borderColor: current.accent,
          ['--cw-reticle-color' as string]: current.accent,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 顶栏 */}
        <div className="flex items-center justify-between gap-2">
          <span
            className="text-[11px] font-mono font-black tracking-wide"
            style={{ color: current.accent }}
          >
            {current.badge}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-[11px] px-2.5 py-0.5 cw-chamfer-xs bg-[#27201c] border border-[#5b4a3e] text-[#a69787] hover:text-[#f2e8da] cursor-pointer"
          >
            跳过
          </button>
        </div>

        {/* 标题 */}
        <div className="flex items-center gap-2.5">
          <div
            className="w-10 h-10 cw-chamfer-sm flex items-center justify-center text-xl shrink-0 border"
            style={{
              backgroundColor: 'rgba(13,11,10,0.85)',
              borderColor: current.accent,
            }}
          >
            {current.icon}
          </div>
          <h2 className="text-sm font-black text-[#f2e8da] m-0 leading-snug">
            {current.title}
          </h2>
        </div>

        {/* 要点列表 */}
        <div className="space-y-2 bg-[#120f0d] border border-[#3d322a] p-3">
          {current.bullets.map((item, idx) => (
            <div key={idx} className="text-xs leading-relaxed text-[#e6dace]">
              <span className="font-black mr-1.5" style={{ color: current.accent }}>
                ▸ {item.lead}：
              </span>
              <span>{item.text}</span>
            </div>
          ))}
        </div>

        {/* 小贴士 */}
        {current.tip && (
          <div className="text-[11px] text-[#a69787] bg-[#211b17] border-l-2 px-2.5 py-1.5 leading-relaxed"
               style={{ borderColor: current.accent }}>
            {current.tip}
          </div>
        )}

        {/* 进度点 */}
        <div className="flex items-center justify-center gap-2 pt-0.5">
          {SLIDES.map((s, idx) => (
            <button
              key={s.badge}
              type="button"
              onClick={() => setStep(idx)}
              aria-label={`第 ${idx + 1} 页`}
              className="h-1.5 transition-all cursor-pointer border-0"
              style={{
                width: idx === step ? 22 : 8,
                backgroundColor: idx === step ? current.accent : '#3d322a',
              }}
            />
          ))}
        </div>

        {/* 底部翻页按钮 */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="py-2 cw-chamfer-sm bg-[#27201c] border border-[#5b4a3e] disabled:opacity-35 text-[#f2e8da] text-xs font-bold cursor-pointer"
          >
            上一页
          </button>
          <button
            type="button"
            onClick={() => {
              if (isLast) {
                onClose();
              } else {
                setStep((s) => Math.min(SLIDES.length - 1, s + 1));
              }
            }}
            className="py-2 cw-chamfer-sm text-[#0d0b0a] text-xs font-black cursor-pointer"
            style={{ backgroundColor: current.accent }}
          >
            {isLast ? UI_TEXT.common.done : '下一页'}
          </button>
        </div>
      </div>
    </div>
  );
}
