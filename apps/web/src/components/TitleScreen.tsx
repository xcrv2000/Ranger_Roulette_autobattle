import { useState } from 'react';
import { GAME_VERSION, MAX_LOSSES, TARGET_WINS, type RunState } from '@rr/shared';
import changelogData from '../data/changelog.json';
import { UI_TEXT } from '../utils/uiText';
import type { BattleSpeedPref } from '../utils/storage';

interface TitleScreenProps {
  nickname: string;
  needInitialNameModal: boolean;
  savedRun: RunState | null;
  soundOn: boolean;
  defaultBattleSpeed: BattleSpeedPref;
  onSaveNickname: (name: string) => void;
  onStartNewRun: () => void;
  onResumeRun: () => void;
  onOpenCodex: () => void;
  onOpenLeaderboard: () => void;
  onOpenTutorial: () => void;
  onToggleSound: () => void;
  onChangeDefaultSpeed: (speed: BattleSpeedPref) => void;
  onClearSavedRun: () => void;
}

export function TitleScreen({
  nickname,
  needInitialNameModal,
  savedRun,
  soundOn,
  defaultBattleSpeed,
  onSaveNickname,
  onStartNewRun,
  onResumeRun,
  onOpenCodex,
  onOpenLeaderboard,
  onOpenTutorial,
  onToggleSound,
  onChangeDefaultSpeed,
  onClearSavedRun,
}: TitleScreenProps) {
  const [showNameModal, setShowNameModal] = useState(needInitialNameModal);
  const [draftName, setDraftName] = useState(needInitialNameModal ? '' : nickname);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showChangelogModal, setShowChangelogModal] = useState(false);
  const [confirmClearRun, setConfirmClearRun] = useState(false);

  const handleConfirmName = () => {
    onSaveNickname(draftName);
    setShowNameModal(false);
  };

  const handleUseDefault = () => {
    onSaveNickname(UI_TEXT.common.defaultNickname);
    setDraftName(UI_TEXT.common.defaultNickname);
    setShowNameModal(false);
  };

  return (
    <div
      className="h-[100dvh] flex flex-col justify-between p-4 relative overflow-hidden bg-cover bg-center bg-[#13100e]"
      style={{
        backgroundImage:
          'linear-gradient(to bottom, rgba(19,16,14,0.84) 0%, rgba(36,20,16,0.72) 48%, rgba(14,11,10,0.95) 100%), url(/assets/ui/arena_bg.jpg)',
      }}
    >
      {/* 全幅 Valorant 风格斜切几何与落日准星背景层（打破原版小圆角方框束缚） */}
      <svg
        viewBox="0 0 400 760"
        preserveAspectRatio="xMidYMid slice"
        className="pointer-events-none absolute inset-0 w-full h-full"
      >
        <polygon points="0,150 400,60 400,280 0,370" fill="#f59e0b" opacity="0.07" />
        <circle cx="200" cy="315" r="134" fill="#f59e0b" opacity="0.14" />
        <circle
          cx="200"
          cy="315"
          r="152"
          fill="none"
          stroke="#f59e0b"
          strokeWidth="1"
          strokeDasharray="14 8"
          opacity="0.45"
        />
        <line x1="28" y1="315" x2="372" y2="315" stroke="#22d3ee" strokeWidth="1" opacity="0.32" />
      </svg>

      {/* Top Bar */}
      <div className="relative z-10 flex items-center justify-between gap-2" data-annotate="首页 · 顶栏与代号">
        <button
          type="button"
          onClick={() => {
            setDraftName(nickname);
            setShowNameModal(true);
          }}
          className="text-xs text-[#f2e8da] flex items-center gap-1.5 px-2.5 py-1.5 cw-chamfer-xs cw-btn-steel border border-[#5b4a3e] hover:border-[#f59e0b] min-w-0 cursor-pointer"
        >
          <span className="w-1.5 h-1.5 bg-[#22d3ee] rotate-45 shrink-0 shadow-[0_0_6px_#22d3ee]" />
          <span className="truncate max-w-[110px] font-bold">{nickname}</span>
          <span className="text-[#f59e0b] shrink-0">✎</span>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenCodex}
            className="text-xs px-2.5 py-1.5 cw-chamfer-xs cw-btn-steel border border-[#4b3e34] hover:border-[#f59e0b] text-[#f2e8da] font-bold cursor-pointer"
          >
            📖 {UI_TEXT.title.codex}
          </button>
          <button
            type="button"
            onClick={onOpenLeaderboard}
            className="text-xs px-2.5 py-1.5 cw-chamfer-xs cw-btn-steel border border-[#4b3e34] hover:border-[#f59e0b] text-[#f2e8da] font-bold cursor-pointer"
          >
            🏆 {UI_TEXT.title.leaderboard}
          </button>
          <button
            type="button"
            onClick={() => {
              setConfirmClearRun(false);
              setShowSettingsModal(true);
            }}
            className="text-xs px-2 py-1.5 cw-chamfer-xs cw-btn-steel border border-[#4b3e34] hover:border-[#f59e0b] text-[#f2e8da] font-bold cursor-pointer"
            title={UI_TEXT.title.settings}
          >
            ⚙️
          </button>
        </div>
      </div>

      {/* Center Hero (破框海报式角色展示) */}
      <div
        className="relative z-10 flex flex-col items-center text-center space-y-3"
        data-annotate="首页 · 角色主视觉与标题"
      >
        <div className="relative flex items-center justify-center">
          <img
            src="/assets/images/gunslinger.png"
            alt={UI_TEXT.common.gameTitle}
            className="w-56 h-56 object-contain drop-shadow-[0_18px_26px_rgba(0,0,0,0.92)]"
          />
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-center gap-2">
            <span className="w-8 h-[2px] bg-[#f59e0b]" />
            <span className="w-2 h-2 bg-[#22d3ee] rotate-45" />
            <span className="w-8 h-[2px] bg-[#f59e0b]" />
          </div>
          <h1 className="text-4xl font-black tracking-[0.14em] text-[#f2e8da] m-0 drop-shadow-[0_4px_14px_rgba(245,158,11,0.35)]">
            {UI_TEXT.common.gameTitle}
          </h1>
        </div>
      </div>

      {/* Bottom CTA + Version Pill */}
      <div className="relative z-10 space-y-2.5 safe-pb" data-annotate="首页 · 底部操作按钮">
        {savedRun && savedRun.status === 'in_lab' && (
          <div className="cw-bezel-amber cw-chamfer-md">
            <button
              type="button"
              onClick={onResumeRun}
              className="w-full py-3.5 cw-chamfer-md cw-btn-amber font-black text-base cursor-pointer"
            >
              {UI_TEXT.title.continueRun}（🏆 {savedRun.wins}/{TARGET_WINS} · ❤️{' '}
              {MAX_LOSSES - savedRun.losses}/{MAX_LOSSES}）
            </button>
          </div>
        )}

        <div
          className={
            savedRun && savedRun.status === 'in_lab'
              ? 'cw-bezel-steel cw-chamfer-sm'
              : 'cw-bezel-amber cw-chamfer-md'
          }
        >
          <button
            type="button"
            onClick={onStartNewRun}
            className={`w-full font-black cursor-pointer ${
              savedRun && savedRun.status === 'in_lab'
                ? 'py-2.5 cw-chamfer-sm cw-btn-steel text-[#f2e8da] text-xs font-bold'
                : 'py-3.5 cw-chamfer-md cw-btn-amber text-base'
            }`}
          >
            {UI_TEXT.title.newRun}
          </button>
        </div>

        <div className="flex items-center justify-center gap-2 pt-1">
          <button
            type="button"
            data-annotate="首页 · 玩法说明按钮"
            onClick={onOpenTutorial}
            className="text-[11px] font-bold text-[#67e8f9] hover:text-[#a5f3fc] px-3 py-1 cw-chamfer-xs bg-[#14100e]/85 border border-[#22d3ee]/45 transition cursor-pointer"
          >
            ❓ {UI_TEXT.title.tutorial}
          </button>
          <button
            type="button"
            data-annotate="首页 · 版本号按钮"
            onClick={() => setShowChangelogModal(true)}
            className="text-[11px] font-mono text-[#a69787] hover:text-[#fcd34d] px-3 py-1 cw-chamfer-xs bg-[#14100e]/85 border border-[#3d322a] transition cursor-pointer"
          >
            v{GAME_VERSION} · {UI_TEXT.title.changelogTitle}
          </button>
        </div>
      </div>

      {/* 首次进入无名弹窗 / 改名弹窗 */}
      {showNameModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-5">
          <div className="w-full max-w-[340px] bg-[#1a1512] border-2 border-[#f59e0b]/85 cw-reticle p-5 space-y-4 shadow-2xl">
            <h2 className="text-base font-black text-[#fcd34d] m-0 text-center">
              {UI_TEXT.title.nameModalTitle}
            </h2>
            <input
              type="text"
              maxLength={16}
              autoFocus
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleConfirmName();
              }}
              placeholder={UI_TEXT.title.nameModalPlaceholder}
              className="w-full text-sm px-3 py-2.5 bg-[#120f0d] border border-[#5b4a3e] text-[#f2e8da] focus:outline-none focus:border-[#f59e0b]"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleUseDefault}
                className="py-2.5 cw-chamfer-sm bg-[#27201c] border border-[#5b4a3e] text-[#f2e8da] text-xs font-bold cursor-pointer"
              >
                {UI_TEXT.title.nameModalUseDefault}
              </button>
              <button
                type="button"
                onClick={handleConfirmName}
                className="py-2.5 cw-chamfer-sm bg-gradient-to-r from-[#f59e0b] to-[#ff6b1a] text-[#120f0d] text-xs font-black cursor-pointer"
              >
                {UI_TEXT.common.confirm}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 设置弹窗 */}
      {showSettingsModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-5"
          onClick={() => setShowSettingsModal(false)}
          data-annotate="首页 · 设置弹窗"
        >
          <div
            className="w-full max-w-[340px] bg-[#1a1512] border-2 border-[#f59e0b]/85 cw-reticle p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-[#fcd34d] m-0">
                ⚙️ {UI_TEXT.title.settings}
              </h2>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="text-xs px-2.5 py-1 cw-chamfer-xs bg-[#27201c] border border-[#5b4a3e] text-[#f2e8da] cursor-pointer"
              >
                {UI_TEXT.common.close}
              </button>
            </div>

            <div className="space-y-3 text-xs">
              {/* 音效开关 */}
              <div className="flex items-center justify-between bg-[#120f0d] px-3 py-2.5 border border-[#3d322a]">
                <span className="text-[#f2e8da] font-bold">战斗与点击音效</span>
                <button
                  type="button"
                  onClick={onToggleSound}
                  className={`px-3 py-1 cw-chamfer-xs font-black transition cursor-pointer ${
                    soundOn
                      ? 'bg-[#10b981] text-[#0d0b0a]'
                      : 'bg-[#27201c] text-[#a69787] border border-[#5b4a3e]'
                  }`}
                >
                  {soundOn ? '开启' : '关闭'}
                </button>
              </div>

              {/* 默认战斗播放速度 */}
              <div className="bg-[#120f0d] px-3 py-2.5 border border-[#3d322a] space-y-2">
                <div className="text-[#f2e8da] font-bold">默认战斗速度</div>
                <div className="grid grid-cols-3 gap-1.5">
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
                      onClick={() => onChangeDefaultSpeed(k)}
                      className={`py-1.5 cw-chamfer-xs font-black transition cursor-pointer ${
                        defaultBattleSpeed === k
                          ? 'bg-[#f59e0b] text-[#120f0d]'
                          : 'bg-[#1d1815] text-[#a69787] border border-[#3d322a]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              {/* 修改代号 */}
              <button
                type="button"
                onClick={() => {
                  setShowSettingsModal(false);
                  setDraftName(nickname);
                  setShowNameModal(true);
                }}
                className="w-full flex items-center justify-between bg-[#120f0d] px-3 py-2.5 border border-[#3d322a] text-[#f2e8da] font-bold hover:border-[#f59e0b]/70 cursor-pointer"
              >
                <span>修改玩家代号</span>
                <span className="text-[#fcd34d]">{nickname} ✎</span>
              </button>

              {/* 清除当前未完成对局 */}
              {savedRun && (
                <div className="pt-1 border-t border-[#3d322a]">
                  {!confirmClearRun ? (
                    <button
                      type="button"
                      onClick={() => setConfirmClearRun(true)}
                      className="w-full py-2 cw-chamfer-sm bg-[#2b1519] border border-[#f43f5e]/65 text-[#fda4af] font-bold cursor-pointer"
                    >
                      放弃当前本地对局存档
                    </button>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmClearRun(false)}
                        className="py-2 cw-chamfer-sm bg-[#27201c] text-[#f2e8da] font-bold cursor-pointer"
                      >
                        {UI_TEXT.common.cancel}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onClearSavedRun();
                          setConfirmClearRun(false);
                        }}
                        className="py-2 cw-chamfer-sm bg-[#f43f5e] text-white font-black cursor-pointer"
                      >
                        确认放弃
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 版本更新日志弹窗 */}
      {showChangelogModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setShowChangelogModal(false)}
          data-annotate="首页 · 更新日志弹窗"
        >
          <div
            className="w-full max-w-[360px] max-h-[78dvh] bg-[#1a1512] border-2 border-[#f59e0b]/85 cw-reticle flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[#3d322a] flex items-center justify-between shrink-0 bg-[#14100e]">
              <div>
                <h2 className="text-base font-black text-[#fcd34d] m-0">
                  {UI_TEXT.title.changelogTitle}
                </h2>
                <div className="text-[11px] font-mono text-[#a69787]">
                  当前版本 v{GAME_VERSION}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowChangelogModal(false)}
                className="text-xs px-2.5 py-1 cw-chamfer-xs bg-[#27201c] border border-[#5b4a3e] text-[#f2e8da] cursor-pointer"
              >
                {UI_TEXT.common.close}
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
              {changelogData.map((release) => (
                <div
                  key={release.version}
                  className="bg-[#120f0d] border border-[#3d322a] p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-black text-[#fcd34d]">
                      v{release.version}
                    </span>
                    <span className="text-[10px] font-mono text-[#6d6156]">{release.date}</span>
                  </div>
                  <div className="text-xs font-bold text-[#f2e8da]">{release.title}</div>
                  <ul className="m-0 pl-4 space-y-1 text-[11px] text-[#a69787] leading-relaxed">
                    {release.changes.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
